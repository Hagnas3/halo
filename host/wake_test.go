package main

import (
	"strings"
	"testing"
)

func TestFindMaker(t *testing.T) {
	for in, want := range map[string]string{
		"Gigabyte Technology Co., Ltd.": "Gigabyte", "ASUSTeK COMPUTER INC.": "ASUS", "Micro-Star International Co., Ltd.": "MSI", "MSI": "MSI",
		"ASRock": "ASRock", "Dell Inc.": "Dell", "HP": "HP", "Hewlett-Packard": "HP", "LENOVO": "Lenovo", "Phpboard Ltd": "", "": "", "Acer": "",
	} {
		if m := findMaker(in); m.name != want || len(m.steps) < 4 {
			t.Errorf("%q: %q", in, m.name)
		}
	}
}

func TestChecks(t *testing.T) {
	yes, no := true, false
	state := func(m machine) string {
		var s []string
		for _, c := range m.checks() {
			s = append(s, c.ID+"="+c.State)
			if (c.State == "todo") && c.ID != "cable" && len(c.Steps) == 0 {
				t.Error("nothing to do about", c.ID)
			}
		}
		return strings.Join(s, " ")
	}
	good := netCard{Name: "Realtek", Plugged: true, Wake: &yes, WakeOff: &yes}
	for want, m := range map[string]machine{
		"cable=ok bios=see fast=ok card=ok":     {Fast: &no, Cards: []netCard{{Name: "Loose", Wake: &no}, good}},
		"cable=ok bios=see fast=todo card=todo": {Fast: &yes, Cards: []netCard{{Name: "Realtek", Plugged: true, Wake: &yes, WakeOff: &no}}},
		"cable=todo bios=see fast=see":          {},
		"cable=todo bios=see fast=ok card=see":  {Fast: &no, Cards: []netCard{{Name: "Intel"}}},
		"cable=see bios=see fast=ok card=ok":    {Fast: &no, Cards: []netCard{{Name: "USB", External: true, Plugged: true, Wake: &yes}}},
	} {
		if got := state(m); got != want {
			t.Errorf("got %s, want %s", got, want)
		}
	}
	b := machine{BoardMaker: "Gigabyte Technology Co., Ltd.", Board: "B860 DS3H WIFI6E", SystemMaker: "Gigabyte Technology Co., Ltd."}.checks()[1]
	if !strings.Contains(b.Text, "Gigabyte B860 DS3H WIFI6E") || !strings.Contains(strings.Join(b.Steps, " "), "ErP") {
		t.Error(b)
	}
	d := machine{BoardMaker: "Dell Inc.", Board: "0X8DXD", SystemMaker: "Dell Inc.", System: "OptiPlex 7090"}.checks()[1]
	if !strings.Contains(d.Text, "Dell OptiPlex 7090") {
		t.Error(d)
	}
}
