package main

import (
	"encoding/json"
	"io"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

const program = "Gravelight.exe"

// place is where the game lives as a program of its own, apart from Halo.
type place struct{ dir string }

// source is the copy the game was installed from, so that it can tell when Halo
// has brought a newer one.
type source struct {
	Version string `json:"version"`
	Path    string `json:"path"`
	Size    int64  `json:"size"`
	Time    int64  `json:"time"`
}

func (p place) exe() string  { return filepath.Join(p.dir, program) }
func (p place) note() string { return filepath.Join(p.dir, "installed.json") }

func (p place) read() (s source) {
	if b, err := os.ReadFile(p.note()); err == nil {
		json.Unmarshal(b, &s)
	}
	return s
}

func stamp(path string) (size, time int64) {
	if st, err := os.Stat(path); err == nil {
		return st.Size(), st.ModTime().Unix()
	}
	return 0, 0
}

// changed says whether the copy it came from is another one now.
func (p place) changed() bool {
	s := p.read()
	size, time := stamp(s.Path)
	return size > 0 && (size != s.Size || time != s.Time)
}

// put copies the program from into place, unless a newer one is there already.
// It says whether it copied anything.
func (p place) put(from, version string) (bool, error) {
	old := p.read()
	size, time := stamp(from)
	_, err := os.Stat(p.exe())
	fresh := err != nil || older(old.Version, version) || old.Version == version && (old.Size != size || old.Time != time)
	now := source{Version: old.Version, Path: from, Size: size, Time: time}
	if fresh {
		now.Version = version
		if err := os.MkdirAll(p.dir, 0o700); err != nil {
			return false, err
		}
		if err := replace(from, p.exe()); err != nil {
			return false, err
		}
	}
	b, _ := json.Marshal(now)
	return fresh, os.WriteFile(p.note(), b, 0o600)
}

// replace never leaves half a program behind. One that is running can't be
// overwritten on Windows, but it can be moved aside.
func replace(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to+".new", os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o700)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if e := out.Close(); err == nil {
		err = e
	}
	if err != nil {
		os.Remove(to + ".new")
		return err
	}
	os.Remove(to + ".old")
	if err := os.Rename(to, to+".old"); err != nil && !os.IsNotExist(err) {
		return err
	}
	if err := os.Rename(to+".new", to); err != nil {
		os.Rename(to+".old", to)
		return err
	}
	if err := os.Remove(to + ".old"); err != nil && !os.IsNotExist(err) {
		log.Print(err) // still running; the next update removes it
	}
	return nil
}

// older compares versions such as 1.9.0 and 1.14.0.
func older(a, b string) bool {
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < max(len(x), len(y)); i++ {
		var n, m int
		if i < len(x) {
			n, _ = strconv.Atoi(x[i])
		}
		if i < len(y) {
			m, _ = strconv.Atoi(y[i])
		}
		if n != m {
			return n < m
		}
	}
	return false
}
