// Gravelight opens the game in its own window. The game itself is in web/.
// It runs from anywhere. Halo starts it with -install, which gives it a place of
// its own and an entry in the Start menu.
//
// The page is served to this PC only, at a random port and with a random key,
// so that saves can go to a file instead of a browser's storage.
package main

import (
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed web
var web embed.FS

const maxSave = 16 << 20

// seen is when the page last asked for something, in seconds.
var seen atomic.Int64

// saveFile is where the characters live. It stays when Halo is updated.
func saveFile() (string, error) {
	dir := os.Getenv("GRAVELIGHT_DATA")
	if dir == "" {
		base, err := os.UserConfigDir()
		if err != nil {
			return "", err
		}
		dir = filepath.Join(base, "Gravelight")
	}
	return filepath.Join(dir, "save.json"), os.MkdirAll(dir, 0o700)
}

// readSave returns the save, or the copy before it if the save is damaged.
func readSave(path string) []byte {
	for _, p := range []string{path, path + ".bak"} {
		if b, err := os.ReadFile(p); err == nil && json.Valid(b) {
			return b
		}
	}
	return nil
}

// writeSave never leaves a half-written save behind.
func writeSave(path string, b []byte) error {
	tmp := path + ".new"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(b)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if old, err := os.ReadFile(path); err == nil && json.Valid(old) {
		if err := os.WriteFile(path+".bak", old, 0o600); err != nil {
			return err
		}
	}
	return os.Rename(tmp, path)
}

func handler(files fs.FS, save, key string) http.Handler {
	types := map[string]string{".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2"}
	static := http.FileServerFS(files)
	var mu sync.Mutex
	mux := http.NewServeMux()
	mux.HandleFunc("/save", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Key") != key {
			http.Error(w, "wrong key", http.StatusForbidden)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		switch r.Method {
		case http.MethodGet:
			w.Header().Set("Content-Type", "application/json")
			w.Write(readSave(save))
		case http.MethodPut:
			b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSave))
			if err != nil || !json.Valid(b) {
				http.Error(w, "not a save", http.StatusBadRequest)
				return
			}
			if err := writeSave(save, b); err != nil {
				log.Print(err)
				http.Error(w, "could not save", http.StatusInternalServerError)
			}
		default:
			http.Error(w, "GET or PUT", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/alive", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		// Windows can have wrong file types in its registry, so set them here.
		if t := types[strings.ToLower(filepath.Ext(r.URL.Path))]; t != "" {
			w.Header().Set("Content-Type", t)
		}
		w.Header().Set("Cache-Control", "no-store")
		static.ServeHTTP(w, r)
	})
	return mux
}

func main() {
	dev := flag.String("dev", "", "serve this folder instead of the built-in game, without a window")
	port := flag.Int("port", 0, "port to use")
	check := flag.Bool("check", false, "open the window, wait until the game runs, and close it again")
	install := flag.Bool("install", false, "install the game for this user, then open it")
	here := flag.Bool("here", false, "open this copy without looking for a newer one")
	remove := flag.Bool("uninstall", false, "remove the installed game, but keep the characters")
	second := flag.Bool("clean", false, "the second half of -uninstall")
	flag.Parse()
	if *dev == "" {
		os.Chdir(os.TempDir()) // a folder that a program works in can't be deleted
	}
	if *remove || *second {
		do := uninstall
		if *second {
			do = clean
		}
		if err := do(); err != nil {
			tell(err.Error())
			os.Exit(1)
		}
		return
	}
	if *dev == "" && !*check && !*here {
		done, err := handover(*install)
		if err != nil {
			log.Print(err) // then this copy opens it
		} else if done {
			return
		}
	}
	if err := run(*dev, *port, *check); err != nil {
		if *check {
			log.Print(err) // nobody is there to close a message
		} else {
			tell(err.Error())
		}
		os.Exit(1)
	}
}

func run(dev string, port int, check bool) error {
	save, err := saveFile()
	if err != nil {
		return err
	}
	if dev == "" {
		if f, err := os.Create(filepath.Join(filepath.Dir(save), "game.log")); err == nil {
			log.SetOutput(io.MultiWriter(f, os.Stderr))
		}
	}
	files, err := fs.Sub(web, "web")
	if err != nil {
		return err
	}
	if dev != "" {
		files = os.DirFS(dev)
	}
	l, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		return err
	}
	b := make([]byte, 16)
	rand.Read(b)
	key := hex.EncodeToString(b)
	url := fmt.Sprintf("http://%s/?k=%s", l.Addr(), key)
	h := handler(files, save, key)
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen.Store(time.Now().Unix())
		h.ServeHTTP(w, r)
	})}
	if dev != "" {
		fmt.Println(url)
		return srv.Serve(l)
	}
	go srv.Serve(l)
	return window(url, filepath.Dir(save), check)
}
