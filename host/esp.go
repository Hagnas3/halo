package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"go.bug.st/serial"
	"go.bug.st/serial/enumerator"
)

type espRequest struct {
	Port   string `json:"port"`
	SSID   string `json:"ssid"`
	Pass   string `json:"pass"`
	Method string `json:"method"`
	Pin    int    `json:"pin"`
	Broker string `json:"broker"`
}

func (s *Server) espPorts(w http.ResponseWriter, r *http.Request) {
	list, err := enumerator.GetDetailedPortsList()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	out := []map[string]string{}
	for _, p := range list {
		if p.IsUSB {
			out = append(out, map[string]string{"port": p.Name, "name": p.Product})
		}
	}
	reply(w, out)
}

func (s *Server) espSetup(w http.ResponseWriter, r *http.Request) {
	var q espRequest
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&q) != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if q.Port == "" || q.SSID == "" || (q.Method != "wol" && q.Method != "button") {
		http.Error(w, "Pick a port, a Wi-Fi network and a power-on method.", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.cfg.Esp
	if next.Stale {
		next.ID, next.Key, next.Stale = randomHex(8), randomHex(32), false
	}
	next.Method = q.Method
	if q.Broker != "" {
		next.Broker = q.Broker
	}
	_, macs := network()
	line, _ := json.Marshal(map[string]any{
		"halo": 1, "ssid": q.SSID, "pass": q.Pass, "id": next.ID, "key": next.Key,
		"broker": next.Broker, "method": q.Method, "pin": q.Pin, "macs": strings.Join(macs, ","),
		"pc": s.cfg.ID, "pcport": s.cfg.Port, // lets it check whether this PC is already on
	})
	if err := provision(q.Port, line); err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	next.Ready = true
	s.cfg.Esp = next
	if err := s.cfg.save(); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	reply(w, map[string]any{"ok": true})
}

// provision sends one JSON line over USB and waits for the ESP32 to report
// that it saved the settings and joined Wi-Fi.
func provision(port string, line []byte) error {
	p, err := serial.Open(port, &serial.Mode{BaudRate: 115200})
	if err != nil {
		return errors.New("Couldn't open " + port + ". Close any serial monitor and try again.")
	}
	defer p.Close()
	p.SetReadTimeout(500 * time.Millisecond)
	time.Sleep(1500 * time.Millisecond) // opening the port resets most boards
	p.ResetInputBuffer()
	if _, err := p.Write(append(line, '\n')); err != nil {
		return err
	}
	deadline := time.Now().Add(40 * time.Second)
	return awaitReply(bufio.NewReader(readerUntil{p, deadline}))
}

type readerUntil struct {
	p        serial.Port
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

func awaitReply(r *bufio.Reader) error {
	for {
		l, err := r.ReadString('\n')
		if err != nil {
			return errors.New("The ESP32 didn't answer. Check that the Halo firmware is on it.")
		}
		l = strings.TrimSpace(l)
		if l == "HALO OK" {
			return nil
		}
		if m, ok := strings.CutPrefix(l, "HALO ERR "); ok {
			return errors.New("The ESP32 said: " + m)
		}
	}
}
