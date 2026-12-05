import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Cpu,
  GraduationCap,
  PackageCheck,
  Play,
  Usb,
  X,
} from 'lucide-react';
import { getBoardPinReferenceSummary } from '../boards/pinReference';
import type { BoardDefinition } from '../boards/types';
import type { LanguageCode } from '../i18n';
import type { ArduinoLibrary } from '../libs/libraries';
import type { BuiltInExample } from '../storage/examples';

interface TeachingModalProps {
  open: boolean;
  onClose: () => void;
  boards: BoardDefinition[];
  selectedBoard: BoardDefinition;
  onSelectBoard: (boardId: string) => void;
  libraries: ArduinoLibrary[];
  examples: BuiltInExample[];
  onLoadExample: (example: BuiltInExample) => void;
  onOpenUploadModal: () => void;
  lang: LanguageCode;
}

interface LibraryTeachingGuide {
  libId: string;
  header: string;
  titleMs: string;
  titleEn: string;
  summaryMs: string;
  summaryEn: string;
  apiMethods: string[];
  getWiringNote: (board: BoardDefinition, lang: LanguageCode) => string;
  getSnippet: (board: BoardDefinition) => string;
  exampleId?: string;
}

const LIBRARY_GUIDES: LibraryTeachingGuide[] = [
  {
    libId: 'servo',
    header: 'Servo.h',
    titleMs: 'Motor Servo (SG90 / MG996R)',
    titleEn: 'RC Servo Motor (SG90 / MG996R)',
    summaryMs: 'Mengawal sudut lengan motor servo dari 0° hingga 180° menggunakan isyarat PWM.',
    summaryEn: 'Controls servo shaft angle from 0° to 180° using PWM control pulses.',
    apiMethods: ['Servo myservo;', 'myservo.attach(pin)', 'myservo.write(sudut)', 'myservo.read()'],
    getWiringNote: (b, lang) => {
      const pwmPin = b.pwmPins[1] ?? b.pwmPins[0] ?? 9;
      const pfx = b.family === 'esp32' ? `GPIO${pwmPin}` : `D${pwmPin}`;
      return lang === 'ms'
        ? `Isyarat (Oren/Kuning) → ${pfx} (~PWM), VCC (Merah) → 5V, GND (Coklat) → GND.`
        : `Signal (Orange/Yellow) → ${pfx} (~PWM), VCC (Red) → 5V, GND (Brown) → GND.`;
    },
    getSnippet: (b) => {
      const pwmPin = b.pwmPins[1] ?? b.pwmPins[0] ?? 9;
      return `#include <Servo.h>
Servo motor;

void setup() {
  motor.attach(${pwmPin}); // Pin PWM rujukan
}

void loop() {
  motor.write(0);
  delay(800);
  motor.write(90);
  delay(800);
  motor.write(180);
  delay(800);
}`;
    },
    exampleId: 'servo_sweep',
  },
  {
    libId: 'liquidcrystal_i2c',
    header: 'LiquidCrystal_I2C.h',
    titleMs: 'Paparan LCD 16x2 I2C (PCF8574)',
    titleEn: '16x2 I2C Character LCD (PCF8574)',
    summaryMs: 'Memaparkan teks 2 baris × 16 aksara dengan hanya 2 wayar data (SDA dan SCL).',
    summaryEn: 'Displays 2 rows × 16 characters using just 2 data wires (SDA and SCL).',
    apiMethods: ['LiquidCrystal_I2C lcd(0x27, 16, 2);', 'lcd.init()', 'lcd.backlight()', 'lcd.setCursor(col, row)', 'lcd.print(text)'],
    getWiringNote: (b, lang) => {
      const pfx = b.family === 'esp32' ? 'GPIO' : '';
      return lang === 'ms'
        ? `SDA → ${pfx}${b.i2c.sda}, SCL → ${pfx}${b.i2c.scl}, VCC → ${b.voltage}V/5V, GND → GND.`
        : `SDA → ${pfx}${b.i2c.sda}, SCL → ${pfx}${b.i2c.scl}, VCC → ${b.voltage}V/5V, GND → GND.`;
    },
    getSnippet: (b) => `#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  // ${b.name}: I2C SDA=${b.i2c.sda}, SCL=${b.i2c.scl}
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Halo ${b.name}!");
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print(millis() / 1000);
  delay(500);
}`,
    exampleId: 'lcd_hello',
  },
  {
    libId: 'adafruit_ssd1306',
    header: 'Adafruit_SSD1306.h',
    titleMs: 'Paparan OLED I2C 128×64 (+ Adafruit_GFX)',
    titleEn: '128×64 I2C OLED Display (+ Adafruit_GFX)',
    summaryMs: 'Melukis teks, nombor sensor, garisan dan bentuk grafik pada skrin OLED SSD1306.',
    summaryEn: 'Draws crisp text, sensor readouts, and graphics on an SSD1306 OLED screen.',
    apiMethods: ['display.begin(SSD1306_SWITCHCAPVCC, 0x3C)', 'display.clearDisplay()', 'display.setCursor(x, y)', 'display.println(val)', 'display.display()'],
    getWiringNote: (b, lang) => {
      const pfx = b.family === 'esp32' ? 'GPIO' : '';
      return lang === 'ms'
        ? `SDA → ${pfx}${b.i2c.sda}, SCL → ${pfx}${b.i2c.scl}, VCC → ${b.voltage}V, GND → GND (Alamat I2C: 0x3C).`
        : `SDA → ${pfx}${b.i2c.sda}, SCL → ${pfx}${b.i2c.scl}, VCC → ${b.voltage}V, GND → GND (I2C Addr: 0x3C).`;
    },
    getSnippet: (b) => `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  // ${b.name}: I2C SDA=${b.i2c.sda}, SCL=${b.i2c.scl}
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
}

void loop() {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 10);
  display.println("${b.name}");
  display.display();
  delay(1000);
}`,
    exampleId: 'esp32_oled_dht11',
  },
  {
    libId: 'dht_sensor',
    header: 'DHT.h',
    titleMs: 'Sensor Suhu & Kelembapan DHT11 / DHT22',
    titleEn: 'DHT11 / DHT22 Temperature & Humidity',
    summaryMs: 'Membaca suhu (°C) dan peratus kelembapan relatif (%) melalui 1 pin data digital.',
    summaryEn: 'Reads ambient temperature (°C) and relative humidity (%) over a single digital pin.',
    apiMethods: ['DHT dht(pin, DHT11);', 'dht.begin()', 'dht.readTemperature()', 'dht.readHumidity()'],
    getWiringNote: (b, lang) => {
      const pin = b.digitalPins[3] ?? b.digitalPins[2] ?? 4;
      const pfx = b.family === 'esp32' ? `GPIO${pin}` : `D${pin}`;
      return lang === 'ms'
        ? `DATA → ${pfx} (Digital), VCC → ${b.voltage}V, GND → GND.`
        : `DATA → ${pfx} (Digital), VCC → ${b.voltage}V, GND → GND.`;
    },
    getSnippet: (b) => {
      const pin = b.digitalPins[3] ?? b.digitalPins[2] ?? 4;
      return `#include <DHT.h>
DHT dht(${pin}, DHT11);

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  Serial.print("Suhu: "); Serial.print(t);
  Serial.print(" C | Lembap: "); Serial.println(h);
  delay(1500);
}`;
    },
    exampleId: 'dht11_reader',
  },
  {
    libId: 'newping',
    header: 'NewPing.h',
    titleMs: 'Sensor Jarak Ultrasonik HC-SR04',
    titleEn: 'HC-SR04 Ultrasonic Distance Sensor',
    summaryMs: 'Mengukur jarak halangan dalam sentimeter (2–400 cm) dengan fungsi ping_cm().',
    summaryEn: 'Measures obstacle distance in centimeters (2–400 cm) using ping_cm().',
    apiMethods: ['NewPing sonar(TRIG, ECHO, MAX_CM);', 'sonar.ping_cm()'],
    getWiringNote: (b, lang) => {
      const trig = b.digitalPins[4] ?? 5;
      const echo = b.digitalPins[5] ?? 6;
      const pfx = b.family === 'esp32' ? 'GPIO' : 'D';
      return lang === 'ms'
        ? `TRIG → ${pfx}${trig}, ECHO → ${pfx}${echo} (Digital), VCC → 5V, GND → GND.`
        : `TRIG → ${pfx}${trig}, ECHO → ${pfx}${echo} (Digital), VCC → 5V, GND → GND.`;
    },
    getSnippet: (b) => {
      const trig = b.digitalPins[4] ?? 5;
      const echo = b.digitalPins[5] ?? 6;
      return `#include <NewPing.h>
NewPing sonar(${trig}, ${echo}, 200);

void setup() {
  Serial.begin(9600);
}

void loop() {
  int cm = sonar.ping_cm();
  Serial.print("Jarak (cm): ");
  Serial.println(cm);
  delay(250);
}`;
    },
    exampleId: 'ultrasonic_distance',
  },
  {
    libId: 'mfrc522',
    header: 'MFRC522.h',
    titleMs: 'Pembaca Kad RFID RC522 (Bas SPI)',
    titleEn: 'RC522 RFID Card Reader (SPI Bus)',
    summaryMs: 'Mengesan kad RFID 13.56MHz dan membaca UID kad melalui antara muka SPI pantas.',
    summaryEn: 'Detects 13.56MHz RFID tags and reads card UID over the SPI bus.',
    apiMethods: ['MFRC522 rfid(SS_PIN, RST_PIN);', 'SPI.begin()', 'rfid.PCD_Init()', 'rfid.PICC_IsNewCardPresent()', 'rfid.PICC_ReadCardSerial()'],
    getWiringNote: (b, lang) =>
      lang === 'ms'
        ? `SDA(SS)→${b.spi.ss}, SCK→${b.spi.sck}, MOSI→${b.spi.mosi}, MISO→${b.spi.miso}, RST→${b.digitalPins[6] ?? 9}, VCC→3.3V, GND→GND.`
        : `SDA(SS)→${b.spi.ss}, SCK→${b.spi.sck}, MOSI→${b.spi.mosi}, MISO→${b.spi.miso}, RST→${b.digitalPins[6] ?? 9}, VCC→3.3V, GND→GND.`,
    getSnippet: (b) => {
      const rst = b.digitalPins[6] ?? 9;
      return `#include <SPI.h>
#include <MFRC522.h>
MFRC522 rfid(${b.spi.ss}, ${rst});

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
}

void loop() {
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    Serial.println("Kad RFID Dikesan!");
    delay(600);
  }
}`;
    },
    exampleId: 'rfid_basic',
  },
  {
    libId: 'liquidcrystal',
    header: 'LiquidCrystal.h',
    titleMs: 'Paparan LCD 16x2 Selari (4-Bit)',
    titleEn: '16x2 Parallel LCD (4-Bit Mode)',
    summaryMs: 'Memandu LCD aksara 16x2 secara terus tanpa modul I2C menggunakan 6 pin digital.',
    summaryEn: 'Drives a 16x2 character LCD directly without an I2C backpack using 6 digital pins.',
    apiMethods: ['LiquidCrystal lcd(rs, en, d4, d5, d6, d7);', 'lcd.begin(16, 2)', 'lcd.setCursor(c, r)', 'lcd.print(text)'],
    getWiringNote: (_b, lang) =>
      lang === 'ms'
        ? 'RS→D12, EN→D11, D4→D5, D5→D4, D6→D3, D7→D2, VSS/RW/K→GND, VDD/A→5V.'
        : 'RS→D12, EN→D11, D4→D5, D5→D4, D6→D3, D7→D2, VSS/RW/K→GND, VDD/A→5V.',
    getSnippet: () => `#include <LiquidCrystal.h>
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);

void setup() {
  lcd.begin(16, 2);
  lcd.print("LCD 4-Bit Siap");
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print(millis() / 1000);
  delay(500);
}`,
  },
  {
    libId: 'keypad',
    header: 'Keypad.h',
    titleMs: 'Keypad Matriks 4×4',
    titleEn: '4×4 Matrix Keypad',
    summaryMs: 'Membaca kekunci 0–9, A–D, *, # untuk kunci PIN, kalkulator, dan menu.',
    summaryEn: 'Scans 4×4 key matrices for PIN locks, calculators, and menu input.',
    apiMethods: ['Keypad kpd = Keypad(makeKeymap(keys), rowPins, colPins, 4, 4);', 'char k = kpd.getKey()'],
    getWiringNote: (_b, lang) =>
      lang === 'ms'
        ? '4 pin Baris (R1–R4) & 4 pin Lajur (C1–C4) ke mana-mana 8 pin Digital (GPIO).'
        : '4 Row pins (R1–R4) & 4 Column pins (C1–C4) to any 8 Digital GPIO pins.',
    getSnippet: () => `#include <Keypad.h>
byte rowPins[4] = {9, 8, 7, 6};
byte colPins[4] = {5, 4, 3, 2};
char keys[4][4] = {
  {'1','2','3','A'},
  {'4','5','6','B'},
  {'7','8','9','C'},
  {'*','0','#','D'}
};
Keypad kpd = Keypad(makeKeymap(keys), rowPins, colPins, 4, 4);

void setup() {
  Serial.begin(9600);
}

void loop() {
  char k = kpd.getKey();
  if (k) Serial.println(k);
}`,
  },
  {
    libId: 'irremote',
    header: 'IRremote.h',
    titleMs: 'Penerima Inframerah VS1838B (IR Remote)',
    titleEn: 'VS1838B Infrared Receiver (IR Remote)',
    summaryMs: 'Menyahkod butang alat kawalan jauh NEC kepada kod hex pada pin digital.',
    summaryEn: 'Decodes NEC remote control button presses into hex values on a digital pin.',
    apiMethods: ['IrReceiver.begin(RECV_PIN)', 'IrReceiver.decode()', 'IrReceiver.decodedIRData.decodedRawData', 'IrReceiver.resume()'],
    getWiringNote: (b, lang) => {
      const pin = b.digitalPins[4] ?? 11;
      const pfx = b.family === 'esp32' ? `GPIO${pin}` : `D${pin}`;
      return lang === 'ms'
        ? `OUT/S → ${pfx} (Digital), VCC → ${b.voltage}V, GND → GND.`
        : `OUT/S → ${pfx} (Digital), VCC → ${b.voltage}V, GND → GND.`;
    },
    getSnippet: (b) => {
      const pin = b.digitalPins[4] ?? 11;
      return `#include <IRremote.h>

void setup() {
  Serial.begin(9600);
  IrReceiver.begin(${pin});
}

void loop() {
  if (IrReceiver.decode()) {
    Serial.println(IrReceiver.decodedIRData.decodedRawData, HEX);
    IrReceiver.resume();
  }
}`;
    },
  },
];

export const TeachingModal: React.FC<TeachingModalProps> = ({
  open,
  onClose,
  boards,
  selectedBoard,
  onSelectBoard,
  libraries,
  examples,
  onLoadExample,
  onOpenUploadModal,
  lang,
}) => {
  const [tab, setTab] = useState<'pinout' | 'libs' | 'workflow'>('pinout');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const pinSummary = useMemo(() => getBoardPinReferenceSummary(selectedBoard), [selectedBoard]);
  const installedLibs = useMemo(() => libraries.filter((l) => l.installed), [libraries]);

  if (!open) return null;

  const isEsp = selectedBoard.family === 'esp32' || selectedBoard.id === 'esp8266';
  const maxAdc = (1 << (selectedBoard.adcBits || 10)) - 1;

  const copySnippet = (id: string, code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-1 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[96dvh] sm:max-h-[92dvh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg sm:rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'ms'
                  ? 'Halaman Pembelajaran & Rujukan Pin (Arduino / ESP32)'
                  : 'Learning Center & Pin Reference Guide (Arduino / ESP32)'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'ms'
                  ? 'Rujukan nombor pin Digital/Output PWM/Analog, panduan library terpasang, dan cara Verify/Upload.'
                  : 'Digital/Output PWM/Analog pin reference numbers, installed library guides, and Verify/Upload workflow.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Board quick selector synced with active board */}
            <select
              value={selectedBoard.id}
              onChange={(e) => onSelectBoard(e.target.value)}
              className="px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 max-w-[200px]"
            >
              <optgroup label="Arduino">
                {boards
                  .filter((b) => b.family === 'arduino')
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="ESP32">
                {boards
                  .filter((b) => b.family === 'esp32')
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label={lang === 'ms' ? 'Lain-lain' : 'Other'}>
                {boards
                  .filter((b) => b.family === 'other')
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </optgroup>
            </select>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Sub-tabs */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setTab('pinout')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === 'pinout'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>
              {lang === 'ms'
                ? `1. Rujukan Pin (${selectedBoard.name})`
                : `1. Pin Reference (${selectedBoard.name})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTab('libs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === 'libs'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>
              {lang === 'ms'
                ? `2. Panduan Library Terpasang (${installedLibs.length})`
                : `2. Installed Library Guides (${installedLibs.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTab('workflow')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === 'workflow'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Usb className="w-3.5 h-3.5" />
            <span>
              {lang === 'ms'
                ? '3. Verify, Compile & Upload USB'
                : '3. Verify, Compile & USB Upload'}
            </span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* TAB 1: OFFICIAL PIN REFERENCE */}
          {tab === 'pinout' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {selectedBoard.name} ({selectedBoard.mcu})
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    FQBN: {selectedBoard.fqbn} · Logik: {selectedBoard.voltage}V · ADC: {pinSummary.adcResolutionLabel} · LED_BUILTIN: {pinSummary.ledBuiltinLabel}
                  </div>
                </div>
                <span
                  className={`px-2 py-1 rounded text-[11px] font-mono font-semibold ${
                    selectedBoard.voltage === 3.3
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : 'bg-teal-500/15 text-teal-600 dark:text-teal-300'
                  }`}
                >
                  {selectedBoard.voltage === 3.3
                    ? lang === 'ms'
                      ? 'AMARAN: Logik 3.3V Sahaja (Jangan masuk 5V ke GPIO!)'
                      : 'CAUTION: 3.3V Logic Only (Do not feed 5V to GPIO!)'
                    : lang === 'ms'
                      ? 'Logik Standard 5.0V TTL'
                      : 'Standard 5.0V TTL Logic'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* DIGITAL GPIO */}
                <div className="p-3.5 rounded-lg border border-sky-500/30 bg-sky-500/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-700 dark:text-sky-300">
                      {lang === 'ms' ? 'A. Bahagian DIGITAL (GPIO Input / Output)' : 'A. DIGITAL Section (GPIO Input / Output)'}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-700 dark:text-sky-300">
                      {selectedBoard.digitalPins.length} pin
                    </span>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                    {pinSummary.digitalList}
                  </div>
                  <pre className="p-2 rounded bg-slate-950 text-sky-300 font-mono text-[10px] overflow-x-auto">
{`pinMode(${selectedBoard.ledBuiltin}, OUTPUT);
digitalWrite(${selectedBoard.ledBuiltin}, HIGH); // ${selectedBoard.voltage}V
int btn = digitalRead(${selectedBoard.digitalPins[2] ?? 2});`}
                  </pre>
                </div>

                {/* OUTPUT (~PWM) */}
                <div className="p-3.5 rounded-lg border border-teal-500/30 bg-teal-500/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-700 dark:text-teal-300">
                      {lang === 'ms' ? 'B. Bahagian OUTPUT (~PWM / Analog Tiruan)' : 'B. OUTPUT Section (~PWM Modulation)'}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-700 dark:text-teal-300">
                      {selectedBoard.pwmPins.length} pin
                    </span>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                    {pinSummary.outputPwmList}
                  </div>
                  <pre className="p-2 rounded bg-slate-950 text-teal-300 font-mono text-[10px] overflow-x-auto">
{`// Tanda '~' bermaksud sokongan analogWrite (0 = 0%, 127 = 50%, 255 = 100%)
analogWrite(${selectedBoard.pwmPins[0] ?? 3}, 180);`}
                  </pre>
                </div>

                {/* ANALOG INPUT (ADC) */}
                <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-700 dark:text-amber-300">
                      {lang === 'ms' ? 'C. Bahagian ANALOG IN (ADC Sensor)' : 'C. ANALOG IN Section (ADC Sensor)'}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                      {pinSummary.adcResolutionLabel}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                    {pinSummary.analogInputList}
                  </div>
                  <pre className="p-2 rounded bg-slate-950 text-amber-300 font-mono text-[10px] overflow-x-auto">
{`int raw = analogRead(${selectedBoard.analogPins[0] || 'A0'}); // 0 - ${maxAdc}
float volt = raw * (${selectedBoard.voltage} / ${maxAdc}.0);`}
                  </pre>
                </div>

                {/* DAC + BUSES + POWER */}
                <div className="p-3.5 rounded-lg border border-purple-500/30 bg-purple-500/5 space-y-2">
                  <div className="font-bold text-purple-700 dark:text-purple-300">
                    {lang === 'ms'
                      ? 'D. Bas Komunikasi (I2C/SPI/UART), DAC & Kuasa'
                      : 'D. Communication Buses (I2C/SPI/UART), DAC & Power'}
                  </div>
                  <div className="p-2.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] space-y-1">
                    <div>
                      <span className="text-purple-600 dark:text-purple-400 font-semibold">DAC: </span>
                      {pinSummary.dacList !== '—'
                        ? `${pinSummary.dacList} — dacWrite(${selectedBoard.dacPins?.[0]}, 0..255)`
                        : lang === 'ms'
                          ? 'Tiada DAC perkakasan (guna Output ~PWM)'
                          : 'No hardware DAC (use ~PWM output)'}
                    </div>
                    <div>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">I2C (OLED/LCD): </span>
                      {pinSummary.i2cLabel}
                    </div>
                    <div>
                      <span className="text-indigo-600 dark:text-indigo-400 font-semibold">SPI (RFID/SD): </span>
                      {pinSummary.spiLabel}
                    </div>
                    <div>
                      <span className="text-sky-600 dark:text-sky-400 font-semibold">UART (Serial): </span>
                      {pinSummary.uartLabel}
                    </div>
                    <div>
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">POWER / GND: </span>
                      {pinSummary.powerLabel}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRE-INSTALLED LIBRARIES GUIDE */}
          {tab === 'libs' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <PackageCheck className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'ms'
                    ? `${installedLibs.length} library utama telah dipasang siap sedia! Sambungan pin di bawah disesuaikan secara automatik untuk ${selectedBoard.name}.`
                    : `${installedLibs.length} core libraries are pre-installed and ready! Pin wiring below is automatically adapted for ${selectedBoard.name}.`}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {LIBRARY_GUIDES.map((guide) => {
                  const libObj = libraries.find((l) => l.id === guide.libId);
                  const snippet = guide.getSnippet(selectedBoard);
                  const matchedExample = guide.exampleId
                    ? examples.find((e) => e.id === guide.exampleId)
                    : undefined;
                  return (
                    <div
                      key={guide.libId}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                {lang === 'ms' ? guide.titleMs : guide.titleEn}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-700 dark:text-teal-300 font-mono text-[10px]">
                                #{guide.header}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                              {lang === 'ms' ? guide.summaryMs : guide.summaryEn}
                            </p>
                          </div>
                          {libObj?.installed && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold shrink-0">
                              {lang === 'ms' ? 'Terpasang' : 'Installed'}
                            </span>
                          )}
                        </div>

                        <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px]">
                          <span className="font-semibold text-sky-600 dark:text-sky-400">
                            {lang === 'ms' ? `Sambungan (${selectedBoard.name}): ` : `Wiring (${selectedBoard.name}): `}
                          </span>
                          <span className="font-mono text-slate-800 dark:text-slate-200">
                            {guide.getWiringNote(selectedBoard, lang)}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {guide.apiMethods.map((m) => (
                            <span
                              key={m}
                              className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[10px] text-slate-700 dark:text-slate-300"
                            >
                              {m}
                            </span>
                          ))}
                        </div>

                        <pre className="p-2.5 rounded bg-slate-950 text-teal-300 font-mono text-[10px] overflow-x-auto border border-slate-800 max-h-40">
                          {snippet}
                        </pre>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => copySnippet(guide.libId, snippet)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-[11px] font-medium"
                        >
                          {copiedId === guide.libId ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" />
                              <span>{lang === 'ms' ? 'Disalin!' : 'Copied!'}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>{lang === 'ms' ? 'Salin Kod' : 'Copy Code'}</span>
                            </>
                          )}
                        </button>

                        {matchedExample && (
                          <button
                            type="button"
                            onClick={() => {
                              onLoadExample(matchedExample);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-medium"
                          >
                            <Play className="w-3 h-3" />
                            <span>{lang === 'ms' ? 'Buka Contoh Litar' : 'Open Example'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: VERIFY, COMPILE & UPLOAD WORKFLOW */}
          {tab === 'workflow' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-emerald-600 dark:text-emerald-400">
                    1. Verify (Semak Kod & Pin)
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'ms'
                      ? 'Tekan butang Verify di bar atas untuk menyemak sintaks C++, #include pustaka terpasang, had Flash/SRAM serta keserasian pin Digital/PWM/DAC untuk board aktif.'
                      : 'Click Verify in the top bar to validate C++ syntax, installed #include libraries, Flash/SRAM footprint, and Digital/PWM/DAC pin compatibility for the active board.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-teal-600 dark:text-teal-400">
                    2. Simulasi Litar (3D / 2D)
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'ms'
                      ? 'Tekan Jalankan Simulator untuk menguji logik kod bersama LED, Servo, Sensor Ultrasonik, OLED/LCD, dan Serial Monitor/Plotter sebelum menyambung perkakasan sebenar.'
                      : 'Click Run in Simulator to test code logic with LEDs, Servos, Ultrasonic sensors, OLED/LCD displays, and Serial Monitor/Plotter prior to hardware flashing.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-sky-600 dark:text-sky-400">
                    3. Compile & Upload Board Asli
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'ms'
                      ? 'Tekan Board Asli di bar atas untuk mengkompil binari sebenar (.hex untuk Arduino atau .bin untuk ESP32) dan memuat naik terus melalui kabel USB OTG.'
                      : 'Click Real Board in the top bar to compile real machine binary (.hex for Arduino or .bin for ESP32) and flash directly over USB OTG.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    Arduino (Uno / Nano / Mega 2560 / R4)
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    <li>FQBN sasaran aktif: <code className="font-mono text-teal-600 dark:text-teal-400">{!isEsp ? selectedBoard.fqbn : 'arduino:avr:uno'}</code></li>
                    <li>
                      {lang === 'ms'
                        ? 'Sambung kabel USB OTG (Chrome/Edge). Pilih baud 115200 (Uno/Nano baru) atau 57600 (Nano lama).'
                        : 'Connect via USB OTG (Chrome/Edge). Select 115200 baud (Uno/new Nano) or 57600 (old bootloader Nano).'}
                    </li>
                    <li>
                      {lang === 'ms'
                        ? 'Gunakan jambatan arduino-cli (Termux/PC) atau muat fail .hex untuk terus flash ke ATmega melalui protokol STK500v1.'
                        : 'Use the arduino-cli bridge (Termux/PC) or load a .hex file to flash ATmega chips directly via STK500v1.'}
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    ESP32 (DevKit V1 / S2 / S3 / C3 / C6 / CAM)
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    <li>FQBN sasaran aktif: <code className="font-mono text-sky-600 dark:text-sky-400">{isEsp ? selectedBoard.fqbn : 'esp32:esp32:esp32'}</code></li>
                    <li>
                      {lang === 'ms'
                        ? 'Kompil dengan arduino-cli bridge menghasilkan binari .bin (app pada alamat 0x10000 atau imej penuh 0x0).'
                        : 'Compiling via arduino-cli bridge outputs real .bin firmware (app at 0x10000 or merged image at 0x0).'}
                    </li>
                    <li>
                      {lang === 'ms'
                        ? 'Penyerah USB SLIP terbina dalam menyegerakkan cip ESP secara automatik melalui DTR/RTS (tekan butang BOOT jika board klon tidak auto-reset).'
                        : 'Built-in Web Serial SLIP flasher syncs via DTR/RTS (hold BOOT button if a clone board lacks auto-reset).'}
                    </li>
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-sky-500/10 border border-sky-500/30">
                <div className="flex items-center gap-2 text-sky-800 dark:text-sky-200">
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ms'
                      ? `Board semasa anda ialah ${selectedBoard.name}. Anda boleh menukar board di Settings > Board Manager.`
                      : `Your current active board is ${selectedBoard.name}. Switch any board inside Settings > Board Manager.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUploadModal();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold whitespace-nowrap"
                >
                  <Usb className="w-3.5 h-3.5" />
                  <span>{lang === 'ms' ? 'Buka Panel Kompil & Upload USB' : 'Open Compile & Upload Panel'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
