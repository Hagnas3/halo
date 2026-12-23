package main

import (
	"bytes"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"go.bug.st/serial"
	"go.bug.st/serial/enumerator"
)

// tcpPort is a serial port over TCP, for boards that aren't really there.
type tcpPort struct {
	net.Conn
	wait time.Duration
}

func (p *tcpPort) Read(b []byte) (int, error) {
	if p.wait > 0 {
		p.SetReadDeadline(time.Now().Add(p.wait))
	} else {
		p.SetReadDeadline(time.Time{})
	}
	n, err := p.Conn.Read(b)
	if e, ok := err.(net.Error); ok && e.Timeout() {
		err = nil
	}
	return n, err
}
func (p *tcpPort) SetReadTimeout(t time.Duration) error { p.wait = t; return nil }
func (p *tcpPort) SetMode(*serial.Mode) error           { return nil }
func (p *tcpPort) Drain() error                         { return nil }
func (p *tcpPort) ResetOutputBuffer() error             { return nil }
func (p *tcpPort) SetDTR(bool) error                    { return nil }
func (p *tcpPort) SetRTS(bool) error                    { return nil }
func (p *tcpPort) Break(time.Duration) error            { return nil }
func (p *tcpPort) GetModemStatusBits() (*serial.ModemStatusBits, error) {
	return &serial.ModemStatusBits{}, nil
}
func (p *tcpPort) ResetInputBuffer() error {
	b, was := make([]byte, 4096), p.wait
	p.wait = 5 * time.Millisecond
	for n, err := p.Read(b); n > 0 && err == nil; n, err = p.Read(b) {
	}
	p.wait = was
	return nil
}

// fakeUSB makes one board on a TCP address look like it is on USB.
func fakeUSB(t *testing.T, addr string) {
	wasList, wasOpen := listPorts, openPort
	t.Cleanup(func() { listPorts, openPort = wasList, wasOpen })
	listPorts = func() ([]*enumerator.PortDetails, error) {
		return []*enumerator.PortDetails{{Name: "COM9", IsUSB: true, VID: "10C4", PID: "EA60"}}, nil
	}
	openPort = func(string, *serial.Mode) (serial.Port, error) {
		c, err := net.DialTimeout("tcp", addr, 5*time.Second)
		if err != nil {
			return nil, err
		}
		return &tcpPort{Conn: c}, nil
	}
}

func TestRecognise(t *testing.T) {
	for in, want := range map[string]string{"2341:0070": "yes nano", "303a:1001": "yes ", "1a86:7523": "maybe ", "2E8A:0005": "no ", "2341:0043": "no ", "FFFF:0001": "maybe "} {
		vid, pid, _ := strings.Cut(in, ":")
		b := recognise(&enumerator.PortDetails{Name: "COM1", IsUSB: true, VID: vid, PID: pid})
		if b.Fits+" "+b.image != want || b.Name == "" || b.Port != "COM1" {
			t.Error(in, b)
		}
	}
}

func TestImages(t *testing.T) {
	names := []string{"nano"}
	for _, n := range chipImages {
		names = append(names, n)
	}
	src, _ := os.ReadFile("../firmware/halo/halo.ino")
	if !strings.Contains(string(src), "kVersion = "+string('0'+rune(firmwareVersion))+";") {
		t.Error("firmwareVersion differs from halo.ino")
	}
	for _, n := range names {
		list, err := parts(n, 0x1000)
		if err != nil {
			t.Fatal(n, err)
		}
		for _, p := range list {
			settings := p.Offset < 0xE000 && int(p.Offset)+len(p.Data) > 0x9000
			if settings || len(p.Data) == 0 {
				t.Errorf("%s: %d bytes at %#x reach into the settings", n, len(p.Data), p.Offset)
			}
			if n == "nano" && p.Offset < 0xE000 {
				t.Error("the Nano's bootloader would be replaced")
			}
		}
		if app := list[len(list)-1]; app.Offset != 0x10000 || app.Data[0] != 0xE9 || len(app.Data) > 0x1E0000 {
			t.Error(n, "bad program")
		}
	}
}

func TestAskBoard(t *testing.T) {
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	defer l.Close()
	go func() {
		c, _ := l.Accept()
		b := make([]byte, 100)
		c.Read(b)
		io.WriteString(c, "rst:0x1\r\nHALO ME {\"version\":2,\"id\":\"ab\",\"ssid\":\"Home\",\"wifi\":true}\r\n")
	}()
	fakeUSB(t, l.Addr().String())
	a, err := askBoard("COM9")
	if err != nil || a == nil || a.SSID != "Home" || a.Version != 2 || !a.Wifi {
		t.Fatal(a, err)
	}
}

// A saved password stays on this PC, and is sent again when it isn't retyped.
func TestSavedSetup(t *testing.T) {
	_, cfg, ts := start(t)
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	defer l.Close()
	got := make(chan string, 9)
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			b := make([]byte, 2048)
			n, _ := c.Read(b)
			got <- string(b[:n])
			io.WriteString(c, "HALO OK\r\n")
		}
	}()
	fakeUSB(t, l.Addr().String())
	call := func(method, path, body string) (int, string) {
		r, _ := http.NewRequest(method, ts.URL+path, strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+cfg.Token)
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		out, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(out)
	}
	if c, _ := call("POST", "/v1/esp/setup", `{"port":"COM9","ssid":"Home"}`); c != 400 {
		t.Fatal("no password was ever given", c)
	}
	for _, body := range []string{`{"port":"COM9","ssid":"Home","pass":"secret1"}`, `{"port":"COM9","ssid":"Home"}`} {
		if c, out := call("POST", "/v1/esp/setup", body); c != 200 {
			t.Fatal(c, out)
		}
		if line := <-got; !strings.Contains(line, `"pass":"secret1"`) || !strings.Contains(line, `"method":"wol"`) {
			t.Fatal(line)
		}
	}
	if c, _ := call("POST", "/v1/esp/setup", `{"port":"COM9","ssid":"Other"}`); c != 400 {
		t.Fatal("the password of another Wi-Fi was used", c)
	}
	for _, path := range []string{"/v1/esp/saved", "/v1/pairing", "/v1/status"} {
		if c, out := call("GET", path, ""); c != 200 || strings.Contains(out, "secret1") {
			t.Fatal(path, c, out)
		}
	}
	if _, out := call("GET", "/v1/esp/saved", ""); !strings.Contains(out, `"ssid":"Home"`) || !strings.Contains(out, `"hasPass":true`) {
		t.Fatal(out)
	}
	if strings.Contains(cfg.pairing(), "secret1") {
		t.Fatal("the pairing code holds the password")
	}
}

// TestEmulatedBoard uses Espressif's QEMU: it writes Halo's program to one
// emulated chip and starts it on another, because the emulator can't do both
// with either. HALO_QEMU is the folder that holds xtensa/qemu.
func TestEmulatedBoard(t *testing.T) {
	dir := os.Getenv("HALO_QEMU")
	if dir == "" {
		t.Skip("HALO_QEMU is not set")
	}
	start := func(t *testing.T, chip string, flash []byte, extra ...string) {
		file := filepath.Join(t.TempDir(), "flash.bin")
		if err := os.WriteFile(file, flash, 0o600); err != nil {
			t.Fatal(err)
		}
		l, _ := net.Listen("tcp", "127.0.0.1:0")
		addr := l.Addr().String()
		l.Close()
		c := exec.Command(filepath.Join(dir, "xtensa/qemu/bin/qemu-system-xtensa"), append([]string{"-nographic", "-monitor", "none",
			"-machine", chip, "-serial", "tcp:" + addr + ",server,nowait", "-drive", "file=" + file + ",if=mtd,format=raw"}, extra...)...)
		if err := c.Start(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { c.Process.Kill(); c.Wait() })
		fakeUSB(t, addr)
		time.Sleep(time.Second)
	}
	blank := bytes.Repeat([]byte{0xFF}, 4<<20)

	t.Run("write", func(t *testing.T) {
		start(t, "esp32s3", blank, "-global", "driver=esp32s3.gpio,property=strap_mode,value=0x07")
		last := -1
		if err := flashBoard(board{Port: "COM9", Fits: fitsMaybe}, func(n int) { last = n }); err != nil || last != 100 {
			t.Fatal(err, last)
		}
	})
	t.Run("start", func(t *testing.T) {
		flash := bytes.Clone(blank)
		list, err := parts("esp32", 0x1000)
		if err != nil {
			t.Fatal(err)
		}
		for _, p := range list {
			copy(flash[p.Offset:], p.Data)
		}
		start(t, "esp32", flash)
		time.Sleep(4 * time.Second) // it is slower than a real board
		a, err := askBoard("COM9")
		if err != nil || a == nil || a.Version != firmwareVersion || a.SSID != "" {
			t.Fatalf("the program didn't start: %v %v", a, err)
		}
	})
}
