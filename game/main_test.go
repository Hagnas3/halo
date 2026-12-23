package main

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSaves(t *testing.T) {
	files, _ := fs.Sub(web, "web")
	save := filepath.Join(t.TempDir(), "save.json")
	h := handler(files, save, "secret")
	do := func(method, key, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "/save", strings.NewReader(body))
		r.Header.Set("X-Key", key)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := do("GET", "secret", ""); w.Code != 200 || w.Body.Len() != 0 {
		t.Fatal("a first start should find no save", w.Code, w.Body)
	}
	if w := do("PUT", "guess", `{"v":1}`); w.Code != http.StatusForbidden {
		t.Fatal("saved without the key", w.Code)
	}
	if w := do("PUT", "secret", `{"v":1`); w.Code != http.StatusBadRequest {
		t.Fatal("accepted half a save", w.Code)
	}
	for _, s := range []string{`{"v":1,"n":1}`, `{"v":1,"n":2}`} {
		if w := do("PUT", "secret", s); w.Code != 200 {
			t.Fatal(w.Code, w.Body)
		}
		if w := do("GET", "secret", ""); w.Body.String() != s {
			t.Fatal("got back", w.Body)
		}
	}
	// A damaged save falls back to the one before it.
	if err := os.WriteFile(save, []byte("\x00\x00"), 0o600); err != nil {
		t.Fatal(err)
	}
	if w := do("GET", "secret", ""); w.Body.String() != `{"v":1,"n":1}` {
		t.Fatal("got back", w.Body)
	}
}

func TestFileTypes(t *testing.T) {
	files, _ := fs.Sub(web, "web")
	h := handler(files, "", "")
	for path, want := range map[string]string{"/": "text/html", "/js/game.js": "text/javascript", "/lib/three.js": "text/javascript", "/style.css": "text/css"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if got := w.Header().Get("Content-Type"); w.Code != 200 || !strings.HasPrefix(got, want) {
			t.Errorf("%s: %d %s", path, w.Code, got)
		}
	}
}
