// g++ -std=c++17 test/protocol_test.cpp -lcrypto -o /tmp/t && /tmp/t
#include <openssl/hmac.h>
#include <stdio.h>
#include "../src/protocol.h"
static std::string hm(const std::string &k, const std::string &m) {
  unsigned char d[32]; unsigned n; char h[65];
  HMAC(EVP_sha256(), k.data(), k.size(), (const unsigned char *)m.data(), m.size(), d, &n);
  for (int i = 0; i < 32; i++) sprintf(h + 2 * i, "%02x", d[i]);
  return h;
}
static int bad = 0;
#define CHECK(x) do { if (!(x)) { bad++; printf("FAILED line %d: %s\n", __LINE__, #x); } } while (0)
static std::string sign(const std::string &k, const std::string &b) { return b + "|" + hm(k, b); }
int main() {
  halo::Gate g(hm);
  int64_t t = 1800000000;
  std::string good = sign("k", "cmd|on|1800000000|abcdef0123456789");
  CHECK(!g.open(good, t).ok);  // no key set yet
  g.setKey("k");
  CHECK(!g.open(sign("x", "cmd|on|1800000000|abcdef0123456789"), t).ok);
  halo::Command c = g.open(good, t + 5);
  CHECK(c.ok && c.action == "on" && c.nonce == "abcdef0123456789");
  CHECK(!g.open(good, t + 6).ok);    // replay
  CHECK(!g.open(good, t + 500).ok);  // stale
  CHECK(!g.open(sign("k", "cmd|on|1799999000|bbbbbbbbbb"), t).ok);
  CHECK(!g.open(sign("k", "cmd|on|1800001000|cccccccccc"), t).ok);
  CHECK(!g.open(sign("k", "cmd|on|1800000000|"), t).ok);
  CHECK(!g.open(g.state("done", t, "abcdefgh12"), t).ok);  // state is not a command
  CHECK(!g.open("", t).ok); CHECK(!g.open("|", t).ok); CHECK(!g.open("cmd|on", t).ok);
  // A full table refuses new commands instead of forgetting old ones.
  int accepted = 0;
  for (int i = 0; i < 50; i++) accepted += g.open(sign("k", "cmd|ping|1800000000|nonce-" + std::to_string(1000 + i)), t).ok;
  CHECK(accepted == 31);
  CHECK(!g.open(good, t).ok);
  CHECK(g.open(sign("k", "cmd|ping|1800000200|later-nonce"), t + 200).ok);
  uint8_t p[102];
  CHECK(halo::magicPacket("a1:b2:c3:d4:e5:f6", p) && p[5] == 0xFF && p[6] == 0xA1 && p[101] == 0xF6);
  CHECK(!halo::magicPacket("a1:b2:c3:d4:e5:zz", p)); CHECK(!halo::magicPacket("", p));
  // Shared with the app's tests.
  printf("vector %s\n", sign("00ff", "cmd|on|1800000000|0011223344556677").c_str());
  puts(bad ? "FAIL" : "ok");
  return bad;
}
