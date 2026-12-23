//go:build !windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
)

func userCommand(args ...string) (*exec.Cmd, func(), error) {
	exe, err := os.Executable()
	return exec.Command(exe, args...), func() {}, err
}

const errOtherDrive = syscall.EXDEV

func places() []fileItem {
	home, _ := os.UserHomeDir()
	if h := os.Getenv("HALO_FILES"); h != "" {
		home = h
	}
	out := []fileItem{}
	for _, n := range []string{"Desktop", "Documents", "Downloads", "Pictures"} {
		if p := filepath.Join(home, n); exists(p) {
			out = append(out, fileItem{Name: n, Path: p, Dir: true})
		}
	}
	return append(out, fileItem{Name: "Home", Path: home, Dir: true})
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

func isHidden(_, name string) bool { return strings.HasPrefix(name, ".") }
func hasBin(string) bool           { return false }
func recycle(path string) error    { return os.RemoveAll(path) }
