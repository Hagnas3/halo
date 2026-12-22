package main

import (
	"context"
	"encoding/json"
	"log"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// phoneRelay joins a phone that shares its screen with the desktop app on this
// PC. The phone connects out to us, so nothing has to listen on the phone.
type phoneRelay struct {
	mu            sync.Mutex
	phone, viewer *websocket.Conn
	name          string
	info          []byte // the phone's last "info" message, for a new viewer
}

func (r *phoneRelay) sharing() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.phone == nil {
		return ""
	}
	return r.name
}

func pass(ctx context.Context, c *websocket.Conn, k websocket.MessageType, b []byte) error {
	if c == nil {
		return nil
	}
	ctx, done := context.WithTimeout(ctx, 10*time.Second)
	defer done()
	return c.Write(ctx, k, b)
}

func watching(on bool) []byte {
	b, _ := json.Marshal(map[string]any{"t": "watch", "on": on})
	return b
}

// servePhone takes frames from the phone. A newer phone replaces an older one.
func (r *phoneRelay) servePhone(w http.ResponseWriter, req *http.Request) {
	c, err := websocket.Accept(w, req, &websocket.AcceptOptions{CompressionMode: websocket.CompressionDisabled})
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(8 << 20)
	name := req.URL.Query().Get("name")
	if name == "" || len(name) > 80 {
		name = "Phone"
	}
	r.mu.Lock()
	old := r.phone
	r.phone, r.name, r.info = c, name, nil
	viewer := r.viewer
	r.mu.Unlock()
	if old != nil {
		old.Close(websocket.StatusPolicyViolation, "another phone is sharing")
	}
	log.Print("phone: sharing started")
	ctx := req.Context()
	go keepAlive(ctx, c)
	pass(ctx, c, websocket.MessageText, watching(viewer != nil))
	defer func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.phone == c {
			r.phone, r.info = nil, nil
			if r.viewer != nil {
				go r.viewer.Close(websocket.StatusGoingAway, "the phone stopped sharing")
			}
			log.Print("phone: sharing stopped")
		}
	}()
	for {
		k, b, err := c.Read(ctx)
		if err != nil {
			return
		}
		r.mu.Lock()
		if k == websocket.MessageText {
			var m struct{ T string }
			if json.Unmarshal(b, &m) == nil && m.T == "info" {
				r.info = b
			}
		}
		viewer := r.viewer
		r.mu.Unlock()
		if err := pass(ctx, viewer, k, b); err != nil {
			viewer.CloseNow()
		}
	}
}

// serveViewer is only for the desktop app on this PC: a second paired phone
// must not be able to look at the first one.
func (r *phoneRelay) serveViewer(w http.ResponseWriter, req *http.Request) {
	host, _, _ := net.SplitHostPort(req.RemoteAddr)
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() {
		http.Error(w, "only on this PC", http.StatusForbidden)
		return
	}
	if r.sharing() == "" {
		http.Error(w, "no phone is sharing its screen", http.StatusConflict)
		return
	}
	c, err := websocket.Accept(w, req, &websocket.AcceptOptions{CompressionMode: websocket.CompressionDisabled})
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(64 << 10)
	ctx := req.Context()
	r.mu.Lock()
	old := r.viewer
	r.viewer = c
	phone, info := r.phone, r.info
	r.mu.Unlock()
	if old != nil {
		old.CloseNow()
	}
	if info != nil {
		pass(ctx, c, websocket.MessageText, info)
	}
	pass(ctx, phone, websocket.MessageText, watching(true))
	defer func() {
		r.mu.Lock()
		last := r.viewer == c
		if last {
			r.viewer = nil
		}
		phone := r.phone
		r.mu.Unlock()
		if last {
			pass(context.Background(), phone, websocket.MessageText, watching(false))
		}
	}()
	for {
		k, b, err := c.Read(ctx)
		if err != nil {
			return
		}
		r.mu.Lock()
		phone := r.phone
		r.mu.Unlock()
		if phone == nil || pass(ctx, phone, k, b) != nil {
			return
		}
	}
}

// keepAlive notices a phone that left without saying goodbye.
func keepAlive(ctx context.Context, c *websocket.Conn) {
	t := time.NewTicker(10 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			pctx, done := context.WithTimeout(ctx, 10*time.Second)
			err := c.Ping(pctx)
			done()
			if err != nil {
				c.CloseNow()
				return
			}
		}
	}
}
