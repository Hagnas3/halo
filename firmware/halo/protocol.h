// The part of Halo that decides whether a command is genuine. It has no
// Arduino code in it, so it can be tested on a computer.
//
//   command  cmd|<on|off|ping>|<unix seconds>|<nonce>|<hmac>
//   state    state|<online|done|already|fail>|<unix seconds>|<nonce or ->|<hmac>
//
// The HMAC-SHA256 (hex) covers everything before its own separator.
#pragma once
#include <stdint.h>
#include <stdlib.h>
#include <string>

namespace halo {

typedef std::string (*HmacFn)(const std::string &key, const std::string &message);

const int64_t kWindow = 90;  // seconds a command stays valid

typedef void (*Sha256Fn)(const uint8_t *data, size_t len, uint8_t out[32]);

// HMAC-SHA256 as lowercase hex. It is written out here because the ESP32
// libraries renamed theirs between versions.
template <Sha256Fn sha256>
std::string hexHmac(const std::string &key, const std::string &msg) {
  uint8_t block[64] = {0}, digest[32];
  if (key.size() > 64)
    sha256((const uint8_t *)key.data(), key.size(), block);
  else
    for (size_t i = 0; i < key.size(); i++) block[i] = key[i];
  std::string inner, outer;
  for (uint8_t b : block) {
    inner += (char)(b ^ 0x36);
    outer += (char)(b ^ 0x5c);
  }
  inner += msg;
  sha256((const uint8_t *)inner.data(), inner.size(), digest);
  outer.append((const char *)digest, 32);
  sha256((const uint8_t *)outer.data(), outer.size(), digest);
  static const char *digits = "0123456789abcdef";
  std::string out;
  for (uint8_t b : digest) {
    out += digits[b >> 4];
    out += digits[b & 15];
  }
  return out;
}

inline bool sameText(const std::string &a, const std::string &b) {
  if (a.size() != b.size()) return false;
  unsigned char diff = 0;
  for (size_t i = 0; i < a.size(); i++) diff |= a[i] ^ b[i];
  return diff == 0;
}

struct Command {
  bool ok = false;
  std::string action, nonce;
};

class Gate {
 public:
  Gate(HmacFn hmac) : hmac_(hmac) {}
  void setKey(const std::string &key) { key_ = key; }

  Command open(const std::string &msg, int64_t now) {
    Command c;
    size_t cut = msg.rfind('|');
    if (cut == std::string::npos || msg.size() > 256 || key_.empty()) return c;
    std::string body = msg.substr(0, cut);
    if (!sameText(hmac_(key_, body), msg.substr(cut + 1))) return c;
    if (body.compare(0, 4, "cmd|") != 0) return c;
    size_t a = body.find('|', 4);
    size_t b = a == std::string::npos ? a : body.find('|', a + 1);
    if (b == std::string::npos) return c;
    int64_t ts = strtoll(body.substr(a + 1, b - a - 1).c_str(), nullptr, 10);
    if (ts < now - kWindow || ts > now + kWindow) return c;
    std::string nonce = body.substr(b + 1);
    if (nonce.size() < 8) return c;
    for (const Seen &s : seen_)
      if (s.nonce == nonce) return c;
    // Reuse only slots that are too old to be replayed. If a burst fills them
    // all, refuse, so that no command can ever run twice.
    for (Seen &s : seen_) {
      if (s.nonce.empty() || s.ts < now - kWindow) {
        s.nonce = nonce;
        s.ts = ts;
        c.ok = true;
        c.action = body.substr(4, a - 4);
        c.nonce = nonce;
        return c;
      }
    }
    return c;
  }

  std::string state(const std::string &what, int64_t now, const std::string &nonce) {
    std::string body = "state|" + what + "|" + std::to_string((long long)now) + "|" + (nonce.empty() ? "-" : nonce);
    return body + "|" + hmac_(key_, body);
  }

 private:
  struct Seen {
    std::string nonce;
    int64_t ts = 0;
  };
  HmacFn hmac_;
  std::string key_;
  Seen seen_[32];
};

// Builds the 102-byte Wake-on-LAN packet. Returns false for a malformed MAC.
inline bool magicPacket(const std::string &mac, uint8_t out[102]) {
  if (mac.size() != 17) return false;
  uint8_t m[6];
  for (int i = 0; i < 6; i++) {
    char *end;
    std::string part = mac.substr(i * 3, 2);
    m[i] = (uint8_t)strtol(part.c_str(), &end, 16);
    if (*end) return false;
  }
  for (int i = 0; i < 6; i++) out[i] = 0xFF;
  for (int i = 0; i < 96; i++) out[6 + i] = m[i % 6];
  return true;
}

}  // namespace halo
