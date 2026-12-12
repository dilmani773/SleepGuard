/*
  Overnight wearable - prototype with live Bluetooth (BLE) output
  Firmware version: 0.2.1 (Dec 2026, bench prototype). See README.md in this folder.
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

  Data sent once per second, one line (0.2.0 adds the red/IR ratio R as a third value):
    W:72,97,0.612 F:74,98,0.534  -> Wrist HR 72 bpm, SpO2 97 %, R 0.612; Finger HR 74, SpO2 98, R 0.534
    R = (AC/DC of red) / (AC/DC of IR) over the same 4 s buffer. SpO2 is calibrated from R on the
    laptop, because the Maxim lookup table stays at 98-100 % during real 3-4 % drops (bench tests, Dec 2026).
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
#define FW_VERSION "0.2.1"  // change this on every firmware change; saved with each result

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
  float       r;                // red/IR ratio of ratios
  bool        rValid;
  uint32_t    lastSample;       // millis() of the last sample read; a stalled sensor is dropped
  bool        primed;           // has filled a buffer since (re)start; only then the loop waits for it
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
  s.lastSample = millis();
  s.primed = false;
  Serial.printf("%s sensor ready (channel %d)\n", s.name, s.channel);
}

// AC/DC of one channel: AC = RMS after removing a straight-line trend, DC = mean.
float acOverDc(const uint32_t* v, int n) {
  double mx = (n - 1) / 2.0, my = 0;
  for (int i = 0; i < n; i++) my += v[i];
  my /= n;
  if (my <= 0) return -1;
  double sxy = 0, sxx = 0;
  for (int i = 0; i < n; i++) { double dx = i - mx; sxy += dx * (v[i] - my); sxx += dx * dx; }
  double b = sxy / sxx, ss = 0;
  for (int i = 0; i < n; i++) { double e = v[i] - (my + b * (i - mx)); ss += e * e; }
  return (float)(sqrt(ss / n) / my);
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
    s.lastSample = millis();
  }
}

void compute(PulseSensor &s) {
  unsigned long lastIR = s.ir[BUF_LEN - 1];
  s.contact = lastIR >= s.contactThreshold;

  s.rValid = false;
  if (s.contact) {
    float red = acOverDc(s.red, BUF_LEN), ir = acOverDc(s.ir, BUF_LEN);
    if (red > 0 && ir > 0) {
      s.r = red / ir;
      s.rValid = s.r > 0.1f && s.r < 3.0f;
    }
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
  if (s.rValid) Serial.printf(" | R: %.3f", s.r); else Serial.print(" | R:  --");
  Serial.printf(" | IR=%lu\n", lastIR);
}

String blePart(const PulseSensor &s) {
  String t = String(s.tag) + ":";
  if (!s.ok || !s.primed) return t + "ERR";
  if (!s.contact) return t + "NC";
  if (s.hrValid) t += String((long)s.hr); else t += "--";
  t += ",";
  if (s.spo2Valid) t += String((long)s.spo2); else t += "--";
  t += ",";
  if (s.rValid) t += String(s.r, 3); else t += "--";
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

  // A sensor missing at startup (loose wire, F:ERR) is tried again every 5 s
  static uint32_t lastRetry = 0;
  if (millis() - lastRetry > 5000) {
    lastRetry = millis();
    for (auto &s : sensors) if (!s.ok) setupSensor(s);
  }

  for (auto &s : sensors) collect(s);

  // A sensor that sends nothing for 2 s (loose wire) is dropped and tried again later,
  // so the other sensor keeps sending. Before 0.2.1 the whole device went silent.
  for (auto &s : sensors) {
    if (s.ok && s.count < BUF_LEN && millis() - s.lastSample > 2000) {  // a full buffer waiting is not a stall
      s.ok = false;
      Serial.printf("%s sensor stopped sending - will retry\n", s.name);
    }
  }

  // Wait until every working sensor has a full buffer. A sensor that was just (re)started
  // fills its first buffer in the background and does not hold up the other one.
  bool anyReady = false;
  for (auto &s : sensors) {
    if (s.ok && s.count >= BUF_LEN) s.primed = true;
    if (s.ok && s.primed && s.count < BUF_LEN) return;
    anyReady = anyReady || (s.ok && s.primed);
  }
  if (!anyReady) return;

  for (auto &s : sensors) {
    if (!s.ok || !s.primed) continue;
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
