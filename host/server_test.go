package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"
)

type fake struct {
	mu     sync.Mutex
	pix    []byte
	events []Event
	power  []string
	locked atomic.Bool
}

func (f *fake) Monitors() []Monitor { return []Monitor{{0, 0, 640, 400, true}} }
func (f *fake) NewGrabber() Grabber { return f }
func (f *fake) Close()              {}
func (f *fake) Cursor() Cursor      { return Cursor{320, 200, 7, true} }
func (f *fake) CursorShape(uintptr, Monitor) (Shape, error) {
	return Shape{[]byte("p"), 32, 32, 1, 2}, nil
}
func (f *fake) Locked() bool { return f.locked.Load() }
func (f *fake) Grab(m Monitor) (Shot, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return Shot{append([]byte(nil), f.pix...), 640, 400}, nil
}
func (f *fake) Input(m Monitor, e Event) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.events = append(f.events, e)
	return nil
}
func (f *fake) Power(a string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.power = append(f.power, a)
	return nil
}
func (f *fake) fill(r, g, b byte) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.pix = bytes.Repeat([]byte{b, g, r, 255}, 640*400)
}

func start(t *testing.T) (*fake, *Config, *httptest.Server) {
	f := &fake{}
	f.fill(200, 40, 40)
	cfg, err := loadConfig(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(newServer(cfg, f).handler())
	t.Cleanup(ts.Close)
	return f, cfg, ts
}

func dial(t *testing.T, cfg *Config, ts *httptest.Server) *websocket.Conn {
	return dialPath(t, cfg, ts, "/v1/ws")
}

func dialPath(t *testing.T, cfg *Config, ts *httptest.Server, path string) *websocket.Conn {
	c, _, err := websocket.Dial(context.Background(), ts.URL+path, &websocket.DialOptions{
		HTTPHeader: http.Header{"Authorization": {"Bearer " + cfg.Token}}})
	if err != nil {
		t.Fatal(err)
	}
	c.SetReadLimit(8 << 20)
	t.Cleanup(func() { c.CloseNow() })
	return c
}

func nextFrame(t *testing.T, c *websocket.Conn, wait time.Duration) (uint32, []byte) {
	ctx, cancel := context.WithTimeout(context.Background(), wait)
	defer cancel()
	for {
		k, b, err := c.Read(ctx)
		if err != nil {
			return 0, nil
		}
		if k == websocket.MessageBinary {
			return binary.BigEndian.Uint32(b), b[8:]
		}
	}
}

func say(t *testing.T, c *websocket.Conn, s string) {
	if err := c.Write(context.Background(), websocket.MessageText, []byte(s)); err != nil {
		t.Fatal(err)
	}
}

func expect(t *testing.T, c *websocket.Conn, want string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, b, err := c.Read(ctx)
	if err != nil || string(b) != want {
		t.Fatalf("got %q (%v), want %q", b, err, want)
	}
}

func TestPhoneRelay(t *testing.T) {
	_, cfg, ts := start(t)
	r, _ := http.NewRequest("GET", ts.URL+"/v1/phone/view", nil)
	r.Header.Set("Authorization", "Bearer "+cfg.Token)
	if res, err := http.DefaultClient.Do(r); err != nil || res.StatusCode != 409 {
		t.Fatal("viewing without a phone should fail", res, err)
	}
	phone := dialPath(t, cfg, ts, "/v1/phone?name=Pixel")
	expect(t, phone, `{"on":false,"t":"watch"}`)
	say(t, phone, `{"t":"info","w":10,"h":20}`)
	time.Sleep(50 * time.Millisecond)

	viewer := dialPath(t, cfg, ts, "/v1/phone/view")
	expect(t, viewer, `{"t":"info","w":10,"h":20}`)
	expect(t, phone, `{"on":true,"t":"watch"}`)
	phone.Write(context.Background(), websocket.MessageBinary, []byte("frame"))
	expect(t, viewer, "frame")
	say(t, viewer, `{"t":"ack","seq":1}`)
	expect(t, phone, `{"t":"ack","seq":1}`)
	viewer.CloseNow()
	expect(t, phone, `{"on":false,"t":"watch"}`)

	viewer = dialPath(t, cfg, ts, "/v1/phone/view")
	expect(t, viewer, `{"t":"info","w":10,"h":20}`)
	phone.CloseNow()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if _, _, err := viewer.Read(ctx); err == nil || ctx.Err() != nil {
		t.Fatal("the viewer should close when the phone leaves", err)
	}
}

func TestPhonesAreRemembered(t *testing.T) {
	f, cfg, _ := start(t)
	h := newServer(cfg, f).handler()
	hello := func(id, name, token string) {
		r := httptest.NewRequest("GET", "/v1/status", nil)
		r.Header.Set("Authorization", "Bearer "+token)
		r.Header.Set("X-Halo-Device", id)
		r.Header.Set("X-Halo-Name", name)
		h.ServeHTTP(httptest.NewRecorder(), r)
	}
	hello("0123456789abcdef", "Anna%27s%20t%C4%81lrunis", cfg.Token)
	hello("0123456789abcdef", "Pixel%209", cfg.Token)
	hello("fedcba9876543210", "Stranger", "wrong")
	hello("not an id", "Odd", cfg.Token)
	if len(cfg.Phones) != 1 || cfg.Phones[0].Name != "Pixel 9" {
		t.Fatal(cfg.Phones)
	}
	saved, err := loadConfig(filepath.Dir(cfg.path))
	if err != nil || len(saved.Phones) != 1 || saved.Phones[0].Name != "Pixel 9" || saved.Token != cfg.Token {
		t.Fatal(saved, err)
	}
	for i := range 30 {
		hello(fmt.Sprintf("%016x", i), "More", cfg.Token)
	}
	if len(cfg.Phones) != maxPhones {
		t.Fatal(len(cfg.Phones))
	}
}

func TestOnlyThisPcCanManagePhones(t *testing.T) {
	f, cfg, _ := start(t)
	h := newServer(cfg, f).handler()
	for _, path := range []string{"/v1/pairing", "/v1/phones", "/v1/phone/view", "/v1/esp/ports", "/v1/esp/saved", "/v1/esp/install", "/v1/wake"} {
		r := httptest.NewRequest("GET", path, nil)
		r.Header.Set("Authorization", "Bearer "+cfg.Token)
		r.RemoteAddr = "192.168.1.20:5000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatal(path, w.Code)
		}
	}
}

func TestRemovingAPhoneShutsItOut(t *testing.T) {
	_, cfg, ts := start(t)
	call := func(method, path, token, id, body string) (int, map[string]any) {
		t.Helper()
		r, _ := http.NewRequest(method, ts.URL+path, strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+token)
		if id != "" {
			r.Header.Set("X-Halo-Device", id)
			r.Header.Set("X-Halo-Name", "Phone%20"+id[:1])
		}
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var m map[string]any
		json.NewDecoder(res.Body).Decode(&m)
		return res.StatusCode, m
	}
	a, b := "aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"
	shared := cfg.Token
	_, m := call("POST", "/v1/enroll", shared, a, "")
	ta := m["token"].(string)
	_, m = call("POST", "/v1/enroll", shared, b, "")
	tb := m["token"].(string)
	if _, m := call("GET", "/v1/status", ta, a, ""); m["enrolled"] != true {
		t.Fatal(m)
	}
	if _, m := call("GET", "/v1/status", shared, a, ""); m["enrolled"] != false {
		t.Fatal(m)
	}
	// A phone's own token can't read the pairing code or manage phones.
	if c, _ := call("GET", "/v1/pairing", ta, a, ""); c != 403 {
		t.Fatal(c)
	}
	if c, _ := call("DELETE", "/v1/phones/"+b, ta, a, ""); c != 403 {
		t.Fatal(c)
	}
	if c, _ := call("POST", "/v1/phones/"+a, shared, "", `{"label":"Mine"}`); c != 200 || cfg.Phones[0].shown() != "Mine" || cfg.Phones[0].Name != "Phone a" {
		t.Fatal(c, cfg.Phones)
	}

	live := dialPath(t, &Config{Token: ta}, ts, "/v1/phone")
	expect(t, live, `{"on":false,"t":"watch"}`)
	if _, m := call("GET", "/v1/status", shared, "", ""); m["phone"] != "Mine" {
		t.Fatal(m)
	}
	if c, _ := call("DELETE", "/v1/phones/"+a, shared, "", ""); c != 200 {
		t.Fatal(c)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if _, _, err := live.Read(ctx); err == nil || ctx.Err() != nil {
		t.Fatal("the removed phone is still connected", err)
	}
	for token, want := range map[string]int{ta: 401, shared: 401, tb: 200, cfg.Token: 200} {
		if c, _ := call("GET", "/v1/status", token, "", ""); c != want {
			t.Fatal(c, want)
		}
	}
	if c, _ := call("POST", "/v1/leave", tb, b, ""); c != 200 || len(cfg.Phones) != 0 {
		t.Fatal(c, cfg.Phones)
	}
}

func TestEveryRouteNeedsTheToken(t *testing.T) {
	_, _, ts := start(t)
	for _, p := range []string{"/v1/status", "/v1/ws", "/v1/esp/ports", "/v1/phone", "/v1/phone/view", "/v1/phones"} {
		for _, h := range []string{"", "Bearer ", "Bearer wrong"} {
			r, _ := http.NewRequest("GET", ts.URL+p, nil)
			r.Header.Set("Authorization", h)
			res, err := http.DefaultClient.Do(r)
			if err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != 401 {
				t.Errorf("%s with %q: %d", p, h, res.StatusCode)
			}
		}
	}
}

func TestStreamSendsOnlyChangesAndWaitsForAcks(t *testing.T) {
	f, cfg, ts := start(t)
	c := dial(t, cfg, ts)
	seq, jpg := nextFrame(t, c, 2*time.Second)
	img, err := jpeg.Decode(bytes.NewReader(jpg))
	if err != nil || img.Bounds().Dx() != 640 {
		t.Fatal("bad first frame", err)
	}
	r, g, b, _ := img.At(300, 200).RGBA()
	if r>>8 < 190 || g>>8 > 50 || b>>8 > 50 {
		t.Fatalf("colour is wrong: %d %d %d", r>>8, g>>8, b>>8)
	}
	// Never acknowledged: at most two frames may be outstanding.
	f.fill(0, 200, 0)
	if s, _ := nextFrame(t, c, 2*time.Second); s != seq+1 {
		t.Fatal("no second frame")
	}
	f.fill(0, 0, 200)
	say(t, c, `{"t":"ack","seq":1}`)
	say(t, c, `{"t":"ack","seq":2}`)
	if s, _ := nextFrame(t, c, 2*time.Second); s != seq+2 {
		t.Fatal("stream did not resume after acks")
	}
}

func TestStalledPhoneStopsTheStream(t *testing.T) {
	f, cfg, ts := start(t)
	c := dial(t, cfg, ts)
	nextFrame(t, c, time.Second)
	f.fill(1, 1, 1)
	nextFrame(t, c, time.Second)
	f.fill(250, 250, 250)
	if _, b := nextFrame(t, c, 400*time.Millisecond); b != nil {
		t.Fatal("sent a third frame without an ack")
	}
}

func TestHeldButtonIsReleasedOnDisconnect(t *testing.T) {
	f, cfg, ts := start(t)
	c := dial(t, cfg, ts)
	say(t, c, `{"t":"btn","b":"l","d":true}`)
	time.Sleep(100 * time.Millisecond)
	c.CloseNow()
	time.Sleep(200 * time.Millisecond)
	f.mu.Lock()
	defer f.mu.Unlock()
	if n := len(f.events); n != 2 || f.events[1].D || f.events[1].B != "l" {
		t.Fatalf("events: %+v", f.events)
	}
}

func TestPowerAllowsOnlyKnownActions(t *testing.T) {
	f, cfg, ts := start(t)
	post := func(a string) int {
		r, _ := http.NewRequest("POST", ts.URL+"/v1/power", strings.NewReader(`{"action":"`+a+`"}`))
		r.Header.Set("Authorization", "Bearer "+cfg.Token)
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		return res.StatusCode
	}
	if post("format") != 400 || post("sleep") != 200 {
		t.Fatal("wrong status")
	}
	time.Sleep(600 * time.Millisecond)
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.power) != 1 || f.power[0] != "sleep" {
		t.Fatal(f.power)
	}
}

func TestConfigSurvivesReload(t *testing.T) {
	d := t.TempDir()
	a, _ := loadConfig(d)
	b, err := loadConfig(d)
	if err != nil || a.Token != b.Token || a.fingerprint() != b.fingerprint() || len(a.fingerprint()) != 64 {
		t.Fatal("config changed", err)
	}
}

func TestEspReplies(t *testing.T) {
	ok := awaitReply(bufio.NewReader(strings.NewReader("boot noise\r\nHALO OK\r\n")))
	bad := awaitReply(bufio.NewReader(strings.NewReader("HALO ERR no wifi\n")))
	none := awaitReply(bufio.NewReader(strings.NewReader("ets Jun  8 2016\n")))
	if ok != nil || bad == nil || !strings.Contains(bad.Error(), "no wifi") || none == nil {
		t.Fatal(ok, bad, none)
	}
}

func TestScaleKeepsNeutralGrey(t *testing.T) {
	s := Shot{bytes.Repeat([]byte{128, 128, 128, 255}, 1001*701), 1001, 701}
	img := image.NewYCbCr(image.Rect(0, 0, 500, 350), image.YCbCrSubsampleRatio420)
	scaleToYCbCr(s, img)
	c := color.RGBAModel.Convert(img.At(499, 349)).(color.RGBA)
	for _, v := range []uint8{c.R, c.G, c.B} {
		if v < 126 || v > 130 {
			t.Fatal(c)
		}
	}
}

func TestShapeRecoversTransparency(t *testing.T) {
	// clear, solid red, half-transparent white, inverting
	black := []byte{0, 0, 0, 0, 0, 0, 200, 0, 128, 128, 128, 0, 255, 255, 255, 0}
	white := []byte{255, 255, 255, 0, 0, 0, 200, 0, 255, 255, 255, 0, 0, 0, 0, 0}
	raw, err := shapePNG(black, white, 4, 1)
	if err != nil {
		t.Fatal(err)
	}
	img, err := png.Decode(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	want := []color.NRGBA{{}, {200, 0, 0, 255}, {255, 255, 255, 128}, {0, 0, 0, 255}}
	for x, w := range want {
		if got := color.NRGBAModel.Convert(img.At(x, 0)).(color.NRGBA); got != w {
			t.Errorf("pixel %d: %v, want %v", x, got, w)
		}
	}
}

func BenchmarkEncode1440p(b *testing.B) {
	s := Shot{make([]byte, 2560*1440*4), 2560, 1440}
	for i := range s.Pix {
		s.Pix[i] = byte(i * 7 >> 5)
	}
	var e encoder
	for b.Loop() {
		e.encode(s, 1280, 70)
	}
}
