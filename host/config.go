package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	appName     = "Halo"
	defaultPort = 47800
	// Public broker used only to reach the ESP32 from outside the house.
	// Commands are signed, so the broker cannot forge or replay them.
	defaultBroker = "broker.hivemq.com:8883"
)

// Esp holds what the phone and the ESP32 need to trust each other.
type Esp struct {
	ID     string `json:"id"`
	Key    string `json:"key"` // hex, 32 bytes
	Broker string `json:"broker"`
	Method string `json:"method"`          // always "wol"; older versions also had "button"
	Ready  bool   `json:"ready"`           // true once a microcontroller has accepted the settings
	Stale  bool   `json:"stale,omitempty"` // true when the next setup must use a new key
	SSID   string `json:"ssid,omitempty"`  // kept to fill in the settings page
	Pass   string `json:"pass,omitempty"`
}

type Config struct {
	ID    string `json:"id"`
	Token string `json:"token"` // hex, 32 bytes
	Port  int    `json:"port"`
	Cert  string `json:"cert"`
	Key   string `json:"key"`
	Esp   Esp    `json:"esp"`

	Phones []Phone `json:"phones,omitempty"`

	path string
}

func randomHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func loadConfig(dir string) (*Config, error) {
	c := &Config{path: filepath.Join(dir, "config.json")}
	raw, err := os.ReadFile(c.path)
	if err == nil {
		if err := json.Unmarshal(raw, c); err != nil {
			return nil, err
		}
		return c, nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	c.ID, c.Token, c.Port = randomHex(8), randomHex(32), defaultPort
	c.Esp = Esp{ID: randomHex(8), Key: randomHex(32), Broker: defaultBroker, Method: "wol"}
	if err := c.makeCert(); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	return c, c.save()
}

func (c *Config) save() error {
	raw, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	tmp := c.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, c.path)
}

func (c *Config) makeCert() error {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	tpl := &x509.Certificate{
		SerialNumber: big.NewInt(time.Now().UnixNano()),
		Subject:      pkix.Name{CommonName: "halo-host"},
		NotBefore:    time.Now().Add(-24 * time.Hour),
		NotAfter:     time.Now().AddDate(20, 0, 0),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:     []string{"halo-host"},
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, &key.PublicKey, key)
	if err != nil {
		return err
	}
	kder, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return err
	}
	c.Cert = string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}))
	c.Key = string(pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: kder}))
	return nil
}

func (c *Config) tls() (tls.Certificate, error) {
	return tls.X509KeyPair([]byte(c.Cert), []byte(c.Key))
}

// fingerprint is the SHA-256 of the certificate. The app pins it.
func (c *Config) fingerprint() string {
	b, _ := pem.Decode([]byte(c.Cert))
	if b == nil {
		return ""
	}
	sum := sha256.Sum256(b.Bytes)
	return hex.EncodeToString(sum[:])
}

// network lists this PC's usable IPv4 addresses and wired/wireless MACs.
func network() (addrs, macs []string) {
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		name := strings.ToLower(i.Name)
		virtual := false
		for _, v := range []string{"vethernet", "virtualbox", "vmware", "hamachi", "docker", "wsl", "bluetooth"} {
			virtual = virtual || strings.Contains(name, v)
		}
		if virtual {
			continue
		}
		as, _ := i.Addrs()
		for _, a := range as {
			n, ok := a.(*net.IPNet)
			if !ok || n.IP.To4() == nil || n.IP.IsLinkLocalUnicast() {
				continue
			}
			addrs = append(addrs, n.IP.String())
		}
		// A cable without an address yet can still wake the PC, so keep its MAC.
		if len(i.HardwareAddr) == 6 {
			macs = append(macs, i.HardwareAddr.String())
		}
	}
	return addrs, macs
}

// pairing is what a phone needs to use the ESP32.
func (e Esp) pairing() map[string]string {
	return map[string]string{"i": e.ID, "k": e.Key, "b": e.Broker, "w": "wol"}
}

// pairing returns the code the phone scans or pastes. It is a secret.
func (c *Config) pairing() string {
	host, _ := os.Hostname()
	addrs, macs := network()
	p := map[string]any{
		"v": 1, "id": c.ID, "n": host, "a": addrs, "p": c.Port,
		"f": c.fingerprint(), "t": c.Token, "m": macs,
	}
	if c.Esp.Ready {
		p["e"] = c.Esp.pairing()
	}
	raw, _ := json.Marshal(p)
	return "halo:" + base64.RawURLEncoding.EncodeToString(raw)
}
