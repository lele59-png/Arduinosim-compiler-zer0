import {
  compileArduinoSketch,
  type ASTNode,
  type CompiledProgramPayload,
} from './arduinoCompiler';
import { findLibraryForHeader, normalizeHeaderPath } from '../data/defaultLibraries';
import type {
  ArduinoLibrary,
  BoardDefinition,
  CodeExplorerAnalysis,
  CodeExplorerTokenExplanation,
  CodeExplorerTokenKind,
  CompileResult,
  LearningCodingChallenge,
  SketchFileTab,
} from '../types/models';

interface ExplorerDictionaryEntry {
  token: string;
  matchRegex: RegExp;
  kind: CodeExplorerTokenKind;
  signature?: string;
  summaryMs: string;
  summaryEn: string;
  exampleUsage: string;
}

export const HEADER_PURPOSE_DOCS: Record<string, { ms: string; en: string }> = {
  'arduino.h': {
    ms: 'Pustaka teras Arduino (pinMode, digitalWrite, delay, Serial, millis).',
    en: 'Core Arduino framework API (pinMode, digitalWrite, delay, Serial, millis).',
  },
  'wire.h': {
    ms: 'Protokol bas I2C (2 wayar: SDA & SCL) untuk LCD, OLED, MPU6050, BME280 dan RTC.',
    en: 'I2C / TWI 2-wire serial protocol (SDA & SCL) for LCD, OLED, MPU6050, BME280, and RTC.',
  },
  'spi.h': {
    ms: 'Protokol bas SPI berkelajuan tinggi (MOSI, MISO, SCK, SS) untuk RFID RC522, kad SD & LoRa.',
    en: 'High-speed SPI bus protocol (MOSI, MISO, SCK, SS) for RFID RC522, SD cards & LoRa.',
  },
  'servo.h': {
    ms: 'Menjana isyarat PWM 50Hz tepat untuk mengawal sudut motor servo (0°–180°).',
    en: 'Generates precise 50Hz PWM pulses to control servo motor angles (0°–180°).',
  },
  'esp32servo.h': {
    ms: 'Kawalan servo menggunakan pemasa perkakasan LEDC khas untuk cip ESP32.',
    en: 'Servo motor control built on ESP32 hardware LEDC PWM timers.',
  },
  'dht.h': {
    ms: 'Membaca data suhu (°C/°F) dan kelembapan (%) daripada sensor digital DHT11/DHT22.',
    en: 'Reads temperature (°C/°F) and relative humidity (%) from DHT11/DHT22 sensors.',
  },
  'liquidcrystal_i2c.h': {
    ms: 'Memaparkan teks pada LCD 16x2 atau 20x4 melalui modul penyesuai I2C PCF8574.',
    en: 'Displays text on 16x2 or 20x4 character LCDs via an I2C PCF8574 backpack.',
  },
  'liquidcrystal.h': {
    ms: 'Mengawal paparan aksara LCD 16x2 menggunakan mod selari 4-bit/8-bit GPIO.',
    en: 'Drives 16x2 character LCDs using direct 4-bit or 8-bit parallel GPIO pins.',
  },
  'adafruit_gfx.h': {
    ms: 'Enjin grafik teras (teks, garisan, kotak, bulatan) bagi paparan OLED & TFT.',
    en: 'Core graphics primitives library (text, lines, shapes) for OLED and TFT displays.',
  },
  'adafruit_ssd1306.h': {
    ms: 'Pemacu paparan OLED grafik 128x64 / 128x32 melalui I2C atau SPI.',
    en: 'Display driver for 128x64 and 128x32 monochrome OLED panels over I2C/SPI.',
  },
  'mfrc522.h': {
    ms: 'Mengesan kad/tag RFID 13.56MHz dan membaca UID melalui antara muka SPI.',
    en: 'Detects 13.56MHz RFID cards/tags and reads UIDs over the SPI bus.',
  },
  'wifi.h': {
    ms: 'Menyambungkan ESP32 ke rangkaian Wi-Fi (mod STA/AP) dan mengurus alamat IP.',
    en: 'Connects ESP32 to Wi-Fi networks (STA/AP modes) and manages IP networking.',
  },
  'esp8266wifi.h': {
    ms: 'Pustaka sambungan Wi-Fi khusus untuk modul ESP8266 / NodeMCU.',
    en: 'Dedicated Wi-Fi networking stack for ESP8266 / NodeMCU boards.',
  },
  'httpclient.h': {
    ms: 'Menghantar permintaan HTTP GET / POST dari ESP32/ESP8266 ke API awan atau pelayan.',
    en: 'Performs HTTP GET / POST web requests from ESP32/ESP8266 to REST APIs.',
  },
  'pubsubclient.h': {
    ms: 'Klien protokol MQTT ringan untuk menghantar (publish) dan melanggan (subscribe) mesej IoT.',
    en: 'Lightweight MQTT client for publishing and subscribing to real-time IoT topics.',
  },
  'bledevice.h': {
    ms: 'Pustaka Bluetooth Low Energy (BLE) ESP32 untuk mencipta pelayan GATT, servis & beacon.',
    en: 'ESP32 Bluetooth Low Energy (BLE) stack for GATT servers, characteristics & beacons.',
  },
  'esp_now.h': {
    ms: 'Komunikasi tanpa wayar terus antara nod ESP32 (peer-to-peer) berlatensi rendah tanpa router Wi-Fi.',
    en: 'Low-latency peer-to-peer wireless protocol between ESP32 nodes without a Wi-Fi router.',
  },
  'lora.h': {
    ms: 'Menghantar paket radio jarak jauh (433/868/915 MHz) menggunakan modul LoRa SX1278.',
    en: 'Long-range sub-GHz packet telemetry (433/868/915 MHz) for SX1278 LoRa modules.',
  },
  'adafruit_neopixel.h': {
    ms: 'Mengawal jalur LED RGB pintar WS2812B secara individu melalui satu pin data.',
    en: 'Controls addressable WS2812B RGB LED strips using a single high-speed data pin.',
  },
  'arduinojson.h': {
    ms: 'Membina (serialize) dan mengurai (parse) data JSON bagi telemetri IoT dan API.',
    en: 'Serializes and parses JSON payloads for IoT telemetry and web APIs.',
  },
};

export const BUILTIN_EXPLORER_DOCS: ExplorerDictionaryEntry[] = [
  {
    token: 'setup()',
    matchRegex: /\bvoid\s+setup\s*\(/,
    kind: 'LIFECYCLE',
    signature: 'void setup()',
    summaryMs:
      'Fungsi wajib yang dijalankan SEKALI sahaja apabila board dihidupkan atau di-reset. Digunakan untuk pinMode(), Serial.begin(), dan memulakan sensor.',
    summaryEn:
      'Mandatory lifecycle function called ONCE on boot or reset. Used for pinMode(), Serial.begin(), and sensor initialization.',
    exampleUsage: 'void setup() {\n  pinMode(13, OUTPUT);\n  Serial.begin(9600);\n}',
  },
  {
    token: 'loop()',
    matchRegex: /\bvoid\s+loop\s*\(/,
    kind: 'LIFECYCLE',
    signature: 'void loop()',
    summaryMs:
      'Fungsi utama yang berulang tanpa henti selagi mikropengawal berkuasa. Semua logik bacaan sensor, syarat, dan kawalan aktuator diletakkan di sini.',
    summaryEn:
      'Main execution loop that repeats continuously while powered. Sensor reads, decisions, and actuator updates run here.',
    exampleUsage: 'void loop() {\n  digitalWrite(13, HIGH);\n  delay(500);\n}',
  },
  {
    token: '#define',
    matchRegex: /^\s*#define\b/m,
    kind: 'CONSTANT',
    signature: '#define NAMA nilai',
    summaryMs:
      'Arahan prapemproses untuk menggantikan nama pemalar dengan nilai tertentu sebelum kod dikompil tanpa memakan RAM.',
    summaryEn:
      'Preprocessor macro substituting a symbolic name with a value at compile time using zero SRAM.',
    exampleUsage: '#define LED_PIN 13',
  },
  {
    token: 'const',
    matchRegex: /\bconst\b/,
    kind: 'TYPE',
    signature: 'const type name = value;',
    summaryMs:
      'Penentu nilai tetap (read-only) supaya nilai seperti nombor pin tidak berubah secara tidak sengaja semasa program berjalan.',
    summaryEn:
      'Read-only qualifier preventing accidental modification of fixed values such as pin numbers.',
    exampleUsage: 'const int BUTTON_PIN = 2;',
  },
  {
    token: 'int / unsigned long',
    matchRegex: /\b(?:int|long|unsigned\s+long)\b/,
    kind: 'TYPE',
    signature: 'int x = 0; / unsigned long t = millis();',
    summaryMs:
      'Jenis data nombor bulat. Guna "int" untuk kiraan biasa dan "unsigned long" untuk menyimpan masa millis() supaya tidak overflow dengan cepat.',
    summaryEn:
      'Integer data types. Use "int" for general counts and "unsigned long" for millis() timestamps.',
    exampleUsage: 'unsigned long lastTick = 0;',
  },
  {
    token: 'float',
    matchRegex: /\bfloat\b/,
    kind: 'TYPE',
    signature: 'float temp = 26.5;',
    summaryMs:
      'Jenis data nombor perpuluhan (floating-point) untuk nilai sensor seperti suhu, voltan atau jarak sentimeter.',
    summaryEn:
      'Floating-point decimal type used for sensor measurements like temperature, voltage, or distance.',
    exampleUsage: 'float voltage = raw * (5.0 / 1023.0);',
  },
  {
    token: 'bool',
    matchRegex: /\b(?:bool|boolean)\b/,
    kind: 'TYPE',
    signature: 'bool isReady = true;',
    summaryMs:
      'Jenis data logik yang hanya menyimpan dua keadaan: true (1) atau false (0), sesuai untuk bendera status (flag).',
    summaryEn:
      'Boolean logic type storing only true or false, ideal for state flags and toggle conditions.',
    exampleUsage: 'bool alarmActive = false;',
  },
  {
    token: 'String',
    matchRegex: /\bString\b/,
    kind: 'TYPE',
    signature: 'String msg = "OK";',
    summaryMs:
      'Objek teks Arduino untuk menyimpan dan menggabungkan ayat, topik MQTT, atau data Serial.',
    summaryEn:
      'Arduino text object for storing and concatenating strings, MQTT payloads, or Serial messages.',
    exampleUsage: 'String status = "Suhu: " + String(temp);',
  },
  {
    token: 'if / else',
    matchRegex: /\bif\s*\(/,
    kind: 'CONTROL',
    signature: 'if (condition) { ... } else { ... }',
    summaryMs:
      'Struktur keputusan bersyarat: blok kod hanya dijalankan jika syarat bernilai benar (true).',
    summaryEn:
      'Conditional branch: executes a block only when the boolean test evaluates to true.',
    exampleUsage: 'if (distance < 15) {\n  digitalWrite(BUZZER, HIGH);\n}',
  },
  {
    token: 'for',
    matchRegex: /\bfor\s*\(/,
    kind: 'CONTROL',
    signature: 'for (init; condition; step) { ... }',
    summaryMs:
      'Gelung (loop) dengan bilangan ulangan yang diketahui—kerap digunakan untuk animasi kecerahan PWM, sudut servo, atau membaca tatasusunan (array).',
    summaryEn:
      'Counted loop ideal for PWM dimming ramps, servo sweeps, or iterating over arrays.',
    exampleUsage: 'for (int i = 0; i <= 255; i += 5) {\n  analogWrite(9, i);\n}',
  },
  {
    token: 'while',
    matchRegex: /\bwhile\s*\(/,
    kind: 'CONTROL',
    signature: 'while (condition) { ... }',
    summaryMs:
      'Gelung yang terus berulang selagi syarat masih benar, misalnya menunggu sambungan Wi-Fi atau data Serial tiba.',
    summaryEn:
      'Condition-controlled loop repeating while a test remains true (e.g., waiting for Wi-Fi connection).',
    exampleUsage: 'while (WiFi.status() != WL_CONNECTED) {\n  delay(500);\n}',
  },
  {
    token: 'switch / case',
    matchRegex: /\bswitch\s*\(/,
    kind: 'CONTROL',
    signature: 'switch (var) { case 1: ... break; }',
    summaryMs:
      'Memilih salah satu cabang kod berdasarkan nilai pemboleh ubah berbilang mod (state machine) dengan lebih kemas daripada banyak "else if".',
    summaryEn:
      'Multi-way branch selecting behavior based on discrete states or command values.',
    exampleUsage: 'switch (mode) {\n  case 0: stopMotor(); break;\n  default: runMotor(); break;\n}',
  },
  {
    token: 'pinMode()',
    matchRegex: /\bpinMode\s*\(/,
    kind: 'FUNCTION',
    signature: 'pinMode(pin, OUTPUT | INPUT | INPUT_PULLUP)',
    summaryMs:
      'Menetapkan mod elektrik pin GPIO: OUTPUT (memacu LED/buzzer), INPUT (bacaan luar), atau INPUT_PULLUP (perintang pull-up dalaman aktif untuk butang).',
    summaryEn:
      'Configures GPIO pin direction: OUTPUT (drive LED/relay), INPUT, or INPUT_PULLUP (internal pull-up resistor for buttons).',
    exampleUsage: 'pinMode(2, INPUT_PULLUP);',
  },
  {
    token: 'digitalWrite()',
    matchRegex: /\bdigitalWrite\s*\(/,
    kind: 'FUNCTION',
    signature: 'digitalWrite(pin, HIGH | LOW)',
    summaryMs:
      'Menghantar voltan logik HIGH (5V/3.3V) atau LOW (0V/GND) ke pin OUTPUT digital.',
    summaryEn:
      'Outputs logic HIGH (5V/3.3V) or LOW (0V/GND) on a digital OUTPUT pin.',
    exampleUsage: 'digitalWrite(13, HIGH);',
  },
  {
    token: 'digitalRead()',
    matchRegex: /\bdigitalRead\s*\(/,
    kind: 'FUNCTION',
    signature: 'int val = digitalRead(pin);',
    summaryMs:
      'Membaca keadaan logik pin INPUT dan memulangkan HIGH (1) atau LOW (0), contohnya status butang tekan atau sensor PIR.',
    summaryEn:
      'Reads the logic state of an INPUT pin, returning HIGH (1) or LOW (0).',
    exampleUsage: 'int pressed = (digitalRead(2) == LOW);',
  },
  {
    token: 'analogRead()',
    matchRegex: /\banalogRead\s*\(/,
    kind: 'FUNCTION',
    signature: 'int raw = analogRead(pin);',
    summaryMs:
      'Menukar voltan analog kepada nilai digital melalui ADC (0–1023 pada Uno 10-bit; 0–4095 pada ESP32 12-bit).',
    summaryEn:
      'Converts analog pin voltage using the ADC (0–1023 on 10-bit Uno; 0–4095 on 12-bit ESP32).',
    exampleUsage: 'int pot = analogRead(A0);',
  },
  {
    token: 'analogWrite()',
    matchRegex: /\banalogWrite\s*\(/,
    kind: 'FUNCTION',
    signature: 'analogWrite(pin, 0..255)',
    summaryMs:
      'Menjana gelombang PWM (Pulse Width Modulation) antara 0% (0) hingga 100% (255) untuk melaras kecerahan LED atau kelajuan motor DC.',
    summaryEn:
      'Outputs a PWM duty cycle (0–255) to dim LEDs or control DC motor speed.',
    exampleUsage: 'analogWrite(9, 128); // 50% duty cycle',
  },
  {
    token: 'ledcAttach() / ledcWrite()',
    matchRegex: /\b(?:ledcAttach|ledcSetup|ledcWrite)\s*\(/,
    kind: 'LIBRARY_API',
    signature: 'ledcAttach(pin, freqHz, resBits); ledcWrite(pin, duty);',
    summaryMs:
      'API PWM perkakasan ESP32 (LEDC) yang menyokong frekuensi dan resolusi tinggi (8–16 bit) pada hampir semua pin output.',
    summaryEn:
      'ESP32 hardware PWM (LEDC) API supporting configurable frequencies and bit depths.',
    exampleUsage: 'ledcAttach(2, 5000, 8);\nledcWrite(2, 180);',
  },
  {
    token: 'delay()',
    matchRegex: /\bdelay\s*\(/,
    kind: 'FUNCTION',
    signature: 'delay(ms)',
    summaryMs:
      'Menghentikan sementara pelaksanaan program selama bilangan milisaat (1000 ms = 1 saat). Mudah digunakan tetapi menyekat pembacaan butang ketika menunggu.',
    summaryEn:
      'Pauses program execution for a given number of milliseconds (blocking wait).',
    exampleUsage: 'delay(500); // tunggu 0.5 saat',
  },
  {
    token: 'millis()',
    matchRegex: /\bmillis\s*\(/,
    kind: 'FUNCTION',
    signature: 'unsigned long now = millis();',
    summaryMs:
      'Memulangkan jumlah milisaat sejak board dihidupkan tanpa menyekat CPU—teknik penting untuk multitugas non-blocking.',
    summaryEn:
      'Returns milliseconds elapsed since boot without blocking—essential for responsive non-blocking multitasking.',
    exampleUsage: 'if (millis() - prevMs >= 1000) {\n  prevMs = millis();\n}',
  },
  {
    token: 'map()',
    matchRegex: /\bmap\s*\(/,
    kind: 'FUNCTION',
    signature: 'map(value, fromLow, fromHigh, toLow, toHigh)',
    summaryMs:
      'Menukar skala nilai secara linear dari satu julat ke julat lain, contohnya bacaan ADC 0–1023 kepada julat PWM 0–255 atau sudut servo 0°–180°.',
    summaryEn:
      'Linearly re-maps a number from one range to another (e.g., ADC 0–1023 to PWM 0–255).',
    exampleUsage: 'int pwm = map(analogRead(A0), 0, 1023, 0, 255);',
  },
  {
    token: 'pulseIn()',
    matchRegex: /\bpulseIn\s*\(/,
    kind: 'FUNCTION',
    signature: 'unsigned long us = pulseIn(pin, HIGH, timeoutUs);',
    summaryMs:
      'Mengukur tempoh denyut HIGH/LOW dalam mikrosaat—teras pengiraan jarak sensor ultrasonik HC-SR04.',
    summaryEn:
      'Measures pulse duration in microseconds—used to compute HC-SR04 ultrasonic echo time.',
    exampleUsage: 'long duration = pulseIn(ECHO_PIN, HIGH, 30000);',
  },
  {
    token: 'tone() / noTone()',
    matchRegex: /\b(?:tone|noTone)\s*\(/,
    kind: 'FUNCTION',
    signature: 'tone(pin, freqHz, durationMs)',
    summaryMs:
      'Menjana gelombang segi empat pada frekuensi audio (Hz) untuk membunyikan buzzer pasif.',
    summaryEn:
      'Generates a square-wave frequency (Hz) on a pin to drive passive piezo buzzers.',
    exampleUsage: 'tone(8, 1000, 200);',
  },
  {
    token: 'Serial.begin() / print()',
    matchRegex: /\bSerial\s*\.\s*(?:begin|print|println|available|read|readStringUntil)\s*\(/,
    kind: 'OBJECT',
    signature: 'Serial.begin(115200); Serial.println(data);',
    summaryMs:
      'Komunikasi UART antara board dan komputer/telefon untuk mencetak nilai sensor pada Serial Monitor & Serial Plotter.',
    summaryEn:
      'UART serial port object for streaming debug logs and sensor telemetry to Serial Monitor & Plotter.',
    exampleUsage: 'Serial.begin(115200);\nSerial.println("Sistem sedia!");',
  },
  {
    token: 'Servo (attach / write)',
    matchRegex: /\b\w+\s*\.\s*(?:attach|write)\s*\(/,
    kind: 'LIBRARY_API',
    signature: 'myServo.attach(pin); myServo.write(angle);',
    summaryMs:
      'Mengikat objek Servo ke pin PWM dan menggerakkan lengan servo ke sudut sasaran 0°–180°.',
    summaryEn:
      'Attaches a Servo object to a pin and commands its target shaft angle (0°–180°).',
    exampleUsage: 'gateServo.attach(9);\ngateServo.write(90);',
  },
  {
    token: 'Wire (I2C)',
    matchRegex: /\bWire\s*\.\s*(?:begin|beginTransmission|write|endTransmission|requestFrom)\s*\(/,
    kind: 'LIBRARY_API',
    signature: 'Wire.begin(); Wire.beginTransmission(addr);',
    summaryMs:
      'Memulakan bas I2C dan berkomunikasi dengan peranti beralamat hex seperti LCD (0x27) atau OLED (0x3C).',
    summaryEn:
      'Initializes the I2C bus and communicates with addressed devices like 0x27 LCD or 0x3C OLED.',
    exampleUsage: 'Wire.begin();',
  },
  {
    token: 'LiquidCrystal_I2C',
    matchRegex: /\bLiquidCrystal_I2C\b/,
    kind: 'LIBRARY_API',
    signature: 'LiquidCrystal_I2C lcd(0x27, 16, 2);',
    summaryMs:
      'Objek pengawal skrin LCD I2C: gunakan lcd.init(), lcd.backlight(), lcd.setCursor(col, row) dan lcd.print().',
    summaryEn:
      'I2C LCD controller object using lcd.init(), lcd.backlight(), lcd.setCursor(col, row), and lcd.print().',
    exampleUsage: 'lcd.init();\nlcd.backlight();\nlcd.setCursor(0, 0);\nlcd.print("Suhu OK");',
  },
  {
    token: 'DHT Sensor API',
    matchRegex: /\b(?:DHT|readTemperature|readHumidity)\b/,
    kind: 'LIBRARY_API',
    signature: 'float t = dht.readTemperature(); float h = dht.readHumidity();',
    summaryMs:
      'Membaca suhu (°C) dan kelembapan udara (%) daripada sensor DHT11 atau DHT22.',
    summaryEn:
      'Reads ambient temperature (°C) and relative humidity (%) from DHT11/DHT22 sensors.',
    exampleUsage: 'dht.begin();\nfloat t = dht.readTemperature();',
  },
  {
    token: 'MFRC522 (RFID SPI)',
    matchRegex: /\b(?:MFRC522|PCD_Init|PICC_IsNewCardPresent|PICC_ReadCardSerial)\b/,
    kind: 'LIBRARY_API',
    signature: 'MFRC522 rfid(SS_PIN, RST_PIN);',
    summaryMs:
      'Mengimbas kehadiran kad RFID dan membaca nombor siri UID kad melalui bas SPI.',
    summaryEn:
      'Polls for an RFID card near the antenna and reads its unique UID bytes over SPI.',
    exampleUsage: 'if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) { ... }',
  },
  {
    token: 'WiFi (ESP32 / ESP8266)',
    matchRegex: /\bWiFi\s*\.\s*(?:mode|begin|status|localIP)\b/,
    kind: 'LIBRARY_API',
    signature: 'WiFi.begin(ssid, password);',
    summaryMs:
      'Menyambungkan mikropengawal ESP ke penghala Wi-Fi dan menyemak status sambungan (WL_CONNECTED).',
    summaryEn:
      'Connects the ESP chip to a Wi-Fi access point and checks connection status (WL_CONNECTED).',
    exampleUsage: 'WiFi.begin("MyWiFi", "pass123");',
  },
  {
    token: 'PubSubClient (MQTT)',
    matchRegex: /\bPubSubClient\b|\b\w+\s*\.\s*(?:setServer|publish|subscribe)\s*\(/,
    kind: 'LIBRARY_API',
    signature: 'mqtt.publish("topic/data", payload);',
    summaryMs:
      'Menghubungkan peranti IoT ke broker MQTT untuk menghantar data telemetri atau menerima arahan jauh.',
    summaryEn:
      'Connects an IoT node to an MQTT broker to publish sensor topics and subscribe to remote commands.',
    exampleUsage: 'mqtt.setServer("broker.hivemq.com", 1883);\nmqtt.publish("lab/temp", "27.4");',
  },
  {
    token: 'LoRa / ESP-NOW',
    matchRegex: /\b(?:LoRa|esp_now_init|esp_now_send)\b/,
    kind: 'LIBRARY_API',
    signature: 'LoRa.beginPacket(); LoRa.print(...); LoRa.endPacket();',
    summaryMs:
      'Protokol komunikasi radio tanpa internet: LoRa untuk jarak kilometer (433MHz) dan ESP-NOW untuk rangkaian pantas antara ESP32.',
    summaryEn:
      'Internet-free wireless protocols: LoRa for multi-kilometer sub-GHz telemetry and ESP-NOW for fast ESP32 peer links.',
    exampleUsage: 'LoRa.begin(433E6);\nLoRa.beginPacket();\nLoRa.print("NODE1:28C");\nLoRa.endPacket();',
  },
];

function walkAstControlFlow(node: ASTNode, counts: { ifCount: number; loopCount: number }) {
  if (node.kind === 'Program') {
    for (const child of node.body) walkAstControlFlow(child, counts);
  } else if (node.kind === 'FuncDecl') {
    for (const stmt of node.body) walkAstControlFlow(stmt, counts);
  } else if (node.kind === 'Block') {
    for (const stmt of node.statements) walkAstControlFlow(stmt, counts);
  } else if (node.kind === 'If') {
    counts.ifCount += 1;
    walkAstControlFlow(node.consequent, counts);
    if (node.alternate) walkAstControlFlow(node.alternate, counts);
  } else if (node.kind === 'For' || node.kind === 'While') {
    counts.loopCount += 1;
    walkAstControlFlow(node.body, counts);
  }
}

export function analyzeCodeForExplorer(
  files: SketchFileTab[],
  board: BoardDefinition,
  libraries: ArduinoLibrary[]
): CodeExplorerAnalysis {
  const combined = files.map((f) => f.content).join('\n');
  const lines = combined.split(/\r?\n/);

  // 1. Parse #include headers with exact line numbers
  const headers: CodeExplorerAnalysis['headers'] = [];
  const seenHeader = new Set<string>();
  lines.forEach((rawLine, idx) => {
    const m = rawLine.match(/^\s*#\s*include\s*[<"]([^">]+)[">]/);
    if (!m) return;
    const rawHeader = m[1].trim();
    const norm = normalizeHeaderPath(rawHeader);
    if (seenHeader.has(norm)) return;
    seenHeader.add(norm);
    const matchedLib = findLibraryForHeader(rawHeader, libraries);
    const doc = HEADER_PURPOSE_DOCS[norm];
    headers.push({
      header: rawHeader,
      libraryName: matchedLib?.name ?? rawHeader.replace(/\.(h|hpp)$/i, ''),
      installed: matchedLib ? matchedLib.installed : norm === 'arduino.h' || norm === 'esp_now.h',
      purposeMs:
        doc?.ms ??
        matchedLib?.descriptionMs ??
        `Menyertakan definisi API dan fungsi daripada fail pengepala ${rawHeader}.`,
      purposeEn:
        doc?.en ??
        matchedLib?.descriptionEn ??
        `Imports API declarations and helper definitions from header ${rawHeader}.`,
      line: idx + 1,
    });
  });

  // 2. Compile via real compiler AST to list user functions & control flow
  const compileRes = compileArduinoSketch(files, board, libraries);
  const functionsDeclared: CodeExplorerAnalysis['functionsDeclared'] = [];
  const counts = { ifCount: 0, loopCount: 0 };

  const payload = compileRes.program as CompiledProgramPayload | null;
  if (payload?.ast?.kind === 'Program') {
    walkAstControlFlow(payload.ast, counts);
    for (const node of payload.ast.body) {
      if (node.kind === 'FuncDecl') {
        functionsDeclared.push({
          name: node.name,
          returnType: node.returnType,
          params: node.params.map((p) => `${p.dataType} ${p.name}`).join(', '),
          line: node.line,
        });
      }
    }
  } else {
    // Regex fallback if incomplete code fails AST construction
    lines.forEach((line, idx) => {
      const fn = line.match(/^\s*(void|int|float|double|bool|String|long|unsigned\s+long|char|byte)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{?/);
      if (fn) {
        functionsDeclared.push({
          returnType: fn[1],
          name: fn[2],
          params: fn[3].trim(),
          line: idx + 1,
        });
      }
      if (/\bif\s*\(/.test(line)) counts.ifCount += 1;
      if (/\b(?:for|while)\s*\(/.test(line)) counts.loopCount += 1;
    });
  }

  const switchCount = (combined.match(/\bswitch\s*\(/g) ?? []).length;

  // 3. Scan lines for every documented symbol/API token
  const symbols: CodeExplorerTokenExplanation[] = [];
  for (const entry of BUILTIN_EXPLORER_DOCS) {
    const matchedLines: number[] = [];
    lines.forEach((rawLine, idx) => {
      const noComment = rawLine.replace(/\/\/.*$/, '');
      if (entry.matchRegex.test(noComment)) {
        matchedLines.push(idx + 1);
      }
    });
    if (matchedLines.length > 0) {
      symbols.push({
        token: entry.token,
        kind: entry.kind,
        signature: entry.signature,
        summaryMs: entry.summaryMs,
        summaryEn: entry.summaryEn,
        lineNumbers: matchedLines,
        exampleUsage: entry.exampleUsage,
      });
    }
  }

  return {
    headers,
    functionsDeclared,
    controlFlow: {
      ifCount: counts.ifCount,
      loopCount: counts.loopCount,
      switchCount,
    },
    symbols,
  };
}

export function explainSingleCodeLine(
  rawLine: string,
  lineNumber: number,
  customLineDocs?: Record<number, { ms: string; en: string }>
): { ms: string; en: string } {
  if (customLineDocs && customLineDocs[lineNumber]) {
    return customLineDocs[lineNumber];
  }

  const trimmed = rawLine.trim();
  if (!trimmed) {
    return {
      ms: 'Baris kosong untuk memisahkan bahagian kod supaya lebih mudah dibaca.',
      en: 'Blank separator line to keep code sections clean and readable.',
    };
  }
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
    return {
      ms: 'Komen penerangan manusia — diabaikan oleh compiler dan tidak menggunakan memori papan litar.',
      en: 'Human-readable comment — ignored by the compiler and uses zero board memory.',
    };
  }

  const incMatch = trimmed.match(/^#\s*include\s*[<"]([^">]+)[">]/);
  if (incMatch) {
    const hdr = incMatch[1].trim();
    const doc = HEADER_PURPOSE_DOCS[normalizeHeaderPath(hdr)];
    if (doc) {
      return {
        ms: `Mengimport library "${hdr}": ${doc.ms}`,
        en: `Includes "${hdr}": ${doc.en}`,
      };
    }
    return {
      ms: `Mengimport fail header "${hdr}" supaya fungsi dan objek library boleh digunakan.`,
      en: `Includes header "${hdr}" so its functions and classes can be used in this sketch.`,
    };
  }

  const defMatch = trimmed.match(/^#\s*define\s+(\w+)\s+(.+)/);
  if (defMatch) {
    return {
      ms: `Mentakrifkan pemalar makro "${defMatch[1]}" bernilai "${defMatch[2]}" sebelum kompilasi.`,
      en: `Defines preprocessor constant "${defMatch[1]}" as "${defMatch[2]}" at compile time.`,
    };
  }

  if (/\bvoid\s+setup\s*\(/.test(trimmed)) {
    return {
      ms: 'Memulakan fungsi setup() yang dijalankan sekali sahaja ketika board dihidupkan.',
      en: 'Declares setup(), which runs once on power-on or reset to initialize pins and modules.',
    };
  }
  if (/\bvoid\s+loop\s*\(/.test(trimmed)) {
    return {
      ms: 'Memulakan fungsi loop() yang berulang tanpa henti selepas setup() selesai.',
      en: 'Declares loop(), which repeats endlessly after setup() finishes.',
    };
  }
  if (trimmed === '{') {
    return {
      ms: 'Kurungan pembuka "{" menandakan permulaan blok arahan.',
      en: 'Opening brace "{" starts a code block.',
    };
  }
  if (trimmed === '}' || trimmed === '};') {
    return {
      ms: 'Kurungan penutup "}" menandakan akhir blok arahan atau fungsi.',
      en: 'Closing brace "}" ends the current code block or function.',
    };
  }
  if (/^\s*else\s+if\b/.test(trimmed)) {
    return {
      ms: 'Syarat alternatif "else if": diuji hanya jika syarat sebelumnya palsu.',
      en: 'Alternative "else if" branch checked only when earlier conditions evaluated false.',
    };
  }
  if (/^\s*else\b/.test(trimmed)) {
    return {
      ms: 'Cabang "else": dijalankan apabila semua syarat if di atas adalah palsu.',
      en: 'Fallback "else" branch executed when all preceding conditions were false.',
    };
  }
  if (/^\s*if\s*\(/.test(trimmed)) {
    return {
      ms: 'Syarat "if": menyemak ekspresi logik; blok di dalam { } dijalankan hanya jika benar.',
      en: '"if" statement: evaluates the condition and runs the block only when true.',
    };
  }
  if (/^\s*for\s*\(/.test(trimmed)) {
    return {
      ms: 'Gelung "for": mengulang arahan dengan pembilang yang bertambah atau berkurang setiap pusingan.',
      en: '"for" loop: repeats the block using a loop counter that updates each iteration.',
    };
  }
  if (/^\s*while\s*\(/.test(trimmed)) {
    return {
      ms: 'Gelung "while": terus mengulang selagi syarat di dalam kurungan masih benar.',
      en: '"while" loop: repeats as long as the condition inside parentheses holds true.',
    };
  }
  if (/\bpinMode\s*\(/.test(trimmed)) {
    return {
      ms: 'Menetapkan arah pin GPIO sebagai OUTPUT, INPUT, atau INPUT_PULLUP.',
      en: 'Configures the specified GPIO pin mode (OUTPUT, INPUT, or INPUT_PULLUP).',
    };
  }
  if (/\bdigitalWrite\s*\(/.test(trimmed)) {
    return {
      ms: 'Menghidupkan (HIGH) atau mematikan (LOW) voltan keluaran pada pin digital.',
      en: 'Sets a digital output pin HIGH (on) or LOW (off).',
    };
  }
  if (/\bdigitalRead\s*\(/.test(trimmed)) {
    return {
      ms: 'Membaca isyarat digital (HIGH atau LOW) daripada pin input atau butang.',
      en: 'Reads the digital logic level (HIGH or LOW) from an input pin.',
    };
  }
  if (/\banalogRead\s*\(/.test(trimmed)) {
    return {
      ms: 'Membaca voltan analog daripada pin ADC (cth. A0 atau GPIO ADC) kepada nilai angka.',
      en: 'Reads an analog voltage on an ADC pin and converts it to a numeric sample.',
    };
  }
  if (/\banalogWrite\s*\(|\bledcWrite\s*\(/.test(trimmed)) {
    return {
      ms: 'Mengawal kitaran tugas PWM (kecerahan LED atau kelajuan motor) pada pin output.',
      en: 'Outputs a PWM duty cycle to adjust LED brightness or motor power.',
    };
  }
  if (/\bSerial\s*\.\s*begin\b/.test(trimmed)) {
    return {
      ms: 'Membuka saluran komunikasi Serial UART pada kelajuan baud tertentu untuk Serial Monitor.',
      en: 'Starts UART serial communication at the specified baud rate for Serial Monitor.',
    };
  }
  if (/\bSerial\s*\.\s*(print|println)\b/.test(trimmed)) {
    return {
      ms: 'Mencetak teks atau nilai pemboleh ubah ke Serial Monitor / Serial Plotter.',
      en: 'Prints text or variable values to the Serial Monitor / Serial Plotter.',
    };
  }
  if (/\bdelay(Microseconds)?\s*\(/.test(trimmed)) {
    return {
      ms: 'Menjeda pelaksanaan kod buat sementara mengikut tempoh masa yang ditetapkan.',
      en: 'Pauses sketch execution for the specified time duration.',
    };
  }
  if (/\bmillis\s*\(/.test(trimmed)) {
    return {
      ms: 'Membaca pemasa sistem (ms) untuk kawalan masa non-blocking tanpa membekukan program.',
      en: 'Reads the non-blocking millisecond system timer for responsive timing logic.',
    };
  }
  if (/\bmap\s*\(/.test(trimmed)) {
    return {
      ms: 'Menukar julat nilai input (contoh 0–1023) kepada julat sasaran baharu (contoh 0–255).',
      en: 'Scales a number from an input range (e.g., 0–1023) to a target output range.',
    };
  }
  if (/^\s*(?:const\s+)?(?:unsigned\s+)?(?:int|long|float|double|bool|char|byte|String|uint\d+_t)\s+\w+/.test(trimmed)) {
    return {
      ms: 'Mengisytiharkan pemboleh ubah atau objek di dalam memori untuk menyimpan data/status.',
      en: 'Declares a variable or object in memory to hold state or measurement data.',
    };
  }
  if (/^\s*return\b/.test(trimmed)) {
    return {
      ms: 'Memulangkan hasil pengiraan daripada fungsi kepada pemanggilnya.',
      en: 'Returns a computed result from the current function back to its caller.',
    };
  }

  return {
    ms: `Melaksanakan arahan pada baris ${lineNumber}: "${trimmed.slice(0, 64)}"`,
    en: `Executes statement on line ${lineNumber}: "${trimmed.slice(0, 64)}"`,
  };
}

function stripCppCommentsForCheck(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ');
}

export interface ChallengeEvaluationResult {
  passed: boolean;
  compileResult: CompileResult;
  missingRequirements: Array<{ ms: string; en: string }>;
  matchedCount: number;
  totalRequirements: number;
}

export function evaluateCodingChallenge(
  challenge: LearningCodingChallenge,
  code: string,
  board: BoardDefinition,
  libraries: ArduinoLibrary[]
): ChallengeEvaluationResult {
  const compileResult = compileArduinoSketch(
    [{ name: 'challenge.ino', content: code }],
    board,
    libraries
  );

  const sanitized = stripCppCommentsForCheck(code);
  const missingRequirements: Array<{ ms: string; en: string }> = [];

  for (const req of challenge.requiredPatterns) {
    try {
      const rx = new RegExp(req.regexSource, 'm');
      if (!rx.test(sanitized)) {
        missingRequirements.push({
          ms: req.descriptionMs,
          en: req.descriptionEn,
        });
      }
    } catch {
      // ignore invalid pattern definition
    }
  }

  const totalRequirements = challenge.requiredPatterns.length;
  const matchedCount = totalRequirements - missingRequirements.length;
  const compileOk = !challenge.mustCompileClean || (compileResult.success && compileResult.errors.length === 0);

  return {
    passed: compileOk && missingRequirements.length === 0,
    compileResult,
    missingRequirements,
    matchedCount,
    totalRequirements,
  };
}
