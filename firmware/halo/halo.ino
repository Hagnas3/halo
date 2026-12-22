// Halo power switch for ESP32. It turns the PC on with a Wake-on-LAN packet or
// by pressing the power button through a relay or optocoupler.
//
// Settings arrive over USB from the Halo desktop app, so there is nothing to
// edit in this file.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiUdp.h>
#include <mbedtls/md.h>
#include <time.h>

#include "protocol.h"

static void sha256(const uint8_t *data, size_t len, uint8_t out[32]) {
  mbedtls_md(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), data, len, out);
}

struct Settings {
  String ssid, pass, id, key, host, method, macs, pc;
  uint16_t port = 8883, pcPort = 47800;
  int pin = -1;
  bool ready() const { return ssid.length() && id.length() && key.length(); }
};

static Settings cfg;
static Preferences prefs;
static WiFiClientSecure net;
static PubSubClient mqtt(net);
static halo::Gate gate(halo::hexHmac<sha256>);
static String cmdTopic, stateTopic;
static uint32_t nextConnect = 0, nextState = 0;

static bool clockReady() { return time(nullptr) > 1700000000; }

static void loadSettings() {
  prefs.begin("halo", true);
  cfg.ssid = prefs.getString("ssid");
  cfg.pass = prefs.getString("pass");
  cfg.id = prefs.getString("id");
  cfg.key = prefs.getString("key");
  cfg.host = prefs.getString("host");
  cfg.port = prefs.getUShort("port", 8883);
  cfg.method = prefs.getString("method", "wol");
  cfg.macs = prefs.getString("macs");
  cfg.pc = prefs.getString("pc");
  cfg.pcPort = prefs.getUShort("pcport", 47800);
  cfg.pin = prefs.getInt("pin", -1);
  prefs.end();
}

static void saveSettings() {
  prefs.begin("halo", false);
  prefs.putString("ssid", cfg.ssid);
  prefs.putString("pass", cfg.pass);
  prefs.putString("id", cfg.id);
  prefs.putString("key", cfg.key);
  prefs.putString("host", cfg.host);
  prefs.putUShort("port", cfg.port);
  prefs.putString("method", cfg.method);
  prefs.putString("macs", cfg.macs);
  prefs.putString("pc", cfg.pc);
  prefs.putUShort("pcport", cfg.pcPort);
  prefs.putInt("pin", cfg.pin);
  prefs.end();
}

static void applySettings() {
  gate.setKey(cfg.key.c_str());
  cmdTopic = "halo/" + cfg.id + "/cmd";
  stateTopic = "halo/" + cfg.id + "/state";
  if (cfg.method == "button" && cfg.pin >= 0) {
    digitalWrite(cfg.pin, LOW);  // set the level first, so the pin never pulses
    pinMode(cfg.pin, OUTPUT);
  }
  mqtt.setServer(cfg.host.c_str(), cfg.port);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(cfg.ssid.c_str(), cfg.pass.c_str());
}

static void publishState(const char *what, const std::string &nonce) {
  if (!clockReady()) return;
  mqtt.publish(stateTopic.c_str(), gate.state(what, time(nullptr), nonce).c_str(), true);
}

static IPAddress broadcastAddress() {
  IPAddress ip = WiFi.localIP(), mask = WiFi.subnetMask(), all;
  for (int i = 0; i < 4; i++) all[i] = ip[i] | (uint8_t)~mask[i];
  return all;
}

// Asks the Halo helper on the PC whether it is running. Pressing the power
// button of a PC that is already on would put it to sleep.
static bool pcAwake() {
  WiFiUDP udp;
  if (!cfg.pc.length() || !udp.begin(47801)) return false;
  String ask = "halo?" + cfg.pc, want = "halo!" + cfg.pc;
  bool awake = false;
  for (int i = 0; i < 3 && !awake; i++) {
    udp.beginPacket(broadcastAddress(), cfg.pcPort);
    udp.print(ask);
    udp.endPacket();
    for (uint32_t t = millis(); millis() - t < 400 && !awake; delay(10))
      if (udp.parsePacket() > 0) awake = udp.readString() == want;
  }
  udp.stop();
  return awake;
}

static bool sendWake() {
  WiFiUDP udp;
  IPAddress all = broadcastAddress();
  bool sent = false;
  for (int round = 0; round < 3; round++) {
    for (int from = 0; from < (int)cfg.macs.length(); from += 18) {
      uint8_t packet[102];
      if (!halo::magicPacket(cfg.macs.substring(from, from + 17).c_str(), packet)) continue;
      udp.beginPacket(all, 9);
      udp.write(packet, sizeof packet);
      sent |= udp.endPacket() == 1;
    }
    delay(100);
  }
  return sent;
}

static bool pressButton(uint32_t ms) {
  if (cfg.pin < 0) return false;
  digitalWrite(cfg.pin, HIGH);
  delay(ms);
  digitalWrite(cfg.pin, LOW);
  return true;
}

static void onMessage(char *, uint8_t *data, unsigned int len) {
  if (!clockReady()) return;
  halo::Command c = gate.open(std::string((char *)data, len), time(nullptr));
  if (!c.ok) return;
  if (c.action == "on" && pcAwake()) {
    publishState("already", c.nonce);
    return;
  }
  bool ok = false;
  if (c.action == "ping") ok = true;
  if (c.action == "on") ok = cfg.method == "button" ? pressButton(300) : sendWake();
  // Holding the button for six seconds forces a frozen PC off.
  if (c.action == "off") ok = cfg.method == "button" && pressButton(6000);
  publishState(ok ? "done" : "fail", c.nonce);
}

static volatile uint8_t dropReason = 0;

// Says why joining Wi-Fi failed, in words the person can act on.
static String whyNoWifi(const String &ssid) {
  uint8_t reason = dropReason;
  WiFi.disconnect();
  delay(100);
  int n = WiFi.scanNetworks(), best = -1;
  for (int i = 0; i < n; i++)
    if (WiFi.SSID(i) == ssid && (best < 0 || WiFi.RSSI(i) > WiFi.RSSI(best))) best = i;
  String why;
  if (best < 0) {
    why = "it can't see a 2.4 GHz network called \"" + ssid + "\" (it sees " + String(n < 0 ? 0 : n) + " others)";
  } else {
    bool password = reason == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT || reason == WIFI_REASON_HANDSHAKE_TIMEOUT ||
                    reason == WIFI_REASON_AUTH_FAIL || reason == WIFI_REASON_AUTH_EXPIRE || reason == WIFI_REASON_MIC_FAILURE;
    why = password ? "it found the network, but the password was probably wrong" : "it found the network, but the router refused it";
    why += " (reason " + String(reason) + ", security " + String((int)WiFi.encryptionType(best)) + ", signal " + String(WiFi.RSSI(best)) +
           ", channel " + String(WiFi.channel(best)) + ")";
  }
  WiFi.scanDelete();
  return why;
}

static void readUsb(Stream &usb, String &line) {
  while (usb.available()) {
    char ch = usb.read();
    if (ch != '\n') {
      if (line.length() < 1024) line += ch;
      continue;
    }
    JsonDocument d;
    bool bad = deserializeJson(d, line) || d["halo"] != 1;
    line = "";
    if (bad) continue;
    Settings n;
    n.ssid = d["ssid"].as<String>();
    n.pass = d["pass"].as<String>();
    n.id = d["id"].as<String>();
    n.key = d["key"].as<String>();
    n.method = d["method"].as<String>();
    n.macs = d["macs"].as<String>();
    n.pc = d["pc"].as<String>();
    n.pcPort = d["pcport"] | 47800;
    n.pin = d["pin"] | -1;
    String broker = d["broker"].as<String>();
    int colon = broker.lastIndexOf(':');
    n.host = colon > 0 ? broker.substring(0, colon) : broker;
    n.port = colon > 0 ? broker.substring(colon + 1).toInt() : 8883;
    if (n.method == "button" && (n.pin < 0 || !digitalPinCanOutput(n.pin))) {
      usb.println("HALO ERR that pin can't be used as an output");
      continue;
    }
    mqtt.disconnect();
    WiFi.disconnect();
    cfg = n;
    dropReason = 0;
    applySettings();
    uint32_t start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < 25000) delay(100);
    if (WiFi.status() != WL_CONNECTED) {
      usb.println("HALO ERR " + whyNoWifi(n.ssid));
      loadSettings();
      if (cfg.ready()) applySettings();
      continue;
    }
    saveSettings();
    usb.println("HALO OK");
  }
}

void setup() {
  Serial.setRxBufferSize(1024);
  Serial.begin(115200);
#if ARDUINO_USB_CDC_ON_BOOT
  // Boards with two USB sockets: accept settings on either one.
  Serial0.setRxBufferSize(1024);
  Serial0.begin(115200);
#endif
  // Commands are signed and state is signed, so the broker is not trusted with
  // anything. That is why its certificate isn't checked here.
  net.setInsecure();
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) {
    // Our own disconnects say nothing about the network.
    uint8_t r = info.wifi_sta_disconnected.reason;
    if (r != WIFI_REASON_ASSOC_LEAVE) dropReason = r;
  }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFi.setMinSecurity(WIFI_AUTH_WPA_PSK);  // some routers still use mixed WPA/WPA2
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(30);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  loadSettings();
  if (cfg.ready()) applySettings();
}

void loop() {
  static String usbLine;
  readUsb(Serial, usbLine);
#if ARDUINO_USB_CDC_ON_BOOT
  static String uartLine;
  readUsb(Serial0, uartLine);
#endif
  if (cfg.ready() && WiFi.status() == WL_CONNECTED) {
    if (mqtt.connected()) {
      mqtt.loop();
      if ((int32_t)(millis() - nextState) >= 0) {
        nextState = millis() + 30000;
        publishState("online", "");
      }
    } else if ((int32_t)(millis() - nextConnect) >= 0) {
      nextConnect = millis() + 5000;
      String client = "halo-" + cfg.id + "-" + String((uint32_t)esp_random(), HEX);
      if (mqtt.connect(client.c_str())) {
        mqtt.subscribe(cmdTopic.c_str(), 1);
        nextState = millis();
      }
    }
  }
  delay(5);
}
