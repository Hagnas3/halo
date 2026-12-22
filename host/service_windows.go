package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

const serviceName = "HaloHost"

func dataDir() string {
	return filepath.Join(os.Getenv("ProgramData"), appName)
}

// service runs in the background from boot. It can't see the screen itself, so
// it keeps one agent process running inside the session shown on the monitor.
type service struct{}

func runService() error { return svc.Run(serviceName, service{}) }

func (service) Execute(_ []string, req <-chan svc.ChangeRequest, st chan<- svc.Status) (bool, uint32) {
	st <- svc.Status{State: svc.StartPending}
	job, err := killOnCloseJob()
	if err != nil {
		log.Print("job: ", err)
	}
	const none = 0xFFFFFFFF
	var proc windows.Handle
	session := uint32(none)
	stop := func() {
		if proc != 0 {
			windows.TerminateProcess(proc, 0)
			windows.WaitForSingleObject(proc, 3000)
			windows.CloseHandle(proc)
			proc = 0
		}
	}
	defer stop()
	st <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		select {
		case r := <-req:
			switch r.Cmd {
			case svc.Interrogate:
				st <- r.CurrentStatus
			case svc.Stop, svc.Shutdown:
				st <- svc.Status{State: svc.StopPending}
				return false, 0
			}
		case <-tick.C:
			active := windows.WTSGetActiveConsoleSessionId()
			if proc != 0 {
				if ev, _ := windows.WaitForSingleObject(proc, 0); ev == windows.WAIT_OBJECT_0 {
					log.Print("agent stopped, restarting it")
					stop()
				} else if active != session {
					stop()
				}
			}
			if proc == 0 && active != none {
				h, err := startAgent(active, job)
				if err != nil {
					log.Print("start agent: ", err)
					continue
				}
				proc, session = h, active
			}
		}
	}
}

func killOnCloseJob() (windows.Handle, error) {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return 0, err
	}
	info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	info.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	_, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)))
	return job, err
}

// startAgent launches this same program as SYSTEM inside the given session, so
// it can also show and control the sign-in screen after a remote power-on.
func startAgent(session uint32, job windows.Handle) (windows.Handle, error) {
	var self, tok windows.Token
	if err := windows.OpenProcessToken(windows.CurrentProcess(), windows.TOKEN_ALL_ACCESS, &self); err != nil {
		return 0, err
	}
	defer self.Close()
	if err := windows.DuplicateTokenEx(self, windows.TOKEN_ALL_ACCESS, nil, windows.SecurityIdentification, windows.TokenPrimary, &tok); err != nil {
		return 0, err
	}
	defer tok.Close()
	if err := windows.SetTokenInformation(tok, windows.TokenSessionId, (*byte)(unsafe.Pointer(&session)), 4); err != nil {
		return 0, fmt.Errorf("set session: %w", err)
	}
	exe, err := os.Executable()
	if err != nil {
		return 0, err
	}
	cmd, err := windows.UTF16PtrFromString(windows.ComposeCommandLine([]string{exe, "agent"}))
	if err != nil {
		return 0, err
	}
	si := windows.StartupInfo{Desktop: windows.StringToUTF16Ptr(`winsta0\default`)}
	si.Cb = uint32(unsafe.Sizeof(si))
	var pi windows.ProcessInformation
	if err := windows.CreateProcessAsUser(tok, nil, cmd, nil, nil, false, windows.CREATE_NO_WINDOW, nil, nil, &si, &pi); err != nil {
		return 0, fmt.Errorf("create process: %w", err)
	}
	windows.CloseHandle(pi.Thread)
	if job != 0 {
		if err := windows.AssignProcessToJobObject(job, pi.Process); err != nil {
			log.Print("assign job: ", err)
		}
	}
	return pi.Process, nil
}

func elevated() bool { return windows.GetCurrentProcessToken().IsElevated() }

// elevate restarts this command through the Windows permission prompt.
func elevate(arg string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	return windows.ShellExecute(0, windows.StringToUTF16Ptr("runas"), windows.StringToUTF16Ptr(exe),
		windows.StringToUTF16Ptr(arg), nil, windows.SW_SHOWNORMAL)
}

func installPath() string {
	return filepath.Join(os.Getenv("ProgramFiles"), appName, "halo-host.exe")
}

func install() error {
	if !elevated() {
		return elevate("install")
	}
	if err := removeService(); err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	target := installPath()
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return err
	}
	if err := copyFile(exe, target); err != nil {
		return err
	}

	// The settings folder holds the pairing secret: SYSTEM and administrators
	// can change it, the person installing can read it, nobody else can.
	dir := dataDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	u, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return err
	}
	if out, err := hidden("icacls.exe", dir, "/inheritance:r", "/grant:r",
		"*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F",
		"*"+u.User.Sid.String()+":(OI)(CI)RX").CombinedOutput(); err != nil {
		return fmt.Errorf("protect settings: %w: %s", err, out)
	}
	cfg, err := loadConfig(dir)
	if err != nil {
		return err
	}

	// Only this network and Tailscale addresses may connect.
	hidden("netsh.exe", "advfirewall", "firewall", "delete", "rule", "name=Halo").Run()
	for _, proto := range []string{"TCP", "UDP"} {
		if out, err := hidden("netsh.exe", "advfirewall", "firewall", "add", "rule", "name=Halo", "dir=in",
			"action=allow", "program="+target, "protocol="+proto, fmt.Sprintf("localport=%d", cfg.Port),
			"remoteip=localsubnet,100.64.0.0/10").CombinedOutput(); err != nil {
			return fmt.Errorf("firewall: %w: %s", err, out)
		}
	}

	m, err := mgr.Connect()
	if err != nil {
		return err
	}
	defer m.Disconnect()
	s, err := m.CreateService(serviceName, target, mgr.Config{
		DisplayName: "Halo remote control",
		Description: "Lets your paired phone see and control this PC.",
		StartType:   mgr.StartAutomatic,
	}, "service")
	if err != nil {
		return err
	}
	defer s.Close()
	s.SetRecoveryActions([]mgr.RecoveryAction{{Type: mgr.ServiceRestart, Delay: 2 * time.Second}}, 86400)
	return s.Start()
}

func uninstall() error {
	if !elevated() {
		return elevate("uninstall")
	}
	if err := removeService(); err != nil {
		return err
	}
	hidden("netsh.exe", "advfirewall", "firewall", "delete", "rule", "name=Halo").Run()
	fmt.Println("Removed. Pairing settings are still in", dataDir())
	return nil
}

func removeService() error {
	m, err := mgr.Connect()
	if err != nil {
		return err
	}
	defer m.Disconnect()
	s, err := m.OpenService(serviceName)
	if err != nil {
		return nil // not installed
	}
	s.Control(svc.Stop)
	for i := 0; i < 50; i++ {
		if q, err := s.Query(); err != nil || q.State == svc.Stopped {
			break
		}
		time.Sleep(200 * time.Millisecond)
	}
	err = s.Delete()
	s.Close()
	if err != nil {
		return err
	}
	for i := 0; i < 50; i++ {
		s, err := m.OpenService(serviceName)
		if err != nil {
			return nil
		}
		s.Close()
		time.Sleep(200 * time.Millisecond)
	}
	return errors.New("Windows is still removing the old version. Restart the PC and try again.")
}

func copyFile(from, to string) error {
	if from == to {
		return nil
	}
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(to)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}
