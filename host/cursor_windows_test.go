package main

import (
	"bytes"
	"image/png"
	"testing"
)

func TestSystemPointersCanBeRead(t *testing.T) {
	load := user32.NewProc("LoadCursorW")
	for name, id := range map[string]uintptr{"arrow": 32512, "text": 32513, "hand": 32649, "unreadable": 0} {
		h := uintptr(0xdead)
		if id != 0 {
			h, _, _ = load.Call(0, id)
		}
		sh, err := winScreen{}.CursorShape(h, winScreen{}.Monitors()[0])
		if err != nil {
			t.Fatal(name, err)
		}
		img, err := png.Decode(bytes.NewReader(sh.PNG))
		if err != nil {
			t.Fatal(name, err)
		}
		solid, clear := 0, 0
		for y := 0; y < img.Bounds().Dy(); y++ {
			for x := 0; x < img.Bounds().Dx(); x++ {
				if _, _, _, a := img.At(x, y).RGBA(); a == 0 {
					clear++
				} else {
					solid++
				}
			}
		}
		t.Log(name, sh.W, sh.H, sh.HX, sh.HY, "solid", solid, "clear", clear)
		if solid < 10 || clear < solid {
			t.Error(name, "doesn't look like a pointer")
		}
	}
}
