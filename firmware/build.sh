#!/usr/bin/env bash
# Builds Halo's program for every supported board and puts the images where the
# Windows helper picks them up (host/boards). Needs arduino-cli with the ESP32
# core 4 (Espressif) and the libraries PubSubClient and ArduinoJson.
set -euo pipefail
cd "$(dirname "$0")"
out=../host/boards
core=$(arduino-cli config get directories.data)/packages/esp32/hardware/esp32
core=$core/$(ls "$core" | sort -V | tail -1)
work=${WORK:-$(mktemp -d)}
mkdir -p "$out"

build() { # name, board options
  arduino-cli compile --fqbn "$2" --build-path "$work/$1" halo >"$work/$1.log" 2>&1 || { cat "$work/$1.log"; exit 1; }
  gzip -9nc "$work/$1/halo.ino.bin" >"$out/$1-app.gz"
  if [ "$1" != nano ]; then # the Nano ESP32 keeps Arduino's own bootloader
    gzip -9nc "$work/$1/halo.ino.bootloader.bin" >"$out/$1-boot.gz"
  fi
  echo "$1: $(stat -c %s "$work/$1/halo.ino.bin") bytes"
}

usb=CDCOnBoot=cdc,PartitionScheme=min_spiffs
boards="
esp32   esp32:esp32:esp32:PartitionScheme=min_spiffs,FlashMode=dio,FlashFreq=40
esp32s2 esp32:esp32:esp32s2:$usb,FlashMode=dio
esp32s3 esp32:esp32:esp32s3:$usb,FlashMode=dio
esp32c3 esp32:esp32:esp32c3:$usb,FlashMode=dio
esp32c5 esp32:esp32:esp32c5:$usb,FlashMode=dio
esp32c6 esp32:esp32:esp32c6:$usb,FlashMode=dio
nano    esp32:esp32:nano_nora
"
export -f build
export work out
echo "$boards" | sed '/^$/d' | xargs -P 4 -L 1 bash -euc 'build "$@"' _

gzip -9nc "$work/esp32/halo.ino.partitions.bin" >"$out/partitions.gz"
gzip -9nc "$core/tools/partitions/boot_app0.bin" >"$out/start.gz"
ls -l "$out"
