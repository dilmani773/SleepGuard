# SleepGuard prototype firmware (wearable_ble)

Bench prototype firmware, written by the team's hardware member and handed over in December 2026.
Hiyumi and Shashika maintain it from now on.

**Current version: 0.1.0.** Change `FW_VERSION` in `wearable_ble.ino` on every change and add a
line to the version history below. Results must record which firmware made the data.

## What it does

Reads two MAX30102 sensors (wrist and finger) through a TCA9548A I2C multiplexer, works out
pulse rate and SpO2 with the Maxim example algorithm (4 s buffer, 25 samples/s, updated every second),
and sends one line per second over BLE (Nordic UART Service, device name `Wearable`):

```
W:72,97 F:74,98     wrist HR 72, SpO2 97; finger HR 74, SpO2 98  (HR first, then SpO2)
--                  no valid value this second
NC                  no skin contact
ERR                 sensor not found at startup
ERR:MUX / ERR:NO_SENSORS   startup errors
```

`ml/scripts/ble_logger.py` records these lines on a laptop into the agreed CSV format.

## Hardware

| Part | Notes |
|---|---|
| ESP32-C3 SuperMini | Board setting: ESP32C3 Dev Module |
| TCA9548A | SDA GPIO4, SCL GPIO5, VIN 3V3, address 0x70 |
| MAX30102, wrist | mux channel 0 |
| MAX30102, finger | mux channel 1 |
| MPU6050 | on the board, **not used by this firmware yet** |
| TP4056 + 1200 mAh LiPo + slide switch | power |

The hand-drawn circuit diagram shows I2C on GPIO8/9; this firmware uses **GPIO4/5**.
Check the real wiring and update the diagram.

## Build

1. Arduino IDE, ESP32 board package installed.
2. Library: "SparkFun MAX3010x Pulse and Proximity Sensor Library" (BLE is built into the ESP32 package).
3. Tools: Board "ESP32C3 Dev Module", USB CDC On Boot "Enabled", Flash Mode "DIO".
4. Upload, open Serial Monitor at 115200. It prints the firmware version at startup.

Skin contact thresholds (`contactThreshold`: wrist 30000, finger 50000) were set by hand.
Adjust them after looking at the `IR=` values in the Serial Monitor.

## Known gaps (compared with the Hardware Guide)

- No storage on the device: data only goes out live over BLE. If the connection drops, those seconds are lost
  (the logger writes them as empty rows).
- No timestamp or second counter in the BLE line; the laptop logger adds the timeline.
- No quality value; the logger derives it (SpO2 valid = 1, else 0).
- MPU6050 and battery voltage are not read.
- The Maxim example algorithm is known to give noisy SpO2. The rest test measures how noisy.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1.0 | Dec 2026 | First version in the repo: dual MAX30102 via TCA9548A, BLE output. Only the version string added to the hardware member's code. |
