package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"go.bug.st/serial"
)

type espRequest struct {
	Port   string  `json:"port"`
	SSID   string  `json:"ssid"`
	Pass   *string `json:"pass"` // nil keeps the saved one
	Broker string  `json:"broker"`
}

// espSaved is what the settings page shows. The password never leaves here.
func (s *Server) espSaved(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	e := s.cfg.Esp
	reply(w, map[string]any{"ready": e.Ready, "stale": e.Stale, "ssid": e.SSID, "hasPass": e.SSID != "" && e.Pass != ""})
}

func (s *Server) espSetup(w http.ResponseWriter, r *http.Request) {
	var q espRequest
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&q) != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if q.Port == "" || q.SSID == "" {
		http.Error(w, "Choose the microcontroller and enter the Wi-Fi name.", http.StatusBadRequest)
		return
	}
	if !s.usb.TryLock() {
		http.Error(w, "Halo is still busy with the microcontroller.", http.StatusConflict)
		return
	}
	defer s.usb.Unlock()
	s.mu.Lock()
	next, id, port, token := s.cfg.Esp, s.cfg.ID, s.cfg.Port, s.cfg.Token
	s.mu.Unlock()
	if q.Pass != nil {
		next.Pass = *q.Pass
	} else if q.SSID != next.SSID {
		http.Error(w, "Enter the password of this Wi-Fi.", http.StatusBadRequest)
		return
	}
	if next.Stale {
		next.ID, next.Key, next.Stale = randomHex(8), randomHex(32), false
	}
	next.Method, next.SSID = "wol", q.SSID
	if q.Broker != "" {
		next.Broker = q.Broker
	}
	_, macs := network()
	line, _ := json.Marshal(map[string]any{
		"halo": 1, "ssid": next.SSID, "pass": next.Pass, "id": next.ID, "key": next.Key,
		"broker": next.Broker, "macs": strings.Join(macs, ","),
		"pc": id, "pcport": port, // lets it check whether this PC is already on
		"method": "wol", "pin": -1, // version 1 of the program expects these
	})
	if err := provision(q.Port, line); err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	next.Ready = true
	s.mu.Lock()
	defer s.mu.Unlock()
	// A phone removed in the meantime still has the key that was just sent.
	next.Stale = s.cfg.Token != token
	s.cfg.Esp = next
	if err := s.cfg.save(); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	reply(w, map[string]any{"ok": true})
}

func openBoard(port string) (serial.Port, error) {
	p, err := openPort(port, &serial.Mode{BaudRate: 115200})
	if err != nil {
		return nil, errors.New("Halo can't open " + port + ". Close other programs that use the microcontroller, such as Arduino, and try again.")
	}
	p.SetReadTimeout(100 * time.Millisecond)
	return p, nil
}

// provision sends one JSON line over USB and waits for the board to report
// that it saved the settings and joined Wi-Fi.
func provision(port string, line []byte) error {
	p, err := openBoard(port)
	if err != nil {
		return err
	}
	defer p.Close()
	time.Sleep(1500 * time.Millisecond) // opening the port restarts many boards
	p.ResetInputBuffer()
	if _, err := p.Write(append(line, '\n')); err != nil {
		return err
	}
	return awaitReply(bufio.NewReader(readerUntil{p, time.Now().Add(40 * time.Second)}))
}

type readerUntil struct {
	p        io.Reader
	deadline time.Time
}

func (r readerUntil) Read(b []byte) (int, error) {
	for time.Now().Before(r.deadline) {
		if n, err := r.p.Read(b); n > 0 || err != nil {
			return n, err
		}
	}
	return 0, errors.New("timeout")
}

// readReply returns the rest of the first line that starts with a prefix.
func readReply(p io.Reader, deadline time.Time, prefix string) (string, error) {
	r := bufio.NewReader(readerUntil{p, deadline})
	for {
		l, err := r.ReadString('\n')
		if err != nil {
			return "", err
		}
		if _, rest, ok := strings.Cut(strings.TrimSpace(l), prefix); ok {
			return rest, nil
		}
	}
}

func awaitReply(r *bufio.Reader) error {
	for {
		l, err := r.ReadString('\n')
		if err != nil {
			return errors.New("The microcontroller didn't answer. Check in step 2 that Halo's program is on it.")
		}
		l = strings.TrimSpace(l)
		if l == "HALO OK" {
			return nil
		}
		if m, ok := strings.CutPrefix(l, "HALO ERR "); ok {
			return errors.New("The microcontroller couldn't join the Wi-Fi: " + m + ".")
		}
	}
}
