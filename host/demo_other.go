//go:build !windows

package main

import (
	"bytes"
	"errors"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// On other systems the helper serves a drawn test screen, for working on the
// app without a Windows PC.
type demoScreen struct {
	mu   sync.Mutex
	x, y int
	last string
}

const demoW, demoH = 1920, 1080

func newScreen() Screen { return &demoScreen{x: demoW / 2, y: demoH / 2} }

func (*demoScreen) Monitors() []Monitor { return []Monitor{{0, 0, demoW, demoH, true}} }
func (*demoScreen) Locked() bool        { return false }

func (d *demoScreen) Cursor() Cursor {
	d.mu.Lock()
	defer d.mu.Unlock()
	id := uintptr(1)
	if d.x > 480 && d.x < 1500 && d.y > 280 && d.y < 760 {
		id = 2 // a text pointer over the drawn text
	}
	return Cursor{X: d.x, Y: d.y, ID: id, OK: true}
}

func (*demoScreen) CursorShape(id uintptr, _ Monitor) (Shape, error) {
	black, white := make([]byte, 32*32*4), bytes.Repeat([]byte{255}, 32*32*4)
	set := func(x, y int, v byte) {
		i := (y*32 + x) * 4
		copy(black[i:], []byte{v, v, v})
		copy(white[i:], []byte{v, v, v})
	}
	if id == 2 {
		for y := 6; y < 26; y++ {
			set(16, y, 0)
		}
		return shape(black, white, 16, 16)
	}
	for y := 0; y < 18; y++ {
		for x := 0; x <= y*2/3; x++ {
			v := byte(255)
			if x == 0 || x == y*2/3 || y == 17 {
				v = 0
			}
			set(x, y, v)
		}
	}
	return shape(black, white, 0, 0)
}

func shape(black, white []byte, hx, hy int) (Shape, error) {
	p, err := shapePNG(black, white, 32, 32)
	return Shape{PNG: p, W: 32, H: 32, HX: hx, HY: hy}, err
}

func (d *demoScreen) Power(a string) error { log.Print("demo power: ", a); return nil }

func (d *demoScreen) Input(m Monitor, e Event) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	switch e.T {
	case "move":
		d.x, d.y = int(e.X*float64(m.W-1)), int(e.Y*float64(m.H-1))
	case "rel":
		d.x = max(0, min(m.W-1, d.x+int(e.X)))
		d.y = max(0, min(m.H-1, d.y+int(e.Y)))
	}
	if e.T != "move" && e.T != "rel" {
		log.Printf("demo input: %+v", e)
	}
	return nil
}

type demoGrabber struct{ pix []byte }

func (*demoScreen) NewGrabber() Grabber { return &demoGrabber{pix: make([]byte, demoW*demoH*4)} }
func (*demoGrabber) Close()             {}

func (g *demoGrabber) Grab(m Monitor) (Shot, error) {
	fill := func(x0, y0, x1, y1 int, r, gr, b byte) {
		for y := max(0, y0); y < min(demoH, y1); y++ {
			for i := (y*demoW + max(0, x0)) * 4; i < (y*demoW+min(demoW, x1))*4; i += 4 {
				g.pix[i], g.pix[i+1], g.pix[i+2], g.pix[i+3] = b, gr, r, 255
			}
		}
	}
	for y := 0; y < demoH; y++ {
		fill(0, y, demoW, y+1, byte(24+y/24), byte(34+y/20), byte(64+y/12))
	}
	fill(360, 180, 1500, 820, 246, 247, 250)
	fill(360, 180, 1500, 230, 226, 229, 236)
	for i := 0; i < 9; i++ {
		fill(420, 290+i*52, 420+300+(i*197)%640, 306+i*52, 170, 176, 190)
	}
	t := int(time.Now().UnixMilli()/500) % 20
	fill(420+t*48, 770, 460+t*48, 780, 70, 110, 240)
	fill(0, demoH-56, demoW, demoH, 20, 24, 36)
	return Shot{g.pix, demoW, demoH}, nil
}

func dataDir() string {
	if d := os.Getenv("HALO_DATA"); d != "" {
		return d
	}
	h, _ := os.UserHomeDir()
	return filepath.Join(h, ".halo-host")
}

var errWindowsOnly = errors.New("this command only works on Windows")

func runService() error { return errWindowsOnly }
func install() error    { return errWindowsOnly }
func uninstall() error  { return errWindowsOnly }
