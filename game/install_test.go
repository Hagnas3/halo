package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestInstall(t *testing.T) {
	p := place{filepath.Join(t.TempDir(), "Gravelight")}
	halo := filepath.Join(t.TempDir(), "from Halo.exe")
	write := func(s string, at int64) {
		if err := os.WriteFile(halo, []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
		os.Chtimes(halo, time.Unix(at, 0), time.Unix(at, 0))
	}
	put := func(version string, want bool, text string) {
		t.Helper()
		got, err := p.put(halo, version)
		if err != nil || got != want {
			t.Fatal("copied:", got, err)
		}
		if b, _ := os.ReadFile(p.exe()); string(b) != text {
			t.Fatalf("installed %q, want %q", b, text)
		}
		if p.changed() {
			t.Fatal("it would install itself again and again")
		}
	}
	if p.changed() {
		t.Fatal("nothing is installed yet")
	}
	write("one", 1000)
	put("1.9.0", true, "one")
	put("1.9.0", false, "one")
	write("ten", 2000)
	if !p.changed() {
		t.Fatal("did not see the new copy")
	}
	put("1.10.0", true, "ten")
	write("old", 3000)
	put("1.9.0", false, "ten") // never back to an older one
	os.Remove(halo)
	if p.changed() {
		t.Fatal("must run without Halo")
	}
}

func TestVersion(t *testing.T) {
	b, err := os.ReadFile("../app/lib/version.dart")
	if err != nil {
		t.Skip("not next to Halo")
	}
	if !strings.Contains(string(b), "appVersion = '"+version+"'") {
		t.Fatal("game/version.go and app/lib/version.dart differ")
	}
}
