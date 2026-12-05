import type { BoardDefinition, BoardFamily } from '../boards/types';
import type { PlacedComponent, WireConnection } from '../comp/types';

export interface SketchFileTab {
  name: string;
  content: string;
}

export interface CircuitPreset {
  components: PlacedComponent[];
  wires: WireConnection[];
}

export interface BuiltInExample {
  id: string;
  titleMs: string;
  titleEn: string;
  descriptionMs: string;
  descriptionEn: string;
  boardId: string;
  /** All specific board IDs where wiring + pinout match 100% directly */
  boardIds?: string[];
  family?: BoardFamily;
  files: SketchFileTab[];
  circuit: CircuitPreset;
}

export function isExampleForBoard(example: BuiltInExample, board: BoardDefinition): boolean {
  if (example.boardId === board.id) return true;
  if (example.boardIds && example.boardIds.includes(board.id)) return true;
  return false;
}

export function isExampleForFamily(example: BuiltInExample, family: BoardFamily): boolean {
  if (example.family) return example.family === family;
  if (family === 'esp32') return example.boardId.startsWith('esp32');
  if (family === 'arduino') return !example.boardId.startsWith('esp32');
  return false;
}

const ARDUINO_AVR_COMMON = [
  'uno',
  'uno_r4_minima',
  'uno_r4_wifi',
  'nano',
  'nano_every',
  'mega2560',
  'leonardo',
  'micro',
  'pro_mini',
];

const ESP32_WROOM_FAMILY = ['esp32', 'esp32_wroom_32', 'esp32_wrover'];

export const BUILTIN_EXAMPLES: BuiltInExample[] = [
  {
    id: 'blink',
    titleMs: 'Blink (LED Berkelip)',
    titleEn: 'Blink (LED Flash)',
    descriptionMs: 'Mengkelipkan LED terbina dan LED merah pada pin 13 setiap 500ms.',
    descriptionEn: 'Blinks the built-in LED and external red LED on pin 13 every 500ms.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due'],
    family: 'arduino',
    files: [
      {
        name: 'Blink.ino',
        content: `// Contoh Asas Arduino: LED Berkelip pada Pin 13
const int LED_PIN = 13;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Blink bermula!");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("LED: HIGH");
  delay(500);

  digitalWrite(LED_PIN, LOW);
  Serial.println("LED: LOW");
  delay(500);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_led_1',
          defId: 'led_red',
          x: 442,
          y: 382,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
        {
          instanceId: 'comp_res_1',
          defId: 'resistor',
          x: 400,
          y: 434,
          rotation: 0,
          params: { resistanceOhm: 220 },
          runtimeState: {},
        },
      ],
      wires: [
        { id: 'w1', fromRef: 'board:13', toRef: 'bb:B_8', color: '#ef4444' },
        { id: 'w2', fromRef: 'bb:B_12', toRef: 'bb:TN_12', color: '#1e293b' },
        { id: 'w3', fromRef: 'bb:TN_2', toRef: 'board:GND', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'button_pullup',
    titleMs: 'Butang INPUT_PULLUP + LED',
    titleEn: 'Button INPUT_PULLUP + LED',
    descriptionMs: 'Butang tekan pada pin 2 (INPUT_PULLUP) menukar keadaan LED hijau pada pin 13.',
    descriptionEn: 'Pushbutton on pin 2 (INPUT_PULLUP) controls green LED on pin 13.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due'],
    family: 'arduino',
    files: [
      {
        name: 'ButtonPullup.ino',
        content: `// Uji Butang dengan INPUT_PULLUP
const int BTN_PIN = 2;
const int LED_PIN = 13;

void setup() {
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int state = digitalRead(BTN_PIN);
  if (state == LOW) {
    digitalWrite(LED_PIN, HIGH);
    Serial.println("Butang DITEKAN -> LED HIDUP");
  } else {
    digitalWrite(LED_PIN, LOW);
  }
  delay(80);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_btn_1',
          defId: 'pushbutton',
          x: 366,
          y: 436,
          rotation: 0,
          params: {},
          runtimeState: { pressed: false },
        },
        {
          instanceId: 'comp_led_g',
          defId: 'led_green',
          x: 522,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wb1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wb2', fromRef: 'bb:TN_3', toRef: 'bb:BN_3', color: '#1e293b' },
        { id: 'wb3', fromRef: 'board:2', toRef: 'bb:B_6', color: '#3b82f6' },
        { id: 'wb4', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wb5', fromRef: 'board:13', toRef: 'bb:B_16', color: '#22c55e' },
        { id: 'wb6', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'fade',
    titleMs: 'Fade (PWM LED)',
    titleEn: 'Fade (PWM LED)',
    descriptionMs: 'Menggunakan analogWrite() pada pin PWM 9 untuk memalapkan LED biru secara lancar.',
    descriptionEn: 'Uses analogWrite() on PWM pin 9 to smoothly fade a blue LED.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'Fade.ino',
        content: `int ledPin = 9;
int brightness = 0;
int fadeAmount = 15;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  analogWrite(ledPin, brightness);
  Serial.println(brightness);
  brightness = brightness + fadeAmount;
  if (brightness <= 0 || brightness >= 255) {
    fadeAmount = -fadeAmount;
  }
  delay(60);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_led_b',
          defId: 'led_blue',
          x: 458,
          y: 382,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 3.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wf1', fromRef: 'board:9', toRef: 'bb:B_12', color: '#3b82f6' },
        { id: 'wf2', fromRef: 'bb:B_13', toRef: 'bb:TN_13', color: '#1e293b' },
        { id: 'wf3', fromRef: 'bb:TN_2', toRef: 'board:GND', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'read_analog',
    titleMs: 'ReadAnalog (Potensiometer)',
    titleEn: 'ReadAnalog (Potentiometer)',
    descriptionMs: 'Membaca nilai analog A0 daripada potensiometer dan memaparkan ke Serial Plotter.',
    descriptionEn: 'Reads A0 analog value from potentiometer and streams to Serial Plotter.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'ReadAnalog.ino',
        content: `const int POT_PIN = A0;
const int LED_PIN = 9;

void setup() {
  Serial.begin(9600);
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  int raw = analogRead(POT_PIN);
  int pwm = map(raw, 0, 1023, 0, 255);
  analogWrite(LED_PIN, pwm);
  Serial.println(raw);
  delay(120);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_pot_1',
          defId: 'potentiometer',
          x: 362,
          y: 386,
          rotation: 0,
          params: { maxOhm: 10000, knobPct: 50 },
          runtimeState: { knobPct: 50 },
        },
        {
          instanceId: 'comp_led_1',
          defId: 'led_green',
          x: 522,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wa1', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wa2', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wa3', fromRef: 'bb:TP_6', toRef: 'bb:B_6', color: '#ef4444' },
        { id: 'wa4', fromRef: 'bb:B_7', toRef: 'board:A0', color: '#eab308' },
        { id: 'wa5', fromRef: 'bb:B_8', toRef: 'bb:TN_8', color: '#1e293b' },
        { id: 'wa6', fromRef: 'board:9', toRef: 'bb:B_16', color: '#22c55e' },
        { id: 'wa7', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'servo_sweep',
    titleMs: 'Servo Sweep (SG90)',
    titleEn: 'Servo Sweep (SG90)',
    descriptionMs: 'Menggerakkan motor servo SG90 pada pin 9 dari 0° ke 180°.',
    descriptionEn: 'Sweeps an SG90 servo motor on pin 9 from 0° to 180°.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'ServoSweep.ino',
        content: `#include <Servo.h>

Servo myservo;
int pos = 0;

void setup() {
  myservo.attach(9);
  Serial.begin(9600);
}

void loop() {
  for (pos = 0; pos <= 180; pos += 15) {
    myservo.write(pos);
    Serial.print("Sudut Servo: ");
    Serial.println(pos);
    delay(120);
  }
  for (pos = 180; pos >= 0; pos -= 15) {
    myservo.write(pos);
    Serial.print("Sudut Servo: ");
    Serial.println(pos);
    delay(120);
  }
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_servo_1',
          defId: 'servo_sg90',
          x: 414,
          y: 386,
          rotation: 0,
          params: {},
          runtimeState: { angleDeg: 90 },
        },
      ],
      wires: [
        { id: 'ws1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'ws2', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'ws3', fromRef: 'bb:B_10', toRef: 'bb:TN_10', color: '#1e293b' },
        { id: 'ws4', fromRef: 'bb:B_11', toRef: 'bb:TP_11', color: '#ef4444' },
        { id: 'ws5', fromRef: 'board:9', toRef: 'bb:B_12', color: '#f97316' },
      ],
    },
  },
  {
    id: 'lcd_hello',
    titleMs: 'LCD Hello (I2C 16x2)',
    titleEn: 'LCD Hello (I2C 16x2)',
    descriptionMs: 'Memaparkan teks dan masa berjalan pada skrin LCD 16x2 I2C (SDA=A4, SCL=A5).',
    descriptionEn: 'Displays text and elapsed uptime on a 16x2 I2C LCD display (SDA=A4, SCL=A5).',
    boardId: 'uno',
    boardIds: ['uno', 'uno_r4_minima', 'uno_r4_wifi', 'nano', 'nano_every', 'pro_mini'],
    family: 'arduino',
    files: [
      {
        name: 'LCDHello.ino',
        content: `#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int count = 0;

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("ArduinoSim Droid");
  Serial.begin(9600);
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print("Masa: ");
  lcd.print(count);
  lcd.print(" saat   ");
  Serial.print("LCD Tick: ");
  Serial.println(count);
  count = count + 1;
  delay(1000);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_lcd_1',
          defId: 'lcd_i2c',
          x: 352,
          y: 376,
          rotation: 0,
          params: { address: '0x27' },
          runtimeState: { lcdLines: ['', ''], lcdBacklight: true },
        },
      ],
      wires: [
        { id: 'wl1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wl2', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wl3', fromRef: 'bb:B_6', toRef: 'bb:TN_6', color: '#1e293b' },
        { id: 'wl4', fromRef: 'bb:B_8', toRef: 'bb:TP_8', color: '#ef4444' },
        { id: 'wl5', fromRef: 'board:A4', toRef: 'bb:B_10', color: '#22c55e' },
        { id: 'wl6', fromRef: 'board:A5', toRef: 'bb:B_12', color: '#eab308' },
      ],
    },
  },
  {
    id: 'dht11_reader',
    titleMs: 'DHT11 Reader (Suhu & Kelembapan)',
    titleEn: 'DHT11 Reader (Temp & Humidity)',
    descriptionMs: 'Membaca suhu dan kelembapan daripada sensor DHT11 pada pin 2.',
    descriptionEn: 'Reads temperature and humidity from DHT11 sensor on pin 2.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'DHT11Reader.ino',
        content: `#include <DHT.h>

#define DHTPIN 2
#define DHTTYPE DHT11
DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(9600);
  dht.begin();
  Serial.println("DHT11 Sedia!");
}

void loop() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();
  Serial.print("Suhu: ");
  Serial.print(t);
  Serial.print(" C | Kelembapan: ");
  Serial.print(h);
  Serial.println(" %");
  delay(1000);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_dht_1',
          defId: 'dht11',
          x: 422,
          y: 386,
          rotation: 0,
          params: { temperatureC: 28, humidityPct: 65 },
          runtimeState: { temperatureC: 28, humidityPct: 65 },
        },
      ],
      wires: [
        { id: 'wd1', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wd2', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wd3', fromRef: 'bb:B_10', toRef: 'bb:TP_10', color: '#ef4444' },
        { id: 'wd4', fromRef: 'board:2', toRef: 'bb:B_11', color: '#0ea5e9' },
        { id: 'wd5', fromRef: 'bb:B_12', toRef: 'bb:TN_12', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'ultrasonic_distance',
    titleMs: 'Ultrasonic Distance (HC-SR04)',
    titleEn: 'Ultrasonic Distance (HC-SR04)',
    descriptionMs: 'Mengukur jarak objek menggunakan HC-SR04 dan menyalakan LED amaran jika < 25 cm.',
    descriptionEn: 'Measures obstacle distance via HC-SR04 and lights warning LED if < 25 cm.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'UltrasonicDistance.ino',
        content: `const int TRIG_PIN = 9;
const int ECHO_PIN = 10;
const int LED_PIN = 13;

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH);
  float distance = duration * 0.034 / 2;

  Serial.print("Jarak: ");
  Serial.print(distance);
  Serial.println(" cm");

  if (distance < 25) {
    digitalWrite(LED_PIN, HIGH);
  } else {
    digitalWrite(LED_PIN, LOW);
  }
  delay(250);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_us_1',
          defId: 'hcsr04',
          x: 381,
          y: 388,
          rotation: 0,
          params: { distanceCm: 42 },
          runtimeState: { distanceCm: 42 },
        },
        {
          instanceId: 'comp_led_u',
          defId: 'led_red',
          x: 554,
          y: 382,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wu1', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wu2', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wu3', fromRef: 'bb:B_8', toRef: 'bb:TP_8', color: '#ef4444' },
        { id: 'wu4', fromRef: 'board:9', toRef: 'bb:B_9', color: '#22c55e' },
        { id: 'wu5', fromRef: 'board:10', toRef: 'bb:B_10', color: '#eab308' },
        { id: 'wu6', fromRef: 'bb:B_11', toRef: 'bb:TN_11', color: '#1e293b' },
        { id: 'wu7', fromRef: 'board:13', toRef: 'bb:B_18', color: '#ef4444' },
        { id: 'wu8', fromRef: 'bb:B_19', toRef: 'bb:TN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'rfid_basic',
    titleMs: 'RFID Basic (RC522 SPI)',
    titleEn: 'RFID Basic (RC522 SPI)',
    descriptionMs: 'Mengimbas kad RFID pada modul RC522 (SPI) dan memaparkan UID pada Serial Monitor.',
    descriptionEn: 'Scans an RFID card on RC522 (SPI) and prints the card UID to Serial Monitor.',
    boardId: 'uno',
    boardIds: ['uno', 'uno_r4_minima', 'uno_r4_wifi', 'nano', 'nano_every', 'pro_mini'],
    family: 'arduino',
    files: [
      {
        name: 'RFIDBasic.ino',
        content: `#include <SPI.h>
#include <MFRC522.h>

#define SS_PIN 10
#define RST_PIN 9
MFRC522 rfid(SS_PIN, RST_PIN);

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  pinMode(7, OUTPUT);
  Serial.println("Sentuh kad RFID pada modul RC522...");
}

void loop() {
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    Serial.print("Kad UID Dikesan: ");
    Serial.println(rfid.getUidString());
    digitalWrite(7, HIGH);
    delay(600);
    digitalWrite(7, LOW);
  }
  delay(150);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_rfid_1',
          defId: 'rfid_rc522',
          x: 366,
          y: 370,
          rotation: 0,
          params: { uid: 'A3 B4 19 0F' },
          runtimeState: { rfidPresent: false },
        },
        {
          instanceId: 'comp_led_r',
          defId: 'led_green',
          x: 554,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wr1', fromRef: 'board:10', toRef: 'bb:B_6', color: '#eab308' },
        { id: 'wr2', fromRef: 'board:13', toRef: 'bb:B_7', color: '#3b82f6' },
        { id: 'wr3', fromRef: 'board:11', toRef: 'bb:B_8', color: '#a855f7' },
        { id: 'wr4', fromRef: 'board:12', toRef: 'bb:B_9', color: '#f97316' },
        { id: 'wr5', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wr6', fromRef: 'bb:B_10', toRef: 'bb:TN_10', color: '#1e293b' },
        { id: 'wr7', fromRef: 'board:9', toRef: 'bb:B_11', color: '#ec4899' },
        { id: 'wr8', fromRef: 'board:3.3V', toRef: 'bb:B_12', color: '#ef4444' },
        { id: 'wr9', fromRef: 'board:7', toRef: 'bb:B_18', color: '#22c55e' },
        { id: 'wr10', fromRef: 'bb:B_19', toRef: 'bb:TN_19', color: '#1e293b' },
      ],
    },
  },
  // === BOARD-TAILORED ARDUINO EXAMPLES ===
  {
    id: 'arduino_r4_dac_wave',
    titleMs: 'Uno R4 DAC Gelombang Sinus + LED',
    titleEn: 'Uno R4 DAC Sine Wave + LED',
    descriptionMs: 'Khusus Arduino Uno R4 Minima / WiFi: menjana isyarat analog DAC sebenar pada pin A0 sambil memaparkan graf di Serial Plotter.',
    descriptionEn: 'Tailored for Arduino Uno R4 Minima / WiFi: outputs true analog DAC signal on pin A0 and streams waveform to Serial Plotter.',
    boardId: 'uno_r4_minima',
    boardIds: ['uno_r4_minima', 'uno_r4_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'UnoR4_DAC_Wave.ino',
        content: `// Arduino Uno R4 Minima / R4 WiFi — Penjana Gelombang DAC (A0)
const int DAC_PIN = A0;
const int LED_PIN = 9;
float phase = 0.0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  int dacVal = (int)(127.5 + 127.5 * sin(phase));
  dacWrite(DAC_PIN, dacVal);
  analogWrite(LED_PIN, dacVal);

  Serial.println(dacVal);
  phase += 0.25;
  if (phase > 6.283) {
    phase = 0.0;
  }
  delay(50);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_led_r4',
          defId: 'led_blue',
          x: 458,
          y: 382,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 3.0 },
          runtimeState: { brightness: 0 },
        },
        {
          instanceId: 'comp_led_dac',
          defId: 'led_green',
          x: 522,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wr4_1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wr4_2', fromRef: 'board:9', toRef: 'bb:B_12', color: '#3b82f6' },
        { id: 'wr4_3', fromRef: 'bb:B_13', toRef: 'bb:TN_13', color: '#1e293b' },
        { id: 'wr4_4', fromRef: 'board:A0', toRef: 'bb:B_16', color: '#22c55e' },
        { id: 'wr4_5', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'arduino_nano_oled_dht',
    titleMs: 'Nano / Uno Stesen Cuaca OLED + DHT11',
    titleEn: 'Nano / Uno OLED + DHT11 Weather Station',
    descriptionMs: 'Sesuai untuk Arduino Nano, Nano Every, Pro Mini & Uno: membaca DHT11 (Pin 2) dan memaparkan suhu pada OLED SSD1306 (I2C A4/A5).',
    descriptionEn: 'For Arduino Nano, Nano Every, Pro Mini & Uno: reads DHT11 (Pin 2) and renders telemetry on OLED SSD1306 (I2C A4/A5).',
    boardId: 'nano',
    boardIds: ['nano', 'nano_every', 'pro_mini', 'uno', 'uno_r4_minima', 'uno_r4_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'Nano_OLED_DHT11.ino',
        content: `// Arduino Nano / Pro Mini / Uno — OLED SSD1306 + DHT11
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>

#define DHTPIN 2
#define DHTTYPE DHT11
Adafruit_SSD1306 display(128, 64, &Wire, -1);
DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(9600);
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("Nano Cuaca OLED");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("=== STESEN NANO ===");
  display.setCursor(0, 12);
  display.print("Suhu : ");
  display.print(t);
  display.println(" C");
  display.setCursor(0, 24);
  display.print("Lembap: ");
  display.print(h);
  display.println(" %");

  Serial.print("Suhu=");
  Serial.print(t);
  Serial.print("C, Kelembapan=");
  Serial.print(h);
  Serial.println("%");
  delay(1000);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_oled_n',
          defId: 'oled_ssd1306',
          x: 357,
          y: 368,
          rotation: 0,
          params: { address: '0x3C' },
          runtimeState: { oledLines: [] },
        },
        {
          instanceId: 'comp_dht_n',
          defId: 'dht11',
          x: 502,
          y: 370,
          rotation: 0,
          params: { temperatureC: 29, humidityPct: 68 },
          runtimeState: { temperatureC: 29, humidityPct: 68 },
        },
      ],
      wires: [
        { id: 'wno_1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wno_2', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wno_3', fromRef: 'bb:B_7', toRef: 'bb:TN_7', color: '#1e293b' },
        { id: 'wno_4', fromRef: 'bb:B_8', toRef: 'bb:TP_8', color: '#ef4444' },
        { id: 'wno_5', fromRef: 'board:A5', toRef: 'bb:B_9', color: '#eab308' },
        { id: 'wno_6', fromRef: 'board:A4', toRef: 'bb:B_10', color: '#22c55e' },
        { id: 'wno_7', fromRef: 'bb:B_15', toRef: 'bb:TP_15', color: '#ef4444' },
        { id: 'wno_8', fromRef: 'board:2', toRef: 'bb:B_16', color: '#0ea5e9' },
        { id: 'wno_9', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'arduino_mega_alarm_relay',
    titleMs: 'Mega / Leonardo Kawalan Relay & Buzzer',
    titleEn: 'Mega / Leonardo Relay & Buzzer Control',
    descriptionMs: 'Sesuai untuk Arduino Mega 2560, Leonardo & Micro: suis butang mengaktifkan Modul Relay 5V, Buzzer Pasif (tone), dan lampu isyarat LED.',
    descriptionEn: 'Built for Arduino Mega 2560, Leonardo & Micro: tactile switch triggers 5V Relay, Passive Buzzer tone(), and red/green status LEDs.',
    boardId: 'mega2560',
    boardIds: ['mega2560', 'leonardo', 'micro', 'uno'],
    family: 'arduino',
    files: [
      {
        name: 'Mega_Relay_Alarm.ino',
        content: `// Arduino Mega 2560 / Leonardo — Pengawal Relay & Penggera
const int BTN_PIN = 4;
const int LED_GREEN = 5;
const int LED_RED = 6;
const int RELAY_PIN = 7;
const int BUZZER_PIN = 8;

void setup() {
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_RED, OUTPUT);
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Sistem Pengawal Relay Mega Sedia");
}

void loop() {
  if (digitalRead(BTN_PIN) == LOW) {
    digitalWrite(RELAY_PIN, HIGH);
    digitalWrite(LED_RED, HIGH);
    digitalWrite(LED_GREEN, LOW);
    tone(BUZZER_PIN, 1320);
    Serial.println("AMARAN: Relay AKTIF!");
    delay(250);
  } else {
    digitalWrite(RELAY_PIN, LOW);
    digitalWrite(LED_RED, LOW);
    digitalWrite(LED_GREEN, HIGH);
    noTone(BUZZER_PIN);
    delay(100);
  }
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_btn_m',
          defId: 'pushbutton',
          x: 366,
          y: 436,
          rotation: 0,
          params: {},
          runtimeState: { pressed: false },
        },
        {
          instanceId: 'comp_led_mg',
          defId: 'led_green',
          x: 410,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
        {
          instanceId: 'comp_buz_m',
          defId: 'buzzer_passive',
          x: 462,
          y: 382,
          rotation: 0,
          params: { active: false, defaultFreqHz: 1320 },
          runtimeState: { buzzerOn: false },
        },
        {
          instanceId: 'comp_rel_m',
          defId: 'relay',
          x: 513,
          y: 374,
          rotation: 0,
          params: { activeHigh: true },
          runtimeState: { relayClosed: false },
        },
        {
          instanceId: 'comp_led_mr',
          defId: 'led_red',
          x: 602,
          y: 382,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wm1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wm2', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wm3', fromRef: 'bb:TN_3', toRef: 'bb:BN_3', color: '#1e293b' },
        { id: 'wm4', fromRef: 'board:4', toRef: 'bb:B_6', color: '#3b82f6' },
        { id: 'wm5', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wm6', fromRef: 'board:5', toRef: 'bb:B_9', color: '#22c55e' },
        { id: 'wm7', fromRef: 'bb:B_10', toRef: 'bb:TN_10', color: '#1e293b' },
        { id: 'wm8', fromRef: 'board:8', toRef: 'bb:B_12', color: '#f97316' },
        { id: 'wm9', fromRef: 'bb:B_14', toRef: 'bb:TN_14', color: '#1e293b' },
        { id: 'wm10', fromRef: 'bb:B_16', toRef: 'bb:TP_16', color: '#ef4444' },
        { id: 'wm11', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
        { id: 'wm12', fromRef: 'board:7', toRef: 'bb:B_18', color: '#a855f7' },
        { id: 'wm13', fromRef: 'board:6', toRef: 'bb:B_21', color: '#ef4444' },
        { id: 'wm14', fromRef: 'bb:B_22', toRef: 'bb:TN_22', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'arduino_due_giga_dac',
    titleMs: 'Due / GIGA R1 DAC0 + LED RGB',
    titleEn: 'Due / GIGA R1 True DAC0 + RGB LED',
    descriptionMs: 'Khusus Arduino Due & GIGA R1 WiFi (3.3V ARM): memacu saluran DAC0 sebenar dan kitaran warna pada LED RGB PWM (Pin 9, 10, 11).',
    descriptionEn: 'For Arduino Due & GIGA R1 WiFi (3.3V ARM): drives true DAC0 output and smooth RGB color cycling on PWM pins 9, 10, 11.',
    boardId: 'due',
    boardIds: ['due', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'DueGiga_DAC_RGB.ino',
        content: `// Arduino Due / GIGA R1 WiFi — DAC0 + LED RGB PWM
const int RED_PIN = 9;
const int GREEN_PIN = 10;
const int BLUE_PIN = 11;
int stepIdx = 0;

void setup() {
  pinMode(RED_PIN, OUTPUT);
  pinMode(GREEN_PIN, OUTPUT);
  pinMode(BLUE_PIN, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  int dacLevel = (stepIdx * 32) % 256;
  dacWrite(DAC0, dacLevel);

  if (stepIdx % 3 == 0) {
    analogWrite(RED_PIN, 255);
    analogWrite(GREEN_PIN, 40);
    analogWrite(BLUE_PIN, 0);
  } else if (stepIdx % 3 == 1) {
    analogWrite(RED_PIN, 0);
    analogWrite(GREEN_PIN, 255);
    analogWrite(BLUE_PIN, 90);
  } else {
    analogWrite(RED_PIN, 40);
    analogWrite(GREEN_PIN, 0);
    analogWrite(BLUE_PIN, 255);
  }

  Serial.println(dacLevel);
  stepIdx++;
  delay(400);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_rgb_due',
          defId: 'led_rgb',
          x: 400,
          y: 380,
          rotation: 0,
          params: { commonCathode: true },
          runtimeState: { rgb: [0, 0, 0], brightness: 0 },
        },
        {
          instanceId: 'comp_led_dac0',
          defId: 'led_green',
          x: 522,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wdg1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wdg2', fromRef: 'board:9', toRef: 'bb:B_8', color: '#ef4444' },
        { id: 'wdg3', fromRef: 'bb:B_9', toRef: 'bb:TN_9', color: '#1e293b' },
        { id: 'wdg4', fromRef: 'board:10', toRef: 'bb:B_10', color: '#22c55e' },
        { id: 'wdg5', fromRef: 'board:11', toRef: 'bb:B_11', color: '#3b82f6' },
        { id: 'wdg6', fromRef: 'board:DAC0', toRef: 'bb:B_16', color: '#eab308' },
        { id: 'wdg7', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
      ],
    },
  },
  // === BOARD-TAILORED ESP32 EXAMPLES ===
  {
    id: 'esp32_devkit_pwm_blink',
    titleMs: 'ESP32 DevKit / WROOM — Blink GPIO 2 & PWM LED',
    titleEn: 'ESP32 DevKit / WROOM — GPIO 2 Blink & PWM LED',
    descriptionMs: 'Untuk ESP32 DevKit V1, WROOM-32 & WROVER: mengkelipkan LED terbina pada GPIO 2 dan memalapkan LED biru pada GPIO 4.',
    descriptionEn: 'For ESP32 DevKit V1, WROOM-32 & WROVER: blinks built-in GPIO 2 LED and smoothly fades blue LED on GPIO 4.',
    boardId: 'esp32',
    boardIds: ESP32_WROOM_FAMILY,
    family: 'esp32',
    files: [
      {
        name: 'ESP32_BlinkPWM.ino',
        content: `// ESP32 DevKit V1 / WROOM-32 / WROVER
const int BUILTIN_PIN = 2; // LED_BUILTIN ESP32 = GPIO 2
const int PWM_PIN = 4;
int level = 0;
int stepDir = 15;

void setup() {
  pinMode(BUILTIN_PIN, OUTPUT);
  pinMode(PWM_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println("ESP32 PWM & Blink bermula!");
}

void loop() {
  analogWrite(PWM_PIN, level);
  if (level >= 128) {
    digitalWrite(BUILTIN_PIN, HIGH);
  } else {
    digitalWrite(BUILTIN_PIN, LOW);
  }

  Serial.println(level);
  level += stepDir;
  if (level <= 0 || level >= 255) {
    stepDir = -stepDir;
  }
  delay(70);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_esp_r',
          defId: 'led_red',
          x: 410,
          y: 382,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
        {
          instanceId: 'comp_esp_b',
          defId: 'led_blue',
          x: 506,
          y: 382,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 3.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'we1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'we2', fromRef: 'board:2', toRef: 'bb:B_9', color: '#ef4444' },
        { id: 'we3', fromRef: 'bb:B_10', toRef: 'bb:TN_10', color: '#1e293b' },
        { id: 'we4', fromRef: 'board:4', toRef: 'bb:B_15', color: '#3b82f6' },
        { id: 'we5', fromRef: 'bb:B_16', toRef: 'bb:TN_16', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_oled_dht11',
    titleMs: 'ESP32 Telemetri OLED I2C (21/22) + DHT11',
    titleEn: 'ESP32 I2C OLED (21/22) + DHT11 Telemetry',
    descriptionMs: 'Menggunakan pin I2C asal ESP32 (SDA=GPIO 21, SCL=GPIO 22) untuk OLED SSD1306 dan sensor DHT11 pada GPIO 4.',
    descriptionEn: 'Uses native ESP32 I2C pins (SDA=GPIO 21, SCL=GPIO 22) with OLED SSD1306 and DHT11 sensor on GPIO 4.',
    boardId: 'esp32',
    boardIds: ESP32_WROOM_FAMILY,
    family: 'esp32',
    files: [
      {
        name: 'ESP32_OLED_DHT11.ino',
        content: `// ESP32 DevKit V1 / WROOM / WROVER — I2C OLED (21/22) + DHT11 (GPIO 4)
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>

#define DHTPIN 4
#define DHTTYPE DHT11
Adafruit_SSD1306 display(128, 64, &Wire, -1);
DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(115200);
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  pinMode(2, OUTPUT);
  Serial.println("ESP32 Telemetri DHT11 Sedia");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  digitalWrite(2, HIGH);
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("ESP32 TELEMETRI");
  display.setCursor(0, 14);
  display.print("Suhu: ");
  display.print(t);
  display.println(" C");
  display.setCursor(0, 28);
  display.print("Lembap: ");
  display.print(h);
  display.println(" %");

  Serial.print("ESP32 Temp: ");
  Serial.print(t);
  Serial.print(" C | Hum: ");
  Serial.println(h);
  delay(500);
  digitalWrite(2, LOW);
  delay(500);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_esp_oled',
          defId: 'oled_ssd1306',
          x: 357,
          y: 368,
          rotation: 0,
          params: { address: '0x3C' },
          runtimeState: { oledLines: [] },
        },
        {
          instanceId: 'comp_esp_dht',
          defId: 'dht11',
          x: 502,
          y: 370,
          rotation: 0,
          params: { temperatureC: 30, humidityPct: 62 },
          runtimeState: { temperatureC: 30, humidityPct: 62 },
        },
      ],
      wires: [
        { id: 'weo1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'weo2', fromRef: 'board:3.3V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'weo3', fromRef: 'bb:B_7', toRef: 'bb:TN_7', color: '#1e293b' },
        { id: 'weo4', fromRef: 'bb:B_8', toRef: 'bb:TP_8', color: '#ef4444' },
        { id: 'weo5', fromRef: 'board:22', toRef: 'bb:B_9', color: '#eab308' },
        { id: 'weo6', fromRef: 'board:21', toRef: 'bb:B_10', color: '#22c55e' },
        { id: 'weo7', fromRef: 'bb:B_15', toRef: 'bb:TP_15', color: '#ef4444' },
        { id: 'weo8', fromRef: 'board:4', toRef: 'bb:B_16', color: '#0ea5e9' },
        { id: 'weo9', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_dac_pot_dimmer',
    titleMs: 'ESP32 DAC (GPIO 25) + Potensiometer + RGB LED',
    titleEn: 'ESP32 DAC (GPIO 25) + Potentiometer + RGB',
    descriptionMs: 'Membaca Potensiometer (A0), mengeluarkan voltan analog DAC pada GPIO 25, dan menukar warna LED RGB pada GPIO 12, 13, 14.',
    descriptionEn: 'Reads Potentiometer (A0), drives analog DAC voltage on GPIO 25, and modulates an RGB LED on GPIO 12, 13, 14.',
    boardId: 'esp32',
    boardIds: ESP32_WROOM_FAMILY,
    family: 'esp32',
    files: [
      {
        name: 'ESP32_DAC_RGB.ino',
        content: `// ESP32 DevKit V1 / WROOM — DAC GPIO 25 + Potensiometer A0 + RGB
const int POT_PIN = A0;
const int DAC_OUT = 25;
const int RGB_R = 12;
const int RGB_G = 13;
const int RGB_B = 14;

void setup() {
  Serial.begin(115200);
  pinMode(RGB_R, OUTPUT);
  pinMode(RGB_G, OUTPUT);
  pinMode(RGB_B, OUTPUT);
}

void loop() {
  int raw = analogRead(POT_PIN);
  int val8 = map(raw, 0, 1023, 0, 255);
  dacWrite(DAC_OUT, val8);

  analogWrite(RGB_R, val8);
  analogWrite(RGB_G, 255 - val8);
  analogWrite(RGB_B, (val8 * 2) % 255);

  Serial.println(val8);
  delay(100);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_esp_rgb',
          defId: 'led_rgb',
          x: 400,
          y: 380,
          rotation: 0,
          params: { commonCathode: true },
          runtimeState: { rgb: [0, 0, 0], brightness: 0 },
        },
        {
          instanceId: 'comp_esp_pot',
          defId: 'potentiometer',
          x: 522,
          y: 386,
          rotation: 0,
          params: { maxOhm: 10000, knobPct: 60 },
          runtimeState: { knobPct: 60 },
        },
        {
          instanceId: 'comp_esp_dacled',
          defId: 'led_green',
          x: 602,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wed1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wed2', fromRef: 'board:3.3V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wed3', fromRef: 'board:12', toRef: 'bb:B_8', color: '#ef4444' },
        { id: 'wed4', fromRef: 'bb:B_9', toRef: 'bb:TN_9', color: '#1e293b' },
        { id: 'wed5', fromRef: 'board:13', toRef: 'bb:B_10', color: '#22c55e' },
        { id: 'wed6', fromRef: 'board:14', toRef: 'bb:B_11', color: '#3b82f6' },
        { id: 'wed7', fromRef: 'bb:B_16', toRef: 'bb:TP_16', color: '#ef4444' },
        { id: 'wed8', fromRef: 'bb:B_17', toRef: 'board:A0', color: '#eab308' },
        { id: 'wed9', fromRef: 'bb:B_18', toRef: 'bb:TN_18', color: '#1e293b' },
        { id: 'wed10', fromRef: 'board:25', toRef: 'bb:B_21', color: '#22c55e' },
        { id: 'wed11', fromRef: 'bb:B_22', toRef: 'bb:TN_22', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_s2_dac_oled',
    titleMs: 'ESP32-S2 — OLED I2C (8/9) + DAC (GPIO 17) + Potentiometer',
    titleEn: 'ESP32-S2 — I2C OLED (8/9) + DAC (17) + Pot',
    descriptionMs: 'Khusus ESP32-S2 Saola/DevKit: guna pin I2C khas SDA=8, SCL=9, DAC GPIO 17, dan kawalan LED GPIO 4 daripada potensiometer A0.',
    descriptionEn: 'Tailored for ESP32-S2: uses S2 I2C pins SDA=8, SCL=9, DAC GPIO 17, and A0 potentiometer LED dimming on GPIO 4.',
    boardId: 'esp32_s2',
    boardIds: ['esp32_s2'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32S2_DAC_OLED.ino',
        content: `// ESP32-S2 Saola / DevKit (SDA=8, SCL=9, DAC=17)
#include <Wire.h>
#include <Adafruit_SSD1306.h>

const int POT_PIN = A0;
const int DAC_PIN = 17;
const int LED_PIN = 4;
Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
}

void loop() {
  int raw = analogRead(POT_PIN);
  int dacVal = map(raw, 0, 1023, 0, 255);
  dacWrite(DAC_PIN, dacVal);
  analogWrite(LED_PIN, dacVal);

  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("ESP32-S2 MONITOR");
  display.setCursor(0, 14);
  display.print("ADC A0 : ");
  display.println(raw);
  display.setCursor(0, 28);
  display.print("DAC 17 : ");
  display.println(dacVal);

  Serial.println(dacVal);
  delay(150);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_s2_oled',
          defId: 'oled_ssd1306',
          x: 357,
          y: 368,
          rotation: 0,
          params: { address: '0x3C' },
          runtimeState: { oledLines: [] },
        },
        {
          instanceId: 'comp_s2_pot',
          defId: 'potentiometer',
          x: 522,
          y: 386,
          rotation: 0,
          params: { maxOhm: 10000, knobPct: 55 },
          runtimeState: { knobPct: 55 },
        },
        {
          instanceId: 'comp_s2_led',
          defId: 'led_blue',
          x: 602,
          y: 382,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 2.9 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'ws2_1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'ws2_2', fromRef: 'board:3.3V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'ws2_3', fromRef: 'bb:B_7', toRef: 'bb:TN_7', color: '#1e293b' },
        { id: 'ws2_4', fromRef: 'bb:B_8', toRef: 'bb:TP_8', color: '#ef4444' },
        { id: 'ws2_5', fromRef: 'board:9', toRef: 'bb:B_9', color: '#eab308' },
        { id: 'ws2_6', fromRef: 'board:8', toRef: 'bb:B_10', color: '#22c55e' },
        { id: 'ws2_7', fromRef: 'bb:B_16', toRef: 'bb:TP_16', color: '#ef4444' },
        { id: 'ws2_8', fromRef: 'bb:B_17', toRef: 'board:A0', color: '#eab308' },
        { id: 'ws2_9', fromRef: 'bb:B_18', toRef: 'bb:TN_18', color: '#1e293b' },
        { id: 'ws2_10', fromRef: 'board:4', toRef: 'bb:B_21', color: '#3b82f6' },
        { id: 'ws2_11', fromRef: 'bb:B_22', toRef: 'bb:TN_22', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_s3_rgb_servo',
    titleMs: 'ESP32-S3 DevKitC — Pintu Servo + LED RGB + Butang',
    titleEn: 'ESP32-S3 DevKitC — Servo Gate + RGB LED + Button',
    descriptionMs: 'Direka untuk ESP32-S3 DevKitC-1 & ESP32-S2: tekan butang (GPIO 4) untuk membuka palang Servo SG90 (GPIO 5) dan menukar status LED RGB (GPIO 6, 7, 10).',
    descriptionEn: 'Designed for ESP32-S3 DevKitC-1 & ESP32-S2: button press (GPIO 4) opens Servo SG90 gate (GPIO 5) and switches RGB LED state (GPIO 6, 7, 10).',
    boardId: 'esp32_s3_devkit',
    boardIds: ['esp32_s3_devkit', 'esp32_s2'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32S3_GateServo.ino',
        content: `// ESP32-S3 DevKitC-1 — Palang Automatik Servo & Status RGB
#include <Servo.h>

const int BTN_PIN = 4;
const int SERVO_PIN = 5;
const int RGB_R = 6;
const int RGB_G = 7;
const int RGB_B = 10;

Servo gateServo;

void setup() {
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(RGB_R, OUTPUT);
  pinMode(RGB_G, OUTPUT);
  pinMode(RGB_B, OUTPUT);
  gateServo.attach(SERVO_PIN);
  Serial.begin(115200);
  Serial.println("ESP32-S3 Palang Servo Sedia");
}

void loop() {
  if (digitalRead(BTN_PIN) == LOW) {
    gateServo.write(160);
    digitalWrite(RGB_R, LOW);
    digitalWrite(RGB_G, HIGH);
    digitalWrite(RGB_B, LOW);
    Serial.println("PALANG TERBUKA (160 darjah)");
  } else {
    gateServo.write(20);
    digitalWrite(RGB_R, HIGH);
    digitalWrite(RGB_G, LOW);
    digitalWrite(RGB_B, LOW);
  }
  delay(120);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_s3_btn',
          defId: 'pushbutton',
          x: 350,
          y: 436,
          rotation: 0,
          params: {},
          runtimeState: { pressed: false },
        },
        {
          instanceId: 'comp_s3_rgb',
          defId: 'led_rgb',
          x: 432,
          y: 380,
          rotation: 0,
          params: { commonCathode: true },
          runtimeState: { rgb: [0, 0, 0], brightness: 0 },
        },
        {
          instanceId: 'comp_s3_servo',
          defId: 'servo_sg90',
          x: 494,
          y: 386,
          rotation: 0,
          params: {},
          runtimeState: { angleDeg: 20 },
        },
      ],
      wires: [
        { id: 'ws3_1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'ws3_2', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'ws3_3', fromRef: 'bb:TN_3', toRef: 'bb:BN_3', color: '#1e293b' },
        { id: 'ws3_4', fromRef: 'board:4', toRef: 'bb:B_5', color: '#3b82f6' },
        { id: 'ws3_5', fromRef: 'bb:I_5', toRef: 'bb:BN_5', color: '#1e293b' },
        { id: 'ws3_6', fromRef: 'board:6', toRef: 'bb:B_10', color: '#ef4444' },
        { id: 'ws3_7', fromRef: 'bb:B_11', toRef: 'bb:TN_11', color: '#1e293b' },
        { id: 'ws3_8', fromRef: 'board:7', toRef: 'bb:B_12', color: '#22c55e' },
        { id: 'ws3_9', fromRef: 'board:10', toRef: 'bb:B_13', color: '#3b82f6' },
        { id: 'ws3_10', fromRef: 'bb:B_15', toRef: 'bb:TN_15', color: '#1e293b' },
        { id: 'ws3_11', fromRef: 'bb:B_16', toRef: 'bb:TP_16', color: '#ef4444' },
        { id: 'ws3_12', fromRef: 'board:5', toRef: 'bb:B_17', color: '#f97316' },
      ],
    },
  },
  {
    id: 'esp32_c3_ultrasonic_alert',
    titleMs: 'ESP32-C3 / C6 / H2 — Radar Ultrasonik + Buzzer',
    titleEn: 'ESP32-C3 / C6 / H2 — Ultrasonic Radar + Buzzer',
    descriptionMs: 'Sesuai untuk siri RISC-V ESP32-C3 SuperMini, ESP32-C6 & ESP32-H2: HC-SR04 (GPIO 2/3), Buzzer Pasif (GPIO 4) dan LED terbina GPIO 8.',
    descriptionEn: 'Made for RISC-V ESP32-C3 SuperMini, C6 & H2: HC-SR04 (GPIO 2/3), Passive Buzzer (GPIO 4), and built-in LED on GPIO 8.',
    boardId: 'esp32_c3_supermini',
    boardIds: ['esp32_c3_supermini', 'esp32_c6', 'esp32_h2'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32_RISCV_Radar.ino',
        content: `// ESP32-C3 / ESP32-C6 / ESP32-H2 — Radar Jarak HC-SR04
const int TRIG_PIN = 2;
const int ECHO_PIN = 3;
const int BUZ_PIN = 4;
const int LED_PIN = 8; // LED_BUILTIN C3/C6/H2 = GPIO 8

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(BUZ_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println("Radar RISC-V Sedia!");
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long dur = pulseIn(ECHO_PIN, HIGH);
  float cm = dur * 0.034 / 2;
  Serial.println(cm);

  if (cm < 30) {
    digitalWrite(LED_PIN, HIGH);
    tone(BUZ_PIN, 1600);
  } else {
    digitalWrite(LED_PIN, LOW);
    noTone(BUZ_PIN);
  }
  delay(200);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_c3_us',
          defId: 'hcsr04',
          x: 381,
          y: 388,
          rotation: 0,
          params: { distanceCm: 22 },
          runtimeState: { distanceCm: 22 },
        },
        {
          instanceId: 'comp_c3_buz',
          defId: 'buzzer_passive',
          x: 494,
          y: 382,
          rotation: 0,
          params: { active: false, defaultFreqHz: 1600 },
          runtimeState: { buzzerOn: false },
        },
        {
          instanceId: 'comp_c3_led',
          defId: 'led_red',
          x: 570,
          y: 382,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wc3_1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wc3_2', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wc3_3', fromRef: 'bb:B_8', toRef: 'bb:TP_8', color: '#ef4444' },
        { id: 'wc3_4', fromRef: 'board:2', toRef: 'bb:B_9', color: '#22c55e' },
        { id: 'wc3_5', fromRef: 'board:3', toRef: 'bb:B_10', color: '#eab308' },
        { id: 'wc3_6', fromRef: 'bb:B_11', toRef: 'bb:TN_11', color: '#1e293b' },
        { id: 'wc3_7', fromRef: 'board:4', toRef: 'bb:B_14', color: '#f97316' },
        { id: 'wc3_8', fromRef: 'bb:B_16', toRef: 'bb:TN_16', color: '#1e293b' },
        { id: 'wc3_9', fromRef: 'board:8', toRef: 'bb:B_19', color: '#ef4444' },
        { id: 'wc3_10', fromRef: 'bb:B_20', toRef: 'bb:TN_20', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_c6_oled_pot',
    titleMs: 'ESP32-C6 DevKitC — OLED I2C (6/7) + Potentiometer',
    titleEn: 'ESP32-C6 DevKitC — I2C OLED (6/7) + Potentiometer',
    descriptionMs: 'Khusus ESP32-C6 DevKitC-1: memaparkan bacaan analog A0 pada OLED SSD1306 melalui pin I2C khas C6 (SDA=6, SCL=7).',
    descriptionEn: 'Tailored for ESP32-C6 DevKitC-1: displays A0 analog reading on OLED SSD1306 via C6 native I2C (SDA=6, SCL=7).',
    boardId: 'esp32_c6',
    boardIds: ['esp32_c6'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32C6_OLED_Pot.ino',
        content: `// ESP32-C6 DevKitC-1 (I2C SDA=6, SCL=7, LED=8)
#include <Wire.h>
#include <Adafruit_SSD1306.h>

const int POT_PIN = A0;
const int LED_PIN = 8;
Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
}

void loop() {
  int raw = analogRead(POT_PIN);
  int pct = map(raw, 0, 1023, 0, 100);
  analogWrite(LED_PIN, map(raw, 0, 1023, 0, 255));

  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("ESP32-C6 SENSOR");
  display.setCursor(0, 14);
  display.print("ADC A0 : ");
  display.println(raw);
  display.setCursor(0, 28);
  display.print("Kuasa  : ");
  display.print(pct);
  display.println(" %");

  Serial.println(raw);
  delay(150);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_c6_oled',
          defId: 'oled_ssd1306',
          x: 357,
          y: 368,
          rotation: 0,
          params: { address: '0x3C' },
          runtimeState: { oledLines: [] },
        },
        {
          instanceId: 'comp_c6_pot',
          defId: 'potentiometer',
          x: 522,
          y: 386,
          rotation: 0,
          params: { maxOhm: 10000, knobPct: 70 },
          runtimeState: { knobPct: 70 },
        },
        {
          instanceId: 'comp_c6_led',
          defId: 'led_green',
          x: 602,
          y: 382,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wc6_1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wc6_2', fromRef: 'board:3.3V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wc6_3', fromRef: 'bb:B_7', toRef: 'bb:TN_7', color: '#1e293b' },
        { id: 'wc6_4', fromRef: 'bb:B_8', toRef: 'bb:TP_8', color: '#ef4444' },
        { id: 'wc6_5', fromRef: 'board:7', toRef: 'bb:B_9', color: '#eab308' },
        { id: 'wc6_6', fromRef: 'board:6', toRef: 'bb:B_10', color: '#22c55e' },
        { id: 'wc6_7', fromRef: 'bb:B_16', toRef: 'bb:TP_16', color: '#ef4444' },
        { id: 'wc6_8', fromRef: 'bb:B_17', toRef: 'board:A0', color: '#eab308' },
        { id: 'wc6_9', fromRef: 'bb:B_18', toRef: 'bb:TN_18', color: '#1e293b' },
        { id: 'wc6_10', fromRef: 'board:8', toRef: 'bb:B_21', color: '#22c55e' },
        { id: 'wc6_11', fromRef: 'bb:B_22', toRef: 'bb:TN_22', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_cam_pir_flash',
    titleMs: 'ESP32-CAM — Sensor PIR + Lampu Flash (GPIO 4)',
    titleEn: 'ESP32-CAM — PIR Motion + Flash LED (GPIO 4)',
    descriptionMs: 'Khusus untuk AI-Thinker ESP32-CAM: apabila sensor gerakan PIR (GPIO 12) mengesan gerakan, lampu Flash LED (GPIO 4) dan modul Relay (GPIO 13) diaktifkan.',
    descriptionEn: 'Built specifically for AI-Thinker ESP32-CAM: PIR motion on GPIO 12 triggers onboard Flash LED (GPIO 4) and Relay module (GPIO 13).',
    boardId: 'esp32_cam',
    boardIds: ['esp32_cam'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32CAM_PIR_Flash.ino',
        content: `// AI-Thinker ESP32-CAM — Pengesan Gerakan PIR + Lampu Flash GPIO 4
const int FLASH_LED_PIN = 4;
const int PIR_PIN = 12;
const int RELAY_PIN = 13;

void setup() {
  pinMode(FLASH_LED_PIN, OUTPUT);
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(PIR_PIN, INPUT);
  Serial.begin(115200);
  Serial.println("ESP32-CAM PIR Sedia (Tekan suis PIR untuk uji gerakan)");
}

void loop() {
  int motion = digitalRead(PIR_PIN);
  if (motion == HIGH) {
    digitalWrite(FLASH_LED_PIN, HIGH);
    digitalWrite(RELAY_PIN, HIGH);
    Serial.println("GERAKAN DIKESAN -> Lampu Flash GPIO 4 HIDUP!");
    delay(400);
  } else {
    digitalWrite(FLASH_LED_PIN, LOW);
    digitalWrite(RELAY_PIN, LOW);
    delay(150);
  }
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_cam_pir',
          defId: 'pir',
          x: 372,
          y: 386,
          rotation: 0,
          params: { motionDetected: false },
          runtimeState: { motionDetected: false },
        },
        {
          instanceId: 'comp_cam_flash',
          defId: 'led_blue',
          x: 458,
          y: 382,
          rotation: 0,
          params: { color: '#f8fafc', forwardVoltage: 2.8 },
          runtimeState: { brightness: 0 },
        },
        {
          instanceId: 'comp_cam_relay',
          defId: 'relay',
          x: 513,
          y: 374,
          rotation: 0,
          params: { activeHigh: true },
          runtimeState: { relayClosed: false },
        },
      ],
      wires: [
        { id: 'wcam1', fromRef: 'board:GND', toRef: 'bb:TN_2', color: '#1e293b' },
        { id: 'wcam2', fromRef: 'board:5V', toRef: 'bb:TP_2', color: '#ef4444' },
        { id: 'wcam3', fromRef: 'bb:B_7', toRef: 'bb:TP_7', color: '#ef4444' },
        { id: 'wcam4', fromRef: 'board:12', toRef: 'bb:B_8', color: '#eab308' },
        { id: 'wcam5', fromRef: 'bb:B_9', toRef: 'bb:TN_9', color: '#1e293b' },
        { id: 'wcam6', fromRef: 'board:4', toRef: 'bb:B_12', color: '#38bdf8' },
        { id: 'wcam7', fromRef: 'bb:B_13', toRef: 'bb:TN_13', color: '#1e293b' },
        { id: 'wcam8', fromRef: 'bb:B_16', toRef: 'bb:TP_16', color: '#ef4444' },
        { id: 'wcam9', fromRef: 'bb:B_17', toRef: 'bb:TN_17', color: '#1e293b' },
        { id: 'wcam10', fromRef: 'board:13', toRef: 'bb:B_18', color: '#a855f7' },
      ],
    },
  },
];
