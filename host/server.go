package main

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

// Grabber captures the screen for one viewer. The returned pixels are only
// valid until the next Grab.
type Grabber interface {
	Grab(m Monitor) (Shot, error)
	Close()
}

// Screen is the part that differs per operating system. Grabbers and Input
// must run on goroutines locked to an OS thread.
type Screen interface {
	Monitors() []Monitor
	NewGrabber() Grabber
	Cursor() Cursor
	CursorShape(id uintptr, m Monitor) (Shape, error)
	Input(m Monitor, e Event) error
	Power(action string) error
	Locked() bool
}

// Cursor is where the pointer is and what it looks like. ID changes with the
// shape, and is 0 while a program hides the pointer.
type Cursor struct {
	X, Y int
	ID   uintptr
	OK   bool
}

// Shape is a pointer image. W and H are its size on the PC's screen in
// pixels, which can be larger than the image on scaled displays.
type Shape struct {
	PNG          []byte
	W, H, HX, HY int
}

// Event is one message from the app.
type Event struct {
	T    string   `json:"t"`
	X    float64  `json:"x"`
	Y    float64  `json:"y"`
	B    string   `json:"b"`
	D    bool     `json:"d"`
	S    string   `json:"s"`
	K    []string `json:"k"`
	Seq  uint32   `json:"seq"`
	MaxW int      `json:"maxw"`
	Mon  int      `json:"mon"`
}

type Server struct {
	mu      sync.Mutex // guards cfg
	cfg     *Config
	screen  Screen
	viewers atomic.Int32
	started time.Time
	phone   phoneRelay
	files   fileRelay
	usb     sync.Mutex // held while something talks to the microcontroller
	job     flashJob

	// Guarded by mu.
	phonesSaved time.Time
	open        map[int]openRequest
	nextOpen    int
}

func newServer(cfg *Config, s Screen) *Server {
	return &Server{cfg: cfg, screen: s, started: time.Now()}
}

func (s *Server) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/status", s.status)
	mux.HandleFunc("POST /v1/power", s.power)
	mux.HandleFunc("GET /v1/ws", s.ws)
	mux.HandleFunc("POST /v1/enroll", s.enroll)
	mux.HandleFunc("POST /v1/leave", s.leave)
	mux.HandleFunc("GET /v1/phone", func(w http.ResponseWriter, r *http.Request) {
		s.phone.servePhone(w, r, s.phoneName(r))
	})

	// For the desktop app on this PC.
	mux.HandleFunc("GET /v1/pairing", here(func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		reply(w, map[string]string{"code": s.cfg.pairing()})
	}))
	mux.HandleFunc("GET /v1/phone/view", here(s.phone.serveViewer))
	mux.HandleFunc("GET /v1/phones", here(s.phones))
	mux.HandleFunc("POST /v1/phones/{id}", here(s.renamePhone))
	mux.HandleFunc("DELETE /v1/phones/{id}", here(s.removePhone))
	mux.HandleFunc("GET /v1/esp/ports", here(s.espPorts))
	mux.HandleFunc("GET /v1/esp/saved", here(s.espSaved))
	mux.HandleFunc("POST /v1/esp/look", here(s.espLook))
	mux.HandleFunc("GET /v1/esp/install", here(s.espInstalling))
	mux.HandleFunc("POST /v1/esp/install", here(s.espInstall))
	mux.HandleFunc("POST /v1/esp/setup", here(s.espSetup))
	mux.HandleFunc("GET /v1/wake", here(s.wakeCheck))
	s.fileRoutes(mux)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r, done, ok := s.admit(r)
		if !ok {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		defer done()
		s.meet(r)
		mux.ServeHTTP(w, r)
	})
}

// phoneName is what to call the phone that shares its screen.
func (s *Server) phoneName(r *http.Request) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if i := s.find(caller(r)); i >= 0 {
		return s.cfg.Phones[i].shown()
	}
	return r.URL.Query().Get("name")
}

func (s *Server) listen(ctx context.Context) error {
	cert, err := s.cfg.tls()
	if err != nil {
		return err
	}
	srv := &http.Server{
		Addr:              fmt.Sprintf(":%d", s.cfg.Port),
		Handler:           s.handler(),
		ReadHeaderTimeout: 10 * time.Second,
		TLSConfig: &tls.Config{
			Certificates: []tls.Certificate{cert},
			MinVersion:   tls.VersionTLS12,
			NextProtos:   []string{"http/1.1"}, // websockets need HTTP/1.1
		},
	}
	go s.discovery(ctx)
	go func() {
		<-ctx.Done()
		srv.Close()
	}()
	err = srv.ListenAndServeTLS("", "")
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

// discovery answers "where are you now?" broadcasts, so a changed IP address
// does not require pairing again. The reply holds nothing secret, and the app
// still checks the pinned certificate afterwards.
func (s *Server) discovery(ctx context.Context) {
	pc, err := net.ListenPacket("udp4", fmt.Sprintf(":%d", s.cfg.Port))
	if err != nil {
		log.Print("discovery: ", err)
		return
	}
	go func() {
		<-ctx.Done()
		pc.Close()
	}()
	buf := make([]byte, 256)
	for {
		n, from, err := pc.ReadFrom(buf)
		if err != nil {
			if ctx.Err() != nil || errors.Is(err, net.ErrClosed) {
				return
			}
			continue // Windows reports ICMP resets here
		}
		if string(buf[:n]) == "halo?"+s.cfg.ID {
			pc.WriteTo([]byte("halo!"+s.cfg.ID), from)
		}
	}
}

func reply(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

func (s *Server) status(w http.ResponseWriter, r *http.Request) {
	name, _ := os.Hostname()
	addrs, _ := network()
	s.mu.Lock()
	esp := s.cfg.Esp
	s.mu.Unlock()
	m := map[string]any{
		"name": name, "version": version, "phone": s.phone.sharing(), "locked": s.screen.Locked(), "viewers": s.viewers.Load(),
		"monitors": len(s.screen.Monitors()), "esp": esp.Ready,
		// Where else this PC is reachable, such as over Tailscale, and whether the
		// phone already has a token of its own.
		"addrs": addrs, "enrolled": caller(r) != "",
		"uptime": int(time.Since(s.started).Seconds()),
	}
	if esp.Ready && caller(r) != "" {
		m["power"] = esp.pairing() // it can change after pairing
	}
	reply(w, m)
}

func (s *Server) power(w http.ResponseWriter, r *http.Request) {
	var e struct{ Action string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&e) != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	switch e.Action {
	case "lock", "sleep", "restart", "shutdown":
	default:
		http.Error(w, "unknown action", http.StatusBadRequest)
		return
	}
	log.Print("power: ", e.Action)
	reply(w, map[string]bool{"ok": true})
	// Answer first: sleep and shutdown cut the connection.
	time.AfterFunc(400*time.Millisecond, func() {
		if err := s.screen.Power(e.Action); err != nil {
			log.Print("power: ", err)
		}
	})
}

type view struct {
	maxW, mon int
}

func (s *Server) ws(w http.ResponseWriter, r *http.Request) {
	c, err := websocket.Accept(w, r, &websocket.AcceptOptions{CompressionMode: websocket.CompressionDisabled})
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(64 << 10)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	s.viewers.Add(1)
	defer s.viewers.Add(-1)

	var cur atomic.Pointer[view]
	cur.Store(&view{maxW: 1280})
	acks := make(chan uint32, 64)
	events := make(chan Event, 256)

	go s.inputLoop(ctx, &cur, events)
	go func() {
		defer cancel()
		if err := s.frameLoop(ctx, c, &cur, acks); err != nil && ctx.Err() == nil {
			log.Print("stream: ", err)
		}
	}()

	for {
		_, raw, err := c.Read(ctx)
		if err != nil {
			return
		}
		var e Event
		if json.Unmarshal(raw, &e) != nil {
			continue
		}
		switch e.T {
		case "ack":
			select {
			case acks <- e.Seq:
			default:
			}
		case "view":
			cur.Store(&view{maxW: min(e.MaxW, 3840), mon: e.Mon})
		default:
			select {
			case events <- e:
			case <-ctx.Done():
				return
			}
		}
	}
}

func (s *Server) monitor(i int) Monitor {
	ms := s.screen.Monitors()
	if i >= 0 && i < len(ms) {
		return ms[i]
	}
	if len(ms) > 0 {
		return ms[0]
	}
	return Monitor{W: 1, H: 1}
}

// inputLoop keeps its own thread, because Windows ties input to a desktop per
// thread. Anything still held when the phone disconnects is released.
func (s *Server) inputLoop(ctx context.Context, cur *atomic.Pointer[view], events <-chan Event) {
	runtime.LockOSThread() // never unlocked: the thread ends with the goroutine
	held := map[string]Event{}
	defer func() {
		for _, e := range held {
			e.D = false
			s.screen.Input(s.monitor(cur.Load().mon), e)
		}
	}()
	for {
		select {
		case <-ctx.Done():
			return
		case e := <-events:
			if e.T == "btn" || e.T == "key" {
				id := e.T + e.B + strings.Join(e.K, "+")
				if e.D {
					held[id] = e
				} else {
					delete(held, id)
				}
			}
			if err := s.screen.Input(s.monitor(cur.Load().mon), e); err != nil {
				log.Print("input: ", err)
			}
		}
	}
}

// frameLoop sends a frame only when the screen changed and the phone has
// caught up, so a slow link lowers the frame rate and never builds up delay.
func (s *Server) frameLoop(ctx context.Context, conn *websocket.Conn, cur *atomic.Pointer[view], acks <-chan uint32) error {
	runtime.LockOSThread()
	const maxInFlight = 2
	grab := s.screen.NewGrabber()
	defer grab.Close()
	var (
		enc       encoder
		prev      []byte
		seq       uint32
		inFlight  = map[uint32]time.Time{}
		quality   = 70
		last      view
		lastCur   [2]int
		lastShape = ^uintptr(0)
		lastSent  time.Time
		failures  int
	)
	send := func(kind websocket.MessageType, b []byte) error {
		wctx, done := context.WithTimeout(ctx, 15*time.Second)
		defer done()
		return conn.Write(wctx, kind, b)
	}
	tick := time.NewTicker(time.Second / 30)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-tick.C:
		}
	drain:
		for {
			select {
			case n := <-acks:
				if t, ok := inFlight[n]; ok {
					// Follow the link: soften the picture before dropping frames.
					if d := time.Since(t); d > 180*time.Millisecond {
						quality = max(35, quality-6)
					} else if d < 90*time.Millisecond {
						quality = min(80, quality+1)
					}
					delete(inFlight, n)
				}
			default:
				break drain
			}
		}

		v := *cur.Load()
		m := s.monitor(v.mon)
		c := s.screen.Cursor()
		if c.OK && (c.ID != lastShape || v != last) {
			// Fall back to a drawn arrow if the shape can't be read.
			msg := map[string]any{"t": "shape", "hidden": c.ID == 0}
			if c.ID != 0 {
				if sh, err := s.screen.CursorShape(c.ID, m); err == nil {
					msg["png"], msg["w"], msg["h"], msg["hx"], msg["hy"] = sh.PNG, sh.W, sh.H, sh.HX, sh.HY
				} else {
					log.Print("pointer image: ", err)
				}
			}
			b, _ := json.Marshal(msg)
			if err := send(websocket.MessageText, b); err != nil {
				return err
			}
			lastShape = c.ID
		}
		if x, y := c.X, c.Y; c.OK && (lastCur != [2]int{x, y} || v != last) {
			lastCur = [2]int{x, y}
			b, _ := json.Marshal(map[string]any{"t": "cur",
				"x": float64(x-m.X) / float64(m.W), "y": float64(y-m.Y) / float64(m.H)})
			if err := send(websocket.MessageText, b); err != nil {
				return err
			}
		}
		if v != last {
			b, _ := json.Marshal(map[string]any{"t": "info", "w": m.W, "h": m.H,
				"mon": v.mon, "monitors": len(s.screen.Monitors())})
			if err := send(websocket.MessageText, b); err != nil {
				return err
			}
			last, prev = v, nil
		}
		if len(inFlight) >= maxInFlight {
			continue
		}
		shot, err := grab.Grab(m)
		if err != nil {
			// Normal for a moment while Windows switches to the lock screen.
			if failures++; failures == 30 {
				log.Print("capture: ", err)
				b, _ := json.Marshal(map[string]string{"t": "err", "s": "The screen can't be captured right now."})
				if err := send(websocket.MessageText, b); err != nil {
					return err
				}
			}
			continue
		}
		failures = 0
		if len(prev) == len(shot.Pix) && bytes.Equal(prev, shot.Pix) {
			// Sharpen a still picture once the movement stops.
			if quality >= 80 || time.Since(lastSent) < 400*time.Millisecond || len(inFlight) > 0 {
				continue
			}
			quality = 80
		}
		prev = append(prev[:0], shot.Pix...)
		jpg, w, h, err := enc.encode(shot, v.maxW, quality)
		if err != nil {
			return err
		}
		seq++
		msg := make([]byte, 8+len(jpg))
		binary.BigEndian.PutUint32(msg, seq)
		binary.BigEndian.PutUint16(msg[4:], uint16(w))
		binary.BigEndian.PutUint16(msg[6:], uint16(h))
		copy(msg[8:], jpg)
		inFlight[seq] = time.Now()
		if err := send(websocket.MessageBinary, msg); err != nil {
			return err
		}
		lastSent = time.Now()
	}
}
