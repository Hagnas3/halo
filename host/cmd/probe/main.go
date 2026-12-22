// probe connects like the app does, saves one frame and can run a few inputs.
// It is a development aid: probe <pairing code> <out.jpg> [json events...]
package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/coder/websocket"
)

func main() {
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(strings.TrimSpace(os.Args[1]), "halo:"))
	if err != nil {
		log.Fatal(err)
	}
	var p struct {
		P    int
		F, T string
	}
	json.Unmarshal(raw, &p)
	hc := &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{
		InsecureSkipVerify: true, // replaced by the pinned fingerprint below
		VerifyPeerCertificate: func(c [][]byte, _ [][]*x509.Certificate) error {
			if s := sha256.Sum256(c[0]); hex.EncodeToString(s[:]) != p.F {
				return errors.New("wrong certificate")
			}
			return nil
		}}}}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	c, _, err := websocket.Dial(ctx, fmt.Sprintf("wss://127.0.0.1:%d/v1/ws", p.P), &websocket.DialOptions{
		HTTPClient: hc, HTTPHeader: http.Header{"Authorization": {"Bearer " + p.T}}})
	if err != nil {
		log.Fatal(err)
	}
	defer c.CloseNow()
	c.SetReadLimit(16 << 20)
	go func() {
		for _, e := range os.Args[3:] {
			c.Write(ctx, websocket.MessageText, []byte(e))
			time.Sleep(150 * time.Millisecond)
		}
	}()
	end := time.After(time.Duration(len(os.Args)-3)*150*time.Millisecond + 2*time.Second)
	frames, bytes := 0, 0
	for {
		select {
		case <-end:
			fmt.Println("frames", frames, "KB", bytes/1024)
			return
		default:
		}
		k, b, err := c.Read(ctx)
		if err != nil {
			fmt.Println("frames", frames, "KB", bytes/1024, err)
			return
		}
		if k == websocket.MessageText {
			fmt.Println(string(b))
			continue
		}
		frames++
		bytes += len(b)
		os.WriteFile(os.Args[2], b[8:], 0o600)
		c.Write(ctx, websocket.MessageText, []byte(fmt.Sprintf(`{"t":"ack","seq":%d}`, binary.BigEndian.Uint32(b))))
	}
}
