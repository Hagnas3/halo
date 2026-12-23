package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// fileRelay lets the desktop app on this PC reach the files of a paired phone.
// Nothing listens on the phone: it holds a line open to us, hears what is
// wanted, and brings or fetches each file with a request of its own.
type fileRelay struct {
	mu     sync.Mutex
	phones map[string]*phoneLine
	asks   map[string]*fileAsk
}

type phoneLine struct {
	c    *websocket.Conn
	gone chan struct{}
}

type fileAsk struct {
	phone  string
	body   io.Reader // what the phone should store
	size   int64
	answer chan *fileAnswer
	over   chan struct{} // closed when the desktop app's request ends
}

type fileAnswer struct {
	r    *http.Request
	done chan struct{}
}

func (f *fileRelay) online(id string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.phones[id] != nil
}

func (f *fileRelay) servePhone(w http.ResponseWriter, r *http.Request) {
	id := caller(r)
	if id == "" { // only a phone with a token of its own, so that removing it ends this
		http.Error(w, "pair again", http.StatusForbidden)
		return
	}
	c, err := websocket.Accept(w, r, &websocket.AcceptOptions{CompressionMode: websocket.CompressionDisabled})
	if err != nil {
		return
	}
	defer c.CloseNow()
	line := &phoneLine{c, make(chan struct{})}
	defer close(line.gone)
	f.mu.Lock()
	if f.phones == nil {
		f.phones = map[string]*phoneLine{}
	}
	old := f.phones[id]
	f.phones[id] = line
	f.mu.Unlock()
	if old != nil {
		old.c.CloseNow()
	}
	defer func() {
		f.mu.Lock()
		defer f.mu.Unlock()
		if f.phones[id] == line {
			delete(f.phones, id)
		}
	}()
	go keepAlive(r.Context(), c, time.Minute) // seldom, because the phone is on battery
	for {
		if _, _, err := c.Read(r.Context()); err != nil {
			return
		}
	}
}

func (f *fileRelay) ask(op string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q, size, ok := fileArgs(r)
		if !ok || (op == "put" && size < 0) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		phone, id := r.PathValue("id"), randomHex(16)
		a := &fileAsk{phone: phone, body: r.Body, size: size, answer: make(chan *fileAnswer), over: make(chan struct{})}
		defer close(a.over)
		f.mu.Lock()
		line := f.phones[phone]
		if line != nil {
			if f.asks == nil {
				f.asks = map[string]*fileAsk{}
			}
			f.asks[id] = a
		}
		f.mu.Unlock()
		if line == nil {
			http.Error(w, "The phone isn't connected.", http.StatusConflict)
			return
		}
		defer func() {
			f.mu.Lock()
			delete(f.asks, id)
			f.mu.Unlock()
		}()
		m, _ := json.Marshal(map[string]any{"t": op, "id": id, "path": q.Path, "name": q.Name, "to": q.To, "size": max(size, 0)})
		if pass(r.Context(), line.c, websocket.MessageText, m) != nil {
			http.Error(w, "The phone isn't connected.", http.StatusConflict)
			return
		}
		var late <-chan time.Time
		if op != "put" { // storing a large file takes as long as it takes
			t := time.NewTimer(askLimit)
			defer t.Stop()
			late = t.C
		}
		select {
		case got := <-a.answer:
			defer close(got.done)
			status, err := strconv.Atoi(got.r.Header.Get("X-Halo-Status"))
			if err != nil || status < 200 || status > 599 {
				status = http.StatusBadGateway
			}
			if (op != "get" && op != "thumb") || status != http.StatusOK {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(status)
				io.Copy(w, io.LimitReader(got.r.Body, 8<<20))
				return
			}
			if got.r.ContentLength >= 0 {
				w.Header().Set("Content-Length", strconv.FormatInt(got.r.ContentLength, 10))
			}
			w.Header().Set("Content-Type", "application/octet-stream")
			if _, err := io.Copy(w, got.r.Body); err != nil {
				panic(http.ErrAbortHandler) // so a cut file isn't taken for a whole one
			}
		case <-late:
			http.Error(w, "The phone didn't answer.", http.StatusGatewayTimeout)
		case <-line.gone:
			http.Error(w, "The phone isn't connected any more.", http.StatusConflict)
		case <-r.Context().Done():
		}
	}
}

// find returns what was asked, if it was asked of this phone.
func (f *fileRelay) find(r *http.Request) *fileAsk {
	f.mu.Lock()
	defer f.mu.Unlock()
	a := f.asks[r.PathValue("ask")]
	if a == nil || caller(r) == "" || a.phone != caller(r) {
		return nil
	}
	return a
}

func (f *fileRelay) answer(w http.ResponseWriter, r *http.Request) {
	a := f.find(r)
	if a == nil {
		http.Error(w, "nobody is waiting for this", http.StatusGone)
		return
	}
	got := &fileAnswer{r, make(chan struct{})}
	select {
	case a.answer <- got:
		<-got.done
		w.WriteHeader(http.StatusNoContent)
	case <-a.over:
		http.Error(w, "nobody is waiting for this", http.StatusGone)
	case <-r.Context().Done():
	}
}

// content hands the phone the file it should store.
func (f *fileRelay) content(w http.ResponseWriter, r *http.Request) {
	a := f.find(r)
	if a == nil {
		http.Error(w, "nobody is waiting for this", http.StatusGone)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.FormatInt(a.size, 10))
	if n, err := io.Copy(w, a.body); err != nil || n != a.size {
		panic(http.ErrAbortHandler)
	}
}
