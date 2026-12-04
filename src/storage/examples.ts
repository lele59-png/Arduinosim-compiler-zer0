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
  files: SketchFileTab[];
  circuit: CircuitPreset;
}

export const BUILTIN_EXAMPLES: BuiltInExample[] = [
  {
    id: 'blink',
    titleMs: 'Blink (LED Berkelip)',
    titleEn: 'Blink (LED Flash)',
    descriptionMs: 'Mengkelipkan LED terbina dan LED merah pada pin 13 setiap 500ms.',
    descriptionEn: 'Blinks the built-in LED and external red LED on pin 13 every 500ms.',
    boardId: 'uno',
    files: [
      {
        name: 'Blink.ino',
        content: `// Contoh Asas: LED Berkelip pada Pin 13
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
          x: 420,
          y: 230,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
        {
          instanceId: 'comp_res_1',
          defId: 'resistor',
          x: 340,
          y: 295,
          rotation: 0,
          params: { resistanceOhm: 220 },
          runtimeState: {},
        },
      ],
      wires: [
        { id: 'w1', fromRef: 'board:13', toRef: 'comp_res_1:P1', color: '#ef4444' },
        { id: 'w2', fromRef: 'comp_res_1:P2', toRef: 'comp_led_1:A', color: '#f97316' },
        { id: 'w3', fromRef: 'comp_led_1:K', toRef: 'board:GND', color: '#1e293b' },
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
          x: 350,
          y: 205,
          rotation: 0,
          params: {},
          runtimeState: { pressed: false },
        },
        {
          instanceId: 'comp_led_g',
          defId: 'led_green',
          x: 470,
          y: 210,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wb1', fromRef: 'board:2', toRef: 'comp_btn_1:1A', color: '#3b82f6' },
        { id: 'wb2', fromRef: 'comp_btn_1:1B', toRef: 'board:GND', color: '#1e293b' },
        { id: 'wb3', fromRef: 'board:13', toRef: 'comp_led_g:A', color: '#22c55e' },
        { id: 'wb4', fromRef: 'comp_led_g:K', toRef: 'board:GND', color: '#1e293b' },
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
          x: 420,
          y: 220,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 3.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wf1', fromRef: 'board:9', toRef: 'comp_led_b:A', color: '#3b82f6' },
        { id: 'wf2', fromRef: 'comp_led_b:K', toRef: 'board:GND', color: '#1e293b' },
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
          x: 340,
          y: 215,
          rotation: 0,
          params: { maxOhm: 10000, knobPct: 50 },
          runtimeState: { knobPct: 50 },
        },
        {
          instanceId: 'comp_led_1',
          defId: 'led_green',
          x: 465,
          y: 225,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wa1', fromRef: 'board:5V', toRef: 'comp_pot_1:VCC', color: '#ef4444' },
        { id: 'wa2', fromRef: 'board:A0', toRef: 'comp_pot_1:SIG', color: '#eab308' },
        { id: 'wa3', fromRef: 'board:GND', toRef: 'comp_pot_1:GND', color: '#1e293b' },
        { id: 'wa4', fromRef: 'board:9', toRef: 'comp_led_1:A', color: '#22c55e' },
        { id: 'wa5', fromRef: 'comp_led_1:K', toRef: 'board:GND', color: '#1e293b' },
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
          x: 380,
          y: 195,
          rotation: 0,
          params: {},
          runtimeState: { angleDeg: 90 },
        },
      ],
      wires: [
        { id: 'ws1', fromRef: 'board:GND', toRef: 'comp_servo_1:GND', color: '#1e293b' },
        { id: 'ws2', fromRef: 'board:5V', toRef: 'comp_servo_1:VCC', color: '#ef4444' },
        { id: 'ws3', fromRef: 'board:9', toRef: 'comp_servo_1:SIG', color: '#f97316' },
      ],
    },
  },
  {
    id: 'lcd_hello',
    titleMs: 'LCD Hello (I2C 16x2)',
    titleEn: 'LCD Hello (I2C 16x2)',
    descriptionMs: 'Memaparkan teks dan masa berjalan pada skrin LCD 16x2 I2C.',
    descriptionEn: 'Displays text and elapsed uptime on a 16x2 I2C LCD display.',
    boardId: 'uno',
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
          x: 350,
          y: 185,
          rotation: 0,
          params: { address: '0x27' },
          runtimeState: { lcdLines: ['', ''], lcdBacklight: true },
        },
      ],
      wires: [
        { id: 'wl1', fromRef: 'board:GND', toRef: 'comp_lcd_1:GND', color: '#1e293b' },
        { id: 'wl2', fromRef: 'board:5V', toRef: 'comp_lcd_1:VCC', color: '#ef4444' },
        { id: 'wl3', fromRef: 'board:A4', toRef: 'comp_lcd_1:SDA', color: '#22c55e' },
        { id: 'wl4', fromRef: 'board:A5', toRef: 'comp_lcd_1:SCL', color: '#eab308' },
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
          x: 390,
          y: 205,
          rotation: 0,
          params: { temperatureC: 28, humidityPct: 65 },
          runtimeState: { temperatureC: 28, humidityPct: 65 },
        },
      ],
      wires: [
        { id: 'wd1', fromRef: 'board:5V', toRef: 'comp_dht_1:VCC', color: '#ef4444' },
        { id: 'wd2', fromRef: 'board:2', toRef: 'comp_dht_1:DATA', color: '#0ea5e9' },
        { id: 'wd3', fromRef: 'board:GND', toRef: 'comp_dht_1:GND', color: '#1e293b' },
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
          x: 355,
          y: 190,
          rotation: 0,
          params: { distanceCm: 42 },
          runtimeState: { distanceCm: 42 },
        },
        {
          instanceId: 'comp_led_u',
          defId: 'led_red',
          x: 495,
          y: 210,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wu1', fromRef: 'board:5V', toRef: 'comp_us_1:VCC', color: '#ef4444' },
        { id: 'wu2', fromRef: 'board:9', toRef: 'comp_us_1:TRIG', color: '#22c55e' },
        { id: 'wu3', fromRef: 'board:10', toRef: 'comp_us_1:ECHO', color: '#eab308' },
        { id: 'wu4', fromRef: 'board:GND', toRef: 'comp_us_1:GND', color: '#1e293b' },
        { id: 'wu5', fromRef: 'board:13', toRef: 'comp_led_u:A', color: '#ef4444' },
        { id: 'wu6', fromRef: 'comp_led_u:K', toRef: 'board:GND', color: '#1e293b' },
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
          x: 340,
          y: 185,
          rotation: 0,
          params: { uid: 'A3 B4 19 0F' },
          runtimeState: { rfidPresent: false },
        },
        {
          instanceId: 'comp_led_r',
          defId: 'led_green',
          x: 490,
          y: 210,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: { brightness: 0 },
        },
      ],
      wires: [
        { id: 'wr1', fromRef: 'board:10', toRef: 'comp_rfid_1:SDA', color: '#eab308' },
        { id: 'wr2', fromRef: 'board:13', toRef: 'comp_rfid_1:SCK', color: '#3b82f6' },
        { id: 'wr3', fromRef: 'board:11', toRef: 'comp_rfid_1:MOSI', color: '#a855f7' },
        { id: 'wr4', fromRef: 'board:12', toRef: 'comp_rfid_1:MISO', color: '#f97316' },
        { id: 'wr5', fromRef: 'board:GND', toRef: 'comp_rfid_1:GND', color: '#1e293b' },
        { id: 'wr6', fromRef: 'board:9', toRef: 'comp_rfid_1:RST', color: '#ec4899' },
        { id: 'wr7', fromRef: 'board:3.3V', toRef: 'comp_rfid_1:3.3V', color: '#ef4444' },
        { id: 'wr8', fromRef: 'board:7', toRef: 'comp_led_r:A', color: '#22c55e' },
        { id: 'wr9', fromRef: 'comp_led_r:K', toRef: 'board:GND', color: '#1e293b' },
      ],
    },
  },
];
