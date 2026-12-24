package main

import (
	"errors"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const uninstallKey = `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Gravelight`

// home is %LOCALAPPDATA%\Programs\Gravelight, where Windows keeps programs of one user.
func home() (place, error) {
	if dir := os.Getenv("GRAVELIGHT_HOME"); dir != "" {
		return place{dir}, nil
	}
	base, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	return place{filepath.Join(base, "Programs", "Gravelight")}, err
}

func shortcut() (string, error) {
	if dir := os.Getenv("GRAVELIGHT_HOME"); dir != "" {
		return filepath.Join(dir, title+".lnk"), nil
	}
	dir, err := windows.KnownFolderPath(windows.FOLDERID_Programs, 0)
	return filepath.Join(dir, title+".lnk"), err
}

// running says whether a game is open, whichever copy of the program it is.
func running() bool {
	name, _ := windows.UTF16PtrFromString(title)
	h, err := windows.OpenMutex(windows.SYNCHRONIZE, false, name)
	if err == nil {
		windows.CloseHandle(h)
	}
	return err == nil
}

// handover is asked before the game opens. Started by Halo (install), it puts the
// game in its own place and starts it there. Started from its own place, it lets a
// newer copy that came with Halo go first. It says whether another copy took over.
func handover(install bool) (bool, error) {
	if running() {
		return false, nil // its window comes to the front instead
	}
	self, err := os.Executable()
	if err != nil {
		return false, err
	}
	p, err := home()
	if err != nil {
		return false, err
	}
	if install && !strings.EqualFold(self, p.exe()) {
		fresh, err := p.put(self, version)
		if err != nil {
			return false, err
		}
		if fresh {
			if err := register(p); err != nil {
				log.Print(err) // it can be played without
			}
		}
		return true, start(p.exe(), "-here")
	}
	if !install && strings.EqualFold(self, p.exe()) && p.changed() {
		return true, start(p.read().Path, "-install")
	}
	return false, nil
}

func start(exe string, args ...string) error {
	allowFront.Call(^uintptr(0)) // or its window could open behind Halo's
	c := exec.Command(exe, args...)
	c.Dir = os.TempDir()
	return c.Start()
}

// register adds the game to the Start menu and to the list of installed apps.
func register(p place) error {
	link, err := shortcut()
	if err == nil {
		err = writeLink(link, p.exe(), "Light the five beacons")
	}
	if os.Getenv("GRAVELIGHT_HOME") != "" {
		return err
	}
	k, _, e := registry.CreateKey(registry.CURRENT_USER, uninstallKey, registry.SET_VALUE)
	if e != nil {
		return errors.Join(err, e)
	}
	defer k.Close()
	for name, v := range map[string]string{
		"DisplayName":     title,
		"DisplayVersion":  version,
		"DisplayIcon":     p.exe(),
		"InstallLocation": p.dir,
		"Publisher":       "Halo",
		"UninstallString": `"` + p.exe() + `" -uninstall`,
	} {
		err = errors.Join(err, k.SetStringValue(name, v))
	}
	size, _ := stamp(p.exe())
	return errors.Join(err, k.SetDWordValue("EstimatedSize", uint32(size/1024)), k.SetDWordValue("NoModify", 1), k.SetDWordValue("NoRepair", 1))
}

// uninstall removes the program. The characters stay.
func uninstall() error {
	if running() {
		return errors.New("Close Gravelight first, then remove it.")
	}
	quiet := os.Getenv("GRAVELIGHT_HOME") != ""
	if !quiet {
		t, _ := windows.UTF16PtrFromString("Remove Gravelight from this PC?\n\nYour characters are kept. If you use Halo, opening the game there installs it again.")
		c, _ := windows.UTF16PtrFromString(title)
		if yes, _ := windows.MessageBox(0, t, c, windows.MB_YESNO|windows.MB_ICONQUESTION); yes != 6 {
			return nil
		}
	}
	// A running program can't delete itself, so a copy among the temporary files does the rest.
	self, err := os.Executable()
	if err != nil {
		return err
	}
	tmp, err := os.MkdirTemp("", "gravelight")
	if err != nil {
		return err
	}
	helper := filepath.Join(tmp, program)
	if err := replace(self, helper); err != nil {
		return err
	}
	return start(helper, "-clean")
}

// clean is the second half of uninstall. It runs from outside the game's folder.
func clean() error {
	p, err := home()
	if err != nil {
		return err
	}
	if link, err := shortcut(); err == nil {
		os.Remove(link)
	}
	for i := 0; ; i++ {
		for _, f := range []string{p.exe(), p.exe() + ".old", p.exe() + ".new", p.note()} {
			os.Remove(f)
		}
		err := os.Remove(p.dir)
		if err == nil || os.IsNotExist(err) {
			break
		}
		if i == 40 {
			return err
		}
		time.Sleep(250 * time.Millisecond) // the first half is still closing
	}
	if os.Getenv("GRAVELIGHT_HOME") == "" {
		registry.DeleteKey(registry.CURRENT_USER, uninstallKey)
	}
	return nil
}

// comObject is anything with a table of methods, as Windows hands it out.
type comObject struct{ methods *[32]uintptr }

func (o *comObject) call(method int, args ...uintptr) error {
	r, _, _ := syscall.SyscallN(o.methods[method], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	if int32(r) < 0 {
		return syscall.Errno(r)
	}
	return nil
}

// writeLink makes a shortcut, using the shell's own object for it.
func writeLink(link, target, about string) error {
	const (
		queryInterface = 0
		release        = 2
		setDescription = 7
		setPath        = 20
		save           = 6 // of IPersistFile
	)
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED); err == nil {
		defer windows.CoUninitialize()
	}
	shellLink := windows.GUID{Data1: 0x00021401, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iShellLink := windows.GUID{Data1: 0x000214F9, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iPersistFile := windows.GUID{Data1: 0x0000010B, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	var l, f *comObject
	create := windows.NewLazySystemDLL("ole32.dll").NewProc("CoCreateInstance")
	if r, _, _ := create.Call(uintptr(unsafe.Pointer(&shellLink)), 0, 1, uintptr(unsafe.Pointer(&iShellLink)), uintptr(unsafe.Pointer(&l))); int32(r) < 0 || l == nil {
		return syscall.Errno(r)
	}
	defer l.call(release)
	var keep []*uint16 // until Windows has read them
	defer func() { runtime.KeepAlive(keep) }()
	text := func(s string) uintptr {
		p, _ := windows.UTF16PtrFromString(s)
		keep = append(keep, p)
		return uintptr(unsafe.Pointer(p))
	}
	if err := errors.Join(
		l.call(setPath, text(target)),
		l.call(setDescription, text(about)),
		l.call(queryInterface, uintptr(unsafe.Pointer(&iPersistFile)), uintptr(unsafe.Pointer(&f))),
	); err != nil {
		return err
	}
	defer f.call(release)
	return f.call(save, text(link), 1)
}
