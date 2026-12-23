# Halo

A personal app for phone and desktop. Its first section turns your PC on and controls it from your phone.

- `app/` Flutter app (Android, iOS, Windows, macOS, Linux). Add a section in `app/lib/sections.dart`.
- `host/` Go helper that runs on the Windows PC: screen, mouse, keyboard and power.
- `firmware/` ESP32 power switch (Arduino).

## Set up

1. **Build.** On the PC, run `powershell -ExecutionPolicy Bypass -File build.ps1` (add `-Apk` for the phone app). Results go to `dist/`. Flutter must be 3.47 or newer (`flutter upgrade`).
2. **PC.** Open `dist/Halo for Windows/HaloApp.exe`, open Settings with the gear, choose **Set up** and allow the Windows prompt.
3. **ESP32.** Put the firmware on it once: open https://espressif.github.io/esptool-js/ in Chrome or Edge, connect, and flash the `Halo-esp32*.bin` file for your chip at address `0x0`. To build it yourself, open `firmware/halo/halo.ino` in Arduino with the ESP32 core 4 (Espressif) and the libraries PubSubClient and ArduinoJson. **Arduino Nano ESP32:** don't use that page or a full image, because the board has its own bootloader. Upload `halo.ino` from Arduino with the board set to "Arduino Nano ESP32" instead (`arduino-cli upload --fqbn esp32:esp32:nano_nora`). Then choose **Turning on** in Halo's Settings on the PC.
4. **Phone.** Install `dist/Halo.apk` and scan the code. Pair after the ESP32 step, because the code carries its key.

The Android app is signed with the debug key of the computer that built it. To update over an earlier install, build with the same `~/.android/debug.keystore`.

## Releasing an update

1. Raise the version in `app/pubspec.yaml` (both numbers), `app/lib/version.dart` and `host/version.go`.
2. Build the APK with the same signing key as before, or phones will refuse it.
3. Run `./publish.sh`. It puts the APK and its checksum on the `updates` branch, where **Settings > Check for updates** finds them. That branch only ever holds the newest version.
4. Push to `main`. GitHub tests and builds the Windows app and puts it on the `updates-windows` branch, where the desktop app finds it the same way.

## Turning the PC on

The ESP32 must keep power while the PC is off. Many motherboards keep some USB ports powered; otherwise use a phone charger.

- **Network signal (Wake-on-LAN).** No wiring. The PC needs a network cable, Wake-on-LAN enabled in the BIOS and in the network adapter's settings, and Windows Fast Startup turned off.
- **Power button wire.** Works with any PC. An optocoupler (such as a PC817 with a 330 Ω resistor on the ESP32 side) or a relay goes across the motherboard's two PWR_SW pins, next to the case button. Never connect an ESP32 pin straight to the motherboard.

Before it acts, the ESP32 asks whether the PC is already awake, because pressing the button of a running PC puts it to sleep.

## Away from home

Turning on works anywhere: phone and ESP32 meet at an MQTT broker (`broker.hivemq.com` unless changed). To see and control the screen, install Tailscale on the PC and phone, and connect once at home while both have it on: Halo learns the PC's Tailscale address by itself. Don't forward the port on your router.

## Security

- The pairing code gives full control of the PC. Treat it like a password.
- The phone pins the helper's certificate and sends a 256-bit token. The pairing code holds a shared one, which each phone trades for its own, so removing a phone on the PC shuts out that phone (and makes older pairing codes useless). The ESP32 has a separate key, which changes the next time it is set up after a removal. All traffic is encrypted.
- ESP32 commands are signed, expire after 90 seconds and run once. The broker can see when a command is sent, but can't forge one.
- The firewall rule accepts only the local network and Tailscale addresses.
- Updates come from this project over HTTPS. Android also checks the signing key. Windows has no such check, so whoever can push to this project can change what runs on your PC: protect the GitHub account with two-factor sign-in.
- The helper runs as SYSTEM, which Windows requires for showing the sign-in screen.

## Tests

    cd host && go test ./...
    cd app && HALO_HOST_BIN=/path/to/halo-host flutter test
    cd firmware && g++ -std=c++17 test/protocol_test.cpp -lcrypto -o t && ./t

On Linux or macOS, `halo-host run` serves a drawn test screen, for working on the app without Windows.

## Known limits

- No sound, clipboard or file transfer yet.
- Some full-screen games show a black picture. Borderless window mode helps.
- Ctrl+Alt+Del can't be sent.

## The phone on the PC

The phone can share its screen with a paired PC (Share this phone, then Start
sharing). The desktop app shows it under Phone. The phone connects out to the
helper with the same pinned certificate and token as everything else, so nothing
listens on the phone. Only the desktop app on that PC can open the picture
(`/v1/phone/view` answers this PC only), and frames are made only while it is open.

Android asks before every share and shows a notification with a Stop button.
Control is separate and off by default: it is an accessibility service
(`ControlService.kt`) that the user switches on in Android's settings, and it
acts only on input that arrives while the screen is shared.
