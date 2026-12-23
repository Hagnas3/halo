package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// The helper starts itself again for each file request. In a test that is the
// test program.
func TestMain(m *testing.M) {
	if len(os.Args) > 1 && os.Args[1] == "files" {
		if err := filesCommand(os.Args[2:], os.Stdin, os.Stdout); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		os.Exit(0)
	}
	os.Exit(m.Run())
}

type client struct {
	t     *testing.T
	base  string
	token string
}

func (c client) do(method, path string, q url.Values, body io.Reader, h http.Header) (int, []byte) {
	c.t.Helper()
	r, err := http.NewRequest(method, c.base+path+"?"+q.Encode(), body)
	if err != nil {
		c.t.Fatal(err)
	}
	for k, v := range h {
		r.Header[k] = v
	}
	r.Header.Set("Authorization", "Bearer "+c.token)
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	b, err := io.ReadAll(res.Body)
	if err != nil {
		return 0, b
	}
	return res.StatusCode, b
}

func TestPcFiles(t *testing.T) {
	f, cfg, ts := start(t)
	c := client{t, ts.URL, cfg.Token}
	dir := t.TempDir()
	big := bytes.Repeat([]byte("0123456789abcdef"), 200_000)
	os.WriteFile(filepath.Join(dir, "a.bin"), big, 0o600)
	os.Mkdir(filepath.Join(dir, "Sub"), 0o700)

	list := func(p string) (l fileList) {
		t.Helper()
		code, b := c.do("GET", "/v1/files", url.Values{"path": {p}}, nil, nil)
		if code != 200 || json.Unmarshal(b, &l) != nil {
			t.Fatal(code, string(b))
		}
		return l
	}
	if l := list(""); len(l.Items) == 0 || !l.Items[0].Dir {
		t.Fatal(l)
	}
	if l := list(dir); len(l.Items) != 2 {
		t.Fatal(l)
	}
	if code, b := c.do("GET", "/v1/files/get", url.Values{"path": {filepath.Join(dir, "a.bin")}}, nil, nil); code != 200 || !bytes.Equal(b, big) {
		t.Fatal(code, len(b))
	}
	if code, b := c.do("GET", "/v1/files/get", url.Values{"path": {filepath.Join(dir, "none")}}, nil, nil); code != 409 || !strings.Contains(string(b), "any more") {
		t.Fatal(code, string(b))
	}
	// A second copy gets a new name, and odd names can't leave the folder.
	for _, n := range []string{"a.bin", "../é ž:1.txt", "empty"} {
		data := big
		if n == "empty" {
			data = nil
		}
		if code, b := c.do("POST", "/v1/files/put", url.Values{"path": {dir}, "name": {n}}, bytes.NewReader(data), nil); code != 200 {
			t.Fatal(n, code, string(b))
		}
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "a (2).bin")); !bytes.Equal(b, big) {
		t.Fatal("the copy differs")
	}
	if _, err := os.Stat(filepath.Join(dir, ".._é ž_1.txt")); err != nil {
		t.Fatal(err, list(dir))
	}
	if code, b := c.do("POST", "/v1/files/folder", url.Values{"path": {dir}, "name": {"New"}}, nil, nil); code != 200 || !strings.Contains(string(b), "New") {
		t.Fatal(code, string(b))
	}
	if code, b := c.do("POST", "/v1/files/delete", url.Values{"path": {filepath.Join(dir, "a.bin")}}, nil, nil); code != 200 {
		t.Fatal(code, string(b))
	}
	if _, err := os.Stat(filepath.Join(dir, "a.bin")); err == nil {
		t.Fatal("still there")
	}
	if code, _ := c.do("POST", "/v1/files/delete", url.Values{"path": {filepath.VolumeName(dir) + string(filepath.Separator)}}, nil, nil); code != 409 {
		t.Fatal("a whole drive could be deleted")
	}

	// An upload that breaks off leaves nothing behind.
	all, _ := os.ReadDir(dir)
	before := len(all)
	pr, pw := io.Pipe()
	r, _ := http.NewRequest("POST", ts.URL+"/v1/files/put?"+url.Values{"path": {dir}, "name": {"cut"}}.Encode(), pr)
	r.ContentLength = 1000
	r.Header.Set("Authorization", "Bearer "+cfg.Token)
	go func() { pw.Write([]byte("half")); pw.CloseWithError(io.ErrUnexpectedEOF) }()
	if res, err := http.DefaultClient.Do(r); err == nil && res.StatusCode == 200 {
		t.Fatal("half a file was taken for a whole one")
	}
	for i := 0; ; i++ {
		if all, _ := os.ReadDir(dir); len(all) == before {
			break
		} else if i > 50 {
			t.Fatal("left something behind", all)
		}
		time.Sleep(50 * time.Millisecond)
	}

	f.locked.Store(true)
	if code, _ := c.do("GET", "/v1/files", nil, nil, nil); code != http.StatusLocked {
		t.Fatal("a locked PC showed its files", code)
	}
}

func TestMoveAndRename(t *testing.T) {
	t.Setenv("HALO_DATA", filepath.Join(t.TempDir(), "Halo"))
	os.MkdirAll(dataDir(), 0o700)
	dir := t.TempDir()
	in := func(s ...string) string { return filepath.Join(append([]string{dir}, s...)...) }
	os.MkdirAll(in("Sub", "Deep"), 0o700)
	for _, n := range []string{"a.txt", "b.txt", "Sub/a.txt"} {
		os.WriteFile(in(n), []byte(n), 0o600)
	}
	run := func(path, name, to string) error {
		return filesCommand([]string{"move", path, name, to}, nil, io.Discard)
	}
	if err := run(in("a.txt"), "b.txt", dir); err == nil {
		t.Fatal("took a name in use")
	}
	if err := run(in("a.txt"), "A.txt", dir); err != nil {
		t.Fatal(err)
	}
	if err := run(in("A.txt"), "a.txt", in("Sub")); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(in("Sub", "a (2).txt")); string(b) != "a.txt" {
		t.Fatal("not moved under a free name", string(b))
	}
	if b, _ := os.ReadFile(in("Sub", "a.txt")); string(b) != "Sub/a.txt" {
		t.Fatal("overwritten")
	}
	for _, to := range []string{in("Sub"), in("Sub", "Deep"), dataDir()} {
		if err := run(in("Sub"), "Sub", to); err == nil {
			t.Fatal("moved into", to)
		}
	}
	if err := run(dataDir(), "x", dir); err != errPrivate {
		t.Fatal(err)
	}
}

func TestThumbnail(t *testing.T) {
	dir := t.TempDir()
	img := image.NewRGBA(image.Rect(0, 0, 1000, 500))
	draw.Draw(img, image.Rect(0, 0, 500, 500), image.NewUniform(color.RGBA{255, 0, 0, 255}), image.Point{}, draw.Src)
	var plain bytes.Buffer
	jpeg.Encode(&plain, img, nil)
	// The same picture, marked as lying on its side (orientation 6).
	exif := "\xff\xe1\x00\x22Exif\x00\x00MM\x00*\x00\x00\x00\x08\x00\x01\x01\x12\x00\x03\x00\x00\x00\x01\x00\x06\x00\x00\x00\x00\x00\x00"
	turned := append([]byte("\xff\xd8"+exif), plain.Bytes()[2:]...)
	for name, c := range map[string]struct {
		data []byte
		w, h int
	}{"plain.jpg": {plain.Bytes(), 320, 160}, "turned.jpg": {turned, 160, 320}} {
		p := filepath.Join(dir, name)
		os.WriteFile(p, c.data, 0o600)
		b, err := thumbnail(p)
		if err != nil {
			t.Fatal(name, err)
		}
		got, err := jpeg.Decode(bytes.NewReader(b))
		if err != nil || got.Bounds().Dx() != c.w || got.Bounds().Dy() != c.h {
			t.Fatal(name, err, got.Bounds())
		}
		// Red is left, and on top once turned upright.
		if r, _, _, _ := got.At(5, 5).RGBA(); r < 0xf000 {
			t.Error(name, "red is in the wrong place")
		}
		if r, _, _, _ := got.At(c.w-5, c.h-5).RGBA(); r > 0x1000 {
			t.Error(name, "turned the wrong way")
		}
	}
	p := filepath.Join(dir, "no.png")
	os.WriteFile(p, []byte("not a picture"), 0o600)
	if _, err := thumbnail(p); err == nil {
		t.Fatal("made a picture of text")
	}
}

func TestKeysStayPrivate(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HALO_DATA", filepath.Join(dir, "Halo"))
	t.Setenv("ProgramData", dir)
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		t.Fatal(err)
	}
	keys := filepath.Join(dataDir(), "config.json")
	os.WriteFile(keys, []byte("secret"), 0o600)
	link := filepath.Join(dir, "link")
	paths := []string{keys, dataDir()}
	if os.Symlink(dataDir(), link) == nil {
		paths = append(paths, filepath.Join(link, "config.json"), link)
	}
	for _, p := range paths {
		if err := filesCommand([]string{"get", p}, nil, io.Discard); err != errPrivate {
			t.Error("get", p, err)
		}
		if err := filesCommand([]string{"thumb", p}, nil, io.Discard); err != errPrivate {
			t.Error("thumb", p, err)
		}
		if err := filesCommand([]string{"list", p}, nil, io.Discard); err != errPrivate {
			t.Error("list", p, err)
		}
	}
	for _, p := range []string{keys, dataDir(), dir} {
		if err := filesCommand([]string{"delete", p}, nil, io.Discard); err == nil {
			t.Error("deleted", p)
		}
	}
	if b, _ := os.ReadFile(keys); string(b) != "secret" {
		t.Fatal("the keys are gone")
	}
}

func TestPhoneFiles(t *testing.T) {
	_, cfg, ts := start(t)
	desk := client{t, ts.URL, cfg.Token}
	enroll := func(id string) client {
		_, b := desk.do("POST", "/v1/enroll", nil, nil, http.Header{"X-Halo-Device": {id}, "X-Halo-Name": {"Phone"}})
		var m map[string]string
		json.Unmarshal(b, &m)
		return client{t, ts.URL, m["token"]}
	}
	a, b := "aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"
	phone, other := enroll(a), enroll(b)
	base := "/v1/phones/" + a + "/files"
	if code, _ := desk.do("GET", base, nil, nil, nil); code != 409 {
		t.Fatal("not connected yet", code)
	}

	ws, _, err := websocket.Dial(context.Background(), ts.URL+"/v1/files/phone", &websocket.DialOptions{HTTPHeader: http.Header{"Authorization": {"Bearer " + phone.token}}})
	if err != nil {
		t.Fatal(err)
	}
	defer ws.CloseNow()
	stored := make(chan string, 1)
	go func() {
		for {
			_, raw, err := ws.Read(context.Background())
			if err != nil {
				return
			}
			var m struct{ T, ID, Path, Name string }
			json.Unmarshal(raw, &m)
			// Another phone can't answer, or read what is meant for this one.
			if code, _ := other.do("POST", "/v1/files/answer/"+m.ID, nil, strings.NewReader("fake"), http.Header{"X-Halo-Status": {"200"}}); code != http.StatusGone {
				t.Error("another phone answered", code)
			}
			say := func(status, body string) {
				phone.do("POST", "/v1/files/answer/"+m.ID, nil, strings.NewReader(body), http.Header{"X-Halo-Status": {status}})
			}
			switch m.T {
			case "list":
				say("200", `{"items":[{"name":"x"}]}`)
			case "get":
				say("200", "content of "+m.Path)
			case "put":
				_, got := phone.do("GET", "/v1/files/content/"+m.ID, nil, nil, nil)
				stored <- m.Name + "=" + string(got)
				say("200", `{"ok":true}`)
			default:
				say("409", "Not allowed.")
			}
		}
	}()
	for range 100 {
		if _, l := desk.do("GET", "/v1/phones", nil, nil, nil); strings.Contains(string(l), `"files":true`) {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if code, l := desk.do("GET", base, url.Values{"path": {""}}, nil, nil); code != 200 || !strings.Contains(string(l), `"x"`) {
		t.Fatal(code, string(l))
	}
	if code, l := desk.do("GET", base+"/get", url.Values{"path": {"/s/ē.jpg"}}, nil, nil); code != 200 || string(l) != "content of /s/ē.jpg" {
		t.Fatal(code, string(l))
	}
	if code, _ := desk.do("POST", base+"/put", url.Values{"path": {"/s"}, "name": {"n"}}, strings.NewReader("hello"), nil); code != 200 || <-stored != "n=hello" {
		t.Fatal(code)
	}
	if code, l := desk.do("POST", base+"/delete", url.Values{"path": {"/s"}}, nil, nil); code != 409 || !strings.Contains(string(l), "Not allowed") {
		t.Fatal(code, string(l))
	}
	if code, _ := other.do("GET", base, nil, nil, nil); code != 403 {
		t.Fatal("a phone could read another phone", code)
	}
	ws.CloseNow()
}
