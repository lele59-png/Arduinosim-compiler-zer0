import JSZip from 'jszip';
import type { ArduinoLibrary, SketchFileTab } from '../types/models';

const RAW_DEFAULT_LIBRARIES: ArduinoLibrary[] = [
  {
    id: 'servo',
    name: 'Servo',
    version: '1.2.1',
    author: 'Arduino',
    category: 'Actuators',
    headers: ['Servo.h'],
    simStatus: 'SIMULATED',
    architectures: ['avr', 'megaavr', 'sam', 'samd', 'nrf52', 'stm32', 'renesas_uno', 'rp2040'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Kawalan motor servo RC (SG90/MG996R) sehingga 180 darjah melalui PWM.',
    descriptionEn: 'Control RC servo motors (SG90/MG996R) up to 180 degrees via PWM.',
    installed: true,
    availableVersion: '1.2.1',
    availableVersions: ['1.2.2', '1.2.1', '1.1.8'],
    sampleSnippet: '#include <Servo.h>\nServo s; s.attach(9); s.write(90);',
  },
  {
    id: 'esp32servo',
    name: 'ESP32Servo',
    version: '3.0.5',
    author: 'Kevin Harrington, John K. Bennett',
    category: 'Actuators',
    headers: ['ESP32Servo.h'],
    simStatus: 'SIMULATED',
    architectures: ['esp32'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Kawalan servo PWM LEDC khas untuk ESP32, ESP32-S2, ESP32-S3 dan ESP32-C3.',
    descriptionEn: 'LEDC hardware PWM servo control built specifically for ESP32 / S2 / S3 / C3.',
    installed: true,
    availableVersion: '3.0.6',
    availableVersions: ['3.0.6', '3.0.5', '1.2.1'],
    sampleSnippet: '#include <ESP32Servo.h>\nServo s; s.attach(18); s.write(90);',
  },
  {
    id: 'liquidcrystal',
    name: 'LiquidCrystal',
    version: '1.0.7',
    author: 'Arduino',
    category: 'Display',
    headers: ['LiquidCrystal.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Paparan aksara LCD 16x2 dalam mod selari 4-bit atau 8-bit.',
    descriptionEn: 'Drive 16x2 character LCD displays in parallel 4-bit or 8-bit mode.',
    installed: true,
    availableVersion: '1.0.7',
    availableVersions: ['1.0.7', '1.0.6'],
    sampleSnippet: '#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);',
  },
  {
    id: 'liquidcrystal_i2c',
    name: 'LiquidCrystal_I2C',
    version: '1.1.2',
    author: 'Frank de Brabander',
    category: 'Display',
    headers: ['LiquidCrystal_I2C.h'],
    dependencies: ['Wire'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Paparan LCD 16x2 melalui bas I2C (PCF8574) dengan hanya 2 wayar SDA/SCL.',
    descriptionEn: 'Drive 16x2 LCD displays over I2C (PCF8574) using only SDA/SCL.',
    installed: true,
    availableVersion: '1.1.4',
    availableVersions: ['1.1.4', '1.1.2'],
    sampleSnippet: '#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);',
  },
  {
    id: 'wire',
    name: 'Wire',
    version: '1.0.0',
    author: 'Arduino',
    category: 'Communication',
    headers: ['Wire.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Protokol komunikasi bersiri I2C / TWI (Two-Wire Interface).',
    descriptionEn: 'I2C / TWI (Two-Wire Interface) synchronous serial bus.',
    installed: true,
    availableVersion: '1.0.0',
    availableVersions: ['1.0.0'],
    sampleSnippet: '#include <Wire.h>\nWire.begin();',
  },
  {
    id: 'spi',
    name: 'SPI',
    version: '1.0.0',
    author: 'Arduino',
    category: 'Communication',
    headers: ['SPI.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Komunikasi bas pantas Serial Peripheral Interface (MOSI, MISO, SCK, SS).',
    descriptionEn: 'High-speed Serial Peripheral Interface (MOSI, MISO, SCK, SS).',
    installed: true,
    availableVersion: '1.0.0',
    availableVersions: ['1.0.0'],
    sampleSnippet: '#include <SPI.h>\nSPI.begin();',
  },
  {
    id: 'adafruit_busio',
    name: 'Adafruit BusIO',
    version: '1.17.0',
    author: 'Adafruit',
    category: 'Communication',
    headers: ['Adafruit_I2CDevice.h', 'Adafruit_SPIDevice.h', 'Adafruit_BusIO_Register.h'],
    dependencies: ['Wire', 'SPI'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Lapisan abstraksi bas I2C, SPI & daftar untuk hampir semua sensor Adafruit moden.',
    descriptionEn: 'I2C, SPI, and register abstraction helper required by modern Adafruit sensor libraries.',
    installed: true,
    availableVersion: '1.17.4',
    availableVersions: ['1.17.4', '1.17.0', '1.16.1'],
    sampleSnippet: '#include <Adafruit_I2CDevice.h>',
  },
  {
    id: 'adafruit_unified_sensor',
    name: 'Adafruit Unified Sensor',
    version: '1.1.14',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_Sensor.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'Apache-2.0',
    source: 'BUILTIN',
    descriptionMs: 'Antaramuka peristiwa sensor seragam Adafruit (sensors_event_t) untuk DHT, BME280, MPU6050.',
    descriptionEn: 'Unified Adafruit sensor abstraction layer (sensors_event_t) for DHT, BME280, MPU6050.',
    installed: true,
    availableVersion: '1.1.15',
    availableVersions: ['1.1.15', '1.1.14'],
    sampleSnippet: '#include <Adafruit_Sensor.h>',
  },
  {
    id: 'adafruit_gfx',
    name: 'Adafruit GFX Library',
    version: '1.11.9',
    author: 'Adafruit',
    category: 'Display',
    headers: ['Adafruit_GFX.h', 'gfxfont.h'],
    dependencies: ['Adafruit BusIO'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Teras grafik untuk melukis teks, piksel, garis, dan bentuk pada OLED/TFT.',
    descriptionEn: 'Core graphics primitives for text, pixels, lines, and shapes on OLED/TFT.',
    installed: true,
    availableVersion: '1.11.11',
    availableVersions: ['1.11.11', '1.11.9', '1.11.5'],
    sampleSnippet: '#include <Adafruit_GFX.h>',
  },
  {
    id: 'adafruit_ssd1306',
    name: 'Adafruit SSD1306',
    version: '2.5.9',
    author: 'Adafruit',
    category: 'Display',
    headers: ['Adafruit_SSD1306.h'],
    dependencies: ['Adafruit GFX Library', 'Wire', 'SPI'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Pemacu paparan OLED I2C/SPI 128x64 dengan penimbal piksel langsung, gambar bitmap, & animasi.',
    descriptionEn: 'Driver for 128x64 I2C/SPI OLED displays with pixel framebuffer, bitmaps, & animation.',
    installed: true,
    availableVersion: '2.5.13',
    availableVersions: ['2.5.13', '2.5.9', '2.5.7'],
    sampleSnippet: '#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(128, 64, &Wire, -1);',
  },
  {
    id: 'adafruit_ili9341',
    name: 'Adafruit ILI9341 & TFT_eSPI',
    version: '1.6.1',
    author: 'Adafruit / Bodmer',
    category: 'Display',
    headers: ['Adafruit_ILI9341.h', 'TFT_eSPI.h', 'Adafruit_ST7735.h'],
    dependencies: ['Adafruit GFX Library', 'SPI'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Pemacu paparan warna TFT 320x240 RGB565 dengan teks, bentuk, imej & bingkai video.',
    descriptionEn: 'Color TFT 320x240 RGB565 display driver supporting text, shapes, images & video frames.',
    installed: true,
    availableVersion: '1.6.1',
    availableVersions: ['1.6.1', '1.5.12'],
    sampleSnippet: '#include <Adafruit_ILI9341.h>\nAdafruit_ILI9341 tft = Adafruit_ILI9341(10, 9);',
  },
  {
    id: 'u8g2',
    name: 'U8g2',
    version: '2.35.9',
    author: 'olikraus',
    category: 'Display',
    headers: ['U8g2lib.h', 'U8x8lib.h'],
    dependencies: ['Wire', 'SPI'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-2-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Pustaka grafik monokrom untuk OLED SSD1306 dengan drawStr, drawXBMP, & penimbal penuh.',
    descriptionEn: 'Monochrome graphics library for SSD1306 OLED with drawStr, drawXBMP, & framebuffers.',
    installed: true,
    availableVersion: '2.35.30',
    availableVersions: ['2.35.30', '2.35.9'],
    sampleSnippet: '#include <U8g2lib.h>\nU8G2_SSD1306_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0);',
  },
  {
    id: 'dht_sensor',
    name: 'DHT sensor library',
    version: '1.4.6',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['DHT.h', 'DHT_U.h'],
    dependencies: ['Adafruit Unified Sensor'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Bacaan suhu (°C/°F) dan kelembapan (%) daripada sensor DHT11/DHT22.',
    descriptionEn: 'Read temperature (°C/°F) and humidity (%) from DHT11/DHT22 sensors.',
    installed: true,
    availableVersion: '1.4.6',
    availableVersions: ['1.4.6', '1.4.4'],
    sampleSnippet: '#include <DHT.h>\nDHT dht(2, DHT11); dht.begin();',
  },
  {
    id: 'newping',
    name: 'NewPing',
    version: '1.9.7',
    author: 'Tim Eckel',
    category: 'Sensors',
    headers: ['NewPing.h'],
    simStatus: 'SIMULATED',
    architectures: ['avr', 'esp32', 'esp8266', 'rp2040', 'stm32', 'teensy'],
    license: 'GPL-3.0',
    source: 'BUILTIN',
    descriptionMs: 'Pengukuran jarak ultrasonik HC-SR04 yang pantas (ping_cm()).',
    descriptionEn: 'Fast HC-SR04 ultrasonic distance measurement (ping_cm()).',
    installed: true,
    availableVersion: '1.9.7',
    availableVersions: ['1.9.7'],
    sampleSnippet: '#include <NewPing.h>\nNewPing sonar(9, 10, 400);',
  },
  {
    id: 'mfrc522',
    name: 'MFRC522',
    version: '1.4.11',
    author: 'GithubCommunity',
    category: 'Sensors',
    headers: ['MFRC522.h'],
    dependencies: ['SPI'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'Unlicense',
    source: 'BUILTIN',
    descriptionMs: 'Pembaca kad RFID 13.56MHz RC522 melalui bas SPI.',
    descriptionEn: '13.56MHz RC522 RFID card reader over SPI bus.',
    installed: true,
    availableVersion: '1.4.11',
    availableVersions: ['1.4.11', '1.4.10'],
    sampleSnippet: '#include <MFRC522.h>\nMFRC522 rfid(10, 9);',
  },
  {
    id: 'adafruit_pn532',
    name: 'Adafruit PN532 (NFC/RFID)',
    version: '1.3.3',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_PN532.h'],
    dependencies: ['Adafruit BusIO', 'Wire', 'SPI'],
    simStatus: 'UNSUPPORTED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    hardwareNoteMs: 'Memerlukan modul NFC PN532 fizikal & tag NDEF/ISO14443A sebenar.',
    hardwareNoteEn: 'Requires physical PN532 NFC RF module & real ISO14443A/NDEF tags.',
    descriptionMs: 'Pembaca/penulis NFC/RFID 13.56MHz PN532 (I2C/SPI) dengan sokongan NTAG/Mifare.',
    descriptionEn: 'PN532 13.56MHz NFC/RFID reader/writer over I2C/SPI for Mifare & NTAG cards.',
    installed: false,
    availableVersion: '1.3.4',
    availableVersions: ['1.3.4', '1.3.3'],
    sampleSnippet: '#include <Adafruit_PN532.h>\nAdafruit_PN532 nfc(2, 3);',
  },
  {
    id: 'keypad',
    name: 'Keypad',
    version: '3.1.1',
    author: 'Mark Stanley',
    category: 'Device Control',
    headers: ['Keypad.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Imbasan matriks kekunci 4x4 dan 4x3 untuk input PIN/menu.',
    descriptionEn: '4x4 and 4x3 matrix keypad scanning for PIN/menu entry.',
    installed: true,
    availableVersion: '3.1.1',
    availableVersions: ['3.1.1'],
    sampleSnippet: '#include <Keypad.h>',
  },
  {
    id: 'irremote',
    name: 'IRremote',
    version: '4.3.1',
    author: 'shirriff / Armin Joachimsmeyer',
    category: 'Sensors',
    headers: ['IRremote.h', 'IRremote.hpp'],
    simStatus: 'SIMULATED',
    architectures: ['avr', 'megaavr', 'esp32', 'esp8266', 'rp2040', 'stm32', 'renesas_uno'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Penyahkodan isyarat inframerah NEC daripada penerima VS1838B.',
    descriptionEn: 'NEC infrared signal decoding from VS1838B receiver.',
    installed: true,
    availableVersion: '4.4.1',
    availableVersions: ['4.4.1', '4.3.1', '4.2.0'],
    sampleSnippet: '#include <IRremote.h>',
  },
  {
    id: 'wifi_esp',
    name: 'WiFi (Virtual AP/STA + HTTP Sim)',
    version: '2.0.0',
    author: 'Espressif / Virtual Sim',
    category: 'Communication',
    headers: ['WiFi.h', 'ESP8266WiFi.h', 'HTTPClient.h', 'WiFiClient.h'],
    simStatus: 'SIMULATED',
    architectures: ['esp32', 'esp8266', 'renesas_uno', 'rp2040'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Simulasi protokol Wi-Fi AP/Station & HTTP maya (bukan radio perkakasan sebenar).',
    descriptionEn: 'Virtual Wi-Fi AP/Station & HTTP protocol simulation (not physical hardware RF radio).',
    installed: true,
    availableVersion: '2.0.0',
    availableVersions: ['2.0.0'],
    sampleSnippet: '#include <WiFi.h>\nWiFi.begin("StudioWiFi", "12345678");',
  },
  {
    id: 'pubsubclient',
    name: 'PubSubClient (Virtual MQTT)',
    version: '2.8.0',
    author: 'Nick OLeary',
    category: 'Communication',
    headers: ['PubSubClient.h'],
    dependencies: ['WiFi (Virtual AP/STA + HTTP Sim)'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Broker MQTT maya untuk publish/subscribe topik IoT antara peranti simulasi.',
    descriptionEn: 'Virtual MQTT broker for IoT topic publish/subscribe simulation.',
    installed: true,
    availableVersion: '2.8.0',
    availableVersions: ['2.8.0'],
    sampleSnippet: '#include <PubSubClient.h>\nclient.publish("sensors/temp", "28.5");',
  },
  {
    id: 'bluetooth_sim',
    name: 'BluetoothSerial & BLE (Virtual)',
    version: '2.0.0',
    author: 'Espressif / Virtual Sim',
    category: 'Communication',
    headers: ['BluetoothSerial.h', 'BLEDevice.h', 'BLEUtils.h', 'BLEServer.h', 'BLEAdvertising.h', 'BLEBeacon.h'],
    simStatus: 'SIMULATED',
    architectures: ['esp32'],
    license: 'Apache-2.0',
    source: 'BUILTIN',
    descriptionMs: 'Simulasi Bluetooth Classic SPP & BLE GATT maya untuk penemuan peranti & paket.',
    descriptionEn: 'Virtual Bluetooth Classic SPP & BLE GATT device discovery and packet simulation.',
    installed: true,
    availableVersion: '2.0.0',
    availableVersions: ['2.0.0'],
    sampleSnippet: '#include <BluetoothSerial.h>\nBluetoothSerial SerialBT;\nSerialBT.begin("ESP32_Sim");',
  },
  {
    id: 'arduinojson',
    name: 'ArduinoJson',
    version: '7.1.0',
    author: 'Benoit Blanchon',
    category: 'Data Processing',
    headers: ['ArduinoJson.h'],
    simStatus: 'STUB',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    hardwareNoteMs: 'Templat tembakan C++ penuh perlu dikompil oleh toolchain arduino-cli pada desktop EXE.',
    hardwareNoteEn: 'Full C++ template engine compiles natively via arduino-cli desktop toolchain.',
    descriptionMs: 'Penghuraian dan serialisasi JSON cekap memori untuk IoT (Stub API).',
    descriptionEn: 'Memory-efficient JSON parsing and serialization for IoT (API Stub).',
    installed: true,
    availableVersion: '7.2.1',
    availableVersions: ['7.2.1', '7.1.0', '6.21.5'],
    sampleSnippet: '#include <ArduinoJson.h>',
  },
  {
    id: 'fastled',
    name: 'FastLED',
    version: '3.7.0',
    author: 'Daniel Garcia',
    category: 'Display',
    headers: ['FastLED.h'],
    simStatus: 'STUB',
    architectures: ['avr', 'esp32', 'esp8266', 'rp2040', 'stm32', 'teensy'],
    license: 'MIT',
    source: 'BUILTIN',
    hardwareNoteMs: 'Pemasaan bit-banging kitaran tepat memerlukan mikropengawal sebenar atau NeoPixel simulasi.',
    hardwareNoteEn: 'Cycle-exact bit-banging requires real hardware (use Adafruit_NeoPixel for full 2D/3D visual sim).',
    descriptionMs: 'Kawalan jalur LED beralamat WS2812B/NeoPixel (Stub API tanpa pemasaan masa nyata).',
    descriptionEn: 'WS2812B/NeoPixel addressable LED control (API Stub without cycle-exact timing).',
    installed: true,
    availableVersion: '3.9.4',
    availableVersions: ['3.9.4', '3.7.8', '3.7.0'],
    sampleSnippet: '#include <FastLED.h>',
  },
  {
    id: 'adafruit_bme280',
    name: 'Adafruit BME280 Library',
    version: '2.2.4',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_BME280.h'],
    dependencies: ['Adafruit Unified Sensor', 'Adafruit BusIO', 'Wire'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Bacaan suhu (°C), kelembapan (%), dan tekanan udara (hPa) melalui I2C untuk ESP32/Arduino.',
    descriptionEn: 'Read temperature (°C), humidity (%), and barometric pressure (hPa) over I2C.',
    installed: true,
    availableVersion: '2.2.4',
    availableVersions: ['2.2.4', '2.2.2'],
    sampleSnippet: '#include <Adafruit_BME280.h>\nAdafruit_BME280 bme;\nbme.begin(0x76);',
  },
  {
    id: 'adafruit_bmp280',
    name: 'Adafruit BMP280 Library',
    version: '2.6.8',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_BMP280.h'],
    dependencies: ['Adafruit Unified Sensor', 'Adafruit BusIO', 'Wire'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Bacaan suhu & tekanan altitud barometrik BMP280 melalui I2C/SPI.',
    descriptionEn: 'BMP280 barometric pressure, altitude & temperature sensor over I2C/SPI.',
    installed: true,
    availableVersion: '2.6.8',
    availableVersions: ['2.6.8'],
    sampleSnippet: '#include <Adafruit_BMP280.h>\nAdafruit_BMP280 bmp;\nbmp.begin(0x76);',
  },
  {
    id: 'adafruit_sht31',
    name: 'Adafruit SHT31 Library',
    version: '2.2.2',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_SHT31.h'],
    dependencies: ['Adafruit BusIO', 'Wire'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Sensor suhu dan kelembapan tepat SHT31-D melalui bas I2C.',
    descriptionEn: 'High-precision SHT31-D I2C temperature & humidity sensor library.',
    installed: true,
    availableVersion: '2.2.2',
    availableVersions: ['2.2.2'],
    sampleSnippet: '#include <Adafruit_SHT31.h>\nAdafruit_SHT31 sht31;\nsht31.begin(0x44);',
  },
  {
    id: 'adafruit_neopixel',
    name: 'Adafruit NeoPixel',
    version: '1.12.2',
    author: 'Adafruit',
    category: 'Display',
    headers: ['Adafruit_NeoPixel.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-3.0',
    source: 'BUILTIN',
    descriptionMs: 'Kawalan LED RGB beralamat WS2812B (NeoPixel) dengan pilihan warna 24-bit.',
    descriptionEn: 'Control WS2812B NeoPixel addressable RGB LEDs with 24-bit color.',
    installed: true,
    availableVersion: '1.12.4',
    availableVersions: ['1.12.4', '1.12.2'],
    sampleSnippet: '#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel pixels(1, 5, NEO_GRB + NEO_KHZ800);',
  },
  {
    id: 'adafruit_mpu6050',
    name: 'Adafruit MPU6050',
    version: '2.2.6',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_MPU6050.h'],
    dependencies: ['Adafruit Unified Sensor', 'Adafruit BusIO', 'Wire'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Bacaan pecutan 3-paksi & giroskop MPU6050 melalui bas I2C.',
    descriptionEn: '3-axis accelerometer and gyroscope telemetry over I2C.',
    installed: true,
    availableVersion: '2.2.6',
    availableVersions: ['2.2.6'],
    sampleSnippet: '#include <Adafruit_MPU6050.h>\nAdafruit_MPU6050 mpu;',
  },
  {
    id: 'hx711',
    name: 'HX711 Arduino Library',
    version: '0.7.5',
    author: 'Bogdan Necula',
    category: 'Sensors',
    headers: ['HX711.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Penguat ADC 24-bit untuk sel beban penimbang berat (load cell).',
    descriptionEn: '24-bit load cell amplifier ADC driver for weight & scale projects.',
    installed: true,
    availableVersion: '0.7.5',
    availableVersions: ['0.7.5'],
    sampleSnippet: '#include <HX711.h>\nHX711 scale;\nscale.begin(4, 5);',
  },
  {
    id: 'adafruit_vl53l0x',
    name: 'Adafruit VL53L0X',
    version: '1.2.4',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_VL53L0X.h', 'VL53L0X.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Sensor jarak laser Time-of-Flight (ToF) VL53L0X melalui I2C.',
    descriptionEn: 'VL53L0X Time-of-Flight laser ranging distance sensor over I2C.',
    installed: true,
    availableVersion: '1.2.4',
    availableVersions: ['1.2.4'],
    sampleSnippet: '#include <Adafruit_VL53L0X.h>\nAdafruit_VL53L0X lox;',
  },
  {
    id: 'adafruit_ads1x15',
    name: 'Adafruit ADS1X15',
    version: '2.5.0',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_ADS1X15.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Penukar ADC ketepatan tinggi 16-bit 4-saluran I2C ADS1115/ADS1015.',
    descriptionEn: '16-bit 4-channel I2C ADC driver for ADS1115 and ADS1015.',
    installed: true,
    availableVersion: '2.5.0',
    availableVersions: ['2.5.0'],
    sampleSnippet: '#include <Adafruit_ADS1X15.h>\nAdafruit_ADS1115 ads;',
  },
  {
    id: 'adafruit_ina219',
    name: 'Adafruit INA219',
    version: '1.2.3',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_INA219.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'BSD-3-Clause',
    source: 'BUILTIN',
    descriptionMs: 'Pemantau arus, voltan bas DC dan kuasa I2C INA219.',
    descriptionEn: 'High-side I2C DC current, bus voltage & power monitor sensor.',
    installed: true,
    availableVersion: '1.2.3',
    availableVersions: ['1.2.3'],
    sampleSnippet: '#include <Adafruit_INA219.h>\nAdafruit_INA219 ina219;',
  },
  {
    id: 'stepper_builtin',
    name: 'Stepper',
    version: '1.1.3',
    author: 'Arduino',
    category: 'Actuators',
    headers: ['Stepper.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Kawalan motor pelangkah unipolar & bipolar 28BYJ-48 / NEMA17 untuk robotik.',
    descriptionEn: 'Control unipolar & bipolar stepper motors (28BYJ-48 / NEMA17) for robotics.',
    installed: true,
    availableVersion: '1.1.3',
    availableVersions: ['1.1.3'],
    sampleSnippet: '#include <Stepper.h>\nStepper stepper(2048, 8, 10, 9, 11);',
  },
  {
    id: 'accelstepper',
    name: 'AccelStepper',
    version: '1.64.0',
    author: 'Mike McCauley',
    category: 'Actuators',
    headers: ['AccelStepper.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'GPL-3.0',
    source: 'BUILTIN',
    descriptionMs: 'Kawalan motor pelangkah berpecutan halus untuk CNC, lengan robot, dan pemacu A4988.',
    descriptionEn: 'Accelerated stepper motor control for CNC, robotics arms, and A4988/DRV8825 drivers.',
    installed: true,
    availableVersion: '1.64.0',
    availableVersions: ['1.64.0', '1.61.0'],
    sampleSnippet: '#include <AccelStepper.h>\nAccelStepper stepper(1, 2, 3);',
  },
  {
    id: 'pid_v1',
    name: 'PID',
    version: '1.2.0',
    author: 'Brett Beauregard',
    category: 'Device Control',
    headers: ['PID_v1.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Pengawal gelung tertutup Proportional-Integral-Derivative untuk robotik & kawalan suhu.',
    descriptionEn: 'Closed-loop Proportional-Integral-Derivative controller for robotics & temperature.',
    installed: true,
    availableVersion: '1.2.1',
    availableVersions: ['1.2.1', '1.2.0'],
    sampleSnippet: '#include <PID_v1.h>\nPID myPID(&Input, &Output, &Setpoint, 2, 5, 1, DIRECT);',
  },
  {
    id: 'ledcontrol_max7219',
    name: 'LedControl (MAX7219 8x8 Matrix)',
    version: '1.0.6',
    author: 'Eberhard Fahle',
    category: 'Display',
    headers: ['LedControl.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Kawalan matriks LED 8x8 MAX7219 baris demi baris dan LED individu.',
    descriptionEn: 'Drive MAX7219 8x8 LED matrix displays with row, column, and pixel control.',
    installed: true,
    availableVersion: '1.0.6',
    availableVersions: ['1.0.6'],
    sampleSnippet: '#include <LedControl.h>\nLedControl lc = LedControl(12, 11, 10, 1);',
  },
  {
    id: 'tm1637_display',
    name: 'TM1637Display (4-Digit 7-Seg)',
    version: '1.2.0',
    author: 'Avishay Orpaz',
    category: 'Display',
    headers: ['TM1637Display.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Paparan 4-digit 7-segmen TM1637 dengan sokongan nombor desimal dan titik bertindih.',
    descriptionEn: 'Control TM1637 4-digit 7-segment displays with decimal numbers and raw segments.',
    installed: true,
    availableVersion: '1.2.0',
    availableVersions: ['1.2.0'],
    sampleSnippet: '#include <TM1637Display.h>\nTM1637Display display(2, 3);',
  },
  {
    id: 'onewire_ds18b20',
    name: 'OneWire & DallasTemperature (DS18B20)',
    version: '3.9.0',
    author: 'Miles Burton',
    category: 'Sensors',
    headers: ['OneWire.h', 'DallasTemperature.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Bacaan suhu digital ketepatan tinggi sensor DS18B20 melalui bas 1-Wire.',
    descriptionEn: 'Read precision digital temperature from DS18B20 sensors over 1-Wire bus.',
    installed: true,
    availableVersion: '3.9.1',
    availableVersions: ['3.9.1', '3.9.0'],
    sampleSnippet: '#include <OneWire.h>\n#include <DallasTemperature.h>',
  },
  {
    id: 'rtclib_ds3231',
    name: 'RTClib (DS3231 / DS1307)',
    version: '2.1.4',
    author: 'Adafruit',
    category: 'Data Storage',
    headers: ['RTClib.h'],
    dependencies: ['Adafruit BusIO', 'Wire'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Jam masa nyata DS3231 I2C dengan objek DateTime (tahun, bulan, hari, jam, minit, saat).',
    descriptionEn: 'DS3231 I2C real-time clock library with DateTime year/month/day/hour/minute/second.',
    installed: true,
    availableVersion: '2.1.4',
    availableVersions: ['2.1.4'],
    sampleSnippet: '#include <RTClib.h>\nRTC_DS3231 rtc;',
  },
  {
    id: 'bh1750_lux',
    name: 'BH1750 Digital Light Sensor',
    version: '1.3.0',
    author: 'Christopher Laws',
    category: 'Sensors',
    headers: ['BH1750.h'],
    dependencies: ['Wire'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Bacaan keamatan cahaya dalam unit Lux melalui I2C (0x23) untuk BH1750.',
    descriptionEn: 'Digital ambient light intensity measurement in Lux over I2C (0x23) for BH1750.',
    installed: true,
    availableVersion: '1.3.0',
    availableVersions: ['1.3.0'],
    sampleSnippet: '#include <BH1750.h>\nBH1750 lightMeter;',
  },
  {
    id: 'sd_fat_spi',
    name: 'SD (MicroSD SPI Storage)',
    version: '1.2.4',
    author: 'Arduino',
    category: 'Data Storage',
    headers: ['SD.h'],
    dependencies: ['SPI'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'GPL-3.0',
    source: 'BUILTIN',
    descriptionMs: 'Baca dan tulis fail log pada modul kad MicroSD SPI maya.',
    descriptionEn: 'Read and write log files to a virtual SPI MicroSD card module.',
    installed: true,
    availableVersion: '1.3.0',
    availableVersions: ['1.3.0', '1.2.4'],
    sampleSnippet: '#include <SD.h>\nSD.begin(10);',
  },
  {
    id: 'eeprom_storage',
    name: 'EEPROM',
    version: '2.0.0',
    author: 'Arduino / Espressif',
    category: 'Data Storage',
    headers: ['EEPROM.h'],
    simStatus: 'SIMULATED',
    architectures: ['avr', 'megaavr', 'esp32', 'esp8266', 'rp2040', 'stm32', 'renesas_uno'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Storan EEPROM kekal bait demi bait bagi tetapan kalibrasi dan konfigurasi.',
    descriptionEn: 'Non-volatile byte-level EEPROM storage for calibration and persistent settings.',
    installed: true,
    availableVersion: '2.0.0',
    availableVersions: ['2.0.0'],
    sampleSnippet: '#include <EEPROM.h>\nEEPROM.write(0, 42);',
  },
  {
    id: 'preferences_esp32',
    name: 'Preferences (ESP32 NVS)',
    version: '2.1.0',
    author: 'Volodymyr Shymanskyy / Espressif',
    category: 'Data Storage',
    headers: ['Preferences.h', 'LittleFS.h', 'SPIFFS.h', 'FS.h'],
    simStatus: 'SIMULATED',
    architectures: ['esp32', 'esp8266', 'rp2040'],
    license: 'Apache-2.0',
    source: 'BUILTIN',
    descriptionMs: 'Storan kunci-nilai NVS & sistem fail flash LittleFS/SPIFFS untuk ESP32/ESP8266/RP2040.',
    descriptionEn: 'Non-volatile NVS Preferences key-value & LittleFS/SPIFFS flash filesystem.',
    installed: true,
    availableVersion: '2.1.0',
    availableVersions: ['2.1.0'],
    sampleSnippet: '#include <Preferences.h>\nPreferences prefs;\nprefs.begin("app", false);',
  },
  {
    id: 'tinygps_plus',
    name: 'TinyGPSPlus (NEO-6M GPS)',
    version: '1.0.3',
    author: 'Mikal Hart',
    category: 'Sensors',
    headers: ['TinyGPSPlus.h', 'TinyGPS++.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Penghuraian koordinat latitud, longitud, satelit, dan kelajuan daripada modul GPS NEO-6M.',
    descriptionEn: 'Parse GPS latitude, longitude, satellites, and speed from NEO-6M receivers.',
    installed: true,
    availableVersion: '1.0.3',
    availableVersions: ['1.0.3'],
    sampleSnippet: '#include <TinyGPSPlus.h>\nTinyGPSPlus gps;',
  },
  {
    id: 'encoder_rotary',
    name: 'Encoder (Rotary KY-040)',
    version: '1.4.4',
    author: 'Paul Stoffregen',
    category: 'Device Control',
    headers: ['Encoder.h'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Penjejakan kedudukan langkah pengekod putar kuadratur KY-040.',
    descriptionEn: 'Quadrature rotary encoder step tracking for KY-040 modules.',
    installed: true,
    availableVersion: '1.4.4',
    availableVersions: ['1.4.4'],
    sampleSnippet: '#include <Encoder.h>\nEncoder myEnc(2, 3);',
  },
  {
    id: 'lora_sx1278',
    name: 'LoRa (SX1278 / SX1276)',
    version: '0.8.0',
    author: 'Sandeep Mistry',
    category: 'Communication',
    headers: ['LoRa.h'],
    dependencies: ['SPI'],
    simStatus: 'SIMULATED',
    architectures: ['*'],
    license: 'MIT',
    source: 'BUILTIN',
    descriptionMs: 'Komunikasi radio jarak jauh LoRa (433/868/915 MHz) SPI untuk paket & RSSI maya.',
    descriptionEn: 'Long-range LoRa (433/868/915 MHz) SPI packet radio transmission and RSSI telemetry.',
    installed: true,
    availableVersion: '0.8.0',
    availableVersions: ['0.8.0'],
    sampleSnippet: '#include <LoRa.h>\nLoRa.begin(433E6);',
  },
  {
    id: 'espnow_webserver',
    name: 'ESP-NOW, WebServer & UDP (ESP32/ESP8266)',
    version: '2.0.0',
    author: 'Espressif / Virtual Sim',
    category: 'Communication',
    headers: ['esp_now.h', 'WebServer.h', 'ESP8266WebServer.h', 'WiFiUdp.h'],
    dependencies: ['WiFi (Virtual AP/STA + HTTP Sim)'],
    simStatus: 'SIMULATED',
    architectures: ['esp32', 'esp8266'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Komunikasi peer-to-peer ESP-NOW antara beberapa ESP32, pelayan web HTTP & paket UDP.',
    descriptionEn: 'Multi-ESP32 ESP-NOW peer-to-peer messaging, HTTP WebServer routing, and WiFiUDP packets.',
    installed: true,
    availableVersion: '2.0.0',
    availableVersions: ['2.0.0'],
    sampleSnippet: '#include <esp_now.h>\nesp_now_init();',
  },
  {
    id: 'softwareserial_uart',
    name: 'SoftwareSerial (GSM SIM800L / GPS UART)',
    version: '1.0.0',
    author: 'Arduino',
    category: 'Communication',
    headers: ['SoftwareSerial.h'],
    simStatus: 'SIMULATED',
    architectures: ['avr', 'esp8266', 'rp2040', 'stm32'],
    license: 'LGPL-2.1',
    source: 'BUILTIN',
    descriptionMs: 'Port bersiri UART perisian pada mana-mana pin GPIO untuk modul GSM SIM800L & GPS NEO-6M.',
    descriptionEn: 'Software UART serial port on GPIO pins for GSM SIM800L AT commands and NEO-6M GPS.',
    installed: true,
    availableVersion: '1.0.0',
    availableVersions: ['1.0.0'],
    sampleSnippet: '#include <SoftwareSerial.h>\nSoftwareSerial sim800(7, 8);',
  },
  {
    id: 'esp32_camera_hw',
    name: 'ESP32 Camera (esp_camera)',
    version: '2.0.4',
    author: 'Espressif Systems',
    category: 'Signal Input/Output',
    headers: ['esp_camera.h', 'img_converters.h'],
    simStatus: 'UNSUPPORTED',
    architectures: ['esp32'],
    license: 'Apache-2.0',
    source: 'BUILTIN',
    hardwareNoteMs: 'Kamera OV2640 & DMA PSRAM fizikal diperlukan; guna arduino-cli EXE untuk kompilasi firmware sebenar.',
    hardwareNoteEn: 'Physical OV2640 camera sensor & DMA PSRAM required; compile real firmware via desktop arduino-cli.',
    descriptionMs: 'Pemacu kamera OV2640/OV5640 untuk ESP32-CAM AI-Thinker & ESP32-S3.',
    descriptionEn: 'OV2640/OV5640 camera driver for ESP32-CAM AI-Thinker & ESP32-S3.',
    installed: false,
    availableVersion: '2.0.4',
    availableVersions: ['2.0.4'],
    sampleSnippet: '#include "esp_camera.h"\nesp_camera_init(&config);',
  },
  {
    id: 'esp32_audio_i2s',
    name: 'ESP32-audioI2S & I2S Audio',
    version: '3.0.12',
    author: 'schreibfaul1 / Espressif',
    category: 'Signal Input/Output',
    headers: ['Audio.h', 'driver/i2s.h'],
    dependencies: ['SD (MicroSD SPI Storage)'],
    simStatus: 'UNSUPPORTED',
    architectures: ['esp32'],
    license: 'GPL-3.0',
    source: 'BUILTIN',
    hardwareNoteMs: 'Dekoder MP3/AAC & DMA I2S DAC fizikal (MAX98357A/PCM5102) memerlukan perkakasan sebenar.',
    hardwareNoteEn: 'Hardware I2S DMA DAC (MAX98357A/PCM5102) & MP3 streaming require real ESP32 hardware.',
    descriptionMs: 'Penstriman audio I2S MP3/WAV/AAC daripada kad SD atau radio web pada ESP32.',
    descriptionEn: 'I2S MP3/WAV/AAC audio playback from SD card or web radio on ESP32.',
    installed: false,
    availableVersion: '3.0.12',
    availableVersions: ['3.0.12'],
    sampleSnippet: '#include "Audio.h"\nAudio audio;\naudio.setPinout(26, 25, 22);',
  },
  {
    id: 'mcp_can_bus',
    name: 'MCP_CAN_lib (CAN Bus)',
    version: '1.5.0',
    author: 'Cory J. Fowler',
    category: 'Communication',
    headers: ['mcp_can.h'],
    dependencies: ['SPI'],
    simStatus: 'UNSUPPORTED',
    architectures: ['*'],
    license: 'GPL-2.0',
    source: 'BUILTIN',
    hardwareNoteMs: 'Rangkaian CAN-Bus pembezaan (MCP2515 + TJA1050) memerlukan transceiver perkakasan sebenar.',
    hardwareNoteEn: 'Differential CAN-Bus networking (MCP2515 + TJA1050) requires physical CAN hardware.',
    descriptionMs: 'Komunikasi CAN-Bus automotif & industri 500kbps melalui pengawal MCP2515 SPI.',
    descriptionEn: 'Automotive & industrial 500kbps CAN-Bus communication over MCP2515 SPI.',
    installed: false,
    availableVersion: '1.5.1',
    availableVersions: ['1.5.1', '1.5.0'],
    sampleSnippet: '#include <mcp_can.h>\nMCP_CAN CAN0(10);',
  },
];

function buildStarterExampleForLibrary(lib: ArduinoLibrary): NonNullable<ArduinoLibrary['examples']>[number] {
  const hdr = lib.headers[0] || 'Arduino.h';
  const safeSlug = lib.id.replace(/[^a-zA-Z0-9_]/g, '_');
  const snippet = lib.sampleSnippet?.trim() || `#include <${hdr}>`;
  const hasInclude = /^#include/m.test(snippet);
  const setupHint = snippet
    .split('\n')
    .filter((ln) => !ln.trim().startsWith('#include'))
    .map((ln) => `  // ${ln}`)
    .join('\n');

  const headerSpecificBody: Record<string, string> = {
    'Servo.h': `#include <Servo.h>\n\nServo myServo;\n\nvoid setup() {\n  Serial.begin(115200);\n  myServo.attach(9);\n  Serial.println("Servo contoh aktif");\n}\n\nvoid loop() {\n  myServo.write(0);\n  delay(600);\n  myServo.write(90);\n  delay(600);\n  myServo.write(180);\n  delay(600);\n}\n`,
    'ESP32Servo.h': `#include <ESP32Servo.h>\n\nServo myServo;\n\nvoid setup() {\n  Serial.begin(115200);\n  myServo.attach(18);\n}\n\nvoid loop() {\n  myServo.write(30);\n  delay(500);\n  myServo.write(150);\n  delay(500);\n}\n`,
    'LiquidCrystal.h': `#include <LiquidCrystal.h>\n\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);\n\nvoid setup() {\n  lcd.begin(16, 2);\n  lcd.print("MicroControlSim");\n}\n\nvoid loop() {\n  lcd.setCursor(0, 1);\n  lcd.print("Masa: ");\n  lcd.print(millis() / 1000);\n  delay(500);\n}\n`,
    'LiquidCrystal_I2C.h': `#include <Wire.h>\n#include <LiquidCrystal_I2C.h>\n\nLiquidCrystal_I2C lcd(0x27, 16, 2);\n\nvoid setup() {\n  lcd.init();\n  lcd.backlight();\n  lcd.setCursor(0, 0);\n  lcd.print("I2C LCD 16x2 OK");\n}\n\nvoid loop() {\n  lcd.setCursor(0, 1);\n  lcd.print(millis() / 1000);\n  delay(500);\n}\n`,
    'Wire.h': `#include <Wire.h>\n\nvoid setup() {\n  Wire.begin();\n  Serial.begin(115200);\n  Serial.println("Pengimbas I2C Wire.h");\n}\n\nvoid loop() {\n  for (byte addr = 1; addr < 127; addr++) {\n    Wire.beginTransmission(addr);\n    if (Wire.endTransmission() == 0) {\n      Serial.print("I2C dijumpai: 0x");\n      Serial.println(addr, HEX);\n    }\n  }\n  delay(2000);\n}\n`,
    'SPI.h': `#include <SPI.h>\n\nconst int CS_PIN = 10;\n\nvoid setup() {\n  pinMode(CS_PIN, OUTPUT);\n  digitalWrite(CS_PIN, HIGH);\n  SPI.begin();\n  Serial.begin(115200);\n}\n\nvoid loop() {\n  digitalWrite(CS_PIN, LOW);\n  byte rx = SPI.transfer(0x9F);\n  digitalWrite(CS_PIN, HIGH);\n  Serial.println(rx);\n  delay(1000);\n}\n`,
    'Adafruit_BME280.h': `#include <Wire.h>\n#include <Adafruit_BME280.h>\n\nAdafruit_BME280 bme;\n\nvoid setup() {\n  Serial.begin(115200);\n  bme.begin(0x76);\n}\n\nvoid loop() {\n  Serial.print("Suhu: "); Serial.println(bme.readTemperature());\n  Serial.print("Kelembapan: "); Serial.println(bme.readHumidity());\n  Serial.print("Tekanan: "); Serial.println(bme.readPressure() / 100.0);\n  delay(1000);\n}\n`,
    'Adafruit_BMP280.h': `#include <Wire.h>\n#include <Adafruit_BMP280.h>\n\nAdafruit_BMP280 bmp;\n\nvoid setup() {\n  Serial.begin(115200);\n  bmp.begin(0x76);\n}\n\nvoid loop() {\n  Serial.print("Suhu: "); Serial.println(bmp.readTemperature());\n  Serial.print("Tekanan hPa: "); Serial.println(bmp.readPressure() / 100.0);\n  delay(1000);\n}\n`,
    'Adafruit_SHT31.h': `#include <Wire.h>\n#include <Adafruit_SHT31.h>\n\nAdafruit_SHT31 sht31;\n\nvoid setup() {\n  Serial.begin(115200);\n  sht31.begin(0x44);\n}\n\nvoid loop() {\n  Serial.print("Suhu SHT31: "); Serial.println(sht31.readTemperature());\n  Serial.print("RH %: "); Serial.println(sht31.readHumidity());\n  delay(1000);\n}\n`,
    'HX711.h': `#include <HX711.h>\n\nHX711 scale;\n\nvoid setup() {\n  Serial.begin(115200);\n  scale.begin(4, 5);\n  scale.set_scale(2280.0);\n  scale.tare();\n}\n\nvoid loop() {\n  Serial.print("Berat (g): ");\n  Serial.println(scale.get_units(5));\n  delay(500);\n}\n`,
    'Stepper.h': `#include <Stepper.h>\n\nStepper myStepper(2048, 8, 10, 9, 11);\n\nvoid setup() {\n  myStepper.setSpeed(12);\n  Serial.begin(115200);\n}\n\nvoid loop() {\n  myStepper.step(256);\n  Serial.println("Stepper +256 langkah");\n  delay(700);\n}\n`,
    'AccelStepper.h': `#include <AccelStepper.h>\n\nAccelStepper stepper(1, 2, 3);\n\nvoid setup() {\n  stepper.setMaxSpeed(600);\n  stepper.setAcceleration(200);\n  stepper.moveTo(400);\n}\n\nvoid loop() {\n  if (stepper.distanceToGo() == 0) {\n    stepper.moveTo(-stepper.currentPosition());\n  }\n  stepper.run();\n}\n`,
    'PID_v1.h': `#include <PID_v1.h>\n\ndouble Setpoint = 120.0, Input = 0.0, Output = 0.0;\nPID myPID(&Input, &Output, &Setpoint, 2.0, 0.5, 0.2, DIRECT);\n\nvoid setup() {\n  Serial.begin(115200);\n  myPID.SetMode(AUTOMATIC);\n}\n\nvoid loop() {\n  Input = analogRead(A0) / 4.0;\n  myPID.Compute();\n  analogWrite(3, (int)Output);\n  Serial.println(Output);\n  delay(100);\n}\n`,
    'EEPROM.h': `#include <EEPROM.h>\n\nvoid setup() {\n  Serial.begin(115200);\n  EEPROM.begin(512);\n  int val = EEPROM.read(0);\n  EEPROM.write(0, (val + 1) % 255);\n  EEPROM.commit();\n  Serial.print("EEPROM[0] = ");\n  Serial.println(EEPROM.read(0));\n}\n\nvoid loop() {\n  delay(1000);\n}\n`,
    'Preferences.h': `#include <Preferences.h>\n\nPreferences prefs;\n\nvoid setup() {\n  Serial.begin(115200);\n  prefs.begin("arduinosim", false);\n  int bootCount = prefs.getInt("boots", 0) + 1;\n  prefs.putInt("boots", bootCount);\n  Serial.print("Boot ke-");\n  Serial.println(bootCount);\n  prefs.end();\n}\n\nvoid loop() {\n  delay(1000);\n}\n`,
  };

  const inoCode =
    headerSpecificBody[hdr] ||
    `${hasInclude ? '' : `#include <${hdr}>\n\n`}void setup() {\n  Serial.begin(115200);\n${setupHint ? `${setupHint}\n` : ''}  Serial.println("Contoh ${lib.name} sedia!");\n}\n\nvoid loop() {\n  delay(1000);\n}\n`;

  return {
    id: `${safeSlug}_basic_example`,
    titleMs: `Asas ${lib.name}`,
    titleEn: `${lib.name} Basic`,
    files: [{ name: `${safeSlug}_Example.ino`, content: inoCode }],
  };
}

export const DEFAULT_LIBRARIES: ArduinoLibrary[] = RAW_DEFAULT_LIBRARIES.map((lib) => ({
  ...lib,
  examples:
    lib.examples && lib.examples.length > 0
      ? lib.examples
      : [buildStarterExampleForLibrary(lib)],
}));

const INCLUDE_REGEX = /^\s*#include\s*[<"]([^>"]+)[>"]/gm;

export function detectIncludesInCode(code: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  INCLUDE_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INCLUDE_REGEX.exec(code)) !== null) {
    const hdr = m[1].trim();
    if (hdr && !seen.has(hdr)) {
      seen.add(hdr);
      found.push(hdr);
    }
  }
  return found;
}

export function normalizeHeaderPath(raw: string): string {
  return raw
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^src\//i, '')
    .toLowerCase();
}

export function matchesLibraryHeader(libHeaders: string[], incHeader: string): boolean {
  const cleanInc = normalizeHeaderPath(incHeader);
  if (!cleanInc) return false;
  const incBase = cleanInc.split('/').pop() ?? cleanInc;
  return libHeaders.some((h) => {
    const cleanH = normalizeHeaderPath(h);
    if (!cleanH) return false;
    const hBase = cleanH.split('/').pop() ?? cleanH;
    return cleanH === cleanInc || hBase === incBase;
  });
}

export function findLibraryForHeader(
  header: string,
  libraries: ArduinoLibrary[]
): ArduinoLibrary | undefined {
  const cleanInc = normalizeHeaderPath(header);
  const exact = libraries.find((lib) =>
    lib.headers.some((h) => normalizeHeaderPath(h) === cleanInc)
  );
  if (exact) return exact;
  return libraries.find((lib) => matchesLibraryHeader(lib.headers, header));
}

function stripTopLevelFolder(entries: Array<{ path: string; contentPromise: () => Promise<string> }>) {
  const firstSegments = new Set<string>();
  let allHaveSlash = true;
  for (const e of entries) {
    const parts = e.path.split('/').filter(Boolean);
    if (parts.length < 2) {
      allHaveSlash = false;
      break;
    }
    firstSegments.add(parts[0]);
  }
  const shouldStrip = allHaveSlash && firstSegments.size === 1;
  return entries.map((e) => {
    const parts = e.path.split('/').filter(Boolean);
    const rel = shouldStrip ? parts.slice(1).join('/') : parts.join('/');
    return { ...e, rel };
  });
}

function detectLicenseFromText(text: string): string | undefined {
  const low = text.toLowerCase();
  if (/mit license|permission is hereby granted, free of charge/i.test(low)) return 'MIT';
  if (/apache license.*2\.0/i.test(low)) return 'Apache-2.0';
  if (/gnu lesser general public license.*2\.1/i.test(low)) return 'LGPL-2.1';
  if (/gnu lesser general public license.*3/i.test(low)) return 'LGPL-3.0';
  if (/gnu general public license.*3/i.test(low)) return 'GPL-3.0';
  if (/gnu general public license.*2/i.test(low)) return 'GPL-2.0';
  if (/bsd 3-clause|redistribution and use in source and binary forms/i.test(low)) return 'BSD-3-Clause';
  if (/unlicense|public domain/i.test(low)) return 'Unlicense';
  return undefined;
}

export async function parseLibraryZip(file: File): Promise<ArduinoLibrary> {
  const zip = await JSZip.loadAsync(file);
  const rawEntries: Array<{ path: string; contentPromise: () => Promise<string> }> = [];

  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const norm = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const base = norm.split('/').pop() ?? norm;
    if (!norm || /(^|\/)__MACOSX(\/|$)/i.test(norm) || base.startsWith('._')) continue;
    rawEntries.push({
      path: norm,
      contentPromise: () => entry.async('string'),
    });
  }

  const normalized = stripTopLevelFolder(rawEntries);
  const headerCandidates: string[] = [];
  const extractedFiles: SketchFileTab[] = [];
  const seenFilePaths = new Set<string>();
  const exampleGroups = new Map<string, SketchFileTab[]>();
  let propsText: string | null = null;
  let licenseText: string | null = null;

  const hasLibraryProperties = normalized.some((it) => /^library\.properties$/i.test(it.rel));
  const hasSrcCodeFiles = normalized.some((it) => /^src\/.+\.(h|hpp|cpp|c)$/i.test(it.rel));
  const preserveSrcLayout = hasLibraryProperties && hasSrcCodeFiles;

  for (const item of normalized) {
    const rel = item.rel;
    if (!rel) continue;
    const lowerRel = rel.toLowerCase();

    if (/^(?:test|tests|extras|docs|ci|\.github)\//i.test(lowerRel)) continue;

    // Collect bundled example sketches inside examples/...
    if (/^examples\//i.test(lowerRel)) {
      const base = rel.split('/').pop() ?? rel;
      if (/\.(ino|pde|h|hpp|cpp|c)$/i.test(base)) {
        const parts = rel.split('/');
        const groupKey = parts.length >= 3 ? parts.slice(1, -1).join('/') : parts[1] || base;
        const content = await item.contentPromise();
        const arr = exampleGroups.get(groupKey) ?? [];
        arr.push({ name: base, content });
        exampleGroups.set(groupKey, arr);
      }
      continue;
    }

    const base = rel.split('/').pop() ?? rel;
    if (/\.(h|hpp|cpp|c)$/i.test(base)) {
      const content = await item.contentPromise();
      let cleanedRel = preserveSrcLayout ? rel : rel.replace(/^src\//i, '');
      // Prevent creating an unsupported top-level 'arch/' folder required to be absent by arduino-cli
      if (/^arch\//i.test(cleanedRel)) {
        const avrMatch = /^arch\/avr\/(.+)$/i.exec(cleanedRel);
        if (avrMatch) {
          cleanedRel = avrMatch[1];
        } else {
          cleanedRel = `legacy_arch/${cleanedRel.replace(/^arch\//i, '')}`;
        }
      }
      const key = cleanedRel.toLowerCase();
      if (!seenFilePaths.has(key)) {
        seenFilePaths.add(key);
        extractedFiles.push({ name: cleanedRel, content });
      }
      if (/\.(h|hpp)$/i.test(base)) {
        const publicHeader = cleanedRel.replace(/^src\//i, '');
        if (!/^arch\//i.test(publicHeader)) {
          headerCandidates.push(publicHeader);
        }
      }
    } else if (/^library\.properties$/i.test(base)) {
      propsText = (await item.contentPromise()).replace(/\r\n/g, '\n');
      if (!seenFilePaths.has('library.properties')) {
        seenFilePaths.add('library.properties');
        extractedFiles.push({ name: 'library.properties', content: propsText });
      }
    } else if (/^(license|licence|copying)(?:\.(txt|md))?$/i.test(base) && !rel.includes('/')) {
      licenseText = (await item.contentPromise()).replace(/\r\n/g, '\n');
      const lKey = base.toLowerCase();
      if (!seenFilePaths.has(lKey)) {
        seenFilePaths.add(lKey);
        extractedFiles.push({ name: base, content: licenseText });
      }
    }
  }

  let libName = file.name.replace(/\.zip$/i, '').replace(/-[\d.]+(?:-[a-z0-9]+)?$/i, '').replace(/-(master|main)$/i, '');
  let version = '1.0.0';
  let author = 'Custom (.zip)';
  let category = 'Custom';
  let description = 'Library dipasang daripada arkib .zip dan disimpan dalam folder bersama.';
  let propsIncludes: string[] = [];
  let architectures: string[] = ['*'];
  let dependencies: string[] = [];
  let website: string | undefined;

  if (propsText) {
    const getProp = (key: string): string | null => {
      const m = new RegExp(`^${key}\\s*=\\s*(.+)$`, 'mi').exec(propsText!);
      return m ? m[1].trim() : null;
    };
    libName = getProp('name') ?? libName;
    version = getProp('version') ?? version;
    author = getProp('author') ?? getProp('maintainer') ?? author;
    category = getProp('category') ?? category;
    description = getProp('sentence') ?? getProp('paragraph') ?? description;
    website = getProp('url') ?? undefined;
    const rawIncludes = getProp('includes');
    if (rawIncludes) {
      propsIncludes = rawIncludes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    const rawArch = getProp('architectures');
    if (rawArch) {
      const parsedArch = rawArch
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parsedArch.length > 0) architectures = parsedArch;
    }
    const rawDepends = getProp('depends');
    if (rawDepends) {
      dependencies = rawDepends
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  // Prioritize primary headers (from library.properties `includes=`, or matching libName, or top-level)
  const slugLower = libName.toLowerCase().replace(/[^a-z0-9]/g, '');
  const scoreHeader = (hdr: string): number => {
    const norm = normalizeHeaderPath(hdr);
    const base = (norm.split('/').pop() ?? norm).replace(/\.(h|hpp)$/i, '').replace(/[^a-z0-9]/g, '');
    if (propsIncludes.some((p) => normalizeHeaderPath(p) === norm)) return 0;
    if (slugLower && base === slugLower) return 1;
    if (!hdr.includes('/')) return 2;
    return 3;
  };

  const uniqueHeaders = Array.from(new Set([...propsIncludes, ...headerCandidates].filter(Boolean))).sort(
    (a, b) => scoreHeader(a) - scoreHeader(b) || a.length - b.length
  );

  if (uniqueHeaders.length === 0) {
    throw new Error('NO_HEADERS');
  }

  const examples = Array.from(exampleGroups.entries())
    .map(([exName, exFiles]) => {
      const sorted = [...exFiles].sort((a, b) => {
        const aIno = /\.(ino|pde)$/i.test(a.name) ? 0 : 1;
        const bIno = /\.(ino|pde)$/i.test(b.name) ? 0 : 1;
        return aIno - bIno;
      });
      if (!sorted.some((f) => /\.(ino|pde)$/i.test(f.name))) return null;
      return {
        id: `${libName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${exName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        titleMs: exName,
        titleEn: exName,
        files: sorted,
      };
    })
    .filter((ex): ex is NonNullable<typeof ex> => Boolean(ex));

  const safeId = libName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'custom_zip';
  const mainHeader = uniqueHeaders[0];
  const detectedLicense = licenseText ? detectLicenseFromText(licenseText) : undefined;
  const libObj: ArduinoLibrary = {
    id: `zip_${safeId}_${Date.now()}`,
    name: libName,
    version,
    author,
    category,
    headers: uniqueHeaders,
    architectures,
    dependencies,
    ...(detectedLicense ? { license: detectedLicense } : {}),
    ...(website ? { website } : {}),
    source: 'ZIP',
    simStatus: extractedFiles.length > 0 ? 'SIMULATED' : 'STUB',
    descriptionMs: description,
    descriptionEn: description,
    installed: true,
    availableVersion: version,
    availableVersions: [version],
    isCustomZip: true,
    files: extractedFiles,
    sampleSnippet: `#include <${mainHeader}>`,
  };
  libObj.examples =
    examples.length > 0 ? examples : [buildStarterExampleForLibrary(libObj)];
  return libObj;
}

export async function parseUploadedLibraryFiles(files: File[]): Promise<ArduinoLibrary> {
  const extractedFiles: SketchFileTab[] = [];
  const headerFiles: string[] = [];
  let propsText: string | null = null;
  let licenseText: string | null = null;

  for (const file of files) {
    const base = file.name.split('/').pop() ?? file.name;
    if (/\.(h|hpp|cpp|c)$/i.test(base)) {
      const content = await file.text();
      if (!extractedFiles.some((f) => f.name.toLowerCase() === base.toLowerCase())) {
        extractedFiles.push({ name: base, content });
      }
      if (/\.(h|hpp)$/i.test(base)) {
        headerFiles.push(base);
      }
    } else if (/^library\.properties$/i.test(base)) {
      propsText = (await file.text()).replace(/\r\n/g, '\n');
      extractedFiles.push({ name: 'library.properties', content: propsText });
    } else if (/^(license|licence|copying)(?:\.(txt|md))?$/i.test(base)) {
      licenseText = (await file.text()).replace(/\r\n/g, '\n');
      extractedFiles.push({ name: base, content: licenseText });
    }
  }

  const uniqueHeaders = Array.from(new Set(headerFiles));
  if (uniqueHeaders.length === 0) {
    throw new Error('NO_HEADERS');
  }

  let libName = uniqueHeaders[0].replace(/\.(h|hpp)$/i, '');
  let version = '1.0.0';
  let author = 'Pengguna ArduinoSim';
  let description = `Library tersuai daripada fail ${uniqueHeaders.join(', ')}.`;
  let architectures: string[] = ['*'];
  let dependencies: string[] = [];

  if (propsText) {
    const getProp = (key: string): string | null => {
      const m = new RegExp(`^${key}\\s*=\\s*(.+)$`, 'mi').exec(propsText!);
      return m ? m[1].trim() : null;
    };
    libName = getProp('name') ?? libName;
    version = getProp('version') ?? version;
    author = getProp('author') ?? author;
    description = getProp('sentence') ?? getProp('paragraph') ?? description;
    const rawArch = getProp('architectures');
    if (rawArch) {
      const a = rawArch.split(',').map((s) => s.trim()).filter(Boolean);
      if (a.length > 0) architectures = a;
    }
    const rawDepends = getProp('depends');
    if (rawDepends) {
      dependencies = rawDepends.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  const safeId = libName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'custom_lib';
  const detectedLicense = licenseText ? detectLicenseFromText(licenseText) : undefined;
  const libObj: ArduinoLibrary = {
    id: `files_${safeId}_${Date.now()}`,
    name: libName,
    version,
    author,
    category: 'Custom',
    headers: uniqueHeaders,
    architectures,
    dependencies,
    ...(detectedLicense ? { license: detectedLicense } : {}),
    source: 'CUSTOM',
    simStatus: 'SIMULATED',
    descriptionMs: description,
    descriptionEn: description,
    installed: true,
    availableVersion: version,
    availableVersions: [version],
    isCustomCreated: true,
    files: extractedFiles,
    sampleSnippet: `#include <${uniqueHeaders[0]}>`,
  };
  libObj.examples = [buildStarterExampleForLibrary(libObj)];
  return libObj;
}

export function sanitizeLibraryIdentifier(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+|_+$/g, '');
  if (!cleaned) return 'MyCustomLib';
  return /^[0-9]/.test(cleaned) ? `Lib_${cleaned}` : cleaned;
}

export function buildCustomLibraryTemplate(rawName: string): {
  headerName: string;
  cppName: string;
  headerCode: string;
  cppCode: string;
} {
  const sym = sanitizeLibraryIdentifier(rawName);
  const guard = `${sym.toUpperCase()}_H`;
  const headerName = `${sym}.h`;
  const cppName = `${sym}.cpp`;

  const headerCode = `#ifndef ${guard}
#define ${guard}

#include <Arduino.h>

class ${sym} {
  public:
    ${sym}(int pin);
    void begin();
    void setHigh();
    void setLow();
    int readValue();
  private:
    int _pin;
};

int ${sym.toLowerCase()}Add(int a, int b);

#endif
`;

  const cppCode = `#include "${headerName}"

${sym}::${sym}(int pin) {
  _pin = pin;
}

void ${sym}::begin() {
  pinMode(_pin, OUTPUT);
}

void ${sym}::setHigh() {
  digitalWrite(_pin, HIGH);
}

void ${sym}::setLow() {
  digitalWrite(_pin, LOW);
}

int ${sym}::readValue() {
  return digitalRead(_pin);
}

int ${sym.toLowerCase()}Add(int a, int b) {
  return a + b;
}
`;

  return { headerName, cppName, headerCode, cppCode };
}

export interface I2cSensorLibraryPreset {
  id: string;
  name: string;
  chip: string;
  addressHex: string;
  author: string;
  descriptionEn: string;
  descriptionMs: string;
  headerName: string;
  cppName: string;
  headerCode: string;
  cppCode: string;
}

export const PRESET_I2C_LIBRARY_TEMPLATES: I2cSensorLibraryPreset[] = [
  {
    id: 'preset_mpu6050_i2c',
    name: 'MPU6050Sensor',
    chip: 'MPU6050 6-Axis IMU',
    addressHex: '0x68',
    author: 'ArduinoSim I2C Presets',
    descriptionEn: 'I2C register template for MPU6050 accelerometer, gyroscope, and WHO_AM_I check.',
    descriptionMs: 'Templat daftar I2C untuk pecutan, giroskop, dan semakan WHO_AM_I MPU6050.',
    headerName: 'MPU6050Sensor.h',
    cppName: 'MPU6050Sensor.cpp',
    headerCode: `#ifndef MPU6050_SENSOR_H
#define MPU6050_SENSOR_H

#include <Arduino.h>
#include <Wire.h>

class MPU6050Sensor {
  public:
    MPU6050Sensor(uint8_t addr = 0x68);
    bool begin();
    uint8_t readWhoAmI();
    float readAccelX();
    float readAccelY();
    float readAccelZ();
    float readGyroZ();
  private:
    uint8_t _addr;
    int16_t readReg16(uint8_t reg);
};

#endif
`,
    cppCode: `#include "MPU6050Sensor.h"

MPU6050Sensor::MPU6050Sensor(uint8_t addr) {
  _addr = addr;
}

bool MPU6050Sensor::begin() {
  Wire.begin();
  Wire.beginTransmission(_addr);
  Wire.write(0x6B); // PWR_MGMT_1
  Wire.write(0x00); // Wake up MPU6050
  return Wire.endTransmission() == 0;
}

uint8_t MPU6050Sensor::readWhoAmI() {
  Wire.beginTransmission(_addr);
  Wire.write(0x75); // WHO_AM_I
  Wire.endTransmission(false);
  Wire.requestFrom(_addr, 1);
  return Wire.available() ? Wire.read() : 0;
}

int16_t MPU6050Sensor::readReg16(uint8_t reg) {
  Wire.beginTransmission(_addr);
  Wire.write(reg);
  Wire.endTransmission(false);
  Wire.requestFrom(_addr, 2);
  if (Wire.available() < 2) return 0;
  int16_t hi = Wire.read();
  int16_t lo = Wire.read();
  return (hi << 8) | lo;
}

float MPU6050Sensor::readAccelX() { return readReg16(0x3B) / 16384.0; }
float MPU6050Sensor::readAccelY() { return readReg16(0x3D) / 16384.0; }
float MPU6050Sensor::readAccelZ() { return readReg16(0x3F) / 16384.0; }
float MPU6050Sensor::readGyroZ()  { return readReg16(0x47) / 131.0; }
`,
  },
  {
    id: 'preset_bme280_i2c',
    name: 'BME280Sensor',
    chip: 'BME280 Env (T/H/P)',
    addressHex: '0x76',
    author: 'ArduinoSim I2C Presets',
    descriptionEn: 'I2C driver template for BME280 chip_id (0xD0), ctrl_meas (0xF4), and P/T/H registers.',
    descriptionMs: 'Templat pemacu I2C untuk chip_id (0xD0), ctrl_meas (0xF4), & daftar P/T/H BME280.',
    headerName: 'BME280Sensor.h',
    cppName: 'BME280Sensor.cpp',
    headerCode: `#ifndef BME280_SENSOR_H
#define BME280_SENSOR_H

#include <Arduino.h>
#include <Wire.h>

class BME280Sensor {
  public:
    BME280Sensor(uint8_t addr = 0x76);
    bool begin();
    uint8_t readChipId();
    float readTemperatureC();
    float readHumidityPct();
    float readPressureHpa();
  private:
    uint8_t _addr;
};

#endif
`,
    cppCode: `#include "BME280Sensor.h"

BME280Sensor::BME280Sensor(uint8_t addr) {
  _addr = addr;
}

bool BME280Sensor::begin() {
  Wire.begin();
  Wire.beginTransmission(_addr);
  Wire.write(0xF4); // ctrl_meas
  Wire.write(0x27); // Normal mode, 1x oversampling
  return Wire.endTransmission() == 0;
}

uint8_t BME280Sensor::readChipId() {
  Wire.beginTransmission(_addr);
  Wire.write(0xD0); // chip_id
  Wire.endTransmission(false);
  Wire.requestFrom(_addr, 1);
  return Wire.available() ? Wire.read() : 0;
}

float BME280Sensor::readTemperatureC() {
  Wire.beginTransmission(_addr);
  Wire.write(0xFA); // temp_msb
  Wire.endTransmission(false);
  Wire.requestFrom(_addr, 2);
  if (Wire.available() < 2) return 0.0;
  int raw = (Wire.read() << 8) | Wire.read();
  return (raw / 100.0) - 40.0;
}

float BME280Sensor::readHumidityPct() {
  Wire.beginTransmission(_addr);
  Wire.write(0xFD); // hum_msb
  Wire.endTransmission(false);
  Wire.requestFrom(_addr, 2);
  if (Wire.available() < 2) return 0.0;
  int raw = (Wire.read() << 8) | Wire.read();
  return raw / 100.0;
}

float BME280Sensor::readPressureHpa() {
  Wire.beginTransmission(_addr);
  Wire.write(0xF7); // press_msb
  Wire.endTransmission(false);
  Wire.requestFrom(_addr, 2);
  if (Wire.available() < 2) return 0.0;
  int raw = (Wire.read() << 8) | Wire.read();
  return raw / 10.0;
}
`,
  },
  {
    id: 'preset_sht31_i2c',
    name: 'SHT31Sensor',
    chip: 'SHT31 Temp & Humidity',
    addressHex: '0x44',
    author: 'ArduinoSim I2C Presets',
    descriptionEn: 'I2C single-shot temperature & relative humidity library template for SHT31-D.',
    descriptionMs: 'Templat library suhu & kelembapan relatif I2C untuk sensor SHT31-D.',
    headerName: 'SHT31Sensor.h',
    cppName: 'SHT31Sensor.cpp',
    headerCode: `#ifndef SHT31_SENSOR_H
#define SHT31_SENSOR_H

#include <Arduino.h>
#include <Wire.h>

class SHT31Sensor {
  public:
    SHT31Sensor(uint8_t addr = 0x44);
    bool begin();
    float readTemperature();
    float readHumidity();
  private:
    uint8_t _addr;
};

#endif
`,
    cppCode: `#include "SHT31Sensor.h"

SHT31Sensor::SHT31Sensor(uint8_t addr) {
  _addr = addr;
}

bool SHT31Sensor::begin() {
  Wire.begin();
  Wire.beginTransmission(_addr);
  return Wire.endTransmission() == 0;
}

float SHT31Sensor::readTemperature() {
  Wire.beginTransmission(_addr);
  Wire.write(0x24);
  Wire.write(0x00);
  Wire.endTransmission();
  delay(15);
  Wire.requestFrom(_addr, 6);
  if (Wire.available() < 2) return 25.0;
  uint16_t raw = (Wire.read() << 8) | Wire.read();
  return -45.0 + 175.0 * (raw / 65535.0);
}

float SHT31Sensor::readHumidity() {
  Wire.beginTransmission(_addr);
  Wire.write(0x24);
  Wire.write(0x00);
  Wire.endTransmission();
  delay(15);
  Wire.requestFrom(_addr, 6);
  if (Wire.available() < 5) return 55.0;
  Wire.read();
  Wire.read();
  Wire.read();
  uint16_t raw = (Wire.read() << 8) | Wire.read();
  return 100.0 * (raw / 65535.0);
}
`,
  },
  {
    id: 'preset_bh1750_i2c',
    name: 'BH1750Light',
    chip: 'BH1750 Digital Lux',
    addressHex: '0x23',
    author: 'ArduinoSim I2C Presets',
    descriptionEn: 'I2C ambient light lux meter template for BH1750FVI continuous high-res mode.',
    descriptionMs: 'Templat meter cahaya lux I2C untuk BH1750FVI mod resolusi tinggi berterusan.',
    headerName: 'BH1750Light.h',
    cppName: 'BH1750Light.cpp',
    headerCode: `#ifndef BH1750_LIGHT_H
#define BH1750_LIGHT_H

#include <Arduino.h>
#include <Wire.h>

class BH1750Light {
  public:
    BH1750Light(uint8_t addr = 0x23);
    bool begin();
    float readLightLevel();
  private:
    uint8_t _addr;
};

#endif
`,
    cppCode: `#include "BH1750Light.h"

BH1750Light::BH1750Light(uint8_t addr) {
  _addr = addr;
}

bool BH1750Light::begin() {
  Wire.begin();
  Wire.beginTransmission(_addr);
  Wire.write(0x10); // Continuous High-Resolution Mode
  return Wire.endTransmission() == 0;
}

float BH1750Light::readLightLevel() {
  Wire.requestFrom(_addr, 2);
  if (Wire.available() < 2) return 0.0;
  uint16_t level = (Wire.read() << 8) | Wire.read();
  return level / 1.2;
}
`,
  },
];

export function createCustomLibraryObject(params: {
  id?: string;
  name: string;
  author?: string;
  version?: string;
  description?: string;
  headerName?: string;
  headerCode: string;
  cppName?: string;
  cppCode?: string;
}): ArduinoLibrary {
  const sym = sanitizeLibraryIdentifier(params.name);
  const displayName = params.name.trim() || sym;
  const headerName = params.headerName?.trim() || `${sym}.h`;
  const cppName = params.cppName?.trim() || `${sym}.cpp`;
  const version = params.version?.trim() || '1.0.0';
  const author = params.author?.trim() || 'Pengguna MicroControlSim';
  const desc =
    params.description?.trim() ||
    `Library tersuai '${displayName}' disimpan dalam folder libraries MicroControlSim.`;

  const props = [
    `name=${displayName}`,
    `version=${version}`,
    `author=${author}`,
    `maintainer=${author}`,
    `sentence=${desc}`,
    `paragraph=${desc}`,
    `category=Other`,
    `architectures=*`,
  ].join('\n');

  const files: SketchFileTab[] = [{ name: headerName, content: params.headerCode }];
  if (params.cppCode && params.cppCode.trim().length > 0) {
    files.push({ name: cppName, content: params.cppCode });
  }
  files.push({ name: 'library.properties', content: props });

  return {
    id: params.id || `custom_${sym.toLowerCase()}_${Date.now()}`,
    name: displayName,
    version,
    author,
    category: 'Custom',
    headers: [headerName],
    simStatus: 'SIMULATED',
    descriptionMs: desc,
    descriptionEn: desc,
    installed: true,
    availableVersion: version,
    isCustomCreated: true,
    files,
    sampleSnippet: `#include <${headerName}>`,
  };
}

export async function exportLibraryAsZip(lib: ArduinoLibrary): Promise<void> {
  const zip = new JSZip();
  const slug = sanitizeLibraryIdentifier(lib.name);
  const folder = zip.folder(slug);
  let files: SketchFileTab[] = lib.files && lib.files.length > 0 ? lib.files : [];
  if (files.length === 0) {
    const tpl = buildCustomLibraryTemplate(lib.name);
    files = [
      { name: tpl.headerName, content: tpl.headerCode },
      { name: tpl.cppName, content: tpl.cppCode },
    ];
  }
  files.forEach((f) => folder?.file(f.name, f.content));
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

