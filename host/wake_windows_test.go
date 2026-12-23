package main

import "testing"

func TestReadMachine(t *testing.T) {
	m := readMachine()
	t.Logf("%+v", m)
	if m.BoardMaker+m.SystemMaker == "" || len(netDrivers()) == 0 {
		t.Fatalf("nothing read from Windows: %+v", m)
	}
	if len(m.checks()) < 3 {
		t.Fatal(m.checks())
	}
}
