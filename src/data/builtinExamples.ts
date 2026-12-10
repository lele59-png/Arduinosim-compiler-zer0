import { defaultRuntimeState, type BoardDefinition, type BuiltInExample } from '../types/models';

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
const ESP32_ALL_I2C_21_22 = ['esp32', 'esp32_wroom_32', 'esp32_wrover', 'esp32_s2', 'esp32_s3_devkit'];

export function isExampleForBoard(example: BuiltInExample, board: BoardDefinition): boolean {
  if (example.boardId === board.id) return true;
  return example.boardIds.includes(board.id);
}

export function isExampleForFamily(example: BuiltInExample, family: string): boolean {
  if (example.family) return example.family === family;
  if (family === 'esp32') return example.boardId.startsWith('esp32');
  if (family === 'arduino') return !example.boardId.startsWith('esp32');
  return false;
}

export const BUILTIN_EXAMPLES: BuiltInExample[] = [
  {
    id: 'blink',
    titleMs: 'Blink (LED Berkelip)',
    titleEn: 'Blink',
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
          y: 426,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }),
        },
        {
          instanceId: 'comp_res_1',
          defId: 'resistor',
          x: 400,
          y: 478,
          rotation: 0,
          params: { resistanceOhm: 220 },
          runtimeState: defaultRuntimeState({ resistanceOhm: 220 }),
        },
      ],
      wires: [
        { id: 'w1', fromRef: 'board:13', toRef: 'bb:I_8', color: '#ef4444' },
        { id: 'w2', fromRef: 'bb:I_12', toRef: 'bb:BN_12', color: '#1e293b' },
        { id: 'w3', fromRef: 'bb:BN_2', toRef: 'board:GND', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'button_debounce',
    titleMs: 'Button Debounce (Nyah-lantun)',
    titleEn: 'Button Debounce',
    descriptionMs: 'Menukar LED pada pin 13 dengan stabil menggunakan nyah-lantun millis() pada butang pin 2.',
    descriptionEn: 'Cleanly toggles an LED on pin 13 using millis() software debounce for a pin 2 pushbutton.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due'],
    family: 'arduino',
    files: [
      {
        name: 'ButtonDebounce.ino',
        content: `// Starter Arduino: Button Debounce dengan millis()
const int BTN_PIN = 2;
const int LED_PIN = 13;
const unsigned long DEBOUNCE_MS = 50;

int ledState = LOW;
int buttonState = HIGH;
int lastButtonState = HIGH;
unsigned long lastDebounceTime = 0;

void setup() {
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, ledState);
  Serial.begin(9600);
  Serial.println("Button Debounce ready!");
}

void loop() {
  int reading = digitalRead(BTN_PIN);

  if (reading != lastButtonState) {
    lastDebounceTime = millis();
  }

  if ((millis() - lastDebounceTime) > DEBOUNCE_MS) {
    if (reading != buttonState) {
      buttonState = reading;
      if (buttonState == LOW) {
        ledState = !ledState;
        digitalWrite(LED_PIN, ledState);
        Serial.println(ledState == HIGH ? "LED: ON" : "LED: OFF");
      }
    }
  }

  lastButtonState = reading;
  delay(10);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_btn_debounce',
          defId: 'pushbutton',
          x: 366,
          y: 436,
          rotation: 0,
          params: { activeLow: true },
          runtimeState: defaultRuntimeState({ activeLow: true }),
        },
        {
          instanceId: 'comp_led_debounce',
          defId: 'led_green',
          x: 522,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
      ],
      wires: [
        { id: 'wdb1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wdb2', fromRef: 'board:2', toRef: 'bb:C_6', color: '#3b82f6' },
        { id: 'wdb3', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wdb4', fromRef: 'board:13', toRef: 'bb:I_16', color: '#22c55e' },
        { id: 'wdb5', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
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
          params: { activeLow: true },
          runtimeState: defaultRuntimeState({ activeLow: true }),
        },
        {
          instanceId: 'comp_led_g',
          defId: 'led_green',
          x: 522,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
      ],
      wires: [
        { id: 'wb1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wb2', fromRef: 'board:2', toRef: 'bb:C_6', color: '#3b82f6' },
        { id: 'wb3', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wb4', fromRef: 'board:13', toRef: 'bb:I_16', color: '#22c55e' },
        { id: 'wb5', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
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
          y: 426,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 3.0 },
          runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }),
        },
      ],
      wires: [
        { id: 'wf1', fromRef: 'board:9', toRef: 'bb:I_12', color: '#3b82f6' },
        { id: 'wf2', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
        { id: 'wf3', fromRef: 'bb:BN_2', toRef: 'board:GND', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'read_analog',
    titleMs: 'Analog Read (Potensiometer)',
    titleEn: 'Analog Read',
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
          y: 414,
          rotation: 0,
          params: { maxOhm: 10000, knobPct: 50 },
          runtimeState: defaultRuntimeState({ knobPct: 50 }),
        },
        {
          instanceId: 'comp_led_1',
          defId: 'led_green',
          x: 522,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
      ],
      wires: [
        { id: 'wa1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wa2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wa3', fromRef: 'bb:BP_6', toRef: 'bb:I_6', color: '#ef4444' },
        { id: 'wa4', fromRef: 'bb:I_7', toRef: 'board:A0', color: '#eab308' },
        { id: 'wa5', fromRef: 'bb:I_8', toRef: 'bb:BN_8', color: '#1e293b' },
        { id: 'wa6', fromRef: 'board:9', toRef: 'bb:I_16', color: '#22c55e' },
        { id: 'wa7', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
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
          y: 414,
          rotation: 0,
          params: {},
          runtimeState: defaultRuntimeState(),
        },
      ],
      wires: [
        { id: 'ws1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'ws2', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'ws3', fromRef: 'bb:I_10', toRef: 'bb:BN_10', color: '#1e293b' },
        { id: 'ws4', fromRef: 'bb:I_11', toRef: 'bb:BP_11', color: '#ef4444' },
        { id: 'ws5', fromRef: 'board:9', toRef: 'bb:I_12', color: '#f97316' },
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
          y: 404,
          rotation: 0,
          params: { address: '0x27' },
          runtimeState: defaultRuntimeState({ address: '0x27' }),
        },
      ],
      wires: [
        { id: 'wl1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wl2', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wl3', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wl4', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wl5', fromRef: 'board:A4', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'wl6', fromRef: 'board:A5', toRef: 'bb:I_12', color: '#eab308' },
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
          y: 414,
          rotation: 0,
          params: { temperatureC: 28, humidityPct: 65 },
          runtimeState: defaultRuntimeState({ temperatureC: 28, humidityPct: 65 }),
        },
      ],
      wires: [
        { id: 'wd1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wd2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wd3', fromRef: 'bb:I_10', toRef: 'bb:BP_10', color: '#ef4444' },
        { id: 'wd4', fromRef: 'board:2', toRef: 'bb:I_11', color: '#0ea5e9' },
        { id: 'wd5', fromRef: 'bb:I_12', toRef: 'bb:BN_12', color: '#1e293b' },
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
          y: 416,
          rotation: 0,
          params: { distanceCm: 42 },
          runtimeState: defaultRuntimeState({ distanceCm: 42 }),
        },
        {
          instanceId: 'comp_led_u',
          defId: 'led_red',
          x: 554,
          y: 426,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }),
        },
      ],
      wires: [
        { id: 'wu1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wu2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wu3', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wu4', fromRef: 'board:9', toRef: 'bb:I_9', color: '#22c55e' },
        { id: 'wu5', fromRef: 'board:10', toRef: 'bb:I_10', color: '#eab308' },
        { id: 'wu6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wu7', fromRef: 'board:13', toRef: 'bb:I_18', color: '#ef4444' },
        { id: 'wu8', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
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
          y: 398,
          rotation: 0,
          params: { uid: 'A3 B4 19 0F' },
          runtimeState: defaultRuntimeState({ uid: 'A3 B4 19 0F' }),
        },
        {
          instanceId: 'comp_led_r',
          defId: 'led_green',
          x: 554,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
      ],
      wires: [
        { id: 'wr1', fromRef: 'board:10', toRef: 'bb:I_6', color: '#eab308' },
        { id: 'wr2', fromRef: 'board:13', toRef: 'bb:I_7', color: '#3b82f6' },
        { id: 'wr3', fromRef: 'board:11', toRef: 'bb:I_8', color: '#a855f7' },
        { id: 'wr4', fromRef: 'board:12', toRef: 'bb:I_9', color: '#f97316' },
        { id: 'wr5', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wr6', fromRef: 'bb:I_10', toRef: 'bb:BN_10', color: '#1e293b' },
        { id: 'wr7', fromRef: 'board:9', toRef: 'bb:I_11', color: '#ec4899' },
        { id: 'wr8', fromRef: 'board:3.3V', toRef: 'bb:I_12', color: '#ef4444' },
        { id: 'wr9', fromRef: 'board:7', toRef: 'bb:I_18', color: '#22c55e' },
        { id: 'wr10', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'arduino_r4_dac_wave',
    titleMs: 'Uno R4 DAC Gelombang Sinus + LED',
    titleEn: 'Uno R4 DAC Sine Wave + LED',
    descriptionMs: 'Khusus Arduino Uno R4 Minima / WiFi: menjana isyarat analog DAC sebenar pada pin A0.',
    descriptionEn: 'Tailored for Arduino Uno R4 Minima / WiFi: outputs true analog DAC signal on pin A0.',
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
          y: 426,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 3.0 },
          runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }),
        },
        {
          instanceId: 'comp_led_dac',
          defId: 'led_green',
          x: 522,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
      ],
      wires: [
        { id: 'wr4_1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wr4_2', fromRef: 'board:9', toRef: 'bb:I_12', color: '#3b82f6' },
        { id: 'wr4_3', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
        { id: 'wr4_4', fromRef: 'board:A0', toRef: 'bb:I_16', color: '#22c55e' },
        { id: 'wr4_5', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'arduino_nano_oled_dht',
    titleMs: 'Nano / Uno Stesen Cuaca OLED + DHT11',
    titleEn: 'Nano / Uno OLED + DHT11 Weather Station',
    descriptionMs: 'Membaca DHT11 (Pin 2) dan memaparkan suhu pada OLED SSD1306 (I2C A4/A5).',
    descriptionEn: 'Reads DHT11 (Pin 2) and renders telemetry on OLED SSD1306 (I2C A4/A5).',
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
          y: 396,
          rotation: 0,
          params: { address: '0x3C' },
          runtimeState: defaultRuntimeState({ address: '0x3C' }),
        },
        {
          instanceId: 'comp_dht_n',
          defId: 'dht11',
          x: 502,
          y: 414,
          rotation: 0,
          params: { temperatureC: 29, humidityPct: 68 },
          runtimeState: defaultRuntimeState({ temperatureC: 29, humidityPct: 68 }),
        },
      ],
      wires: [
        { id: 'wno_1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wno_2', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wno_3', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wno_4', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wno_5', fromRef: 'board:A5', toRef: 'bb:I_9', color: '#eab308' },
        { id: 'wno_6', fromRef: 'board:A4', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'wno_7', fromRef: 'bb:I_15', toRef: 'bb:BP_15', color: '#ef4444' },
        { id: 'wno_8', fromRef: 'board:2', toRef: 'bb:I_16', color: '#0ea5e9' },
        { id: 'wno_9', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'arduino_mega_alarm_relay',
    titleMs: 'Mega / Leonardo Kawalan Relay & Buzzer',
    titleEn: 'Mega / Leonardo Relay & Buzzer Control',
    descriptionMs: 'Suis butang mengaktifkan Modul Relay 5V, Buzzer Pasif (tone), dan lampu isyarat LED.',
    descriptionEn: 'Tactile switch triggers 5V Relay, Passive Buzzer tone(), and red/green status LEDs.',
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
        { instanceId: 'comp_btn_m', defId: 'pushbutton', x: 366, y: 436, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_led_mg', defId: 'led_green', x: 426, y: 426, rotation: 0, params: { color: '#22c55e', forwardVoltage: 2.1 }, runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }) },
        { instanceId: 'comp_buz_m', defId: 'buzzer_passive', x: 478, y: 426, rotation: 0, params: { active: false, defaultFreqHz: 1320 }, runtimeState: defaultRuntimeState({ defaultFreqHz: 1320 }) },
        { instanceId: 'comp_rel_m', defId: 'relay', x: 529, y: 418, rotation: 0, params: { activeHigh: true }, runtimeState: defaultRuntimeState({ activeHigh: true }) },
        { instanceId: 'comp_led_mr', defId: 'led_red', x: 618, y: 426, rotation: 0, params: { color: '#ef4444', forwardVoltage: 2.0 }, runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }) },
      ],
      wires: [
        { id: 'wm1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wm2', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wm3', fromRef: 'board:4', toRef: 'bb:C_6', color: '#3b82f6' },
        { id: 'wm4', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wm5', fromRef: 'board:5', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'wm6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wm7', fromRef: 'board:8', toRef: 'bb:I_13', color: '#f97316' },
        { id: 'wm8', fromRef: 'bb:I_15', toRef: 'bb:BN_15', color: '#1e293b' },
        { id: 'wm9', fromRef: 'bb:I_17', toRef: 'bb:BP_17', color: '#ef4444' },
        { id: 'wm10', fromRef: 'bb:I_18', toRef: 'bb:BN_18', color: '#1e293b' },
        { id: 'wm11', fromRef: 'board:7', toRef: 'bb:I_19', color: '#a855f7' },
        { id: 'wm12', fromRef: 'board:6', toRef: 'bb:I_22', color: '#ef4444' },
        { id: 'wm13', fromRef: 'bb:I_23', toRef: 'bb:BN_23', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_devkit_pwm_blink',
    titleMs: 'ESP32 DevKit / WROOM — Blink GPIO 2 & PWM LED',
    titleEn: 'ESP32 DevKit / WROOM — GPIO 2 Blink & PWM LED',
    descriptionMs: 'Mengkelipkan LED terbina pada GPIO 2 dan memalapkan LED biru pada GPIO 4.',
    descriptionEn: 'Blinks built-in GPIO 2 LED and smoothly fades blue LED on GPIO 4.',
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
        { instanceId: 'comp_esp_r', defId: 'led_red', x: 410, y: 426, rotation: 0, params: { color: '#ef4444', forwardVoltage: 2.0 }, runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }) },
        { instanceId: 'comp_esp_b', defId: 'led_blue', x: 506, y: 426, rotation: 0, params: { color: '#3b82f6', forwardVoltage: 3.0 }, runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }) },
      ],
      wires: [
        { id: 'we1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'we2', fromRef: 'board:2', toRef: 'bb:I_9', color: '#ef4444' },
        { id: 'we3', fromRef: 'bb:I_10', toRef: 'bb:BN_10', color: '#1e293b' },
        { id: 'we4', fromRef: 'board:4', toRef: 'bb:I_15', color: '#3b82f6' },
        { id: 'we5', fromRef: 'bb:I_16', toRef: 'bb:BN_16', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_wifi_connect',
    titleMs: 'ESP32 Sambungan Wi-Fi STA + HTTP Ping',
    titleEn: 'ESP32 Wi-Fi Connection + HTTP Ping',
    descriptionMs: 'Menyambung ESP32 ke rangkaian Wi-Fi, menyalakan LED GPIO 2 apabila disambung dan menghantar HTTP GET.',
    descriptionEn: 'Connects ESP32 to a Wi-Fi network, lights GPIO 2 status LED on WL_CONNECTED, and sends HTTP GET.',
    boardId: 'esp32',
    boardIds: ['esp32', 'esp32_wroom_32', 'esp32_wrover', 'esp32_s2', 'esp32_s3_devkit', 'esp32_c3_supermini', 'esp32_c6'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32_WiFi_Connect.ino',
        content: `// Contoh ESP32: Sambungan Wi-Fi Station & HTTP Check
#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "StudioSim_WiFi";
const char* WIFI_PASS = "12345678";
const int STATUS_LED = 2;

void setup() {
  Serial.begin(115200);
  pinMode(STATUS_LED, OUTPUT);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.print("Menyambung ke ");
  Serial.println(WIFI_SSID);
  while (WiFi.status() != WL_CONNECTED) {
    digitalWrite(STATUS_LED, HIGH);
    delay(150);
    digitalWrite(STATUS_LED, LOW);
    delay(150);
  }
  digitalWrite(STATUS_LED, HIGH);
  Serial.print("WiFi Disambung! IP: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin("http://api.arduinosim.local/ping");
    int code = http.GET();
    Serial.print("HTTP ");
    Serial.print(code);
    Serial.print(" | RSSI: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm");
  }
  delay(1000);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_wifi_led', defId: 'led_green', x: 462, y: 426, rotation: 0, params: { color: '#22c55e', forwardVoltage: 2.1 }, runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }) },
      ],
      wires: [
        { id: 'wwc1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wwc2', fromRef: 'board:2', toRef: 'bb:I_12', color: '#22c55e' },
        { id: 'wwc3', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_ble_beacon',
    titleMs: 'ESP32 Pemancar BLE Beacon (GATT)',
    titleEn: 'ESP32 BLE Beacon Advertiser',
    descriptionMs: 'Memulakan pengiklanan BLE Beacon dengan UUID perkhidmatan & mengkelipkan LED status Bluetooth.',
    descriptionEn: 'Initializes BLE GATT Beacon advertising with a custom Service UUID and pulses the Bluetooth status LED.',
    boardId: 'esp32',
    boardIds: ['esp32', 'esp32_wroom_32', 'esp32_wrover', 'esp32_s3_devkit', 'esp32_c3_supermini', 'esp32_c6', 'esp32_h2'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32_BLE_Beacon.ino',
        content: `// Contoh ESP32: Pemancar BLE Beacon
#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEAdvertising.h>

const int BLE_LED = 2;
int beaconTick = 0;

void setup() {
  Serial.begin(115200);
  pinMode(BLE_LED, OUTPUT);

  BLEDevice::init("ESP32_Beacon_01");
  BLEAdvertising* pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID("4fafc201-1fb5-459e-8fcc-c5c9c331914b");
  pAdvertising->setScanResponse(true);
  pAdvertising->start();

  Serial.println("BLE Beacon aktif sebagai ESP32_Beacon_01");
}

void loop() {
  beaconTick++;
  digitalWrite(BLE_LED, HIGH);
  Serial.print("BLE Beacon Paket #");
  Serial.println(beaconTick);
  delay(250);
  digitalWrite(BLE_LED, LOW);
  delay(750);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_ble_led', defId: 'led_blue', x: 462, y: 426, rotation: 0, params: { color: '#3b82f6', forwardVoltage: 3.0 }, runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }) },
      ],
      wires: [
        { id: 'wbcn1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wbcn2', fromRef: 'board:2', toRef: 'bb:I_12', color: '#3b82f6' },
        { id: 'wbcn3', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_wifi_mqtt_sim',
    titleMs: 'ESP32 Virtual Wi-Fi AP/STA + MQTT + BLE IoT',
    titleEn: 'ESP32 Virtual Wi-Fi + MQTT + BLE IoT',
    descriptionMs: 'Simulasi protokol Wi-Fi AP/STA, MQTT publish & BLE beacon pada ESP32 (protokol maya).',
    descriptionEn: 'Virtual Wi-Fi Station/AP, MQTT publish, and BLE broadcast protocol simulation on ESP32.',
    boardId: 'esp32',
    boardIds: ['esp32', 'esp32_wroom_32', 'esp32_wrover', 'esp32_s3_devkit', 'esp32_c3_supermini', 'esp8266'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32_Virtual_IoT.ino',
        content: `// Simulasi Protokol Wi-Fi, MQTT & BLE (Bukan radio fizikal)
#include <WiFi.h>
#include <PubSubClient.h>
#include <BluetoothSerial.h>
#include <DHT.h>

DHT dht(4, DHT11);
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
BluetoothSerial SerialBT;

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  dht.begin();
  WiFi.begin("StudioSim_WiFi", "12345678");
  SerialBT.begin("ESP32_IoT_Node");
  mqtt.setServer("broker.virtual.local", 1883);
  mqtt.connect("esp32-node-1");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  digitalWrite(2, HIGH);
  mqtt.publish("iot/node1/temp", t);
  mqtt.publish("iot/node1/hum", h);
  SerialBT.println("BLE Telemetry Sent");
  Serial.print("WiFi IP=");
  Serial.print(WiFi.localIP());
  Serial.print(" Temp=");
  Serial.println(t);
  delay(600);
  digitalWrite(2, LOW);
  delay(600);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_iot_dht', defId: 'dht11', x: 422, y: 414, rotation: 0, params: { temperatureC: 27, humidityPct: 62 }, runtimeState: defaultRuntimeState({ temperatureC: 27, humidityPct: 62 }) },
        { instanceId: 'comp_iot_led', defId: 'led_blue', x: 522, y: 426, rotation: 0, params: { color: '#3b82f6', forwardVoltage: 3.0 }, runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }) },
      ],
      wires: [
        { id: 'wiot1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wiot2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wiot3', fromRef: 'bb:I_10', toRef: 'bb:BP_10', color: '#ef4444' },
        { id: 'wiot4', fromRef: 'board:4', toRef: 'bb:I_11', color: '#0ea5e9' },
        { id: 'wiot5', fromRef: 'bb:I_12', toRef: 'bb:BN_12', color: '#1e293b' },
        { id: 'wiot6', fromRef: 'board:2', toRef: 'bb:I_16', color: '#3b82f6' },
        { id: 'wiot7', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'pico_micropython_blink',
    titleMs: 'Raspberry Pi Pico (MicroPython) Blink & PWM',
    titleEn: 'Raspberry Pi Pico (MicroPython) Blink & PWM',
    descriptionMs: 'Contoh MicroPython (.py) untuk Raspberry Pi Pico menggunakan machine.Pin & PWM.',
    descriptionEn: 'MicroPython (.py) example for Raspberry Pi Pico using machine.Pin and PWM.',
    boardId: 'pico',
    boardIds: ['pico', 'pico_w', 'esp32', 'esp32_s3_devkit'],
    family: 'other',
    files: [
      {
        name: 'main.py',
        content: `# MicroPython untuk Raspberry Pi Pico (RP2040)
from machine import Pin, PWM
import time

led = Pin(25, Pin.OUT)
ext_pwm = PWM(Pin(15))
duty = 0

print("MicroPython Pico Sedia!")

while True:
    led.value(1)
    ext_pwm.duty_u16(duty)
    print("Duty PWM:", duty)
    duty = (duty + 8192) % 65536
    time.sleep_ms(300)
    led.value(0)
    time.sleep_ms(200)
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_pico_led', defId: 'led_green', x: 458, y: 426, rotation: 0, params: { color: '#22c55e', forwardVoltage: 2.1 }, runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }) },
      ],
      wires: [
        { id: 'wp1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wp2', fromRef: 'board:15', toRef: 'bb:I_12', color: '#22c55e' },
        { id: 'wp3', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_oled_dht11',
    titleMs: 'ESP32 Telemetri OLED I2C (21/22) + DHT11',
    titleEn: 'ESP32 I2C OLED (21/22) + DHT11 Telemetry',
    descriptionMs: 'Pin I2C asal ESP32 (SDA=21, SCL=22) untuk OLED SSD1306 dan DHT11 pada GPIO 4.',
    descriptionEn: 'Native ESP32 I2C pins (SDA=21, SCL=22) with OLED SSD1306 and DHT11 on GPIO 4.',
    boardId: 'esp32',
    boardIds: ESP32_ALL_I2C_21_22,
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
        { instanceId: 'comp_esp_oled', defId: 'oled_ssd1306', x: 357, y: 396, rotation: 0, params: { address: '0x3C' }, runtimeState: defaultRuntimeState({ address: '0x3C' }) },
        { instanceId: 'comp_esp_dht', defId: 'dht11', x: 502, y: 414, rotation: 0, params: { temperatureC: 30, humidityPct: 62 }, runtimeState: defaultRuntimeState({ temperatureC: 30, humidityPct: 62 }) },
      ],
      wires: [
        { id: 'weo1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'weo2', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'weo3', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'weo4', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'weo5', fromRef: 'board:22', toRef: 'bb:I_9', color: '#eab308' },
        { id: 'weo6', fromRef: 'board:21', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'weo7', fromRef: 'bb:I_15', toRef: 'bb:BP_15', color: '#ef4444' },
        { id: 'weo8', fromRef: 'board:4', toRef: 'bb:I_16', color: '#0ea5e9' },
        { id: 'weo9', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_s3_rgb_servo',
    titleMs: 'ESP32-S3 DevKitC — Pintu Servo + LED RGB + Butang',
    titleEn: 'ESP32-S3 DevKitC — Servo Gate + RGB LED + Button',
    descriptionMs: 'Tekan butang (GPIO 4) untuk membuka palang Servo SG90 (GPIO 5) & LED RGB.',
    descriptionEn: 'Button press (GPIO 4) opens Servo SG90 gate (GPIO 5) and switches RGB LED.',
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
        { instanceId: 'comp_s3_btn', defId: 'pushbutton', x: 350, y: 436, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_s3_rgb', defId: 'led_rgb', x: 432, y: 424, rotation: 0, params: { commonCathode: true }, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_s3_servo', defId: 'servo_sg90', x: 510, y: 414, rotation: 0, params: {}, runtimeState: { ...defaultRuntimeState(), angleDeg: 20 } },
      ],
      wires: [
        { id: 'ws3_1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'ws3_2', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'ws3_3', fromRef: 'board:4', toRef: 'bb:C_5', color: '#3b82f6' },
        { id: 'ws3_4', fromRef: 'bb:I_5', toRef: 'bb:BN_5', color: '#1e293b' },
        { id: 'ws3_5', fromRef: 'board:6', toRef: 'bb:I_10', color: '#ef4444' },
        { id: 'ws3_6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'ws3_7', fromRef: 'board:7', toRef: 'bb:I_12', color: '#22c55e' },
        { id: 'ws3_8', fromRef: 'board:10', toRef: 'bb:I_13', color: '#3b82f6' },
        { id: 'ws3_9', fromRef: 'bb:I_16', toRef: 'bb:BN_16', color: '#1e293b' },
        { id: 'ws3_10', fromRef: 'bb:I_17', toRef: 'bb:BP_17', color: '#ef4444' },
        { id: 'ws3_11', fromRef: 'board:5', toRef: 'bb:I_18', color: '#f97316' },
      ],
    },
  },
  {
    id: 'esp32_c3_pot_servo',
    titleMs: 'ESP32-C3 SuperMini — Kawalan Servo + Potentiometer',
    titleEn: 'ESP32-C3 SuperMini — Potentiometer Servo Control',
    descriptionMs: 'Baca input analog A0 pada ESP32-C3 RISC-V untuk memutarkan Servo SG90 (GPIO 4) dan LED terbina (GPIO 8).',
    descriptionEn: 'Reads A0 analog potentiometer on ESP32-C3 RISC-V to steer SG90 Servo (GPIO 4) and GPIO 8 LED.',
    boardId: 'esp32_c3_supermini',
    boardIds: ['esp32_c3_supermini', 'esp32_c6', 'esp32_h2', 'esp32_s2', 'esp32_s3_devkit'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32C3_ServoPot.ino',
        content: `// ESP32-C3 SuperMini / RISC-V — Kawalan Sudut Servo melalui Potentiometer
#include <Servo.h>

const int POT_PIN = A0;
const int SERVO_PIN = 4;
const int LED_PIN = 8;

Servo myServo;

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  myServo.attach(SERVO_PIN);
  Serial.println("ESP32-C3 Servo & Pot Sedia!");
}

void loop() {
  int val = analogRead(POT_PIN);
  int angle = map(val, 0, 4095, 0, 180);
  myServo.write(angle);
  digitalWrite(LED_PIN, angle > 90 ? HIGH : LOW);
  Serial.print("Sudut Servo: ");
  Serial.println(angle);
  delay(80);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_c3_pot', defId: 'potentiometer', x: 346, y: 414, rotation: 0, params: { maxOhm: 10000, knobPct: 50 }, runtimeState: defaultRuntimeState({ knobPct: 50 }) },
        { instanceId: 'comp_c3_srv', defId: 'servo_sg90', x: 462, y: 414, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
      ],
      wires: [
        { id: 'wc3_1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wc3_2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wc3_3', fromRef: 'bb:I_5', toRef: 'bb:BP_5', color: '#ef4444' },
        { id: 'wc3_4', fromRef: 'bb:I_6', toRef: 'board:A0', color: '#eab308' },
        { id: 'wc3_5', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wc3_6', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
        { id: 'wc3_7', fromRef: 'bb:I_14', toRef: 'bb:BP_14', color: '#ef4444' },
        { id: 'wc3_8', fromRef: 'board:4', toRef: 'bb:I_15', color: '#f97316' },
      ],
    },
  },
  {
    id: 'esp32_c6_h2_switch_dht',
    titleMs: 'ESP32-C6 / H2 — Suis Pintar + Sensor DHT11 + LED',
    titleEn: 'ESP32-C6 / H2 — Smart Switch + DHT11 Sensor + LED',
    descriptionMs: 'Membaca suis togel pada GPIO 3 dan sensor suhu DHT11 (GPIO 5) dengan penunjuk LED pada GPIO 8.',
    descriptionEn: 'Reads toggle switch on GPIO 3 and DHT11 sensor (GPIO 5) with status LED on GPIO 8.',
    boardId: 'esp32_c6',
    boardIds: ['esp32_c6', 'esp32_h2', 'esp32_c3_supermini'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32_C6_SensorNode.ino',
        content: `// ESP32-C6 / ESP32-H2 — Nod Sensor Suhu & Suis Pintar
#include <DHT.h>

const int SW_PIN = 3;
const int DHT_PIN = 5;
const int LED_PIN = 8;

DHT dht(DHT_PIN, DHT11);

void setup() {
  Serial.begin(115200);
  pinMode(SW_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  dht.begin();
}

void loop() {
  bool active = digitalRead(SW_PIN) == LOW;
  digitalWrite(LED_PIN, active ? HIGH : LOW);
  if (active) {
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    Serial.print("Nod Aktif | Suhu: ");
    Serial.print(t);
    Serial.print("C | Lembap: ");
    Serial.print(h);
    Serial.println("%");
  }
  delay(500);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_c6_sw', defId: 'toggleswitch', x: 349, y: 428, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_c6_dht', defId: 'dht11', x: 438, y: 414, rotation: 0, params: { temperatureC: 27, humidityPct: 60 }, runtimeState: defaultRuntimeState({ temperatureC: 27, humidityPct: 60 }) },
        { instanceId: 'comp_c6_led', defId: 'led_green', x: 554, y: 426, rotation: 0, params: { color: '#22c55e', forwardVoltage: 2.1 }, runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }) },
      ],
      wires: [
        { id: 'wc6_1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wc6_2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wc6_3', fromRef: 'board:3', toRef: 'bb:I_6', color: '#3b82f6' },
        { id: 'wc6_4', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wc6_5', fromRef: 'bb:I_11', toRef: 'bb:BP_11', color: '#ef4444' },
        { id: 'wc6_6', fromRef: 'board:5', toRef: 'bb:I_12', color: '#0ea5e9' },
        { id: 'wc6_7', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
        { id: 'wc6_8', fromRef: 'board:8', toRef: 'bb:I_18', color: '#22c55e' },
        { id: 'wc6_9', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_cam_pir_flash',
    titleMs: 'ESP32-CAM — Pengesan Gerakan PIR + Lampu Flash GPIO 4',
    titleEn: 'ESP32-CAM — PIR Motion Trigger + GPIO 4 Flash LED',
    descriptionMs: 'Mengaktifkan Flash LED (GPIO 4) dan buzzer amaran apabila sensor PIR (GPIO 13) mengesan gerakan.',
    descriptionEn: 'Triggers the Flash LED (GPIO 4) and buzzer alert when PIR motion sensor (GPIO 13) fires.',
    boardId: 'esp32_cam',
    boardIds: ['esp32_cam', 'esp32', 'esp32_wroom_32'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32CAM_MotionFlash.ino',
        content: `// ESP32-CAM AI-Thinker — Kamera Keselamatan dengan PIR & Flash
const int PIR_PIN = 13;
const int FLASH_PIN = 4;
const int BUZ_PIN = 12;

void setup() {
  pinMode(PIR_PIN, INPUT);
  pinMode(FLASH_PIN, OUTPUT);
  pinMode(BUZ_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println("ESP32-CAM PIR Sedia!");
}

void loop() {
  if (digitalRead(PIR_PIN) == HIGH) {
    digitalWrite(FLASH_PIN, HIGH);
    tone(BUZ_PIN, 1800, 120);
    Serial.println("GERAKAN DIKESAN -> SNAP FOTO + FLASH!");
  } else {
    digitalWrite(FLASH_PIN, LOW);
  }
  delay(200);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_cam_pir', defId: 'pir', x: 340, y: 414, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_cam_led', defId: 'led_red', x: 474, y: 426, rotation: 0, params: { color: '#f8fafc', forwardVoltage: 2.8 }, runtimeState: defaultRuntimeState({ color: '#f8fafc', forwardVoltage: 2.8 }) },
        { instanceId: 'comp_cam_buz', defId: 'buzzer_passive', x: 542, y: 426, rotation: 0, params: { defaultFreqHz: 1800 }, runtimeState: defaultRuntimeState({ defaultFreqHz: 1800 }) },
      ],
      wires: [
        { id: 'wcam1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wcam2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wcam3', fromRef: 'bb:I_5', toRef: 'bb:BP_5', color: '#ef4444' },
        { id: 'wcam4', fromRef: 'board:13', toRef: 'bb:I_6', color: '#eab308' },
        { id: 'wcam5', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wcam6', fromRef: 'board:4', toRef: 'bb:I_13', color: '#f8fafc' },
        { id: 'wcam7', fromRef: 'bb:I_14', toRef: 'bb:BN_14', color: '#1e293b' },
        { id: 'wcam8', fromRef: 'board:12', toRef: 'bb:I_17', color: '#f97316' },
        { id: 'wcam9', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp8266_nodemcu_oled',
    titleMs: 'NodeMCU ESP8266 — OLED I2C (4/5) + Sensor Cahaya LDR',
    titleEn: 'NodeMCU ESP8266 — I2C OLED (4/5) + LDR Light Meter',
    descriptionMs: 'Membaca keamatan cahaya pada pin A0 ESP8266 dan memaparkan bacaan di skrin OLED SSD1306.',
    descriptionEn: 'Reads LDR light level on ESP8266 A0 and displays live lux telemetry on OLED SSD1306.',
    boardId: 'esp8266',
    boardIds: ['esp8266'],
    family: 'other',
    files: [
      {
        name: 'ESP8266_OLED_LDR.ino',
        content: `// NodeMCU ESP8266 — Meter Cahaya LDR + Skrin OLED (SDA=4, SCL=5)
#include <Wire.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.println("NodeMCU ESP8266");
}

void loop() {
  int lux = analogRead(A0);
  digitalWrite(2, lux < 450 ? HIGH : LOW);

  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("ESP8266 METER");
  display.setCursor(0, 16);
  display.print("Cahaya A0: ");
  display.println(lux);
  display.setCursor(0, 32);
  display.println(lux < 450 ? "Status: GELAP" : "Status: CERAH");

  Serial.print("ESP8266 A0 = ");
  Serial.println(lux);
  delay(400);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_8266_oled', defId: 'oled_ssd1306', x: 357, y: 396, rotation: 0, params: { address: '0x3C' }, runtimeState: defaultRuntimeState({ address: '0x3C' }) },
        { instanceId: 'comp_8266_ldr', defId: 'ldr', x: 492, y: 428, rotation: 0, params: { lightPct: 60 }, runtimeState: defaultRuntimeState({ lightPct: 60 }) },
        { instanceId: 'comp_8266_led', defId: 'led_blue', x: 554, y: 426, rotation: 0, params: { color: '#3b82f6', forwardVoltage: 3.0 }, runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }) },
      ],
      wires: [
        { id: 'w82_1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'w82_2', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'w82_3', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'w82_4', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'w82_5', fromRef: 'board:5', toRef: 'bb:I_9', color: '#eab308' },
        { id: 'w82_6', fromRef: 'board:4', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'w82_7', fromRef: 'bb:I_14', toRef: 'bb:BP_14', color: '#ef4444' },
        { id: 'w82_8', fromRef: 'board:A0', toRef: 'bb:I_16', color: '#a855f7' },
        { id: 'w82_9', fromRef: 'board:2', toRef: 'bb:I_18', color: '#3b82f6' },
        { id: 'w82_10', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'bluepill_stm32_ultrasonic',
    titleMs: 'STM32 Blue Pill — Ultrasonik HC-SR04 + LED Amaran',
    titleEn: 'STM32 Blue Pill — Ultrasonic HC-SR04 + Alert LED',
    descriptionMs: 'Mengukur jarak objek pada STM32F103 (Trig=8, Echo=9) dan menyalakan LED amaran pada Pin 13.',
    descriptionEn: 'Measures distance on STM32F103 (Trig=8, Echo=9) and drives status LED on Pin 13.',
    boardId: 'bluepill',
    boardIds: ['bluepill'],
    family: 'other',
    files: [
      {
        name: 'STM32_BluePill_Sonar.ino',
        content: `// STM32 Blue Pill (STM32F103C8T6) — Pengukur Jarak HC-SR04
const int TRIG = 8;
const int ECHO = 9;
const int LED_PIN = 13;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println("STM32 Blue Pill Sonar Sedia!");
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);

  long dur = pulseIn(ECHO, HIGH);
  float cm = dur * 0.034 / 2;
  Serial.print("STM32 Jarak: ");
  Serial.print(cm);
  Serial.println(" cm");

  digitalWrite(LED_PIN, cm < 30 ? HIGH : LOW);
  delay(250);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_bp_us', defId: 'hcsr04', x: 381, y: 416, rotation: 0, params: { distanceCm: 25 }, runtimeState: defaultRuntimeState({ distanceCm: 25 }) },
        { instanceId: 'comp_bp_led', defId: 'led_red', x: 554, y: 426, rotation: 0, params: { color: '#ef4444', forwardVoltage: 2.0 }, runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }) },
      ],
      wires: [
        { id: 'wbp1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wbp2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wbp3', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wbp4', fromRef: 'board:8', toRef: 'bb:I_9', color: '#22c55e' },
        { id: 'wbp5', fromRef: 'board:9', toRef: 'bb:I_10', color: '#eab308' },
        { id: 'wbp6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wbp7', fromRef: 'board:13', toRef: 'bb:I_18', color: '#ef4444' },
        { id: 'wbp8', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'teensy_rgb_pot',
    titleMs: 'Teensy 4.0 / 4.1 — Kawalan PWM LED RGB + Potentiometer',
    titleEn: 'Teensy 4.0 / 4.1 — High-Speed PWM RGB LED + Potentiometer',
    descriptionMs: 'Menukar warna LED RGB (pin 3, 4, 5) dan sudut servo menggunakan pemutar potentiometer pada pin A0.',
    descriptionEn: 'Blends RGB LED channels (pins 3, 4, 5) and prints ADC telemetry from A0 on Teensy.',
    boardId: 'teensy_40',
    boardIds: ['teensy_40', 'teensy_41'],
    family: 'other',
    files: [
      {
        name: 'Teensy_PWM_RGB.ino',
        content: `// Teensy 4.0 / 4.1 — Pengawal Warna PWM Pantas
const int POT = A0;
const int R_PIN = 3;
const int G_PIN = 4;
const int B_PIN = 5;

void setup() {
  pinMode(R_PIN, OUTPUT);
  pinMode(G_PIN, OUTPUT);
  pinMode(B_PIN, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  int raw = analogRead(POT);
  int rVal = map(raw, 0, 1023, 0, 255);
  int bVal = 255 - rVal;
  analogWrite(R_PIN, rVal);
  analogWrite(G_PIN, 64);
  analogWrite(B_PIN, bVal);

  Serial.print("Teensy A0=");
  Serial.println(raw);
  delay(100);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_tn_pot', defId: 'potentiometer', x: 346, y: 414, rotation: 0, params: { maxOhm: 10000, knobPct: 50 }, runtimeState: defaultRuntimeState({ knobPct: 50 }) },
        { instanceId: 'comp_tn_rgb', defId: 'led_rgb', x: 480, y: 424, rotation: 0, params: { commonCathode: true }, runtimeState: defaultRuntimeState() },
      ],
      wires: [
        { id: 'wtn1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wtn2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wtn3', fromRef: 'bb:I_5', toRef: 'bb:BP_5', color: '#ef4444' },
        { id: 'wtn4', fromRef: 'bb:I_6', toRef: 'board:A0', color: '#eab308' },
        { id: 'wtn5', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wtn6', fromRef: 'board:3', toRef: 'bb:I_13', color: '#ef4444' },
        { id: 'wtn7', fromRef: 'bb:I_14', toRef: 'bb:BN_14', color: '#1e293b' },
        { id: 'wtn8', fromRef: 'board:4', toRef: 'bb:I_15', color: '#22c55e' },
        { id: 'wtn9', fromRef: 'board:5', toRef: 'bb:I_16', color: '#3b82f6' },
      ],
    },
  },
  {
    id: 'mega_due_oled_lcd',
    titleMs: 'Mega 2560 / Due / GIGA — Skrin OLED I2C (20/21) + Buzzer',
    titleEn: 'Mega 2560 / Due / GIGA — I2C OLED (20/21) + Buzzer Monitor',
    descriptionMs: 'Menggunakan pin I2C Mega/Due (SDA=20, SCL=21) bersama OLED SSD1306, Butang, dan Buzzer amaran.',
    descriptionEn: 'Uses Mega/Due native I2C pins (SDA=20, SCL=21) with SSD1306 OLED, Pushbutton, and Buzzer.',
    boardId: 'mega2560',
    boardIds: ['mega2560', 'due', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'Mega_Due_OLED_Status.ino',
        content: `// Arduino Mega 2560 / Due / GIGA R1 — OLED I2C (Pin 20/21) + Butang
#include <Wire.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);
const int BTN_PIN = 4;
const int BUZ_PIN = 8;

void setup() {
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(BUZ_PIN, OUTPUT);
  Serial.begin(115200);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
}

void loop() {
  bool pressed = digitalRead(BTN_PIN) == LOW;
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("MEGA / DUE I2C");
  display.setCursor(0, 18);
  display.println(pressed ? "STATUS: AMARAN!" : "STATUS: NORMAL");
  if (pressed) {
    tone(BUZ_PIN, 1200, 100);
    Serial.println("Butang Amaran Ditekan!");
  }
  delay(180);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_md_oled', defId: 'oled_ssd1306', x: 357, y: 396, rotation: 0, params: { address: '0x3C' }, runtimeState: defaultRuntimeState({ address: '0x3C' }) },
        { instanceId: 'comp_md_btn', defId: 'pushbutton', x: 478, y: 436, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_md_buz', defId: 'buzzer_passive', x: 542, y: 426, rotation: 0, params: { defaultFreqHz: 1200 }, runtimeState: defaultRuntimeState({ defaultFreqHz: 1200 }) },
      ],
      wires: [
        { id: 'wmd1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wmd2', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wmd3', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wmd4', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wmd5', fromRef: 'board:21', toRef: 'bb:I_9', color: '#eab308' },
        { id: 'wmd6', fromRef: 'board:20', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'wmd7', fromRef: 'board:4', toRef: 'bb:C_13', color: '#3b82f6' },
        { id: 'wmd8', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
        { id: 'wmd9', fromRef: 'board:8', toRef: 'bb:I_17', color: '#f97316' },
        { id: 'wmd10', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'pico_w_button_buzzer',
    titleMs: 'Raspberry Pi Pico / Pico W — Butang + Buzzer + LED',
    titleEn: 'Raspberry Pi Pico / Pico W — Pushbutton + Buzzer + LED',
    descriptionMs: 'Skrip MicroPython untuk mengawal LED (GP15) & Buzzer (GP14) dengan butang tekan (GP16).',
    descriptionEn: 'MicroPython script controlling an LED (GP15) and Buzzer (GP14) using a pushbutton (GP16).',
    boardId: 'pico_w',
    boardIds: ['pico', 'pico_w'],
    family: 'other',
    files: [
      {
        name: 'main.py',
        content: `# MicroPython untuk Raspberry Pi Pico / Pico W
from machine import Pin
import time

btn = Pin(16, Pin.IN, Pin.PULL_UP)
led = Pin(15, Pin.OUT)
buz = Pin(14, Pin.OUT)

print("Pico / Pico W Butang & Buzzer Sedia!")

while True:
    if btn.value() == 0:
        led.value(1)
        buz.value(1)
        print("BUTANG DITEKAN!")
    else:
        led.value(0)
        buz.value(0)
    time.sleep_ms(80)
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_pw_btn', defId: 'pushbutton', x: 366, y: 436, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_pw_led', defId: 'led_red', x: 474, y: 426, rotation: 0, params: { color: '#ef4444', forwardVoltage: 2.0 }, runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }) },
        { instanceId: 'comp_pw_buz', defId: 'buzzer_active', x: 542, y: 426, rotation: 0, params: { active: true }, runtimeState: defaultRuntimeState({ active: true }) },
      ],
      wires: [
        { id: 'wpw1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wpw2', fromRef: 'board:16', toRef: 'bb:C_6', color: '#3b82f6' },
        { id: 'wpw3', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wpw4', fromRef: 'board:15', toRef: 'bb:I_13', color: '#ef4444' },
        { id: 'wpw5', fromRef: 'bb:I_14', toRef: 'bb:BN_14', color: '#1e293b' },
        { id: 'wpw6', fromRef: 'board:14', toRef: 'bb:I_17', color: '#f97316' },
        { id: 'wpw7', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'pico_ultrasonic_servo',
    titleMs: 'Raspberry Pi Pico / W — Radar Ultrasonik + Servo SG90',
    titleEn: 'Raspberry Pi Pico / W — Ultrasonic Radar + SG90 Servo',
    descriptionMs: 'Mengukur jarak objek menggunakan HC-SR04 (GP16/GP17) untuk membuka palang Servo (GP15).',
    descriptionEn: 'Measures distance with HC-SR04 (GP16/GP17) to sweep SG90 Servo arm (GP15).',
    boardId: 'pico',
    boardIds: ['pico', 'pico_w'],
    family: 'other',
    files: [
      {
        name: 'main.py',
        content: `# MicroPython Raspberry Pi Pico / Pico W — HC-SR04 + Servo
from machine import Pin, PWM
import time

trig = Pin(16, Pin.OUT)
echo = Pin(17, Pin.IN)
servo = PWM(Pin(15))
servo.freq(50)

while True:
    trig.low()
    time.sleep_us(2)
    trig.high()
    time.sleep_us(10)
    trig.low()
    print("Pico Radar Aktif")
    time.sleep_ms(300)
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_pus_h', defId: 'hcsr04', x: 381, y: 416, rotation: 0, params: { distanceCm: 28 }, runtimeState: defaultRuntimeState({ distanceCm: 28 }) },
        { instanceId: 'comp_pus_s', defId: 'servo_sg90', x: 494, y: 414, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
      ],
      wires: [
        { id: 'wpu1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wpu2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wpu3', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wpu4', fromRef: 'board:16', toRef: 'bb:I_9', color: '#22c55e' },
        { id: 'wpu5', fromRef: 'board:17', toRef: 'bb:I_10', color: '#eab308' },
        { id: 'wpu6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wpu7', fromRef: 'bb:I_15', toRef: 'bb:BN_15', color: '#1e293b' },
        { id: 'wpu8', fromRef: 'bb:I_16', toRef: 'bb:BP_16', color: '#ef4444' },
        { id: 'wpu9', fromRef: 'board:15', toRef: 'bb:I_17', color: '#f97316' },
      ],
    },
  },
  {
    id: 'bluepill_oled_pot_servo',
    titleMs: 'STM32 Blue Pill — Potensiometer + Servo SG90 + LED',
    titleEn: 'STM32 Blue Pill — Potentiometer + SG90 Servo + LED',
    descriptionMs: 'Membaca input analog PA0 dan memutarkan Servo SG90 (Pin 8) serta LED penunjuk (Pin 13) pada STM32.',
    descriptionEn: 'Reads PA0/A0 potentiometer to steer SG90 Servo (Pin 8) and status LED (Pin 13) on STM32.',
    boardId: 'bluepill',
    boardIds: ['bluepill'],
    family: 'other',
    files: [
      {
        name: 'STM32_Pot_Servo.ino',
        content: `// STM32 Blue Pill — Kawalan Servo melalui Potentiometer
#include <Servo.h>

const int POT_PIN = A0;
const int SERVO_PIN = 8;
const int LED_PIN = 13;
Servo armServo;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  armServo.attach(SERVO_PIN);
  Serial.begin(115200);
}

void loop() {
  int val = analogRead(POT_PIN);
  int ang = map(val, 0, 1023, 0, 180);
  armServo.write(ang);
  digitalWrite(LED_PIN, ang > 90 ? HIGH : LOW);
  Serial.println(ang);
  delay(80);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_bp2_pot', defId: 'potentiometer', x: 346, y: 414, rotation: 0, params: { maxOhm: 10000, knobPct: 50 }, runtimeState: defaultRuntimeState({ knobPct: 50 }) },
        { instanceId: 'comp_bp2_srv', defId: 'servo_sg90', x: 462, y: 414, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_bp2_led', defId: 'led_green', x: 570, y: 426, rotation: 0, params: { color: '#22c55e', forwardVoltage: 2.1 }, runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }) },
      ],
      wires: [
        { id: 'wbps1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wbps2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wbps3', fromRef: 'bb:I_5', toRef: 'bb:BP_5', color: '#ef4444' },
        { id: 'wbps4', fromRef: 'bb:I_6', toRef: 'board:A0', color: '#eab308' },
        { id: 'wbps5', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wbps6', fromRef: 'bb:I_13', toRef: 'bb:BN_13', color: '#1e293b' },
        { id: 'wbps7', fromRef: 'bb:I_14', toRef: 'bb:BP_14', color: '#ef4444' },
        { id: 'wbps8', fromRef: 'board:8', toRef: 'bb:I_15', color: '#f97316' },
        { id: 'wbps9', fromRef: 'board:13', toRef: 'bb:I_19', color: '#22c55e' },
        { id: 'wbps10', fromRef: 'bb:I_20', toRef: 'bb:BN_20', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'bluepill_button_buzzer_rgb',
    titleMs: 'STM32 Blue Pill — Butang + Buzzer + LED RGB',
    titleEn: 'STM32 Blue Pill — Pushbutton + Buzzer + RGB LED',
    descriptionMs: 'Tekan butang (Pin 4) untuk menukar warna LED RGB (Pin 5,6,7) dan membunyikan buzzer pada STM32.',
    descriptionEn: 'Button input (Pin 4) toggles RGB LED channels (Pins 5,6,7) and active buzzer on STM32.',
    boardId: 'bluepill',
    boardIds: ['bluepill'],
    family: 'other',
    files: [
      {
        name: 'STM32_Button_RGB.ino',
        content: `// STM32 Blue Pill — Butang, Buzzer & LED RGB
const int BTN = 4;
const int R_PIN = 5;
const int G_PIN = 6;
const int B_PIN = 7;
const int BUZ = 10;

void setup() {
  pinMode(BTN, INPUT_PULLUP);
  pinMode(R_PIN, OUTPUT);
  pinMode(G_PIN, OUTPUT);
  pinMode(B_PIN, OUTPUT);
  pinMode(BUZ, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  if (digitalRead(BTN) == LOW) {
    digitalWrite(R_PIN, LOW);
    digitalWrite(G_PIN, HIGH);
    digitalWrite(B_PIN, HIGH);
    tone(BUZ, 1100, 120);
    Serial.println("STM32 Butang Aktif!");
  } else {
    digitalWrite(R_PIN, HIGH);
    digitalWrite(G_PIN, LOW);
    digitalWrite(B_PIN, LOW);
  }
  delay(120);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_bpr_btn', defId: 'pushbutton', x: 350, y: 436, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_bpr_rgb', defId: 'led_rgb', x: 448, y: 424, rotation: 0, params: { commonCathode: true }, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_bpr_buz', defId: 'buzzer_passive', x: 542, y: 426, rotation: 0, params: { defaultFreqHz: 1100 }, runtimeState: defaultRuntimeState({ defaultFreqHz: 1100 }) },
      ],
      wires: [
        { id: 'wbpr1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wbpr2', fromRef: 'board:4', toRef: 'bb:C_5', color: '#3b82f6' },
        { id: 'wbpr3', fromRef: 'bb:I_5', toRef: 'bb:BN_5', color: '#1e293b' },
        { id: 'wbpr4', fromRef: 'board:5', toRef: 'bb:I_11', color: '#ef4444' },
        { id: 'wbpr5', fromRef: 'bb:I_12', toRef: 'bb:BN_12', color: '#1e293b' },
        { id: 'wbpr6', fromRef: 'board:6', toRef: 'bb:I_13', color: '#22c55e' },
        { id: 'wbpr7', fromRef: 'board:7', toRef: 'bb:I_14', color: '#3b82f6' },
        { id: 'wbpr8', fromRef: 'board:10', toRef: 'bb:I_17', color: '#f97316' },
        { id: 'wbpr9', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'teensy_sonar_servo_alert',
    titleMs: 'Teensy 4.0 / 4.1 — Ultrasonik + Servo + Buzzer',
    titleEn: 'Teensy 4.0 / 4.1 — Ultrasonic + Servo + Buzzer',
    descriptionMs: 'Sensor ultrasonik HC-SR04 pada Teensy (pin 7/8) menggerakkan servo (pin 9) & buzzer (pin 10).',
    descriptionEn: 'HC-SR04 ultrasonic sensor (pins 7/8) actuates SG90 servo (pin 9) and buzzer alert (pin 10) on Teensy.',
    boardId: 'teensy_41',
    boardIds: ['teensy_40', 'teensy_41'],
    family: 'other',
    files: [
      {
        name: 'Teensy_Sonar_Gate.ino',
        content: `// Teensy 4.0 / 4.1 — Pengukur Jarak & Palang Servo Pantas
#include <Servo.h>

const int TRIG = 7;
const int ECHO = 8;
const int SERVO_PIN = 9;
const int BUZ = 10;
Servo gate;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZ, OUTPUT);
  gate.attach(SERVO_PIN);
  Serial.begin(115200);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  float cm = pulseIn(ECHO, HIGH) * 0.034 / 2;
  if (cm < 25) {
    gate.write(140);
    tone(BUZ, 1400, 90);
  } else {
    gate.write(20);
  }
  Serial.print("Teensy cm=");
  Serial.println(cm);
  delay(180);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_ts_us', defId: 'hcsr04', x: 381, y: 416, rotation: 0, params: { distanceCm: 20 }, runtimeState: defaultRuntimeState({ distanceCm: 20 }) },
        { instanceId: 'comp_ts_srv', defId: 'servo_sg90', x: 478, y: 414, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_ts_buz', defId: 'buzzer_passive', x: 574, y: 426, rotation: 0, params: { defaultFreqHz: 1400 }, runtimeState: defaultRuntimeState({ defaultFreqHz: 1400 }) },
      ],
      wires: [
        { id: 'wts1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wts2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wts3', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wts4', fromRef: 'board:7', toRef: 'bb:I_9', color: '#22c55e' },
        { id: 'wts5', fromRef: 'board:8', toRef: 'bb:I_10', color: '#eab308' },
        { id: 'wts6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wts7', fromRef: 'bb:I_14', toRef: 'bb:BN_14', color: '#1e293b' },
        { id: 'wts8', fromRef: 'bb:I_15', toRef: 'bb:BP_15', color: '#ef4444' },
        { id: 'wts9', fromRef: 'board:9', toRef: 'bb:I_16', color: '#f97316' },
        { id: 'wts10', fromRef: 'board:10', toRef: 'bb:I_19', color: '#a855f7' },
        { id: 'wts11', fromRef: 'bb:I_21', toRef: 'bb:BN_21', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'teensy_oled_dht11',
    titleMs: 'Teensy 4.0 / 4.1 — OLED I2C (18/19) + DHT11',
    titleEn: 'Teensy 4.0 / 4.1 — I2C OLED (18/19) + DHT11',
    descriptionMs: 'Paparan telemetri suhu & kelembapan DHT11 pada skrin OLED SSD1306 menggunakan pin I2C Teensy (18/19).',
    descriptionEn: 'Displays live DHT11 temperature and humidity on SSD1306 OLED using Teensy I2C pins (18/19).',
    boardId: 'teensy_41',
    boardIds: ['teensy_40', 'teensy_41'],
    family: 'other',
    files: [
      {
        name: 'Teensy_OLED_DHT11.ino',
        content: `// Teensy 4.0 / 4.1 — OLED SSD1306 (SDA=18, SCL=19) + DHT11 (Pin 2)
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);
DHT dht(2, DHT11);

void setup() {
  Serial.begin(115200);
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("TEENSY MONITOR");
  display.setCursor(0, 16);
  display.print("Temp: ");
  display.println(t);
  display.setCursor(0, 32);
  display.print("Hum: ");
  display.println(h);
  delay(500);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_to_oled', defId: 'oled_ssd1306', x: 357, y: 396, rotation: 0, params: { address: '0x3C' }, runtimeState: defaultRuntimeState({ address: '0x3C' }) },
        { instanceId: 'comp_to_dht', defId: 'dht11', x: 502, y: 414, rotation: 0, params: { temperatureC: 26, humidityPct: 58 }, runtimeState: defaultRuntimeState({ temperatureC: 26, humidityPct: 58 }) },
      ],
      wires: [
        { id: 'wto1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wto2', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wto3', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wto4', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wto5', fromRef: 'board:19', toRef: 'bb:I_9', color: '#eab308' },
        { id: 'wto6', fromRef: 'board:18', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'wto7', fromRef: 'bb:I_15', toRef: 'bb:BP_15', color: '#ef4444' },
        { id: 'wto8', fromRef: 'board:2', toRef: 'bb:I_16', color: '#0ea5e9' },
        { id: 'wto9', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_cam_ultrasonic_led',
    titleMs: 'ESP32-CAM / DevKit — Ultrasonik HC-SR04 + LED Amaran',
    titleEn: 'ESP32-CAM / DevKit — Ultrasonic HC-SR04 + Alert LED',
    descriptionMs: 'Sensor jarak ultrasonik (GPIO 14/15) menyalakan LED Flash (GPIO 4) secara automatik apabila objek dekat.',
    descriptionEn: 'Ultrasonic distance sensor (GPIO 14/15) lights the Flash LED (GPIO 4) when an object approaches.',
    boardId: 'esp32_cam',
    boardIds: ['esp32_cam', 'esp32', 'esp32_wroom_32', 'esp32_wrover'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32CAM_Proximity.ino',
        content: `// ESP32-CAM / WROVER — Pengesan Jarak Ultrasonik + Lampu Flash
const int TRIG = 14;
const int ECHO = 15;
const int FLASH_LED = 4;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(FLASH_LED, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  float cm = pulseIn(ECHO, HIGH) * 0.034 / 2;
  digitalWrite(FLASH_LED, cm < 30 ? HIGH : LOW);
  Serial.print("Jarak: ");
  Serial.println(cm);
  delay(250);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_cu_us', defId: 'hcsr04', x: 381, y: 416, rotation: 0, params: { distanceCm: 22 }, runtimeState: defaultRuntimeState({ distanceCm: 22 }) },
        { instanceId: 'comp_cu_led', defId: 'led_red', x: 538, y: 426, rotation: 0, params: { color: '#f8fafc', forwardVoltage: 2.8 }, runtimeState: defaultRuntimeState({ color: '#f8fafc', forwardVoltage: 2.8 }) },
      ],
      wires: [
        { id: 'wcu1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wcu2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wcu3', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wcu4', fromRef: 'board:14', toRef: 'bb:I_9', color: '#22c55e' },
        { id: 'wcu5', fromRef: 'board:15', toRef: 'bb:I_10', color: '#eab308' },
        { id: 'wcu6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wcu7', fromRef: 'board:4', toRef: 'bb:I_17', color: '#f8fafc' },
        { id: 'wcu8', fromRef: 'bb:I_18', toRef: 'bb:BN_18', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_cam_button_servo',
    titleMs: 'ESP32-CAM — Butang Pengatup Kamera + Servo Pan',
    titleEn: 'ESP32-CAM — Shutter Pushbutton + Pan Servo',
    descriptionMs: 'Tekan butang (GPIO 12) untuk memutar Servo SG90 (GPIO 13) dan menyalakan LED Flash (GPIO 4).',
    descriptionEn: 'Press shutter button (GPIO 12) to pan SG90 servo (GPIO 13) and blink GPIO 4 Flash LED.',
    boardId: 'esp32_cam',
    boardIds: ['esp32_cam', 'esp32', 'esp32_wroom_32', 'esp32_wrover'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32CAM_PanShutter.ino',
        content: `// ESP32-CAM — Kawalan Servo Pan & Flash dengan Butang
#include <Servo.h>

const int BTN = 12;
const int SERVO_PIN = 13;
const int FLASH = 4;
Servo panServo;

void setup() {
  pinMode(BTN, INPUT_PULLUP);
  pinMode(FLASH, OUTPUT);
  panServo.attach(SERVO_PIN);
  Serial.begin(115200);
}

void loop() {
  if (digitalRead(BTN) == LOW) {
    panServo.write(150);
    digitalWrite(FLASH, HIGH);
    Serial.println("Kamera Pan + Flash!");
  } else {
    panServo.write(30);
    digitalWrite(FLASH, LOW);
  }
  delay(120);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_cbs_btn', defId: 'pushbutton', x: 350, y: 436, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_cbs_srv', defId: 'servo_sg90', x: 430, y: 414, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
        { instanceId: 'comp_cbs_led', defId: 'led_red', x: 554, y: 426, rotation: 0, params: { color: '#f8fafc', forwardVoltage: 2.8 }, runtimeState: defaultRuntimeState({ color: '#f8fafc', forwardVoltage: 2.8 }) },
      ],
      wires: [
        { id: 'wcbs1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wcbs2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wcbs3', fromRef: 'board:12', toRef: 'bb:C_5', color: '#3b82f6' },
        { id: 'wcbs4', fromRef: 'bb:I_5', toRef: 'bb:BN_5', color: '#1e293b' },
        { id: 'wcbs5', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wcbs6', fromRef: 'bb:I_12', toRef: 'bb:BP_12', color: '#ef4444' },
        { id: 'wcbs7', fromRef: 'board:13', toRef: 'bb:I_13', color: '#f97316' },
        { id: 'wcbs8', fromRef: 'board:4', toRef: 'bb:I_18', color: '#f8fafc' },
        { id: 'wcbs9', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'oled_bitmap_video_tone',
    titleMs: 'OLED Gambar, Animasi Video & Nada Muzik',
    titleEn: 'OLED Bitmap, Video Animation & Melody Tone',
    descriptionMs: 'Memaparkan imej bitmap PROGMEM, animasi bingkai bergerak (video) pada OLED SSD1306 bersama melodi nada buzzer.',
    descriptionEn: 'Renders a PROGMEM bitmap image and animated multi-frame loop on OLED SSD1306 synchronized with buzzer musical notes.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, ...ESP32_WROOM_FAMILY],
    family: 'arduino',
    files: [
      {
        name: 'OLED_Animasi_Nada.ino',
        content: `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

// Ikon Gambar 16x16 (PROGMEM Bitmap)
const unsigned char PROGMEM heartBmp[] = {
  0x00, 0x00, 0x1C, 0x38, 0x3E, 0x7C, 0x7F, 0xFE,
  0x7F, 0xFE, 0x7F, 0xFE, 0x3F, 0xFC, 0x1F, 0xF8,
  0x0F, 0xF0, 0x07, 0xE0, 0x03, 0xC0, 0x01, 0x80,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
};

const int BUZZER_PIN = 8;
const int notes[] = { NOTE_C4, NOTE_E4, NOTE_G4, NOTE_C5, NOTE_G4, NOTE_E4 };
int frame = 0;

void setup() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  pinMode(BUZZER_PIN, OUTPUT);
}

void loop() {
  int freq = notes[frame % 6];
  tone(BUZZER_PIN, freq, 180);

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(WHITE);
  display.setCursor(2, 2);
  display.print("ARDUINOSIM VIDEO & NADA");

  display.drawBitmap(6, 22, heartBmp, 16, 16, WHITE);
  int ballX = 36 + ((frame * 9) % 76);
  display.drawRect(30, 18, 92, 28, WHITE);
  display.fillCircle(ballX, 32, 6, WHITE);

  display.setCursor(4, 52);
  display.print("Freq: ");
  display.print(freq);
  display.print(" Hz");
  display.display();

  frame++;
  delay(220);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_ovt_oled',
          defId: 'oled_ssd1306',
          x: 357,
          y: 396,
          rotation: 0,
          params: { address: '0x3C' },
          runtimeState: defaultRuntimeState({ address: '0x3C' }),
        },
        {
          instanceId: 'comp_ovt_buz',
          defId: 'buzzer_passive',
          x: 528,
          y: 416,
          rotation: 0,
          params: { defaultFreqHz: 440 },
          runtimeState: defaultRuntimeState({ defaultFreqHz: 440 }),
        },
      ],
      wires: [
        { id: 'wov1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wov2', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wov3', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wov4', fromRef: 'bb:I_8', toRef: 'bb:BP_8', color: '#ef4444' },
        { id: 'wov5', fromRef: 'board:A5', toRef: 'bb:I_9', color: '#eab308' },
        { id: 'wov6', fromRef: 'board:A4', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'wov7', fromRef: 'board:8', toRef: 'bb:I_17', color: '#f97316' },
        { id: 'wov8', fromRef: 'bb:I_18', toRef: 'bb:BN_18', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'tft_color_graphics',
    titleMs: 'Paparan Warna TFT ILI9341 (Grafik & Teks)',
    titleEn: 'TFT ILI9341 Color Graphics & Text',
    descriptionMs: 'Contoh grafik warna RGB565 pada skrin TFT ILI9341 dengan animasi meter dan teks tepat.',
    descriptionEn: 'RGB565 color graphics, circles, bars, and crisp text on an ILI9341 TFT display.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, ...ESP32_WROOM_FAMILY],
    family: 'arduino',
    files: [
      {
        name: 'TFT_Color_Display.ino',
        content: `#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

Adafruit_ILI9341 tft(10, 9, 8);
int pct = 0;

void setup() {
  tft.begin();
  tft.setRotation(1);
}

void loop() {
  tft.fillScreen(TFT_BLACK);
  tft.fillRect(0, 0, 320, 42, TFT_BLUE);
  tft.setTextColor(TFT_WHITE);
  tft.setTextSize(2);
  tft.setCursor(14, 14);
  tft.print("TFT ILI9341 LIVE");

  tft.drawRect(20, 70, 280, 36, TFT_CYAN);
  tft.fillRect(24, 74, (pct * 272) / 100, 28, TFT_GREEN);

  tft.fillCircle(80, 170, 34, TFT_RED);
  tft.fillCircle(160, 170, 34, TFT_YELLOW);
  tft.fillCircle(240, 170, 34, TFT_ORANGE);

  tft.setTextColor(TFT_YELLOW);
  tft.setCursor(20, 122);
  tft.print("Nilai: ");
  tft.print(pct);
  tft.print("%");

  pct = (pct + 15) % 105;
  delay(250);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_tft_demo',
          defId: 'tft_ili9341',
          x: 410,
          y: 386,
          rotation: 0,
          params: {},
          runtimeState: defaultRuntimeState(),
        },
      ],
      wires: [
        { id: 'wtf1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wtf2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wtf3', fromRef: 'bb:I_9', toRef: 'bb:BP_9', color: '#ef4444' },
        { id: 'wtf4', fromRef: 'bb:I_10', toRef: 'bb:BN_10', color: '#1e293b' },
        { id: 'wtf5', fromRef: 'board:10', toRef: 'bb:I_11', color: '#eab308' },
        { id: 'wtf6', fromRef: 'board:9', toRef: 'bb:I_13', color: '#38bdf8' },
        { id: 'wtf7', fromRef: 'board:11', toRef: 'bb:I_14', color: '#22c55e' },
        { id: 'wtf8', fromRef: 'board:13', toRef: 'bb:I_15', color: '#a855f7' },
      ],
    },
  },
  {
    id: 'mic_sound_led_clap',
    titleMs: 'Mikrofon & LED — Pengesan Tepukan + Meter Bunyi PWM',
    titleEn: 'Microphone + LED — Clap Toggle & Analog Sound Meter',
    descriptionMs:
      'Membaca paras bunyi analog (AO → A0) untuk mengawal kecerahan LED PWM (Pin 9) serta mengesan tepukan pada pin digital (DO → Pin 2) untuk LED status.',
    descriptionEn:
      'Reads live analog sound (AO → A0) to modulate Pin 9 PWM LED brightness and detects threshold claps (DO → Pin 2) to toggle status LED.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due', 'bluepill', 'teensy_40', 'teensy_41'],
    family: 'arduino',
    files: [
      {
        name: 'Mic_LED_Clap.ino',
        content: `// Contoh Mikrofon KY-037 / MAX4466 + LED (Tepukan & Meter Bunyi)
const int MIC_AO_PIN = A0;
const int MIC_DO_PIN = 2;
const int PWM_LED_PIN = 9;
const int STATUS_LED_PIN = 13;

bool clapLatch = false;
int lastDoState = LOW;

void setup() {
  pinMode(MIC_DO_PIN, INPUT);
  pinMode(PWM_LED_PIN, OUTPUT);
  pinMode(STATUS_LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Mikrofon + LED sedia! Klik sensor atau guna slider/butang Tepuk.");
}

void loop() {
  int soundVal = analogRead(MIC_AO_PIN);
  int doState = digitalRead(MIC_DO_PIN);

  if (doState == HIGH && lastDoState == LOW) {
    clapLatch = !clapLatch;
    Serial.print(">> TEPUKAN DIKESAN! Status LED = ");
    Serial.println(clapLatch ? "ON" : "OFF");
  }
  lastDoState = doState;

  int pwmLevel = map(soundVal, 0, 1023, 0, 255);
  if (clapLatch && pwmLevel < 180) {
    pwmLevel = 220;
  }

  analogWrite(PWM_LED_PIN, pwmLevel);
  digitalWrite(STATUS_LED_PIN, (clapLatch || doState == HIGH) ? HIGH : LOW);

  Serial.print("SoundAO:");
  Serial.print(soundVal);
  Serial.print(" DO:");
  Serial.print(doState);
  Serial.print(" PWM:");
  Serial.println(pwmLevel);
  delay(80);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_mic_1',
          defId: 'mic_sound',
          x: 315,
          y: 420,
          rotation: 0,
          params: { soundLevelPct: 25, soundThresholdPct: 55 },
          runtimeState: defaultRuntimeState({ soundLevelPct: 25, soundThresholdPct: 55 }),
        },
        {
          instanceId: 'comp_mic_res',
          defId: 'resistor',
          x: 448,
          y: 478,
          rotation: 0,
          params: { resistanceOhm: 220 },
          runtimeState: defaultRuntimeState({ resistanceOhm: 220 }),
        },
        {
          instanceId: 'comp_mic_led',
          defId: 'led_red',
          x: 490,
          y: 426,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }),
        },
      ],
      wires: [
        { id: 'wmic1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wmic2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wmic3', fromRef: 'bb:I_3', toRef: 'board:A0', color: '#a855f7' },
        { id: 'wmic4', fromRef: 'bb:I_4', toRef: 'bb:BN_4', color: '#1e293b' },
        { id: 'wmic5', fromRef: 'bb:I_5', toRef: 'bb:BP_5', color: '#ef4444' },
        { id: 'wmic6', fromRef: 'bb:I_6', toRef: 'board:2', color: '#f97316' },
        { id: 'wmic7', fromRef: 'board:9', toRef: 'bb:I_11', color: '#22c55e' },
        { id: 'wmic8', fromRef: 'bb:I_15', toRef: 'bb:BN_15', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_mic_led',
    titleMs: 'ESP32 — Sensor Mikrofon + LED Amaran Bunyi',
    titleEn: 'ESP32 — Microphone Sound Sensor + Alert LED',
    descriptionMs:
      'Mengukur paras bunyi pada pin analog A0 ESP32 dan menyalakan LED amaran pada GPIO 2 apabila bunyi melepasi ambang (DO → GPIO 4).',
    descriptionEn:
      'Samples sound on ESP32 analog pin A0 and lights the alert LED on GPIO 2 when threshold trigger (DO → GPIO 4) fires.',
    boardId: 'esp32',
    boardIds: [
      ...ESP32_ALL_I2C_21_22,
      'esp32_c3_supermini',
      'esp32_c6',
      'esp32_h2',
    ],
    family: 'esp32',
    files: [
      {
        name: 'ESP32_Mic_LED.ino',
        content: `// ESP32 — Pengesan Bunyi Mikrofon KY-037 + LED Amaran
const int MIC_AO = A0;
const int MIC_DO = 4;
const int ALERT_LED = 2;

void setup() {
  pinMode(MIC_DO, INPUT);
  pinMode(ALERT_LED, OUTPUT);
  Serial.begin(115200);
  Serial.println("ESP32 Mikrofon + LED aktif!");
}

void loop() {
  int rawSound = analogRead(MIC_AO);
  int loud = digitalRead(MIC_DO);
  int duty = map(rawSound, 0, 4095, 0, 255);

  if (loud == HIGH) {
    analogWrite(ALERT_LED, 255);
    Serial.println("AMARAN BUNYI KUAT!");
  } else {
    analogWrite(ALERT_LED, duty);
  }

  Serial.print("ESP32_Sound=");
  Serial.print(rawSound);
  Serial.print(" DO=");
  Serial.println(loud);
  delay(100);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_emic_1',
          defId: 'mic_sound',
          x: 315,
          y: 420,
          rotation: 0,
          params: { soundLevelPct: 30, soundThresholdPct: 55 },
          runtimeState: defaultRuntimeState({ soundLevelPct: 30, soundThresholdPct: 55 }),
        },
        {
          instanceId: 'comp_emic_res',
          defId: 'resistor',
          x: 448,
          y: 478,
          rotation: 0,
          params: { resistanceOhm: 220 },
          runtimeState: defaultRuntimeState({ resistanceOhm: 220 }),
        },
        {
          instanceId: 'comp_emic_led',
          defId: 'led_green',
          x: 490,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
      ],
      wires: [
        { id: 'wemic1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wemic2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wemic3', fromRef: 'bb:I_3', toRef: 'board:A0', color: '#a855f7' },
        { id: 'wemic4', fromRef: 'bb:I_4', toRef: 'bb:BN_4', color: '#1e293b' },
        { id: 'wemic5', fromRef: 'bb:I_5', toRef: 'bb:BP_5', color: '#ef4444' },
        { id: 'wemic6', fromRef: 'bb:I_6', toRef: 'board:4', color: '#f97316' },
        { id: 'wemic7', fromRef: 'board:2', toRef: 'bb:I_11', color: '#22c55e' },
        { id: 'wemic8', fromRef: 'bb:I_15', toRef: 'bb:BN_15', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'keypad_4x4_led_lock',
    titleMs: 'Keypad 4x4 (Keypad.h) — Kunci PIN + LED Status',
    titleEn: '4x4 Keypad (Keypad.h) — PIN Lock + Status LEDs',
    descriptionMs:
      'Menggunakan library Keypad.h untuk membaca input pad kekunci 4x4 dan menyalakan LED Hijau apabila kod 1234# dimasukkan.',
    descriptionEn:
      'Uses Keypad.h to scan the 4x4 matrix keypad and illuminates Green LED when PIN 1234# is entered.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'due'],
    family: 'arduino',
    files: [
      {
        name: 'Keypad_PIN_Lock.ino',
        content: `// Contoh Penggunaan Library Keypad.h + LED Status
#include <Keypad.h>

const byte ROWS = 4;
const byte COLS = 4;
const int GREEN_LED = 12;
const int RED_LED = 13;

char keys[ROWS][COLS] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};
byte rowPins[ROWS] = {9, 8, 7, 6};
byte colPins[COLS] = {5, 4, 3, 2};

Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);
String enteredPin = "";

void setup() {
  pinMode(GREEN_LED, OUTPUT);
  pinMode(RED_LED, OUTPUT);
  digitalWrite(RED_LED, HIGH);
  Serial.begin(9600);
  Serial.println("Taip PIN 1234 dan tekan # untuk buka kunci.");
}

void loop() {
  char key = keypad.getKey();
  if (key) {
    Serial.print("Kekunci: ");
    Serial.println(key);
    if (key == '*') {
      enteredPin = "";
      digitalWrite(GREEN_LED, LOW);
      digitalWrite(RED_LED, HIGH);
      Serial.println("PIN dikosongkan.");
    } else if (key == '#') {
      if (enteredPin == "1234") {
        digitalWrite(GREEN_LED, HIGH);
        digitalWrite(RED_LED, LOW);
        Serial.println("AKSES DIBENARKAN!");
      } else {
        digitalWrite(GREEN_LED, LOW);
        digitalWrite(RED_LED, HIGH);
        Serial.println("PIN SALAH!");
      }
      enteredPin = "";
    } else {
      enteredPin += key;
    }
  }
  delay(60);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_kp_1',
          defId: 'keypad_4x4',
          x: 284,
          y: 362,
          rotation: 0,
          params: {},
          runtimeState: defaultRuntimeState(),
        },
        {
          instanceId: 'comp_kp_led_g',
          defId: 'led_green',
          x: 474,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
        {
          instanceId: 'comp_kp_led_r',
          defId: 'led_red',
          x: 538,
          y: 426,
          rotation: 0,
          params: { color: '#ef4444', forwardVoltage: 2.0 },
          runtimeState: defaultRuntimeState({ color: '#ef4444', forwardVoltage: 2.0 }),
        },
      ],
      wires: [
        { id: 'wkp1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wkp2', fromRef: 'board:9', toRef: 'bb:I_1', color: '#ef4444' },
        { id: 'wkp3', fromRef: 'board:8', toRef: 'bb:I_2', color: '#f97316' },
        { id: 'wkp4', fromRef: 'board:7', toRef: 'bb:I_3', color: '#eab308' },
        { id: 'wkp5', fromRef: 'board:6', toRef: 'bb:I_4', color: '#22c55e' },
        { id: 'wkp6', fromRef: 'board:5', toRef: 'bb:I_5', color: '#3b82f6' },
        { id: 'wkp7', fromRef: 'board:4', toRef: 'bb:I_6', color: '#a855f7' },
        { id: 'wkp8', fromRef: 'board:3', toRef: 'bb:I_7', color: '#38bdf8' },
        { id: 'wkp9', fromRef: 'board:2', toRef: 'bb:I_8', color: '#f43f5e' },
        { id: 'wkp10', fromRef: 'board:12', toRef: 'bb:I_13', color: '#22c55e' },
        { id: 'wkp11', fromRef: 'bb:I_14', toRef: 'bb:BN_14', color: '#1e293b' },
        { id: 'wkp12', fromRef: 'board:13', toRef: 'bb:I_17', color: '#ef4444' },
        { id: 'wkp13', fromRef: 'bb:I_18', toRef: 'bb:BN_18', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'neopixel_rainbow_button',
    titleMs: 'NeoPixel WS2812B (Adafruit_NeoPixel.h) + Butang Mod',
    titleEn: 'WS2812B NeoPixel (Adafruit_NeoPixel.h) + Mode Button',
    descriptionMs:
      'Mengawal modul RGB WS2812B menggunakan library Adafruit_NeoPixel.h dan menukar mod warna setiap kali butang ditekan.',
    descriptionEn:
      'Drives a WS2812B RGB module with Adafruit_NeoPixel.h and cycles color presets on pushbutton press.',
    boardId: 'uno',
    boardIds: [...ARDUINO_AVR_COMMON, 'esp32', 'esp32_wroom_32', 'pico', 'pico_w'],
    family: 'arduino',
    files: [
      {
        name: 'NeoPixel_Button.ino',
        content: `// Contoh Library Adafruit_NeoPixel.h — Kawalan LED RGB WS2812B
#include <Adafruit_NeoPixel.h>

const int PIXEL_PIN = 6;
const int BTN_PIN = 2;
const int NUM_PIXELS = 1;

Adafruit_NeoPixel strip(NUM_PIXELS, PIXEL_PIN, NEO_GRB + NEO_KHZ800);
int colorMode = 0;

void setup() {
  pinMode(BTN_PIN, INPUT_PULLUP);
  strip.begin();
  strip.setBrightness(200);
  strip.show();
  Serial.begin(9600);
  Serial.println("NeoPixel WS2812B sedia! Tekan butang untuk tukar warna.");
}

void loop() {
  if (digitalRead(BTN_PIN) == LOW) {
    colorMode = (colorMode + 1) % 4;
    delay(220);
  }

  if (colorMode == 0) {
    strip.setPixelColor(0, strip.Color(255, 60, 40));
  } else if (colorMode == 1) {
    strip.setPixelColor(0, strip.Color(34, 197, 94));
  } else if (colorMode == 2) {
    strip.setPixelColor(0, strip.Color(56, 189, 248));
  } else {
    strip.setPixelColor(0, strip.Color(192, 132, 252));
  }
  strip.show();
  delay(80);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_np_1',
          defId: 'neopixel_ws2812',
          x: 344,
          y: 426,
          rotation: 0,
          params: { color: '#38bdf8' },
          runtimeState: defaultRuntimeState({ color: '#38bdf8' }),
        },
        {
          instanceId: 'comp_np_btn',
          defId: 'pushbutton',
          x: 454,
          y: 356,
          rotation: 0,
          params: {},
          runtimeState: defaultRuntimeState(),
        },
      ],
      wires: [
        { id: 'wnp1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wnp2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wnp3', fromRef: 'bb:I_4', toRef: 'bb:BP_4', color: '#ef4444' },
        { id: 'wnp4', fromRef: 'board:6', toRef: 'bb:I_5', color: '#38bdf8' },
        { id: 'wnp5', fromRef: 'bb:I_6', toRef: 'bb:BN_6', color: '#1e293b' },
        { id: 'wnp6', fromRef: 'board:2', toRef: 'bb:C_11', color: '#eab308' },
        { id: 'wnp7', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'uno_r4_wifi_telemetry',
    titleMs: 'Uno R4 WiFi / GIGA — Telemetri Wi-Fi (WiFi.h) + DHT11 + LED',
    titleEn: 'Uno R4 WiFi / GIGA — Wi-Fi Telemetry (WiFi.h) + DHT11 + LED',
    descriptionMs:
      'Menyambungkan Arduino Uno R4 WiFi atau GIGA R1 WiFi ke rangkaian Wi-Fi maya menggunakan WiFi.h dan menghantar suhu DHT11.',
    descriptionEn:
      'Connects Arduino Uno R4 WiFi or GIGA R1 WiFi to virtual Wi-Fi via WiFi.h and logs DHT11 temperature telemetry.',
    boardId: 'uno_r4_wifi',
    boardIds: ['uno_r4_wifi', 'giga_r1_wifi'],
    family: 'arduino',
    files: [
      {
        name: 'UnoR4_WiFi_DHT.ino',
        content: `// Arduino Uno R4 WiFi / GIGA R1 WiFi — Telemetri Suhu Wi-Fi
#include <WiFi.h>
#include <DHT.h>

const int DHT_PIN = 4;
const int LED_PIN = 13;
DHT dht(DHT_PIN, DHT11);

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  dht.begin();
  WiFi.begin("StudioSim_WiFi", "arduino123");
  Serial.print("IP Wi-Fi: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  float tempC = dht.readTemperature();
  float humPct = dht.readHumidity();
  digitalWrite(LED_PIN, HIGH);
  Serial.print("[WiFi OK] Suhu=");
  Serial.print(tempC);
  Serial.print("C | Lembap=");
  Serial.print(humPct);
  Serial.println("%");
  delay(250);
  digitalWrite(LED_PIN, LOW);
  delay(550);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_r4w_dht',
          defId: 'dht11',
          x: 342,
          y: 414,
          rotation: 0,
          params: { temperatureC: 27, humidityPct: 62 },
          runtimeState: defaultRuntimeState({ temperatureC: 27, humidityPct: 62 }),
        },
        {
          instanceId: 'comp_r4w_led',
          defId: 'led_green',
          x: 474,
          y: 426,
          rotation: 0,
          params: { color: '#22c55e', forwardVoltage: 2.1 },
          runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }),
        },
      ],
      wires: [
        { id: 'wr4w1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wr4w2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wr4w3', fromRef: 'bb:I_5', toRef: 'bb:BP_5', color: '#ef4444' },
        { id: 'wr4w4', fromRef: 'board:4', toRef: 'bb:I_6', color: '#0ea5e9' },
        { id: 'wr4w5', fromRef: 'bb:I_7', toRef: 'bb:BN_7', color: '#1e293b' },
        { id: 'wr4w6', fromRef: 'board:13', toRef: 'bb:I_13', color: '#22c55e' },
        { id: 'wr4w7', fromRef: 'bb:I_14', toRef: 'bb:BN_14', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp8266_wifi_led_control',
    titleMs: 'NodeMCU ESP8266 — Sambungan Wi-Fi (ESP8266WiFi.h) + LED',
    titleEn: 'NodeMCU ESP8266 — Wi-Fi Station (ESP8266WiFi.h) + LED',
    descriptionMs:
      'Menyambungkan NodeMCU ESP8266 menggunakan ESP8266WiFi.h dan mengkelipkan LED status sambungan pada GPIO 2.',
    descriptionEn:
      'Connects NodeMCU ESP8266 via ESP8266WiFi.h and drives status LED on GPIO 2.',
    boardId: 'esp8266',
    boardIds: ['esp8266'],
    family: 'other',
    files: [
      {
        name: 'ESP8266_WiFi_Status.ino',
        content: `// NodeMCU ESP8266 — Contoh Library ESP8266WiFi.h
#include <ESP8266WiFi.h>

const int STATUS_LED = 2;

void setup() {
  pinMode(STATUS_LED, OUTPUT);
  Serial.begin(115200);
  WiFi.begin("StudioSim_WiFi", "esp8266pass");
  Serial.print("NodeMCU ESP8266 bersambung! IP: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  digitalWrite(STATUS_LED, HIGH);
  Serial.print("WiFi RSSI: ");
  Serial.print(WiFi.RSSI());
  Serial.println(" dBm");
  delay(400);
  digitalWrite(STATUS_LED, LOW);
  delay(400);
}
`,
      },
    ],
    circuit: {
      components: [
        {
          instanceId: 'comp_8266w_led',
          defId: 'led_blue',
          x: 442,
          y: 426,
          rotation: 0,
          params: { color: '#3b82f6', forwardVoltage: 3.0 },
          runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }),
        },
        {
          instanceId: 'comp_8266w_res',
          defId: 'resistor',
          x: 400,
          y: 478,
          rotation: 0,
          params: { resistanceOhm: 220 },
          runtimeState: defaultRuntimeState({ resistanceOhm: 220 }),
        },
      ],
      wires: [
        { id: 'w82w1', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'w82w2', fromRef: 'board:2', toRef: 'bb:I_8', color: '#3b82f6' },
        { id: 'w82w3', fromRef: 'bb:I_12', toRef: 'bb:BN_12', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'lora_sx1278_telemetry',
    titleMs: 'LoRa SX1278 (433MHz) — Pemancar Telemetri Jarak Jauh',
    titleEn: 'LoRa SX1278 (433MHz) — Long-Range Telemetry TX',
    descriptionMs: 'Menghantar paket telemetri LoRa 433MHz menggunakan modul SX1278 Ra-02 melalui bas SPI ESP32.',
    descriptionEn: 'Transmits 433MHz LoRa telemetry packets using SX1278 Ra-02 over ESP32 SPI bus.',
    boardId: 'esp32',
    boardIds: ['esp32', 'esp32_wroom_32', 'uno', 'nano'],
    family: 'esp32',
    files: [
      {
        name: 'LoRa_Telemetry.ino',
        content: `// LoRa SX1278 (433MHz) Pemancar & Penerima Paket
#include <SPI.h>
#include <LoRa.h>

const int LED_PIN = 2;
int counter = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  LoRa.setPins(5, 14, 26);
  if (!LoRa.begin(433E6)) {
    Serial.println("Ralat memulakan modul LoRa!");
    while (1);
  }
  LoRa.setSpreadingFactor(7);
  Serial.println("LoRa 433MHz Sedia!");
}

void loop() {
  counter++;
  digitalWrite(LED_PIN, HIGH);
  LoRa.beginPacket();
  LoRa.print("PKT#");
  LoRa.print(counter);
  LoRa.print("|TEMP=28.4C");
  LoRa.endPacket();

  Serial.print("LoRa TX: PKT#");
  Serial.println(counter);

  int packetSize = LoRa.parsePacket();
  if (packetSize > 0) {
    Serial.print("LoRa RX (RSSI ");
    Serial.print(LoRa.packetRssi());
    Serial.print("): ");
    Serial.println(LoRa.readString());
  }

  delay(250);
  digitalWrite(LED_PIN, LOW);
  delay(750);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_lora_1', defId: 'lora_sx1278', x: 356, y: 396, rotation: 0, params: { loraFreqMhz: 433 }, runtimeState: defaultRuntimeState({ loraFreqMhz: 433 }) },
        { instanceId: 'comp_lora_led', defId: 'led_green', x: 520, y: 426, rotation: 0, params: { color: '#22c55e', forwardVoltage: 2.1 }, runtimeState: defaultRuntimeState({ color: '#22c55e', forwardVoltage: 2.1 }) },
      ],
      wires: [
        { id: 'wlora1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wlora2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wlora3', fromRef: 'bb:I_7', toRef: 'bb:BP_7', color: '#ef4444' },
        { id: 'wlora4', fromRef: 'bb:I_8', toRef: 'bb:BN_8', color: '#1e293b' },
        { id: 'wlora5', fromRef: 'board:5', toRef: 'bb:I_9', color: '#eab308' },
        { id: 'wlora6', fromRef: 'board:23', toRef: 'bb:I_10', color: '#22c55e' },
        { id: 'wlora7', fromRef: 'board:19', toRef: 'bb:I_11', color: '#3b82f6' },
        { id: 'wlora8', fromRef: 'board:18', toRef: 'bb:I_12', color: '#a855f7' },
        { id: 'wlora9', fromRef: 'board:14', toRef: 'bb:I_13', color: '#f97316' },
        { id: 'wlora10', fromRef: 'board:2', toRef: 'bb:I_18', color: '#22c55e' },
        { id: 'wlora11', fromRef: 'bb:I_19', toRef: 'bb:BN_19', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'gsm_sim800l_sms_alert',
    titleMs: 'SIM800L GSM — Amaran SMS Pintar (Perintah AT)',
    titleEn: 'SIM800L GSM — Smart SMS Alert (AT Commands)',
    descriptionMs: 'Menghantar amaran SMS melalui modul SIM800L menggunakan arahan AT + semakan kualiti isyarat GSM.',
    descriptionEn: 'Sends SMS alerts over SIM800L GSM modem using AT commands and signal quality checks.',
    boardId: 'uno',
    boardIds: ['uno', 'nano', 'mega2560', 'esp32'],
    family: 'arduino',
    files: [
      {
        name: 'SIM800L_SMS_Alert.ino',
        content: `// SIM800L GSM Modul — Penggera SMS & Semakan Rangkaian AT
#include <SoftwareSerial.h>

SoftwareSerial sim800(7, 8);
const int BTN_PIN = 4;
const int LED_PIN = 13;
bool sentAlert = false;

void setup() {
  Serial.begin(9600);
  sim800.begin(9600);
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);

  sim800.println("AT");
  delay(150);
  sim800.println("AT+CSQ");
  delay(150);
  sim800.println("AT+CMGF=1");
  Serial.println("Modem SIM800L Sedia!");
}

void loop() {
  while (sim800.available()) {
    Serial.println(sim800.readString());
  }
  if (digitalRead(BTN_PIN) == LOW && !sentAlert) {
    sentAlert = true;
    digitalWrite(LED_PIN, HIGH);
    sim800.println("AT+CMGS=\\"+60123456789\\"");
    delay(100);
    sim800.print("AMARAN: Sensor pencetus diaktifkan!");
    sim800.write(26);
    Serial.println("SMS Amaran Dihantar!");
  } else if (digitalRead(BTN_PIN) == HIGH) {
    sentAlert = false;
    digitalWrite(LED_PIN, LOW);
  }
  delay(200);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_gsm_1', defId: 'gsm_sim800l', x: 380, y: 404, rotation: 0, params: { gsmOperator: 'SimNet-4G' }, runtimeState: defaultRuntimeState({ gsmOperator: 'SimNet-4G' }) },
        { instanceId: 'comp_gsm_btn', defId: 'pushbutton', x: 520, y: 436, rotation: 0, params: {}, runtimeState: defaultRuntimeState() },
      ],
      wires: [
        { id: 'wgsm1', fromRef: 'board:5V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wgsm2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wgsm3', fromRef: 'bb:I_7', toRef: 'bb:BP_7', color: '#ef4444' },
        { id: 'wgsm4', fromRef: 'board:8', toRef: 'bb:I_9', color: '#22c55e' },
        { id: 'wgsm5', fromRef: 'board:7', toRef: 'bb:I_10', color: '#3b82f6' },
        { id: 'wgsm6', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wgsm7', fromRef: 'board:4', toRef: 'bb:C_16', color: '#eab308' },
        { id: 'wgsm8', fromRef: 'bb:I_16', toRef: 'bb:BN_16', color: '#1e293b' },
      ],
    },
  },
  {
    id: 'esp32_espnow_multi_node',
    titleMs: 'ESP32 ESP-NOW — Komunikasi Antara Beberapa ESP32',
    titleEn: 'ESP32 ESP-NOW — Multi-ESP32 Peer Mesh Link',
    descriptionMs: 'Pertukaran mesej peer-to-peer tanpa Wi-Fi router antara nod ESP32 menggunakan protokol ESP-NOW.',
    descriptionEn: 'Peer-to-peer ESP-NOW wireless messaging between multiple virtual ESP32 nodes without a router.',
    boardId: 'esp32',
    boardIds: ['esp32', 'esp32_wroom_32', 'esp32_s3_devkit', 'esp32_c3_supermini'],
    family: 'esp32',
    files: [
      {
        name: 'ESP32_ESPNOW_Mesh.ino',
        content: `// Multi-ESP32 ESP-NOW Peer Communication
#include <WiFi.h>
#include <esp_now.h>
#include <DHT.h>

DHT dht(4, DHT11);
const int LED_TX = 2;
int seq = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_TX, OUTPUT);
  dht.begin();
  WiFi.mode(WIFI_STA);
  if (esp_now_init() == ESP_OK) {
    Serial.println("ESP-NOW Multi-Node Dimulakan!");
  }
}

void loop() {
  seq++;
  float temp = dht.readTemperature();
  String msg = "NODE_A|SEQ=" + String(seq) + "|T=" + String(temp);
  digitalWrite(LED_TX, HIGH);
  esp_now_send(0, msg);
  Serial.print("ESP-NOW TX -> ");
  Serial.println(msg);
  delay(250);
  digitalWrite(LED_TX, LOW);
  delay(750);
}
`,
      },
    ],
    circuit: {
      components: [
        { instanceId: 'comp_enow_dht', defId: 'dht11', x: 400, y: 414, rotation: 0, params: { temperatureC: 28, humidityPct: 60 }, runtimeState: defaultRuntimeState({ temperatureC: 28, humidityPct: 60 }) },
        { instanceId: 'comp_enow_led', defId: 'led_blue', x: 510, y: 426, rotation: 0, params: { color: '#3b82f6', forwardVoltage: 3.0 }, runtimeState: defaultRuntimeState({ color: '#3b82f6', forwardVoltage: 3.0 }) },
      ],
      wires: [
        { id: 'wen1', fromRef: 'board:3.3V', toRef: 'bb:BP_3', color: '#ef4444' },
        { id: 'wen2', fromRef: 'board:GND', toRef: 'bb:BN_2', color: '#1e293b' },
        { id: 'wen3', fromRef: 'bb:I_9', toRef: 'bb:BP_9', color: '#ef4444' },
        { id: 'wen4', fromRef: 'board:4', toRef: 'bb:I_10', color: '#0ea5e9' },
        { id: 'wen5', fromRef: 'bb:I_11', toRef: 'bb:BN_11', color: '#1e293b' },
        { id: 'wen6', fromRef: 'board:2', toRef: 'bb:I_16', color: '#3b82f6' },
        { id: 'wen7', fromRef: 'bb:I_17', toRef: 'bb:BN_17', color: '#1e293b' },
      ],
    },
  },
];

export function getExamplesForBoard(board: BoardDefinition): BuiltInExample[] {
  return BUILTIN_EXAMPLES.filter((ex) => isExampleForBoard(ex, board));
}

