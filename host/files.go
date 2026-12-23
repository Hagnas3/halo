package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Files of this PC, for a paired phone. This program runs as SYSTEM, which may
// read everything, so each request is carried out by a second copy of it that
// runs as the person who is signed in ("halo-host files ...").

type fileItem struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Dir  bool   `json:"dir"`
	Size int64  `json:"size"`
	Time int64  `json:"time"` // seconds since 1970, 0 when unknown
}

type fileList struct {
	Items []fileItem `json:"items"`
	More  bool       `json:"more"` // there were too many to list
	Bin   bool       `json:"bin"`  // deleting moves things to a recycle bin
}

const maxItems = 5000

var errPrivate = errors.New("Halo keeps its own keys there, so it doesn't open that folder.")

// explain turns an error of the operating system into words for the app.
func explain(err error) error {
	switch {
	case errors.Is(err, os.ErrNotExist):
		return errors.New("It isn't there any more.")
	case errors.Is(err, os.ErrPermission):
		return errors.New("Windows doesn't allow this here.")
	}
	return err
}

// allowed keeps the pairing keys out of reach.
func allowed(path string) error {
	if !filepath.IsAbs(path) {
		return errors.New("bad path")
	}
	own, err := os.Stat(dataDir())
	if err != nil {
		return nil
	}
	for p := filepath.Clean(path); ; p = filepath.Dir(p) {
		if real, err := filepath.EvalSymlinks(p); err == nil {
			for q := real; ; q = filepath.Dir(q) {
				if st, err := os.Stat(q); err == nil && os.SameFile(st, own) {
					return errPrivate
				}
				if filepath.Dir(q) == q {
					return nil
				}
			}
		}
		if filepath.Dir(p) == p {
			return nil
		}
	}
}

func listFiles(dir string) (fileList, error) {
	if dir == "" {
		return fileList{Items: places()}, nil
	}
	l := fileList{Items: []fileItem{}, Bin: hasBin(dir)}
	if err := allowed(dir); err != nil {
		return l, err
	}
	all, err := os.ReadDir(dir)
	if err != nil {
		return l, explain(err)
	}
	for _, e := range all {
		p := filepath.Join(dir, e.Name())
		if isHidden(p, e.Name()) {
			continue
		}
		st, err := os.Stat(p) // follows links
		if err != nil || !(st.IsDir() || st.Mode().IsRegular()) {
			continue
		}
		if len(l.Items) == maxItems {
			l.More = true
			break
		}
		it := fileItem{Name: e.Name(), Path: p, Dir: st.IsDir(), Time: st.ModTime().Unix()}
		if !it.Dir {
			it.Size = st.Size()
		}
		l.Items = append(l.Items, it)
	}
	return l, nil
}

// freeName finds a name that isn't taken, so nothing is ever overwritten.
func freeName(dir, name string) string {
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	p := filepath.Join(dir, name)
	for i := 2; ; i++ {
		if _, err := os.Lstat(p); errors.Is(err, os.ErrNotExist) || i > 9999 {
			return p
		}
		p = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", stem, i, ext))
	}
}

// cleanName makes a name from another device usable here.
func cleanName(name string) string {
	name = strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`\/:*?"<>|`, r) {
			return '_'
		}
		return r
	}, name)
	name = strings.TrimRight(strings.TrimSpace(name), ". ")
	if name == "" {
		return "File"
	}
	return name
}

func putFile(dir, name string, size int64, in io.Reader) error {
	if err := allowed(dir); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "*.halo-part")
	if err != nil {
		return explain(err)
	}
	n, err := io.Copy(tmp, io.LimitReader(in, size+1))
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil && n != size {
		err = errors.New("The copy stopped halfway.")
	}
	if err == nil {
		os.Chmod(tmp.Name(), 0o644)
		err = os.Rename(tmp.Name(), freeName(dir, cleanName(name)))
	}
	if err != nil {
		os.Remove(tmp.Name())
		return explain(err)
	}
	return nil
}

func makeDir(dir, name string) (string, error) {
	if err := allowed(dir); err != nil {
		return "", err
	}
	p := freeName(dir, cleanName(name))
	return p, explain(os.Mkdir(p, 0o755))
}

// movable keeps drives, the folders everyone has, and Halo's own keys in place.
func movable(path string) error {
	if err := allowed(path); err != nil {
		return err
	}
	path = filepath.Clean(path)
	if filepath.Dir(path) == path || slices.ContainsFunc(places(), func(p fileItem) bool { return strings.EqualFold(filepath.Clean(p.Path), path) }) {
		return errors.New("Halo doesn't move or delete that folder.")
	}
	// A folder that holds Halo's keys can't go either.
	if own, err := filepath.EvalSymlinks(dataDir()); err == nil {
		if rel, err := filepath.Rel(path, own); err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return errPrivate
		}
	}
	_, err := os.Lstat(path)
	return explain(err)
}

func deleteFile(path string) error {
	if err := movable(path); err != nil {
		return err
	}
	return explain(recycle(filepath.Clean(path)))
}

// moveFile renames something, or moves it to another folder. Something that has
// the name already stays: a rename then fails, and a move picks a free name.
func moveFile(path, name, to string) error {
	if err := movable(path); err != nil {
		return err
	}
	if err := allowed(to); err != nil {
		return err
	}
	path, to = filepath.Clean(path), filepath.Clean(to)
	if to == path || strings.HasPrefix(to, path+string(filepath.Separator)) {
		return errors.New("A folder can't go into itself.")
	}
	p := filepath.Join(to, cleanName(name))
	if to != filepath.Dir(path) {
		p = freeName(to, cleanName(name))
	} else if there, err := os.Lstat(p); err == nil {
		// Changing only capital letters finds the file itself.
		if own, err := os.Lstat(path); err != nil || !os.SameFile(there, own) {
			return errors.New("Something here already has that name.")
		}
	}
	if err := os.Rename(path, p); errors.Is(err, errOtherDrive) {
		return errors.New("Halo can't move things to another drive.")
	} else {
		return explain(err)
	}
}

// filesCommand is the second copy: it does one thing and ends.
func filesCommand(args []string, in io.Reader, out io.Writer) error {
	if len(args) < 2 {
		return errors.New("bad request")
	}
	switch op, path := args[0], args[1]; {
	case op == "list":
		l, err := listFiles(path)
		if err != nil {
			return err
		}
		return json.NewEncoder(out).Encode(l)
	case op == "get":
		if err := allowed(path); err != nil {
			return err
		}
		f, err := os.Open(path)
		if err != nil {
			return explain(err)
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil || !st.Mode().IsRegular() {
			return errors.New("That isn't a file.")
		}
		fmt.Fprintln(out, st.Size())
		_, err = io.CopyN(out, f, st.Size())
		return err
	case op == "put" && len(args) == 4:
		size, err := strconv.ParseInt(args[3], 10, 64)
		if err != nil || size < 0 {
			return errors.New("bad size")
		}
		return putFile(path, args[2], size, in)
	case op == "folder" && len(args) == 3:
		p, err := makeDir(path, args[2])
		if err != nil {
			return err
		}
		return json.NewEncoder(out).Encode(map[string]string{"path": p})
	case op == "thumb":
		if err := allowed(path); err != nil {
			return err
		}
		b, err := thumbnail(path)
		if err != nil {
			return explain(err)
		}
		fmt.Fprintln(out, len(b))
		_, err = out.Write(b)
		return err
	case op == "move" && len(args) == 4:
		return moveFile(path, args[2], args[3])
	case op == "delete":
		return deleteFile(path)
	}
	return errors.New("bad request")
}

type fileRequest struct {
	Path string `json:"path"`
	Name string `json:"name"`
	To   string `json:"to"` // the folder to move to
}

func (s *Server) fileRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/files", s.pcFiles("list"))
	mux.HandleFunc("GET /v1/files/get", s.pcFiles("get"))
	mux.HandleFunc("POST /v1/files/put", s.pcFiles("put"))
	mux.HandleFunc("POST /v1/files/folder", s.pcFiles("folder"))
	mux.HandleFunc("POST /v1/files/delete", s.pcFiles("delete"))
	mux.HandleFunc("POST /v1/files/move", s.pcFiles("move"))
	mux.HandleFunc("GET /v1/files/thumb", s.pcFiles("thumb"))

	// The other way round: the phone keeps a line open and answers over it.
	mux.HandleFunc("GET /v1/files/phone", s.files.servePhone)
	mux.HandleFunc("GET /v1/files/content/{ask}", s.files.content)
	mux.HandleFunc("POST /v1/files/answer/{ask}", s.files.answer)
	mux.HandleFunc("GET /v1/phones/{id}/files", here(s.files.ask("list")))
	mux.HandleFunc("GET /v1/phones/{id}/files/get", here(s.files.ask("get")))
	mux.HandleFunc("POST /v1/phones/{id}/files/put", here(s.files.ask("put")))
	mux.HandleFunc("POST /v1/phones/{id}/files/folder", here(s.files.ask("folder")))
	mux.HandleFunc("POST /v1/phones/{id}/files/delete", here(s.files.ask("delete")))
	mux.HandleFunc("POST /v1/phones/{id}/files/move", here(s.files.ask("move")))
	mux.HandleFunc("POST /v1/phones/{id}/files/restore", here(s.files.ask("restore")))
	mux.HandleFunc("POST /v1/phones/{id}/files/empty", here(s.files.ask("empty")))
	mux.HandleFunc("GET /v1/phones/{id}/files/thumb", here(s.files.ask("thumb")))
}

// fileArgs reads the path and name, which are in the address because an upload
// needs the body for the file.
func fileArgs(r *http.Request) (q fileRequest, size int64, ok bool) {
	v := r.URL.Query()
	q = fileRequest{Path: v.Get("path"), Name: v.Get("name"), To: v.Get("to")}
	return q, r.ContentLength, len(q.Path) < 8000 && len(q.To) < 8000 && len(q.Name) < 500 && !strings.ContainsRune(q.Path+q.Name+q.To, 0)
}

func (s *Server) pcFiles(op string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q, size, ok := fileArgs(r)
		if !ok || (op == "put" && size < 0) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		// Someone who finds the phone shouldn't get past the PC's password.
		if s.screen.Locked() {
			http.Error(w, "The PC is locked. Sign in through Remote control first.", http.StatusLocked)
			return
		}
		args := []string{op, q.Path}
		if op == "put" || op == "folder" {
			args = append(args, q.Name)
		}
		if op == "move" {
			args = append(args, q.Name, q.To)
		}
		if op == "put" {
			args = append(args, strconv.FormatInt(size, 10))
		}
		c, done, err := userCommand(append([]string{"files"}, args...)...)
		if err != nil {
			log.Print("files: ", err)
			http.Error(w, "Sign in on the PC first.", http.StatusLocked)
			return
		}
		defer done()
		var wrong bytes.Buffer
		c.Stderr = &wrong
		in, err := c.StdinPipe()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		out, err := c.StdoutPipe()
		if err == nil {
			err = c.Start()
		}
		if err != nil {
			log.Print("files: ", err)
			http.Error(w, "Halo couldn't open the files.", http.StatusInternalServerError)
			return
		}
		if op == "put" {
			io.Copy(in, r.Body) // when the phone leaves, the copy sees too little and tidies up
		}
		in.Close()
		fail := func() {
			io.Copy(io.Discard, out)
			c.Wait()
			why := strings.TrimSpace(wrong.String())
			if why == "" {
				why = "That didn't work."
			}
			http.Error(w, why, http.StatusConflict)
		}
		if op == "get" || op == "thumb" {
			b := bufio.NewReaderSize(out, 256<<10)
			line, err := b.ReadString('\n')
			if err != nil {
				fail()
				return
			}
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set("Content-Length", strings.TrimSpace(line))
			if _, err := io.Copy(w, b); err != nil {
				c.Process.Kill()
			}
			c.Wait()
			return
		}
		answer, _ := io.ReadAll(out)
		if c.Wait() != nil {
			fail()
			return
		}
		if len(answer) == 0 {
			answer = []byte(`{"ok":true}`)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(answer)
	}
}

const askLimit = 20 * time.Second
