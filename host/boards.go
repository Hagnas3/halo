package main

import (
	"bytes"
	"compress/gzip"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"go.bug.st/serial"
	"go.bug.st/serial/enumerator"
	"tinygo.org/x/espflasher/pkg/espflasher"
)

// firmwareVersion is kVersion in firmware/halo/halo.ino.
const firmwareVersion = 2

// Built by firmware/build.sh.
//
//go:embed boards/*.gz
var images embed.FS

// Replaced in tests.
var (
	listPorts = func() ([]*enumerator.PortDetails, error) { return enumerator.GetDetailedPortsList() }
	openPort  = serial.Open
)

const (
	espressif = "303A"
	espJTAG   = "1001" // the USB port built into newer chips, and their flashing mode
)

// Fits says how likely it is that Halo can use what is on a port.
const (
	fitsYes   = "yes"
	fitsMaybe = "maybe" // a chip that many boards use, so ask the board itself
	fitsNo    = "no"
)

type board struct {
	Port  string `json:"port"`
	Name  string `json:"name"`
	Fits  string `json:"fits"`
	image string // set when the USB numbers alone say which image to use
}

// USB numbers of boards that can't run Halo, and of the USB chips that sit on
// most ESP32 boards. An empty product stands for all of the maker's others.
var usbNames = map[string]board{
	"2341:0070": {Name: "Arduino Nano ESP32", Fits: fitsYes, image: "nano"},
	"2341:1002": {Name: "Arduino Uno R4 WiFi", Fits: fitsNo},
	"2341:":     {Name: "Arduino without an ESP32", Fits: fitsNo},
	"2A03:":     {Name: "Arduino without an ESP32", Fits: fitsNo},
	"2E8A:":     {Name: "Raspberry Pi Pico", Fits: fitsNo},
	"16C0:":     {Name: "Teensy", Fits: fitsNo},
	"0483:":     {Name: "STM32 board", Fits: fitsNo},
	"303A:1001": {Name: "ESP32 board", Fits: fitsYes},
	"303A:":     {Name: "ESP32 board", Fits: fitsYes},
	"10C4:":     {Name: "Board with a CP210x USB chip", Fits: fitsMaybe},
	"1A86:":     {Name: "Board with a CH340 USB chip", Fits: fitsMaybe},
	"0403:":     {Name: "Board with an FTDI USB chip", Fits: fitsMaybe},
	"067B:":     {Name: "Board with a Prolific USB chip", Fits: fitsMaybe},
	"239A:":     {Name: "Adafruit board", Fits: fitsMaybe},
	"2886:":     {Name: "Seeed board", Fits: fitsMaybe},
}

func recognise(p *enumerator.PortDetails) board {
	vid, pid := strings.ToUpper(p.VID), strings.ToUpper(p.PID)
	b, ok := usbNames[vid+":"+pid]
	if !ok {
		b, ok = usbNames[vid+":"]
	}
	if !ok {
		b = board{Name: "Unknown USB device", Fits: fitsMaybe}
	}
	b.Port = p.Name
	return b
}

func boards() ([]board, error) {
	list, err := listPorts()
	if err != nil {
		return nil, err
	}
	out := []board{}
	for _, p := range list {
		if p.IsUSB {
			out = append(out, recognise(p))
		}
	}
	rank := func(b board) int { return slices.Index([]string{fitsYes, fitsMaybe, fitsNo}, b.Fits) }
	slices.SortStableFunc(out, func(a, b board) int { return rank(a) - rank(b) })
	return out, nil
}

func findBoard(port string) (board, error) {
	list, err := boards()
	if err != nil {
		return board{}, err
	}
	for _, b := range list {
		if b.Port == port {
			return b, nil
		}
	}
	return board{}, errors.New("It was unplugged. Plug it back in and look again.")
}

func (s *Server) espPorts(w http.ResponseWriter, r *http.Request) {
	list, err := boards()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	reply(w, list)
}

// aboutBoard is what Halo's program on a board says about itself.
type aboutBoard struct {
	Version int    `json:"version"`
	ID      string `json:"id"`
	SSID    string `json:"ssid"`
	Wifi    bool   `json:"wifi"`
}

// askBoard asks Halo's program who it is. Version 1 stays silent, like any
// other program.
func askBoard(port string) (*aboutBoard, error) {
	p, err := openBoard(port)
	if err != nil {
		return nil, err
	}
	defer p.Close()
	// Boards that restart when the port opens need a moment, others answer at once.
	for range 4 {
		if _, err := p.Write([]byte("\n{\"halo\":2}\n")); err != nil {
			return nil, err
		}
		if l, err := readReply(p, time.Now().Add(time.Second), "HALO ME "); err == nil {
			a := &aboutBoard{}
			if json.Unmarshal([]byte(l), a) == nil {
				return a, nil
			}
		}
	}
	return nil, nil
}

// espLook finds out what is on a port: Halo's program, or which chip.
func (s *Server) espLook(w http.ResponseWriter, r *http.Request) {
	var q struct{ Port string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&q) != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if !s.usb.TryLock() {
		http.Error(w, "Halo is still busy with the microcontroller.", http.StatusConflict)
		return
	}
	defer s.usb.Unlock()
	b, err := findBoard(q.Port)
	if err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	if b.Fits == fitsNo {
		reply(w, map[string]any{"state": "unsupported", "name": b.Name})
		return
	}
	about, err := askBoard(b.Port)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	if about != nil {
		s.mu.Lock()
		mine := s.cfg.Esp.Ready && about.ID == s.cfg.Esp.ID
		s.mu.Unlock()
		state := "ready"
		if about.Version < firmwareVersion {
			state = "old"
		}
		reply(w, map[string]any{"state": state, "name": b.Name, "mine": mine, "ssid": about.SSID, "wifi": about.Wifi})
		return
	}
	if b.image != "" { // no need to restart it to learn the chip
		reply(w, map[string]any{"state": "empty", "name": b.Name})
		return
	}
	f, err := connectChip(b, true)
	if err != nil {
		log.Print("look: ", err)
		reply(w, map[string]any{"state": "silent", "name": b.Name})
		return
	}
	defer f.Close()
	_, ok := chipImages[f.ChipType()]
	name := f.ChipName() + " board"
	f.Reset()
	if !ok {
		reply(w, map[string]any{"state": "unsupported", "name": name})
		return
	}
	reply(w, map[string]any{"state": "empty", "name": name})
}

// The chips with Wi-Fi that Halo's program is built for.
var chipImages = map[espflasher.ChipType]string{
	espflasher.ChipESP32:   "esp32",
	espflasher.ChipESP32S2: "esp32s2",
	espflasher.ChipESP32S3: "esp32s3",
	espflasher.ChipESP32C3: "esp32c3",
	espflasher.ChipESP32C5: "esp32c5",
	espflasher.ChipESP32C6: "esp32c6",
}

type flashLog struct{}

func (flashLog) Logf(f string, a ...any) { log.Printf("board: "+f, a...) }

// connectChip puts a board into flashing mode and connects to it.
//
// The library speeds writing up with a small program of its own in the chip's
// memory. With plain set, it uses only what is built into the chip.
func connectChip(b board, plain bool) (*espflasher.Flasher, error) {
	o := espflasher.DefaultOptions()
	o.Logger = flashLog{}
	o.SerialOpener = openPort
	o.ConnectAttempts = 4
	o.SkipStub = plain
	o.ListUSBPorts = func() ([]espflasher.USBPort, error) {
		l, err := listPorts()
		var out []espflasher.USBPort
		for _, p := range l {
			if p.IsUSB {
				out = append(out, espflasher.USBPort{Name: p.Name, VID: p.VID, PID: p.PID})
			}
		}
		return out, err
	}
	port := b.Port
	if next, ok := usbFlashingMode(port); ok {
		port = next
		o.ResetMode = espflasher.ResetNoReset
	}
	return espflasher.New(port, o)
}

// usbFlashingMode restarts boards whose program runs the USB port itself, such
// as the Nano ESP32. In flashing mode they show up as another port.
func usbFlashingMode(port string) (string, bool) {
	list, err := listPorts()
	if err != nil {
		return "", false
	}
	before := map[string]bool{}
	own := false
	for _, p := range list {
		vid, pid := strings.ToUpper(p.VID), strings.ToUpper(p.PID)
		before[p.Name+vid+pid] = true
		if p.Name != port {
			continue
		}
		switch vid {
		case espressif:
			own = pid != espJTAG && !strings.HasPrefix(pid, "00") // 00.. is flashing mode already
		case "2341", "239A", "2886":
			own = true
		}
	}
	if !own {
		return "", false
	}
	p, err := openPort(port, &serial.Mode{BaudRate: 115200})
	if err != nil {
		return "", false
	}
	// The steps the USB program waits for. The port vanishes after the last.
	done := make(chan struct{})
	go func() {
		defer close(done)
		p.SetDTR(false)
		p.SetRTS(false)
		time.Sleep(50 * time.Millisecond)
		p.SetRTS(true)
		time.Sleep(50 * time.Millisecond)
		p.SetDTR(true)
		time.Sleep(50 * time.Millisecond)
		p.SetRTS(false)
		time.Sleep(50 * time.Millisecond)
		p.SetDTR(false)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
	}
	p.Close()
	for end := time.Now().Add(8 * time.Second); time.Now().Before(end); time.Sleep(200 * time.Millisecond) {
		list, _ := listPorts()
		for _, p := range list {
			vid, pid := strings.ToUpper(p.VID), strings.ToUpper(p.PID)
			if vid == espressif && !before[p.Name+vid+pid] {
				time.Sleep(500 * time.Millisecond) // Windows is still getting it ready
				return p.Name, true
			}
		}
	}
	return "", false
}

func readImage(name string) ([]byte, error) {
	raw, err := images.ReadFile("boards/" + name + ".gz")
	if err != nil {
		return nil, err
	}
	z, err := gzip.NewReader(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	return io.ReadAll(z)
}

// parts lists what to write for a board. The settings area is never touched,
// so a board that already had Halo keeps its Wi-Fi.
func parts(name string, bootAt uint32) ([]espflasher.ImagePart, error) {
	at := []struct {
		file   string
		offset uint32
	}{{name + "-boot", bootAt}, {"partitions", 0x8000}, {"start", 0xE000}, {name + "-app", 0x10000}}
	if name == "nano" { // keeps Arduino's bootloader and layout
		at = at[2:]
	}
	var out []espflasher.ImagePart
	for _, a := range at {
		data, err := readImage(a.file)
		if err != nil {
			return nil, err
		}
		out = append(out, espflasher.ImagePart{Data: data, Offset: a.offset})
	}
	return out, nil
}

// flashJob is the program being written. The app asks how far it is.
type flashJob struct {
	sync.Mutex
	State   string `json:"state"` // "", "working", "done" or "failed"
	Percent int    `json:"percent"`
	Error   string `json:"error"`
	Port    string `json:"port"`
}

const holdBoot = "The board didn't go into flashing mode. Hold its BOOT button, press and let go of RESET, let go of BOOT, then try again. Boards without a RESET button: hold BOOT while you plug in the cable."

var errHalfway = errors.New("Writing stopped halfway. Try another USB cable or port, then try again.")

// flashBoard writes Halo's program, the slow way if the fast one fails.
func flashBoard(b board, progress func(percent int)) error {
	err := writeBoard(b, false, progress)
	if errors.Is(err, errHalfway) {
		progress(0)
		err = writeBoard(b, true, progress)
	}
	return err
}

func writeBoard(b board, plain bool, progress func(percent int)) error {
	f, err := connectChip(b, plain)
	if err != nil {
		log.Print("flash: ", err)
		return errors.New(holdBoot)
	}
	defer f.Close()
	name := b.image
	if name == "" {
		name = chipImages[f.ChipType()]
	} else if f.ChipType() != espflasher.ChipESP32S3 {
		return errors.New("This isn't the board it looked like. Nothing was changed.")
	}
	if name == "" {
		f.Reset()
		return fmt.Errorf("Halo doesn't work on the %s. Nothing was changed.", f.ChipName())
	}
	bootAt, _ := f.BootloaderFlashOffset()
	list, err := parts(name, bootAt)
	if err != nil {
		return err
	}
	err = f.FlashImages(list, func(now, total int) { progress(now * 100 / max(total, 1)) })
	if err != nil {
		log.Print("flash: ", err)
		return errHalfway
	}
	f.Reset()
	return nil
}

func (s *Server) espInstall(w http.ResponseWriter, r *http.Request) {
	var q struct{ Port string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&q) != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if !s.usb.TryLock() {
		http.Error(w, "Halo is still busy with the microcontroller.", http.StatusConflict)
		return
	}
	b, err := findBoard(q.Port)
	if err == nil && b.Fits == fitsNo {
		err = errors.New("Halo doesn't work on this board.")
	}
	if err != nil {
		s.usb.Unlock()
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	set := func(f func(*flashJob)) {
		s.job.Lock()
		f(&s.job)
		s.job.Unlock()
	}
	set(func(j *flashJob) { j.State, j.Percent, j.Error, j.Port = "working", 0, "", b.Port })
	go func() {
		defer s.usb.Unlock()
		err := flashBoard(b, func(n int) { set(func(j *flashJob) { j.Percent = n }) })
		port := b.Port
		if err == nil {
			port, err = waitForHalo(b.Port)
		}
		set(func(j *flashJob) {
			j.State, j.Percent, j.Port = "done", 100, port
			if err != nil {
				j.State, j.Error = "failed", err.Error()
			}
		})
	}()
	reply(w, map[string]bool{"ok": true})
}

// waitForHalo waits until the new program answers. A board that runs its own
// USB port can come back under another name.
func waitForHalo(port string) (string, error) {
	for end := time.Now().Add(20 * time.Second); time.Now().Before(end); time.Sleep(500 * time.Millisecond) {
		list, _ := boards()
		try := []string{}
		for _, b := range list {
			if b.Port == port {
				try = append([]string{b.Port}, try...)
			} else if b.Fits == fitsYes {
				try = append(try, b.Port)
			}
		}
		for _, p := range try {
			if a, err := askBoard(p); err == nil && a != nil && a.Version == firmwareVersion {
				return p, nil
			}
		}
	}
	return port, errors.New("Halo's program is on it, but it hasn't started. Unplug the board, plug it back in and look again.")
}

func (s *Server) espInstalling(w http.ResponseWriter, r *http.Request) {
	s.job.Lock()
	defer s.job.Unlock()
	reply(w, map[string]any{"state": s.job.State, "percent": s.job.Percent, "error": s.job.Error, "port": s.job.Port})
}
