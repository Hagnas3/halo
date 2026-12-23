package main

import (
	"log"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"time"
)

// Phone is a paired device, as it introduced itself. Every phone uses the same
// secret, so this list is only for showing, not for deciding who may connect.
type Phone struct {
	ID   string    `json:"id"`
	Name string    `json:"name"`
	Seen time.Time `json:"seen"`
}

const maxPhones = 20

var phoneID = regexp.MustCompile(`^[0-9a-f]{16}$`)

// meet notes which phone sent a request that already had the right token.
func (s *Server) meet(r *http.Request) {
	id := r.Header.Get("X-Halo-Device")
	name, err := url.PathUnescape(r.Header.Get("X-Halo-Name"))
	if err != nil || name == "" || len(name) > 120 || !phoneID.MatchString(id) {
		return
	}
	now := time.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	list := s.cfg.Phones
	i := slices.IndexFunc(list, func(p Phone) bool { return p.ID == id })
	if i < 0 {
		if len(list) >= maxPhones { // forget the one that has been away longest
			old := 0
			for j, p := range list {
				if p.Seen.Before(list[old].Seen) {
					old = j
				}
			}
			list = slices.Delete(list, old, old+1)
		}
		list = append(list, Phone{ID: id})
		i = len(list) - 1
	}
	// Phones ask every few seconds. The file only needs a rough time.
	write := list[i].Name != name || now.Sub(s.phonesSaved) > time.Hour
	list[i].Name, list[i].Seen = name, now
	s.cfg.Phones = list
	if write {
		s.phonesSaved = now
		if err := s.cfg.save(); err != nil {
			log.Print("phones: ", err)
		}
	}
}

func (s *Server) phones(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	list := []map[string]any{}
	for _, p := range s.cfg.Phones {
		list = append(list, map[string]any{"id": p.ID, "name": p.Name, "ago": int(time.Since(p.Seen).Seconds())})
	}
	reply(w, list)
}
