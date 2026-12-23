package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// userCommand prepares this program to run as the person signed in at the PC,
// with just the rights that person has.
func userCommand(args ...string) (*exec.Cmd, func(), error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, nil, err
	}
	c := exec.Command(exe, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	me, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return nil, nil, err
	}
	if !me.User.Sid.IsWellKnown(windows.WinLocalSystemSid) {
		return c, func() {}, nil // "halo-host run" already is that person
	}
	var session uint32
	if err := windows.ProcessIdToSessionId(windows.GetCurrentProcessId(), &session); err != nil {
		return nil, nil, err
	}
	var tok windows.Token
	if err := windows.WTSQueryUserToken(session, &tok); err != nil {
		return nil, nil, fmt.Errorf("nobody is signed in: %w", err)
	}
	if c.Env, err = tok.Environ(false); err != nil {
		tok.Close()
		return nil, nil, err
	}
	c.Dir = filepath.Dir(exe)
	c.SysProcAttr.Token = syscall.Token(tok)
	return c, func() { tok.Close() }, nil
}

const errOtherDrive = windows.ERROR_NOT_SAME_DEVICE

func places() []fileItem {
	out := []fileItem{}
	for _, k := range []struct {
		name string
		id   *windows.KNOWNFOLDERID
	}{
		{"Desktop", windows.FOLDERID_Desktop}, {"Documents", windows.FOLDERID_Documents}, {"Downloads", windows.FOLDERID_Downloads},
		{"Pictures", windows.FOLDERID_Pictures}, {"Videos", windows.FOLDERID_Videos}, {"Music", windows.FOLDERID_Music},
	} {
		if p, err := windows.KnownFolderPath(k.id, 0); err == nil {
			if _, err := os.Stat(p); err == nil {
				out = append(out, fileItem{Name: k.name, Path: p, Dir: true})
			}
		}
	}
	mask, _ := windows.GetLogicalDrives()
	for i := range 26 {
		if mask&(1<<i) == 0 {
			continue
		}
		root := string(rune('A'+i)) + `:\`
		p := windows.StringToUTF16Ptr(root)
		kind := windows.GetDriveType(p)
		if kind != windows.DRIVE_FIXED && kind != windows.DRIVE_REMOVABLE && kind != windows.DRIVE_REMOTE {
			continue
		}
		name := make([]uint16, windows.MAX_PATH+1)
		if windows.GetVolumeInformation(p, &name[0], uint32(len(name)), nil, nil, nil, nil, 0) != nil {
			continue // an empty card reader
		}
		label := windows.UTF16ToString(name)
		if label == "" {
			label = "Drive"
		}
		out = append(out, fileItem{Name: label + " (" + root[:2] + ")", Path: root, Dir: true})
	}
	return out
}

func isHidden(path, _ string) bool {
	a, err := windows.GetFileAttributes(windows.StringToUTF16Ptr(path))
	return err != nil || a&(windows.FILE_ATTRIBUTE_HIDDEN|windows.FILE_ATTRIBUTE_SYSTEM) != 0
}

// hasBin is true on built-in drives. USB sticks and network drives have no
// recycle bin.
func hasBin(path string) bool {
	v := filepath.VolumeName(path)
	return len(v) == 2 && windows.GetDriveType(windows.StringToUTF16Ptr(v+`\`)) == windows.DRIVE_FIXED
}

var shFileOperation = windows.NewLazySystemDLL("shell32.dll").NewProc("SHFileOperationW")

func recycle(path string) error {
	const (
		foDelete          = 3
		fofSilent         = 0x4
		fofNoConfirmation = 0x10
		fofAllowUndo      = 0x40
		fofNoErrorUI      = 0x400
	)
	from, err := windows.UTF16FromString(path)
	if err != nil {
		return err
	}
	from = append(from, 0) // the list of paths ends with an empty one
	op := struct {
		hwnd    uintptr
		what    uint32
		from    *uint16
		to      *uint16
		flags   uint16
		aborted int32
		names   uintptr
		title   *uint16
	}{what: foDelete, from: &from[0], flags: fofSilent | fofNoConfirmation | fofAllowUndo | fofNoErrorUI}
	r, _, _ := shFileOperation.Call(uintptr(unsafe.Pointer(&op)))
	if r != 0 || op.aborted != 0 {
		return fmt.Errorf("Windows couldn't delete it. It may be open in a program. (%#x)", r)
	}
	return nil
}
