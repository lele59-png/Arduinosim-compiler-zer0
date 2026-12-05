package com.zer0.arduinosim.data

import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.BuiltInExample
import com.zer0.arduinosim.model.CircuitState
import com.zer0.arduinosim.model.ComponentParams
import com.zer0.arduinosim.model.ComponentRuntimeState
import com.zer0.arduinosim.model.PlacedComponent
import com.zer0.arduinosim.model.SketchFileTab
import com.zer0.arduinosim.model.WireConnection

object BuiltinExamples {
    private val ARDUINO_AVR_COMMON = listOf(
        "uno", "uno_r4_minima", "uno_r4_wifi", "nano", "nano_every",
        "mega2560", "leonardo", "micro", "pro_mini"
    )
    private val ESP32_WROOM_FAMILY = listOf("esp32", "esp32_wroom_32", "esp32_wrover")

    fun isExampleForBoard(example: BuiltInExample, board: BoardDefinition): Boolean {
        if (example.boardId == board.id) return true
        return example.boardIds.contains(board.id)
    }

    fun isExampleForFamily(example: BuiltInExample, family: String): Boolean {
        if (example.family.isNotEmpty()) return example.family == family
        if (family == "esp32") return example.boardId.startsWith("esp32")
        if (family == "arduino") return !example.boardId.startsWith("esp32")
        return false
    }

    val ALL: List<BuiltInExample> = listOf(
        BuiltInExample(
            id = "blink",
            titleMs = "Blink (LED Berkelip)",
            titleEn = "Blink (LED Flash)",
            descriptionMs = "Mengkelipkan LED terbina dan LED merah pada pin 13 setiap 500ms.",
            descriptionEn = "Blinks the built-in LED and external red LED on pin 13 every 500ms.",
            boardId = "uno",
            boardIds = ARDUINO_AVR_COMMON + "due",
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "Blink.ino",
                    content = """// Contoh Asas Arduino: LED Berkelip pada Pin 13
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        instanceId = "comp_led_1",
                        defId = "led_red",
                        x = 442f,
                        y = 382f,
                        params = ComponentParams(color = "#ef4444", forwardVoltage = 2.0),
                        runtimeState = ComponentRuntimeState(brightness = 0.0)
                    ),
                    PlacedComponent(
                        instanceId = "comp_res_1",
                        defId = "resistor",
                        x = 400f,
                        y = 434f,
                        params = ComponentParams(resistanceOhm = 220.0)
                    )
                ),
                wires = listOf(
                    WireConnection("w1", "board:13", "bb:B_8", "#ef4444"),
                    WireConnection("w2", "bb:B_12", "bb:TN_12", "#1e293b"),
                    WireConnection("w3", "bb:TN_2", "board:GND", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "button_pullup",
            titleMs = "Butang INPUT_PULLUP + LED",
            titleEn = "Button INPUT_PULLUP + LED",
            descriptionMs = "Butang tekan pada pin 2 (INPUT_PULLUP) menukar keadaan LED hijau pada pin 13.",
            descriptionEn = "Pushbutton on pin 2 (INPUT_PULLUP) controls green LED on pin 13.",
            boardId = "uno",
            boardIds = ARDUINO_AVR_COMMON + "due",
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "ButtonPullup.ino",
                    content = """// Uji Butang dengan INPUT_PULLUP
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_btn_1", "pushbutton", 366f, 436f),
                    PlacedComponent(
                        "comp_led_g", "led_green", 522f, 382f,
                        params = ComponentParams(color = "#22c55e", forwardVoltage = 2.1)
                    )
                ),
                wires = listOf(
                    WireConnection("wb1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wb2", "bb:TN_3", "bb:BN_3", "#1e293b"),
                    WireConnection("wb3", "board:2", "bb:B_6", "#3b82f6"),
                    WireConnection("wb4", "bb:I_6", "bb:BN_6", "#1e293b"),
                    WireConnection("wb5", "board:13", "bb:B_16", "#22c55e"),
                    WireConnection("wb6", "bb:B_17", "bb:TN_17", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "fade",
            titleMs = "Fade (PWM LED)",
            titleEn = "Fade (PWM LED)",
            descriptionMs = "Menggunakan analogWrite() pada pin PWM 9 untuk memalapkan LED biru secara lancar.",
            descriptionEn = "Uses analogWrite() on PWM pin 9 to smoothly fade a blue LED.",
            boardId = "uno",
            boardIds = ARDUINO_AVR_COMMON + listOf("due", "giga_r1_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "Fade.ino",
                    content = """int ledPin = 9;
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        "comp_led_b", "led_blue", 458f, 382f,
                        params = ComponentParams(color = "#3b82f6", forwardVoltage = 3.0)
                    )
                ),
                wires = listOf(
                    WireConnection("wf1", "board:9", "bb:B_12", "#3b82f6"),
                    WireConnection("wf2", "bb:B_13", "bb:TN_13", "#1e293b"),
                    WireConnection("wf3", "bb:TN_2", "board:GND", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "read_analog",
            titleMs = "ReadAnalog (Potensiometer)",
            titleEn = "ReadAnalog (Potentiometer)",
            descriptionMs = "Membaca nilai analog A0 daripada potensiometer dan memaparkan ke Serial Plotter.",
            descriptionEn = "Reads A0 analog value from potentiometer and streams to Serial Plotter.",
            boardId = "uno",
            boardIds = ARDUINO_AVR_COMMON + listOf("due", "giga_r1_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "ReadAnalog.ino",
                    content = """const int POT_PIN = A0;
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        "comp_pot_1", "potentiometer", 362f, 386f,
                        params = ComponentParams(maxOhm = 10000.0, knobPct = 50.0),
                        runtimeState = ComponentRuntimeState(knobPct = 50.0)
                    ),
                    PlacedComponent(
                        "comp_led_1", "led_green", 522f, 382f,
                        params = ComponentParams(color = "#22c55e", forwardVoltage = 2.1)
                    )
                ),
                wires = listOf(
                    WireConnection("wa1", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wa2", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wa3", "bb:TP_6", "bb:B_6", "#ef4444"),
                    WireConnection("wa4", "bb:B_7", "board:A0", "#eab308"),
                    WireConnection("wa5", "bb:B_8", "bb:TN_8", "#1e293b"),
                    WireConnection("wa6", "board:9", "bb:B_16", "#22c55e"),
                    WireConnection("wa7", "bb:B_17", "bb:TN_17", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "servo_sweep",
            titleMs = "Servo Sweep (SG90)",
            titleEn = "Servo Sweep (SG90)",
            descriptionMs = "Menggerakkan motor servo SG90 pada pin 9 dari 0° ke 180°.",
            descriptionEn = "Sweeps an SG90 servo motor on pin 9 from 0° to 180°.",
            boardId = "uno",
            boardIds = ARDUINO_AVR_COMMON + listOf("due", "giga_r1_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "ServoSweep.ino",
                    content = """#include <Servo.h>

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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_servo_1", "servo_sg90", 414f, 386f)
                ),
                wires = listOf(
                    WireConnection("ws1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("ws2", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("ws3", "bb:B_10", "bb:TN_10", "#1e293b"),
                    WireConnection("ws4", "bb:B_11", "bb:TP_11", "#ef4444"),
                    WireConnection("ws5", "board:9", "bb:B_12", "#f97316")
                )
            )
        ),
        BuiltInExample(
            id = "lcd_hello",
            titleMs = "LCD Hello (I2C 16x2)",
            titleEn = "LCD Hello (I2C 16x2)",
            descriptionMs = "Memaparkan teks dan masa berjalan pada skrin LCD 16x2 I2C (SDA=A4, SCL=A5).",
            descriptionEn = "Displays text and elapsed uptime on a 16x2 I2C LCD display (SDA=A4, SCL=A5).",
            boardId = "uno",
            boardIds = listOf("uno", "uno_r4_minima", "uno_r4_wifi", "nano", "nano_every", "pro_mini"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "LCDHello.ino",
                    content = """#include <Wire.h>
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        "comp_lcd_1", "lcd_i2c", 352f, 376f,
                        params = ComponentParams(address = "0x27")
                    )
                ),
                wires = listOf(
                    WireConnection("wl1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wl2", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wl3", "bb:B_6", "bb:TN_6", "#1e293b"),
                    WireConnection("wl4", "bb:B_8", "bb:TP_8", "#ef4444"),
                    WireConnection("wl5", "board:A4", "bb:B_10", "#22c55e"),
                    WireConnection("wl6", "board:A5", "bb:B_12", "#eab308")
                )
            )
        ),
        BuiltInExample(
            id = "dht11_reader",
            titleMs = "DHT11 Reader (Suhu & Kelembapan)",
            titleEn = "DHT11 Reader (Temp & Humidity)",
            descriptionMs = "Membaca suhu dan kelembapan daripada sensor DHT11 pada pin 2.",
            descriptionEn = "Reads temperature and humidity from DHT11 sensor on pin 2.",
            boardId = "uno",
            boardIds = ARDUINO_AVR_COMMON + listOf("due", "giga_r1_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "DHT11Reader.ino",
                    content = """#include <DHT.h>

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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        "comp_dht_1", "dht11", 422f, 386f,
                        params = ComponentParams(temperatureC = 28.0, humidityPct = 65.0),
                        runtimeState = ComponentRuntimeState(temperatureC = 28.0, humidityPct = 65.0)
                    )
                ),
                wires = listOf(
                    WireConnection("wd1", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wd2", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wd3", "bb:B_10", "bb:TP_10", "#ef4444"),
                    WireConnection("wd4", "board:2", "bb:B_11", "#0ea5e9"),
                    WireConnection("wd5", "bb:B_12", "bb:TN_12", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "ultrasonic_distance",
            titleMs = "Ultrasonic Distance (HC-SR04)",
            titleEn = "Ultrasonic Distance (HC-SR04)",
            descriptionMs = "Mengukur jarak objek menggunakan HC-SR04 dan menyalakan LED amaran jika < 25 cm.",
            descriptionEn = "Measures obstacle distance via HC-SR04 and lights warning LED if < 25 cm.",
            boardId = "uno",
            boardIds = ARDUINO_AVR_COMMON + listOf("due", "giga_r1_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "UltrasonicDistance.ino",
                    content = """const int TRIG_PIN = 9;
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        "comp_us_1", "hcsr04", 381f, 388f,
                        params = ComponentParams(distanceCm = 42.0),
                        runtimeState = ComponentRuntimeState(distanceCm = 42.0)
                    ),
                    PlacedComponent(
                        "comp_led_u", "led_red", 554f, 382f,
                        params = ComponentParams(color = "#ef4444", forwardVoltage = 2.0)
                    )
                ),
                wires = listOf(
                    WireConnection("wu1", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wu2", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wu3", "bb:B_8", "bb:TP_8", "#ef4444"),
                    WireConnection("wu4", "board:9", "bb:B_9", "#22c55e"),
                    WireConnection("wu5", "board:10", "bb:B_10", "#eab308"),
                    WireConnection("wu6", "bb:B_11", "bb:TN_11", "#1e293b"),
                    WireConnection("wu7", "board:13", "bb:B_18", "#ef4444"),
                    WireConnection("wu8", "bb:B_19", "bb:TN_19", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "rfid_basic",
            titleMs = "RFID Basic (RC522 SPI)",
            titleEn = "RFID Basic (RC522 SPI)",
            descriptionMs = "Mengimbas kad RFID pada modul RC522 (SPI) dan memaparkan UID pada Serial Monitor.",
            descriptionEn = "Scans an RFID card on RC522 (SPI) and prints the card UID to Serial Monitor.",
            boardId = "uno",
            boardIds = listOf("uno", "uno_r4_minima", "uno_r4_wifi", "nano", "nano_every", "pro_mini"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "RFIDBasic.ino",
                    content = """#include <SPI.h>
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        "comp_rfid_1", "rfid_rc522", 366f, 370f,
                        params = ComponentParams(uid = "A3 B4 19 0F")
                    ),
                    PlacedComponent(
                        "comp_led_r", "led_green", 554f, 382f,
                        params = ComponentParams(color = "#22c55e", forwardVoltage = 2.1)
                    )
                ),
                wires = listOf(
                    WireConnection("wr1", "board:10", "bb:B_6", "#eab308"),
                    WireConnection("wr2", "board:13", "bb:B_7", "#3b82f6"),
                    WireConnection("wr3", "board:11", "bb:B_8", "#a855f7"),
                    WireConnection("wr4", "board:12", "bb:B_9", "#f97316"),
                    WireConnection("wr5", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wr6", "bb:B_10", "bb:TN_10", "#1e293b"),
                    WireConnection("wr7", "board:9", "bb:B_11", "#ec4899"),
                    WireConnection("wr8", "board:3.3V", "bb:B_12", "#ef4444"),
                    WireConnection("wr9", "board:7", "bb:B_18", "#22c55e"),
                    WireConnection("wr10", "bb:B_19", "bb:TN_19", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "arduino_r4_dac_wave",
            titleMs = "Uno R4 DAC Gelombang Sinus + LED",
            titleEn = "Uno R4 DAC Sine Wave + LED",
            descriptionMs = "Khusus Arduino Uno R4 Minima / WiFi: menjana isyarat analog DAC sebenar pada pin A0 sambil memaparkan graf di Serial Plotter.",
            descriptionEn = "Tailored for Arduino Uno R4 Minima / WiFi: outputs true analog DAC signal on pin A0 and streams waveform to Serial Plotter.",
            boardId = "uno_r4_minima",
            boardIds = listOf("uno_r4_minima", "uno_r4_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "UnoR4_DAC_Wave.ino",
                    content = """// Arduino Uno R4 Minima / R4 WiFi — Penjana Gelombang DAC (A0)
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_led_r4", "led_blue", 458f, 382f, params = ComponentParams(color = "#3b82f6", forwardVoltage = 3.0)),
                    PlacedComponent("comp_led_dac", "led_green", 522f, 382f, params = ComponentParams(color = "#22c55e", forwardVoltage = 2.1))
                ),
                wires = listOf(
                    WireConnection("wr4_1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wr4_2", "board:9", "bb:B_12", "#3b82f6"),
                    WireConnection("wr4_3", "bb:B_13", "bb:TN_13", "#1e293b"),
                    WireConnection("wr4_4", "board:A0", "bb:B_16", "#22c55e"),
                    WireConnection("wr4_5", "bb:B_17", "bb:TN_17", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "arduino_nano_oled_dht",
            titleMs = "Nano / Uno Stesen Cuaca OLED + DHT11",
            titleEn = "Nano / Uno OLED + DHT11 Weather Station",
            descriptionMs = "Sesuai untuk Arduino Nano, Nano Every, Pro Mini & Uno: membaca DHT11 (Pin 2) dan memaparkan suhu pada OLED SSD1306 (I2C A4/A5).",
            descriptionEn = "For Arduino Nano, Nano Every, Pro Mini & Uno: reads DHT11 (Pin 2) and renders telemetry on OLED SSD1306 (I2C A4/A5).",
            boardId = "nano",
            boardIds = listOf("nano", "nano_every", "pro_mini", "uno", "uno_r4_minima", "uno_r4_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "Nano_OLED_DHT11.ino",
                    content = """// Arduino Nano / Pro Mini / Uno — OLED SSD1306 + DHT11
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_oled_n", "oled_ssd1306", 357f, 368f, params = ComponentParams(address = "0x3C")),
                    PlacedComponent(
                        "comp_dht_n", "dht11", 502f, 370f,
                        params = ComponentParams(temperatureC = 29.0, humidityPct = 68.0),
                        runtimeState = ComponentRuntimeState(temperatureC = 29.0, humidityPct = 68.0)
                    )
                ),
                wires = listOf(
                    WireConnection("wno_1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wno_2", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wno_3", "bb:B_7", "bb:TN_7", "#1e293b"),
                    WireConnection("wno_4", "bb:B_8", "bb:TP_8", "#ef4444"),
                    WireConnection("wno_5", "board:A5", "bb:B_9", "#eab308"),
                    WireConnection("wno_6", "board:A4", "bb:B_10", "#22c55e"),
                    WireConnection("wno_7", "bb:B_15", "bb:TP_15", "#ef4444"),
                    WireConnection("wno_8", "board:2", "bb:B_16", "#0ea5e9"),
                    WireConnection("wno_9", "bb:B_17", "bb:TN_17", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "arduino_mega_alarm_relay",
            titleMs = "Mega / Leonardo Kawalan Relay & Buzzer",
            titleEn = "Mega / Leonardo Relay & Buzzer Control",
            descriptionMs = "Sesuai untuk Arduino Mega 2560, Leonardo & Micro: suis butang mengaktifkan Modul Relay 5V, Buzzer Pasif (tone), dan lampu isyarat LED.",
            descriptionEn = "Built for Arduino Mega 2560, Leonardo & Micro: tactile switch triggers 5V Relay, Passive Buzzer tone(), and red/green status LEDs.",
            boardId = "mega2560",
            boardIds = listOf("mega2560", "leonardo", "micro", "uno"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "Mega_Relay_Alarm.ino",
                    content = """// Arduino Mega 2560 / Leonardo — Pengawal Relay & Penggera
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_btn_m", "pushbutton", 366f, 436f),
                    PlacedComponent("comp_led_mg", "led_green", 410f, 382f, params = ComponentParams(color = "#22c55e", forwardVoltage = 2.1)),
                    PlacedComponent("comp_buz_m", "buzzer_passive", 462f, 382f, params = ComponentParams(active = false, defaultFreqHz = 1320.0)),
                    PlacedComponent("comp_rel_m", "relay", 513f, 374f, params = ComponentParams(activeHigh = true)),
                    PlacedComponent("comp_led_mr", "led_red", 602f, 382f, params = ComponentParams(color = "#ef4444", forwardVoltage = 2.0))
                ),
                wires = listOf(
                    WireConnection("wm1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wm2", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wm3", "bb:TN_3", "bb:BN_3", "#1e293b"),
                    WireConnection("wm4", "board:4", "bb:B_6", "#3b82f6"),
                    WireConnection("wm5", "bb:I_6", "bb:BN_6", "#1e293b"),
                    WireConnection("wm6", "board:5", "bb:B_9", "#22c55e"),
                    WireConnection("wm7", "bb:B_10", "bb:TN_10", "#1e293b"),
                    WireConnection("wm8", "board:8", "bb:B_12", "#f97316"),
                    WireConnection("wm9", "bb:B_14", "bb:TN_14", "#1e293b"),
                    WireConnection("wm10", "bb:B_16", "bb:TP_16", "#ef4444"),
                    WireConnection("wm11", "bb:B_17", "bb:TN_17", "#1e293b"),
                    WireConnection("wm12", "board:7", "bb:B_18", "#a855f7"),
                    WireConnection("wm13", "board:6", "bb:B_21", "#ef4444"),
                    WireConnection("wm14", "bb:B_22", "bb:TN_22", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "arduino_due_giga_dac",
            titleMs = "Due / GIGA R1 DAC0 + LED RGB",
            titleEn = "Due / GIGA R1 True DAC0 + RGB LED",
            descriptionMs = "Khusus Arduino Due & GIGA R1 WiFi (3.3V ARM): memacu saluran DAC0 sebenar dan kitaran warna pada LED RGB PWM (Pin 9, 10, 11).",
            descriptionEn = "For Arduino Due & GIGA R1 WiFi (3.3V ARM): drives true DAC0 output and smooth RGB color cycling on PWM pins 9, 10, 11.",
            boardId = "due",
            boardIds = listOf("due", "giga_r1_wifi"),
            family = "arduino",
            files = listOf(
                SketchFileTab(
                    name = "DueGiga_DAC_RGB.ino",
                    content = """// Arduino Due / GIGA R1 WiFi — DAC0 + LED RGB PWM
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_rgb_due", "led_rgb", 400f, 380f, params = ComponentParams(commonCathode = true)),
                    PlacedComponent("comp_led_dac0", "led_green", 522f, 382f, params = ComponentParams(color = "#22c55e", forwardVoltage = 2.0))
                ),
                wires = listOf(
                    WireConnection("wdg1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wdg2", "board:9", "bb:B_8", "#ef4444"),
                    WireConnection("wdg3", "bb:B_9", "bb:TN_9", "#1e293b"),
                    WireConnection("wdg4", "board:10", "bb:B_10", "#22c55e"),
                    WireConnection("wdg5", "board:11", "bb:B_11", "#3b82f6"),
                    WireConnection("wdg6", "board:DAC0", "bb:B_16", "#eab308"),
                    WireConnection("wdg7", "bb:B_17", "bb:TN_17", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_devkit_pwm_blink",
            titleMs = "ESP32 DevKit / WROOM — Blink GPIO 2 & PWM LED",
            titleEn = "ESP32 DevKit / WROOM — GPIO 2 Blink & PWM LED",
            descriptionMs = "Untuk ESP32 DevKit V1, WROOM-32 & WROVER: mengkelipkan LED terbina pada GPIO 2 dan memalapkan LED biru pada GPIO 4.",
            descriptionEn = "For ESP32 DevKit V1, WROOM-32 & WROVER: blinks built-in GPIO 2 LED and smoothly fades blue LED on GPIO 4.",
            boardId = "esp32",
            boardIds = ESP32_WROOM_FAMILY,
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32_BlinkPWM.ino",
                    content = """// ESP32 DevKit V1 / WROOM-32 / WROVER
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_esp_r", "led_red", 410f, 382f, params = ComponentParams(color = "#ef4444", forwardVoltage = 2.0)),
                    PlacedComponent("comp_esp_b", "led_blue", 506f, 382f, params = ComponentParams(color = "#3b82f6", forwardVoltage = 3.0))
                ),
                wires = listOf(
                    WireConnection("we1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("we2", "board:2", "bb:B_9", "#ef4444"),
                    WireConnection("we3", "bb:B_10", "bb:TN_10", "#1e293b"),
                    WireConnection("we4", "board:4", "bb:B_15", "#3b82f6"),
                    WireConnection("we5", "bb:B_16", "bb:TN_16", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_oled_dht11",
            titleMs = "ESP32 Telemetri OLED I2C (21/22) + DHT11",
            titleEn = "ESP32 I2C OLED (21/22) + DHT11 Telemetry",
            descriptionMs = "Menggunakan pin I2C asal ESP32 (SDA=GPIO 21, SCL=GPIO 22) untuk OLED SSD1306 dan sensor DHT11 pada GPIO 4.",
            descriptionEn = "Uses native ESP32 I2C pins (SDA=GPIO 21, SCL=GPIO 22) with OLED SSD1306 and DHT11 sensor on GPIO 4.",
            boardId = "esp32",
            boardIds = ESP32_WROOM_FAMILY,
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32_OLED_DHT11.ino",
                    content = """// ESP32 DevKit V1 / WROOM / WROVER — I2C OLED (21/22) + DHT11 (GPIO 4)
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_esp_oled", "oled_ssd1306", 357f, 368f, params = ComponentParams(address = "0x3C")),
                    PlacedComponent(
                        "comp_esp_dht", "dht11", 502f, 370f,
                        params = ComponentParams(temperatureC = 30.0, humidityPct = 62.0),
                        runtimeState = ComponentRuntimeState(temperatureC = 30.0, humidityPct = 62.0)
                    )
                ),
                wires = listOf(
                    WireConnection("weo1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("weo2", "board:3.3V", "bb:TP_2", "#ef4444"),
                    WireConnection("weo3", "bb:B_7", "bb:TN_7", "#1e293b"),
                    WireConnection("weo4", "bb:B_8", "bb:TP_8", "#ef4444"),
                    WireConnection("weo5", "board:22", "bb:B_9", "#eab308"),
                    WireConnection("weo6", "board:21", "bb:B_10", "#22c55e"),
                    WireConnection("weo7", "bb:B_15", "bb:TP_15", "#ef4444"),
                    WireConnection("weo8", "board:4", "bb:B_16", "#0ea5e9"),
                    WireConnection("weo9", "bb:B_17", "bb:TN_17", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_dac_pot_dimmer",
            titleMs = "ESP32 DAC (GPIO 25) + Potensiometer + RGB LED",
            titleEn = "ESP32 DAC (GPIO 25) + Potentiometer + RGB",
            descriptionMs = "Membaca Potensiometer (A0), mengeluarkan voltan analog DAC pada GPIO 25, dan menukar warna LED RGB pada GPIO 12, 13, 14.",
            descriptionEn = "Reads Potentiometer (A0), drives analog DAC voltage on GPIO 25, and modulates an RGB LED on GPIO 12, 13, 14.",
            boardId = "esp32",
            boardIds = ESP32_WROOM_FAMILY,
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32_DAC_RGB.ino",
                    content = """// ESP32 DevKit V1 / WROOM — DAC GPIO 25 + Potensiometer A0 + RGB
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_esp_rgb", "led_rgb", 400f, 380f, params = ComponentParams(commonCathode = true)),
                    PlacedComponent(
                        "comp_esp_pot", "potentiometer", 522f, 386f,
                        params = ComponentParams(maxOhm = 10000.0, knobPct = 60.0),
                        runtimeState = ComponentRuntimeState(knobPct = 60.0)
                    ),
                    PlacedComponent("comp_esp_dacled", "led_green", 602f, 382f, params = ComponentParams(color = "#22c55e", forwardVoltage = 2.0))
                ),
                wires = listOf(
                    WireConnection("wed1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wed2", "board:3.3V", "bb:TP_2", "#ef4444"),
                    WireConnection("wed3", "board:12", "bb:B_8", "#ef4444"),
                    WireConnection("wed4", "bb:B_9", "bb:TN_9", "#1e293b"),
                    WireConnection("wed5", "board:13", "bb:B_10", "#22c55e"),
                    WireConnection("wed6", "board:14", "bb:B_11", "#3b82f6"),
                    WireConnection("wed7", "bb:B_16", "bb:TP_16", "#ef4444"),
                    WireConnection("wed8", "bb:B_17", "board:A0", "#eab308"),
                    WireConnection("wed9", "bb:B_18", "bb:TN_18", "#1e293b"),
                    WireConnection("wed10", "board:25", "bb:B_21", "#22c55e"),
                    WireConnection("wed11", "bb:B_22", "bb:TN_22", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_s2_dac_oled",
            titleMs = "ESP32-S2 — OLED I2C (8/9) + DAC (GPIO 17) + Potentiometer",
            titleEn = "ESP32-S2 — I2C OLED (8/9) + DAC (17) + Pot",
            descriptionMs = "Khusus ESP32-S2 Saola/DevKit: guna pin I2C khas SDA=8, SCL=9, DAC GPIO 17, dan kawalan LED GPIO 4 daripada potensiometer A0.",
            descriptionEn = "Tailored for ESP32-S2: uses S2 I2C pins SDA=8, SCL=9, DAC GPIO 17, and A0 potentiometer LED dimming on GPIO 4.",
            boardId = "esp32_s2",
            boardIds = listOf("esp32_s2"),
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32S2_DAC_OLED.ino",
                    content = """// ESP32-S2 Saola / DevKit (SDA=8, SCL=9, DAC=17)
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_s2_oled", "oled_ssd1306", 357f, 368f, params = ComponentParams(address = "0x3C")),
                    PlacedComponent(
                        "comp_s2_pot", "potentiometer", 522f, 386f,
                        params = ComponentParams(maxOhm = 10000.0, knobPct = 55.0),
                        runtimeState = ComponentRuntimeState(knobPct = 55.0)
                    ),
                    PlacedComponent("comp_s2_led", "led_blue", 602f, 382f, params = ComponentParams(color = "#3b82f6", forwardVoltage = 2.9))
                ),
                wires = listOf(
                    WireConnection("ws2_1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("ws2_2", "board:3.3V", "bb:TP_2", "#ef4444"),
                    WireConnection("ws2_3", "bb:B_7", "bb:TN_7", "#1e293b"),
                    WireConnection("ws2_4", "bb:B_8", "bb:TP_8", "#ef4444"),
                    WireConnection("ws2_5", "board:9", "bb:B_9", "#eab308"),
                    WireConnection("ws2_6", "board:8", "bb:B_10", "#22c55e"),
                    WireConnection("ws2_7", "bb:B_16", "bb:TP_16", "#ef4444"),
                    WireConnection("ws2_8", "bb:B_17", "board:A0", "#eab308"),
                    WireConnection("ws2_9", "bb:B_18", "bb:TN_18", "#1e293b"),
                    WireConnection("ws2_10", "board:4", "bb:B_21", "#3b82f6"),
                    WireConnection("ws2_11", "bb:B_22", "bb:TN_22", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_s3_rgb_servo",
            titleMs = "ESP32-S3 DevKitC — Pintu Servo + LED RGB + Butang",
            titleEn = "ESP32-S3 DevKitC — Servo Gate + RGB LED + Button",
            descriptionMs = "Direka untuk ESP32-S3 DevKitC-1 & ESP32-S2: tekan butang (GPIO 4) untuk membuka palang Servo SG90 (GPIO 5) dan menukar status LED RGB (GPIO 6, 7, 10).",
            descriptionEn = "Designed for ESP32-S3 DevKitC-1 & ESP32-S2: button press (GPIO 4) opens Servo SG90 gate (GPIO 5) and switches RGB LED state (GPIO 6, 7, 10).",
            boardId = "esp32_s3_devkit",
            boardIds = listOf("esp32_s3_devkit", "esp32_s2"),
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32S3_GateServo.ino",
                    content = """// ESP32-S3 DevKitC-1 — Palang Automatik Servo & Status RGB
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_s3_btn", "pushbutton", 350f, 436f),
                    PlacedComponent("comp_s3_rgb", "led_rgb", 432f, 380f, params = ComponentParams(commonCathode = true)),
                    PlacedComponent("comp_s3_servo", "servo_sg90", 494f, 386f, runtimeState = ComponentRuntimeState(angleDeg = 20.0))
                ),
                wires = listOf(
                    WireConnection("ws3_1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("ws3_2", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("ws3_3", "bb:TN_3", "bb:BN_3", "#1e293b"),
                    WireConnection("ws3_4", "board:4", "bb:B_5", "#3b82f6"),
                    WireConnection("ws3_5", "bb:I_5", "bb:BN_5", "#1e293b"),
                    WireConnection("ws3_6", "board:6", "bb:B_10", "#ef4444"),
                    WireConnection("ws3_7", "bb:B_11", "bb:TN_11", "#1e293b"),
                    WireConnection("ws3_8", "board:7", "bb:B_12", "#22c55e"),
                    WireConnection("ws3_9", "board:10", "bb:B_13", "#3b82f6"),
                    WireConnection("ws3_10", "bb:B_15", "bb:TN_15", "#1e293b"),
                    WireConnection("ws3_11", "bb:B_16", "bb:TP_16", "#ef4444"),
                    WireConnection("ws3_12", "board:5", "bb:B_17", "#f97316")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_c3_ultrasonic_alert",
            titleMs = "ESP32-C3 / C6 / H2 — Radar Ultrasonik + Buzzer",
            titleEn = "ESP32-C3 / C6 / H2 — Ultrasonic Radar + Buzzer",
            descriptionMs = "Sesuai untuk siri RISC-V ESP32-C3 SuperMini, ESP32-C6 & ESP32-H2: HC-SR04 (GPIO 2/3), Buzzer Pasif (GPIO 4) dan LED terbina GPIO 8.",
            descriptionEn = "Made for RISC-V ESP32-C3 SuperMini, C6 & H2: HC-SR04 (GPIO 2/3), Passive Buzzer (GPIO 4), and built-in LED on GPIO 8.",
            boardId = "esp32_c3_supermini",
            boardIds = listOf("esp32_c3_supermini", "esp32_c6", "esp32_h2"),
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32_RISCV_Radar.ino",
                    content = """// ESP32-C3 / ESP32-C6 / ESP32-H2 — Radar Jarak HC-SR04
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent(
                        "comp_c3_us", "hcsr04", 381f, 388f,
                        params = ComponentParams(distanceCm = 22.0),
                        runtimeState = ComponentRuntimeState(distanceCm = 22.0)
                    ),
                    PlacedComponent("comp_c3_buz", "buzzer_passive", 494f, 382f, params = ComponentParams(active = false, defaultFreqHz = 1600.0)),
                    PlacedComponent("comp_c3_led", "led_red", 570f, 382f, params = ComponentParams(color = "#ef4444", forwardVoltage = 2.0))
                ),
                wires = listOf(
                    WireConnection("wc3_1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wc3_2", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wc3_3", "bb:B_8", "bb:TP_8", "#ef4444"),
                    WireConnection("wc3_4", "board:2", "bb:B_9", "#22c55e"),
                    WireConnection("wc3_5", "board:3", "bb:B_10", "#eab308"),
                    WireConnection("wc3_6", "bb:B_11", "bb:TN_11", "#1e293b"),
                    WireConnection("wc3_7", "board:4", "bb:B_14", "#f97316"),
                    WireConnection("wc3_8", "bb:B_16", "bb:TN_16", "#1e293b"),
                    WireConnection("wc3_9", "board:8", "bb:B_19", "#ef4444"),
                    WireConnection("wc3_10", "bb:B_20", "bb:TN_20", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_c6_oled_pot",
            titleMs = "ESP32-C6 DevKitC — OLED I2C (6/7) + Potentiometer",
            titleEn = "ESP32-C6 DevKitC — I2C OLED (6/7) + Potentiometer",
            descriptionMs = "Khusus ESP32-C6 DevKitC-1: memaparkan bacaan analog A0 pada OLED SSD1306 melalui pin I2C khas C6 (SDA=6, SCL=7).",
            descriptionEn = "Tailored for ESP32-C6 DevKitC-1: displays A0 analog reading on OLED SSD1306 via C6 native I2C (SDA=6, SCL=7).",
            boardId = "esp32_c6",
            boardIds = listOf("esp32_c6"),
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32C6_OLED_Pot.ino",
                    content = """// ESP32-C6 DevKitC-1 (I2C SDA=6, SCL=7, LED=8)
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_c6_oled", "oled_ssd1306", 357f, 368f, params = ComponentParams(address = "0x3C")),
                    PlacedComponent(
                        "comp_c6_pot", "potentiometer", 522f, 386f,
                        params = ComponentParams(maxOhm = 10000.0, knobPct = 70.0),
                        runtimeState = ComponentRuntimeState(knobPct = 70.0)
                    ),
                    PlacedComponent("comp_c6_led", "led_green", 602f, 382f, params = ComponentParams(color = "#22c55e", forwardVoltage = 2.0))
                ),
                wires = listOf(
                    WireConnection("wc6_1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wc6_2", "board:3.3V", "bb:TP_2", "#ef4444"),
                    WireConnection("wc6_3", "bb:B_7", "bb:TN_7", "#1e293b"),
                    WireConnection("wc6_4", "bb:B_8", "bb:TP_8", "#ef4444"),
                    WireConnection("wc6_5", "board:7", "bb:B_9", "#eab308"),
                    WireConnection("wc6_6", "board:6", "bb:B_10", "#22c55e"),
                    WireConnection("wc6_7", "bb:B_16", "bb:TP_16", "#ef4444"),
                    WireConnection("wc6_8", "bb:B_17", "board:A0", "#eab308"),
                    WireConnection("wc6_9", "bb:B_18", "bb:TN_18", "#1e293b"),
                    WireConnection("wc6_10", "board:8", "bb:B_21", "#22c55e"),
                    WireConnection("wc6_11", "bb:B_22", "bb:TN_22", "#1e293b")
                )
            )
        ),
        BuiltInExample(
            id = "esp32_cam_pir_flash",
            titleMs = "ESP32-CAM — Sensor PIR + Lampu Flash (GPIO 4)",
            titleEn = "ESP32-CAM — PIR Motion + Flash LED (GPIO 4)",
            descriptionMs = "Khusus untuk AI-Thinker ESP32-CAM: apabila sensor gerakan PIR (GPIO 12) mengesan gerakan, lampu Flash LED (GPIO 4) dan modul Relay (GPIO 13) diaktifkan.",
            descriptionEn = "Built specifically for AI-Thinker ESP32-CAM: PIR motion on GPIO 12 triggers onboard Flash LED (GPIO 4) and Relay module (GPIO 13).",
            boardId = "esp32_cam",
            boardIds = listOf("esp32_cam"),
            family = "esp32",
            files = listOf(
                SketchFileTab(
                    name = "ESP32CAM_PIR_Flash.ino",
                    content = """// AI-Thinker ESP32-CAM — Pengesan Gerakan PIR + Lampu Flash GPIO 4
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
"""
                )
            ),
            circuit = CircuitState(
                components = listOf(
                    PlacedComponent("comp_cam_pir", "pir", 372f, 386f),
                    PlacedComponent("comp_cam_flash", "led_blue", 458f, 382f, params = ComponentParams(color = "#f8fafc", forwardVoltage = 2.8)),
                    PlacedComponent("comp_cam_relay", "relay", 513f, 374f, params = ComponentParams(activeHigh = true))
                ),
                wires = listOf(
                    WireConnection("wcam1", "board:GND", "bb:TN_2", "#1e293b"),
                    WireConnection("wcam2", "board:5V", "bb:TP_2", "#ef4444"),
                    WireConnection("wcam3", "bb:B_7", "bb:TP_7", "#ef4444"),
                    WireConnection("wcam4", "board:12", "bb:B_8", "#eab308"),
                    WireConnection("wcam5", "bb:B_9", "bb:TN_9", "#1e293b"),
                    WireConnection("wcam6", "board:4", "bb:B_12", "#38bdf8"),
                    WireConnection("wcam7", "bb:B_13", "bb:TN_13", "#1e293b"),
                    WireConnection("wcam8", "bb:B_16", "bb:TP_16", "#ef4444"),
                    WireConnection("wcam9", "bb:B_17", "bb:TN_17", "#1e293b"),
                    WireConnection("wcam10", "board:13", "bb:B_18", "#a855f7")
                )
            )
        )
    )
}
