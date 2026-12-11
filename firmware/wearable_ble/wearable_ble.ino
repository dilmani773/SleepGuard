/*
  Overnight wearable - prototype with live Bluetooth (BLE) output
  Firmware version: 0.1.0 (Dec 2026, bench prototype). See README.md in this folder.
  Reads heart rate + SpO2 from TWO MAX30102 sensors through a TCA9548A multiplexer
  and sends the results to a phone over BLE (Nordic UART Service).

  Wiring (ESP32-C3 SuperMini):
    TCA9548A SDA -> GPIO4      TCA9548A SCL -> GPIO5
    TCA9548A VIN -> 3V3        TCA9548A GND -> GND
    MAX30102 WRIST  -> mux channel 0 (SD0 / SC0)
    MAX30102 FINGER -> mux channel 1 (SD1 / SC1)

  Library: "SparkFun MAX3010x Pulse and Proximity Sensor Library"
  (BLE library is built into the ESP32 board package - nothing to install)

  Arduino IDE -> Tools:
    Board: ESP32C3 Dev Module
    USB CDC On Boot: Enabled
    Flash Mode: DIO

  Phone app (free): "Bluefruit Connect" (Android + iOS) -> connect to "Wearable" -> UART
                or: "nRF Connect" (Android + iOS)
                or: "Serial Bluetooth Terminal" (Android, choose Bluetooth LE)

  Data sent once per second, one line:
    W:72,97 F:74,98      -> Wrist HR 72 bpm, SpO2 97 %, Finger HR 74 bpm, SpO2 98 %
    --  = no valid reading this second
    NC  = no skin contact
    ERR = sensor not found at startup
*/

#include <Wire.h>
#include "MAX30105.h"
#include "spo2_algorithm.h"
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ---------- Pins / I2C ----------
#define FW_VERSION "0.1.0"  // change this on every firmware change; saved with each result

#define SDA_PIN   4
#define SCL_PIN   5
#define MUX_ADDR  0x70

// ---------- Sampling ----------
#define BUF_LEN   100   // 4 s of data at 25 samples/s
#define STEP      25    // update every ~1 s

// ---------- BLE (Nordic UART Service UUIDs) ----------
#define DEVICE_NAME  "Wearable"
#define NUS_SERVICE  "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define NUS_RX       "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"  // phone -> ESP32
#define NUS_TX       "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"  // ESP32 -> phone

struct PulseSensor {
  const char* name;
  char        tag;              // 'W' or 'F' in the BLE message
  uint8_t     channel;          // TCA9548A channel
  uint32_t    contactThreshold; // IR below this = not touching skin
  MAX30105    dev;
  uint32_t    ir[BUF_LEN];
  uint32_t    red[BUF_LEN];
  int         count;
  bool        ok;
  // latest result
  bool        contact;
  int32_t     hr, spo2;
  int8_t      hrValid, spo2Valid;
};

// Adjust thresholds after looking at the IR= values in the Serial Monitor.
PulseSensor sensors[2] = {
  {"WRIST",  'W', 0, 30000},
  {"FINGER", 'F', 1, 50000},
};

BLEServer*         bleServer = nullptr;
BLECharacteristic* txChar    = nullptr;
volatile bool      bleConnected = false;
bool               wasConnected = false;

// ================= BLE =================
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* s) override    { bleConnected = true; }
  void onDisconnect(BLEServer* s) override { bleConnected = false; }
};

void setupBLE() {
  BLEDevice::init(DEVICE_NAME);
  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new ServerCallbacks());

  BLEService* service = bleServer->createService(NUS_SERVICE);

  txChar = service->createCharacteristic(NUS_TX, BLECharacteristic::PROPERTY_NOTIFY);
  txChar->addDescriptor(new BLE2902());

  // RX is not used yet, but UART apps expect it to exist
  service->createCharacteristic(NUS_RX,
      BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);

  service->start();
  bleServer->getAdvertising()->start();
  Serial.println("BLE advertising as \"" DEVICE_NAME "\"");
}

// BLE sends max 20 bytes per packet by default, so split longer messages.
void bleSend(const String& msg) {
  if (!bleConnected) return;
  const uint8_t* p = (const uint8_t*)msg.c_str();
  size_t len = msg.length();
  for (size_t i = 0; i < len; i += 20) {
    size_t n = len - i;
    if (n > 20) n = 20;
    txChar->setValue((uint8_t*)(p + i), n);
    txChar->notify();
    delay(10);
  }
}

void handleBLEConnection() {
  if (bleConnected && !wasConnected) {
    wasConnected = true;
    Serial.println("Phone connected");
  }
  if (!bleConnected && wasConnected) {
    wasConnected = false;
    Serial.println("Phone disconnected - advertising again");
    delay(500);
    bleServer->startAdvertising();
  }
}

// ================= Sensors =================
void selectChannel(uint8_t ch) {
  Wire.beginTransmission(MUX_ADDR);
  Wire.write(1 << ch);
  Wire.endTransmission();
}

bool muxPresent() {
  Wire.beginTransmission(MUX_ADDR);
  return Wire.endTransmission() == 0;
}

void setupSensor(PulseSensor &s) {
  selectChannel(s.channel);
  s.ok = s.dev.begin(Wire, I2C_SPEED_STANDARD);
  if (!s.ok) {
    Serial.printf("%s sensor NOT found on channel %d\n", s.name, s.channel);
    return;
  }
  // ledBrightness, sampleAverage, ledMode(2 = red+IR), sampleRate, pulseWidth, adcRange
  s.dev.setup(60, 4, 2, 100, 411, 4096);
  s.count = 0;
  Serial.printf("%s sensor ready (channel %d)\n", s.name, s.channel);
}

void collect(PulseSensor &s) {
  if (!s.ok) return;
  selectChannel(s.channel);
  s.dev.check();
  while (s.dev.available() && s.count < BUF_LEN) {
    s.red[s.count] = s.dev.getFIFORed();
    s.ir[s.count]  = s.dev.getFIFOIR();
    s.count++;
    s.dev.nextSample();
  }
}

void compute(PulseSensor &s) {
  unsigned long lastIR = s.ir[BUF_LEN - 1];
  s.contact = lastIR >= s.contactThreshold;

  if (s.contact) {
    maxim_heart_rate_and_oxygen_saturation(s.ir, BUF_LEN, s.red,
                                           &s.spo2, &s.spo2Valid, &s.hr, &s.hrValid);
  } else {
    s.hrValid = 0;
    s.spo2Valid = 0;
  }

  // Readable output for when USB is connected
  Serial.printf("%-6s | ", s.name);
  if (!s.contact) {
    Serial.printf("no skin contact        | IR=%lu\n", lastIR);
    return;
  }
  if (s.hrValid) Serial.printf("HR: %3ld bpm", (long)s.hr); else Serial.print("HR:  -- bpm");
  if (s.spo2Valid) Serial.printf(" | SpO2: %3ld %%", (long)s.spo2); else Serial.print(" | SpO2:  -- %");
  Serial.printf(" | IR=%lu\n", lastIR);
}

String blePart(const PulseSensor &s) {
  String t = String(s.tag) + ":";
  if (!s.ok)      return t + "ERR";
  if (!s.contact) return t + "NC";
  if (s.hrValid) t += String((long)s.hr); else t += "--";
  t += ",";
  if (s.spo2Valid) t += String((long)s.spo2); else t += "--";
  return t;
}

// ================= Main =================
void setup() {
  Serial.begin(115200);
  delay(2000);
  Serial.println("\n--- Wearable: dual MAX30102 + BLE, firmware " FW_VERSION " ---");

  setupBLE();

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);

  if (!muxPresent()) {
    Serial.println("Multiplexer NOT found at 0x70 - check SDA=GPIO4, SCL=GPIO5, 3V3, GND");
    while (true) {
      handleBLEConnection();
      bleSend("ERR:MUX\n");
      delay(2000);
    }
  }
  Serial.println("Multiplexer found at 0x70");

  for (auto &s : sensors) setupSensor(s);

  if (!sensors[0].ok && !sensors[1].ok) {
    Serial.println("No sensors found - stopping.");
    while (true) {
      handleBLEConnection();
      bleSend("ERR:NO_SENSORS\n");
      delay(2000);
    }
  }
}

void loop() {
  handleBLEConnection();

  for (auto &s : sensors) collect(s);

  // Wait until every working sensor has a full buffer
  for (auto &s : sensors) {
    if (s.ok && s.count < BUF_LEN) return;
  }

  for (auto &s : sensors) {
    if (!s.ok) continue;
    compute(s);
    memmove(s.ir,  s.ir  + STEP, (BUF_LEN - STEP) * sizeof(uint32_t));
    memmove(s.red, s.red + STEP, (BUF_LEN - STEP) * sizeof(uint32_t));
    s.count = BUF_LEN - STEP;
  }

  String line = blePart(sensors[0]) + " " + blePart(sensors[1]) + "\n";
  bleSend(line);
  Serial.print("BLE -> ");
  Serial.println(line);
}
