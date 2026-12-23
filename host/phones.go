package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"log"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// Phone is a paired device. The pairing code holds a shared secret that a phone
// trades for a token of its own (enroll), so that removing one phone shuts out
// that phone and no other.
type Phone struct {
	ID    string    `json:"id"`
	Name  string    `json:"name"`            // as the phone introduced itself
	Label string    `json:"label,omitempty"` // the name given to it on this PC
	Token string    `json:"token,omitempty"` // empty for versions before 1.4.0
	Seen  time.Time `json:"seen"`
}

func (p Phone) shown() string {
	if p.Label != "" {
		return p.Label
	}
	return p.Name
}

const maxPhones = 20

var phoneID = regexp.MustCompile(`^[0-9a-f]{16}$`)

type phoneKey struct{}

// caller is the ID of the phone that sent the request with its own token.
func caller(r *http.Request) string {
	id, _ := r.Context().Value(phoneKey{}).(string)
	return id
}

func same(a, b string) bool { return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }

// admit checks the token. A phone's own token also ties the request to that
// phone, so its open connections end when it is removed.
func (s *Server) admit(r *http.Request) (*http.Request, func(), bool) {
	got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	s.mu.Lock()
	defer s.mu.Unlock()
	track := func(ctx context.Context, id string) (*http.Request, func(), bool) {
		ctx, cancel := context.WithCancel(ctx)
		if s.open == nil {
			s.open = map[int]openRequest{}
		}
		s.nextOpen++
		n := s.nextOpen
		s.open[n] = openRequest{id, cancel}
		return r.WithContext(ctx), func() {
			cancel()
			s.mu.Lock()
			delete(s.open, n)
			s.mu.Unlock()
		}, true
	}
	if same(got, s.cfg.Token) {
		id, _ := introduction(r)
		return track(r.Context(), id)
	}
	for _, p := range s.cfg.Phones {
		if p.Token != "" && same(got, p.Token) {
			return track(context.WithValue(r.Context(), phoneKey{}, p.ID), p.ID)
		}
	}
	return nil, nil, false
}

type openRequest struct {
	phone  string
	cancel context.CancelFunc
}

func (s *Server) find(id string) int {
	return slices.IndexFunc(s.cfg.Phones, func(p Phone) bool { return p.ID == id })
}

// meet notes when a phone was here. Called with a token that was already right.
func (s *Server) meet(r *http.Request) {
	id, name := introduction(r)
	if own := caller(r); own != "" {
		id = own
	}
	if id == "" || name == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.remember(id)
	p := &s.cfg.Phones[i]
	// Phones ask every few seconds. The file only needs a rough time.
	write := p.Name != name || time.Since(s.phonesSaved) > time.Hour
	p.Name, p.Seen = name, time.Now()
	if write {
		s.savePhones()
	}
}

func introduction(r *http.Request) (id, name string) {
	id = r.Header.Get("X-Halo-Device")
	name, err := url.PathUnescape(r.Header.Get("X-Halo-Name"))
	if err != nil || len(name) > 120 || !phoneID.MatchString(id) {
		return "", ""
	}
	return id, name
}

// remember returns the phone's place in the list, adding it when it is new.
func (s *Server) remember(id string) int {
	if i := s.find(id); i >= 0 {
		return i
	}
	if len(s.cfg.Phones) >= maxPhones { // forget the one that has been away longest
		old := 0
		for j, p := range s.cfg.Phones {
			if p.Seen.Before(s.cfg.Phones[old].Seen) {
				old = j
			}
		}
		s.cfg.Phones = slices.Delete(s.cfg.Phones, old, old+1)
	}
	s.cfg.Phones = append(s.cfg.Phones, Phone{ID: id})
	return len(s.cfg.Phones) - 1
}

func (s *Server) savePhones() error {
	s.phonesSaved = time.Now()
	err := s.cfg.save()
	if err != nil {
		log.Print("phones: ", err)
	}
	return err
}

// enroll gives a phone that has the pairing code a token of its own.
func (s *Server) enroll(w http.ResponseWriter, r *http.Request) {
	id, name := introduction(r)
	if caller(r) != "" || id == "" || name == "" {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p := &s.cfg.Phones[s.remember(id)]
	p.Name, p.Seen, p.Token = name, time.Now(), randomHex(32)
	if s.savePhones() != nil {
		http.Error(w, "could not save", http.StatusInternalServerError)
		return
	}
	reply(w, map[string]string{"token": p.Token})
}

// leave is a phone that removed this PC. It forgets only the phone that asks.
func (s *Server) leave(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if i := s.find(caller(r)); i >= 0 {
		s.cfg.Phones = slices.Delete(s.cfg.Phones, i, i+1)
		s.savePhones()
	}
	reply(w, map[string]bool{"ok": true})
}

func (s *Server) phones(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	list := []map[string]any{}
	for _, p := range s.cfg.Phones {
		list = append(list, map[string]any{"id": p.ID, "name": p.Name, "label": p.Label, "ago": int(time.Since(p.Seen).Seconds()), "files": s.files.online(p.ID)})
	}
	reply(w, list)
}

func (s *Server) renamePhone(w http.ResponseWriter, r *http.Request) {
	var q struct{ Label string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&q) != nil || utf8.RuneCountInString(q.Label) > 40 {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.find(r.PathValue("id"))
	if i < 0 {
		http.Error(w, "That phone is no longer paired.", http.StatusNotFound)
		return
	}
	s.cfg.Phones[i].Label = strings.TrimSpace(q.Label)
	s.savePhones()
	reply(w, map[string]bool{"ok": true})
}

// removePhone ends the phone's connections and its token, and replaces the
// shared secret, because the phone may still have the old pairing code.
func (s *Server) removePhone(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s.mu.Lock()
	defer s.mu.Unlock()
	if i := s.find(id); i >= 0 {
		before, token, esp := slices.Clone(s.cfg.Phones), s.cfg.Token, s.cfg.Esp
		s.cfg.Phones = slices.Delete(s.cfg.Phones, i, i+1)
		s.cfg.Token = randomHex(32)
		s.cfg.Esp.Stale = esp.Ready // the phone knows the ESP32's key too
		if s.savePhones() != nil {
			s.cfg.Phones, s.cfg.Token, s.cfg.Esp = before, token, esp
			http.Error(w, "The phone couldn't be removed. Try again.", http.StatusInternalServerError)
			return
		}
		for _, o := range s.open {
			if o.phone == id {
				o.cancel()
			}
		}
	}
	reply(w, map[string]bool{"ok": true})
}

// here allows a request only from the desktop app on this PC. Phones must not
// see the pairing code or change who is paired.
func here(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		host, _, _ := net.SplitHostPort(r.RemoteAddr)
		if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() || caller(r) != "" {
			http.Error(w, "only on this PC", http.StatusForbidden)
			return
		}
		h(w, r)
	}
}
