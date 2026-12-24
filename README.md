# Halo

Turns your Windows PC on and controls it from your Android phone, at home or away. It can also show and control the phone on the PC, and each can browse the other's files.

## Get Halo

| | |
|---|---|
| **[Halo for Android](https://github.com/Hagnas3/halo/raw/updates/Halo.apk)** | Open the downloaded `Halo.apk`. Android asks whether the browser may install apps: allow it, go back, and choose Install. |
| **[Halo for Windows](https://github.com/Hagnas3/halo/raw/updates-windows/Halo-Windows.zip)** | Right-click the downloaded file, choose **Extract All**, and keep the folder somewhere it can stay. Open **HaloApp**. If Windows says it protected your PC, choose **More info**, then **Run anyway**. |

Then, on the PC, open Settings with the gear, choose **Set up**, and scan the code under **Pair a phone** with Halo on the phone. Halo updates itself from here on.

To turn the PC on from the phone you also need a small microcontroller, such as an ESP32. In the PC's Settings, **Set up PC remote turn on** checks the PC, puts Halo's program on the microcontroller and explains each step.

# For developers

- `app/` Flutter app (Android, iOS, Windows, macOS, Linux). Add a section in `app/lib/sections.dart`.
- `host/` Go helper that runs on the Windows PC: screen, mouse, keyboard and power.
- `firmware/` The microcontroller's program (Arduino).
- `game/` Gravelight, the game behind the card on the PC. See [The game](#the-game).

## Build

1. **Build.** On the PC, run `powershell -ExecutionPolicy Bypass -File build.ps1` (add `-Apk` for the phone app). Results go to `dist/`. Flutter must be 3.47 or newer (`flutter upgrade`).
2. **PC.** Open `dist/Halo for Windows/HaloApp.exe`, open Settings with the gear, choose **Set up** and allow the Windows prompt.
3. **Microcontroller.** Halo's Settings on the PC put the program on it. The images are in `host/boards`; after changing `firmware/halo`, raise `kVersion` there and `firmwareVersion` in `host/boards.go`, and run `firmware/build.sh`.
4. **Phone.** Install `dist/Halo.apk` and scan the code.

The Android app is signed with the debug key of the computer that built it. To update over an earlier install, build with the same `~/.android/debug.keystore`.

## Releasing an update

1. Raise the version in `app/pubspec.yaml` (both numbers), `app/lib/version.dart`, `host/version.go` and `game/version.go`.
2. Build the APK with the same signing key as before, or phones will refuse it.
3. Run `./publish.sh`. It puts the APK and its checksum on the `updates` branch, where **Settings > Check for updates** finds them. That branch only ever holds the newest version.
4. Push to `main`. GitHub tests and builds the Windows app and puts it on the `updates-windows` branch, where the desktop app finds it the same way.

## The game

Gravelight is an action RPG for the PC: four classes, one shared skill tree, five lands with a boss each, and an endless mode after them. It is a program of its own, `Gravelight.exe`, which Halo only opens. The game is plain JavaScript with [three.js](https://threejs.org) in `game/web`, and a small Go program puts it in a window (WebView2) and writes the save.

- **Without Halo:** the first time Halo opens the game, it installs itself in `%LOCALAPPDATA%\Programs\Gravelight` with an entry in the Start menu, and it can be removed in the Windows settings under Apps. When a newer Halo brings a newer game, it is taken over at the next start, from wherever that is (`install.go`). On a PC without Halo, download [Gravelight.exe](https://github.com/Hagnas3/halo/raw/updates-windows/Gravelight.exe) and open it. It runs from any folder and installs nothing, and it does not update itself.
- **Work on it:** run `go run . -dev web` in `game/` and open the address it prints. Changes show after a reload, without a build.
- **Saves** are in `%APPDATA%\Gravelight\save.json`, with the version before it in `save.json.bak`. Updating or removing Halo leaves them alone.
- **Controllers** (`pad.js`): Xbox, PlayStation and Switch controllers work in the game and in every window. The left stick walks, the right one aims, and without it the character aims at whoever is in front. The button names on the screen follow what was used last.
- **Playing together** (`party.js`, `lobby.js`): up to four people on one screen, one of them on the keyboard if you like. Choose "Play together" on the title or in the menu, then press A on each controller. The path and the braziers are the host's. Everybody keeps their own character, gear and level, friends far below the host fight with borrowed strength, and whoever falls gets up when a friend stands next to them. In the code `G.player` is always the one who acts right now, and `G.players` are all of them.
- **Models, effects and sounds** are made in code. The pixel look is an effect over the whole picture (`gfx.js`), and items, skills and runes are drawn as text grids in `sprites.js`. The fonts are Jersey 15 and Jacquard 24 (SIL Open Font License), and three.js is under the MIT licence. Both licences are next to the files. How bodies move, hold weapons and block is in `moves.js`, what they carry in `arms.js`. Enemies are in `foes.js` and `horde.js`, their figures in `rigs.js` and `figures.js`. How a character's gear is compared is in `worth.js`. The lands are laid out in `world.js`. Trees, plants, ruins and wagons are in `scenery.js`, and what stands together, the roads and the creeks in `sites.js`.
- **Phone:** controls go through `G.input` in `game.js`, so touch controls can be added there.

To remove the game and keep everything else, delete `game/`, `app/lib/ui/game.dart` and its lines in `app/lib/sections.dart` and `app/lib/shell.dart`, the three game steps and both copies of `game/Gravelight.exe` in `.github/workflows/windows.yml`, and the game's lines in `build.ps1`. Halo 1.7.0 (commit `586fe6a`) is the last version without it.

## Turning the PC on

The microcontroller sends a network signal (Wake-on-LAN). It must keep power while the PC is off, best from a phone charger. The PC needs a network cable, Wake-on-LAN enabled in the BIOS and in the network adapter's settings, and Windows Fast Startup turned off. Halo reads the motherboard, the adapter and Fast Startup from Windows (`host/wake_windows.go`) and shows steps for Gigabyte, ASUS, MSI, ASRock, Biostar, Dell, HP and Lenovo, and general ones for the rest. It can't read BIOS settings.

Halo's program runs on ESP32, ESP32-S2, S3, C3, C5 and C6 boards with at least 4 MB of flash, and on the Arduino Nano ESP32, which keeps Arduino's own bootloader. It doesn't run on the ESP8266, ESP32-C2, ESP32-H2 or ESP32-P4, nor on boards from other makers such as the Raspberry Pi Pico.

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

    cd host && go test ./...   # HALO_QEMU=<folder with xtensa/qemu> also tries an emulated board
    cd app && HALO_HOST_BIN=/path/to/halo-host flutter test
    cd firmware && g++ -std=c++17 test/protocol_test.cpp -lcrypto -o t && ./t

On Linux or macOS, `halo-host run` serves a drawn test screen, for working on the app without Windows.

## Known limits

- No sound or clipboard yet.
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

## Fingerprint lock

The phone app asks for the fingerprint, or the phone's PIN, once each time it is
launched. It can be switched off in Settings. It keeps others out of the app; it
doesn't encrypt the pairing.

## Files

**The PC's files on the phone.** The helper answers `/v1/files` for paired phones.
It runs each request in a second copy of itself as the signed-in Windows user, so
a phone never gets more than that user may open, and nothing while the PC is
locked. Halo's own keys are left out. Deleted files go to the Recycle Bin where
the drive has one.

**The phone's files on the PC.** Off until the user allows access to files and
turns it on under Share this phone. `FilesService.kt` then keeps a line open to
each paired PC, so nothing listens on the phone. Only the desktop app on that PC
can use it (`/v1/phones/{id}/files` answers this PC only), and only inside the
phone's shared storage. Deleted things move to a hidden folder, `.Halo bin`, and
stay there until they are restored or the bin is emptied from the PC.

Copies never replace a file: they get a number instead.
