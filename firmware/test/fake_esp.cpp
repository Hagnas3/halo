// Stands in for the ESP32 on a computer, using the firmware's own checks.
// Reads command lines on stdin and prints state lines on stdout.
//   mosquitto_sub -t halo/ID/cmd | fake_esp KEY "command that starts the PC" | mosquitto_pub -l -r -t halo/ID/state
#include <openssl/hmac.h>
#include <poll.h>
#include <stdio.h>
#include <time.h>
#include <unistd.h>
#include <iostream>
#include "../halo/protocol.h"
static std::string hm(const std::string &k, const std::string &m) {
  unsigned char d[32]; unsigned n; char h[65];
  HMAC(EVP_sha256(), k.data(), k.size(), (const unsigned char *)m.data(), m.size(), d, &n);
  for (int i = 0; i < 32; i++) sprintf(h + 2 * i, "%02x", d[i]);
  return h;
}
int main(int argc, char **argv) {
  if (argc < 3) return 1;
  halo::Gate gate(hm);
  gate.setKey(argv[1]);
  std::cin.sync_with_stdio(false);
  time_t beat = 0;
  std::string line;
  for (;;) {
    if (time(nullptr) - beat >= 10) {
      beat = time(nullptr);
      printf("%s\n", gate.state("online", beat, "").c_str());
      fflush(stdout);
    }
    pollfd p{0, POLLIN, 0};
    if (poll(&p, 1, 1000) <= 0) continue;
    if (!std::getline(std::cin, line)) return 0;
    halo::Command c = gate.open(line, time(nullptr));
    fprintf(stderr, "%s -> %s\n", line.c_str(), c.ok ? c.action.c_str() : "refused");
    if (!c.ok) continue;
    bool ok = c.action != "on" || system(argv[2]) == 0;
    printf("%s\n", gate.state(ok ? "done" : "fail", time(nullptr), c.nonce).c_str());
    fflush(stdout);
  }
}
