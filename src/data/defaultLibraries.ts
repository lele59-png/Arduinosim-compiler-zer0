import JSZip from 'jszip';
import type { ArduinoLibrary, SketchFileTab } from '../types/models';

export const DEFAULT_LIBRARIES: ArduinoLibrary[] = [
  {
    id: 'servo',
    name: 'Servo',
    version: '1.2.1',
    author: 'Arduino',
    category: 'Actuators',
    headers: ['Servo.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Kawalan motor servo RC (SG90/MG996R) sehingga 180 darjah melalui PWM.',
    descriptionEn: 'Control RC servo motors (SG90/MG996R) up to 180 degrees via PWM.',
    installed: true,
    availableVersion: '1.2.1',
    sampleSnippet: '#include <Servo.h>\nServo s; s.attach(9); s.write(90);',
  },
  {
    id: 'liquidcrystal',
    name: 'LiquidCrystal',
    version: '1.0.7',
    author: 'Arduino',
    category: 'Display',
    headers: ['LiquidCrystal.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Paparan aksara LCD 16x2 dalam mod selari 4-bit atau 8-bit.',
    descriptionEn: 'Drive 16x2 character LCD displays in parallel 4-bit or 8-bit mode.',
    installed: true,
    availableVersion: '1.0.7',
    sampleSnippet: '#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);',
  },
  {
    id: 'liquidcrystal_i2c',
    name: 'LiquidCrystal_I2C',
    version: '1.1.2',
    author: 'Frank de Brabander',
    category: 'Display',
    headers: ['LiquidCrystal_I2C.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Paparan LCD 16x2 melalui bas I2C (PCF8574) dengan hanya 2 wayar SDA/SCL.',
    descriptionEn: 'Drive 16x2 LCD displays over I2C (PCF8574) using only SDA/SCL.',
    installed: true,
    availableVersion: '1.1.4',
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
    descriptionMs: 'Protokol komunikasi bersiri I2C / TWI (Two-Wire Interface).',
    descriptionEn: 'I2C / TWI (Two-Wire Interface) synchronous serial bus.',
    installed: true,
    availableVersion: '1.0.0',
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
    descriptionMs: 'Komunikasi bas pantas Serial Peripheral Interface (MOSI, MISO, SCK, SS).',
    descriptionEn: 'High-speed Serial Peripheral Interface (MOSI, MISO, SCK, SS).',
    installed: true,
    availableVersion: '1.0.0',
    sampleSnippet: '#include <SPI.h>\nSPI.begin();',
  },
  {
    id: 'adafruit_gfx',
    name: 'Adafruit_GFX',
    version: '1.11.9',
    author: 'Adafruit',
    category: 'Display',
    headers: ['Adafruit_GFX.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Teras grafik untuk melukis teks, piksel, garis, dan bentuk pada OLED/TFT.',
    descriptionEn: 'Core graphics primitives for text, pixels, lines, and shapes on OLED/TFT.',
    installed: true,
    availableVersion: '1.11.11',
    sampleSnippet: '#include <Adafruit_GFX.h>',
  },
  {
    id: 'adafruit_ssd1306',
    name: 'Adafruit_SSD1306',
    version: '2.5.9',
    author: 'Adafruit',
    category: 'Display',
    headers: ['Adafruit_SSD1306.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Pemacu paparan OLED I2C/SPI 128x64 dengan penimbal piksel langsung, gambar bitmap, & animasi.',
    descriptionEn: 'Driver for 128x64 I2C/SPI OLED displays with pixel framebuffer, bitmaps, & animation.',
    installed: true,
    availableVersion: '2.5.13',
    sampleSnippet: '#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(128, 64, &Wire, -1);',
  },
  {
    id: 'adafruit_ili9341',
    name: 'Adafruit_ILI9341 & TFT_eSPI',
    version: '1.6.1',
    author: 'Adafruit / Bodmer',
    category: 'Display',
    headers: ['Adafruit_ILI9341.h', 'TFT_eSPI.h', 'Adafruit_ST7735.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Pemacu paparan warna TFT 320x240 RGB565 dengan teks, bentuk, imej & bingkai video.',
    descriptionEn: 'Color TFT 320x240 RGB565 display driver supporting text, shapes, images & video frames.',
    installed: true,
    availableVersion: '1.6.1',
    sampleSnippet: '#include <Adafruit_ILI9341.h>\nAdafruit_ILI9341 tft = Adafruit_ILI9341(10, 9);',
  },
  {
    id: 'u8g2',
    name: 'U8g2',
    version: '2.35.9',
    author: 'olikraus',
    category: 'Display',
    headers: ['U8g2lib.h', 'U8x8lib.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Pustaka grafik monokrom untuk OLED SSD1306 dengan drawStr, drawXBMP, & penimbal penuh.',
    descriptionEn: 'Monochrome graphics library for SSD1306 OLED with drawStr, drawXBMP, & framebuffers.',
    installed: true,
    availableVersion: '2.35.9',
    sampleSnippet: '#include <U8g2lib.h>\nU8G2_SSD1306_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0);',
  },
  {
    id: 'dht_sensor',
    name: 'DHT sensor library',
    version: '1.4.6',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['DHT.h', 'DHT_U.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Bacaan suhu (°C/°F) dan kelembapan (%) daripada sensor DHT11/DHT22.',
    descriptionEn: 'Read temperature (°C/°F) and humidity (%) from DHT11/DHT22 sensors.',
    installed: true,
    availableVersion: '1.4.6',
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
    descriptionMs: 'Pengukuran jarak ultrasonik HC-SR04 yang pantas (ping_cm()).',
    descriptionEn: 'Fast HC-SR04 ultrasonic distance measurement (ping_cm()).',
    installed: true,
    availableVersion: '1.9.7',
    sampleSnippet: '#include <NewPing.h>\nNewPing sonar(9, 10, 400);',
  },
  {
    id: 'mfrc522',
    name: 'MFRC522',
    version: '1.4.11',
    author: 'GithubCommunity',
    category: 'Sensors',
    headers: ['MFRC522.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Pembaca kad RFID 13.56MHz RC522 melalui bas SPI.',
    descriptionEn: '13.56MHz RC522 RFID card reader over SPI bus.',
    installed: true,
    availableVersion: '1.4.11',
    sampleSnippet: '#include <MFRC522.h>\nMFRC522 rfid(10, 9);',
  },
  {
    id: 'keypad',
    name: 'Keypad',
    version: '3.1.1',
    author: 'Mark Stanley',
    category: 'Input',
    headers: ['Keypad.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Imbasan matriks kekunci 4x4 dan 4x3 untuk input PIN/menu.',
    descriptionEn: '4x4 and 4x3 matrix keypad scanning for PIN/menu entry.',
    installed: true,
    availableVersion: '3.1.1',
    sampleSnippet: '#include <Keypad.h>',
  },
  {
    id: 'irremote',
    name: 'IRremote',
    version: '4.3.1',
    author: 'shirriff',
    category: 'Sensors',
    headers: ['IRremote.h', 'IRremote.hpp'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Penyahkodan isyarat inframerah NEC daripada penerima VS1838B.',
    descriptionEn: 'NEC infrared signal decoding from VS1838B receiver.',
    installed: true,
    availableVersion: '4.4.0',
    sampleSnippet: '#include <IRremote.h>',
  },
  {
    id: 'wifi_esp',
    name: 'WiFi (Virtual AP/STA + HTTP Sim)',
    version: '2.0.0',
    author: 'Espressif / Virtual Sim',
    category: 'Communication',
    headers: ['WiFi.h', 'ESP8266WiFi.h', 'HTTPClient.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Simulasi protokol Wi-Fi AP/Station & HTTP maya (bukan radio perkakasan sebenar).',
    descriptionEn: 'Virtual Wi-Fi AP/Station & HTTP protocol simulation (not physical hardware RF radio).',
    installed: true,
    availableVersion: '2.0.0',
    sampleSnippet: '#include <WiFi.h>\nWiFi.begin("StudioWiFi", "12345678");',
  },
  {
    id: 'pubsubclient',
    name: 'PubSubClient (Virtual MQTT)',
    version: '2.8.0',
    author: 'Nick OLeary',
    category: 'Communication',
    headers: ['PubSubClient.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Broker MQTT maya untuk publish/subscribe topik IoT antara peranti simulasi.',
    descriptionEn: 'Virtual MQTT broker for IoT topic publish/subscribe simulation.',
    installed: true,
    availableVersion: '2.8.0',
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
    descriptionMs: 'Simulasi Bluetooth Classic SPP & BLE GATT maya untuk penemuan peranti & paket.',
    descriptionEn: 'Virtual Bluetooth Classic SPP & BLE GATT device discovery and packet simulation.',
    installed: true,
    availableVersion: '2.0.0',
    sampleSnippet: '#include <BluetoothSerial.h>\nBluetoothSerial SerialBT;\nSerialBT.begin("ESP32_Sim");',
  },
  {
    id: 'arduinojson',
    name: 'ArduinoJson',
    version: '7.1.0',
    author: 'Benoit Blanchon',
    category: 'Data',
    headers: ['ArduinoJson.h'],
    simStatus: 'STUB',
    descriptionMs: 'Penghuraian dan serialisasi JSON cekap memori untuk IoT (Stub API).',
    descriptionEn: 'Memory-efficient JSON parsing and serialization for IoT (API Stub).',
    installed: true,
    availableVersion: '7.2.1',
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
    descriptionMs: 'Kawalan jalur LED beralamat WS2812B/NeoPixel (Stub API tanpa pemasaan masa nyata).',
    descriptionEn: 'WS2812B/NeoPixel addressable LED control (API Stub without cycle-exact timing).',
    installed: true,
    availableVersion: '3.7.8',
    sampleSnippet: '#include <FastLED.h>',
  },
  {
    id: 'adafruit_bme280',
    name: 'Adafruit BME280 Library',
    version: '2.2.4',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_BME280.h', 'Adafruit_Sensor.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Bacaan suhu (°C), kelembapan (%), dan tekanan udara (hPa) melalui I2C untuk ESP32.',
    descriptionEn: 'Read temperature (°C), humidity (%), and barometric pressure (hPa) over I2C for ESP32.',
    installed: true,
    availableVersion: '2.2.4',
    sampleSnippet: '#include <Adafruit_BME280.h>\nAdafruit_BME280 bme;\nbme.begin(0x76);',
  },
  {
    id: 'adafruit_neopixel',
    name: 'Adafruit NeoPixel',
    version: '1.12.2',
    author: 'Adafruit',
    category: 'Display',
    headers: ['Adafruit_NeoPixel.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Kawalan LED RGB beralamat WS2812B (NeoPixel) dengan pilihan warna 24-bit.',
    descriptionEn: 'Control WS2812B NeoPixel addressable RGB LEDs with 24-bit color.',
    installed: true,
    availableVersion: '1.12.3',
    sampleSnippet: '#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel pixels(1, 5, NEO_GRB + NEO_KHZ800);',
  },
  {
    id: 'adafruit_mpu6050',
    name: 'Adafruit MPU6050',
    version: '2.2.6',
    author: 'Adafruit',
    category: 'Sensors',
    headers: ['Adafruit_MPU6050.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Bacaan pecutan 3-paksi & giroskop MPU6050 melalui bas I2C ESP32.',
    descriptionEn: '3-axis accelerometer and gyroscope telemetry over I2C for ESP32.',
    installed: true,
    availableVersion: '2.2.6',
    sampleSnippet: '#include <Adafruit_MPU6050.h>\nAdafruit_MPU6050 mpu;',
  },
  {
    id: 'ledcontrol_max7219',
    name: 'LedControl (MAX7219 8x8 Matrix)',
    version: '1.0.6',
    author: 'Eberhard Fahle',
    category: 'Display',
    headers: ['LedControl.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Kawalan matriks LED 8x8 MAX7219 baris demi baris dan LED individu.',
    descriptionEn: 'Drive MAX7219 8x8 LED matrix displays with row, column, and pixel control.',
    installed: true,
    availableVersion: '1.0.6',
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
    descriptionMs: 'Paparan 4-digit 7-segmen TM1637 dengan sokongan nombor desimal dan titik bertindih.',
    descriptionEn: 'Control TM1637 4-digit 7-segment displays with decimal numbers and raw segments.',
    installed: true,
    availableVersion: '1.2.0',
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
    descriptionMs: 'Bacaan suhu digital ketepatan tinggi sensor DS18B20 melalui bas 1-Wire.',
    descriptionEn: 'Read precision digital temperature from DS18B20 sensors over 1-Wire bus.',
    installed: true,
    availableVersion: '3.9.1',
    sampleSnippet: '#include <OneWire.h>\n#include <DallasTemperature.h>',
  },
  {
    id: 'rtclib_ds3231',
    name: 'RTClib (DS3231 / DS1307)',
    version: '2.1.4',
    author: 'Adafruit',
    category: 'Data Storage',
    headers: ['RTClib.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Jam masa nyata DS3231 I2C dengan objek DateTime (tahun, bulan, hari, jam, minit, saat).',
    descriptionEn: 'DS3231 I2C real-time clock library with DateTime year/month/day/hour/minute/second.',
    installed: true,
    availableVersion: '2.1.4',
    sampleSnippet: '#include <RTClib.h>\nRTC_DS3231 rtc;',
  },
  {
    id: 'bh1750_lux',
    name: 'BH1750 Digital Light Sensor',
    version: '1.3.0',
    author: 'Christopher Laws',
    category: 'Sensors',
    headers: ['BH1750.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Bacaan keamatan cahaya dalam unit Lux melalui I2C (0x23) untuk BH1750.',
    descriptionEn: 'Digital ambient light intensity measurement in Lux over I2C (0x23) for BH1750.',
    installed: true,
    availableVersion: '1.3.0',
    sampleSnippet: '#include <BH1750.h>\nBH1750 lightMeter;',
  },
  {
    id: 'sd_fat_spi',
    name: 'SD (MicroSD SPI Storage)',
    version: '1.2.4',
    author: 'Arduino',
    category: 'Data Storage',
    headers: ['SD.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Baca dan tulis fail log pada modul kad MicroSD SPI maya.',
    descriptionEn: 'Read and write log files to a virtual SPI MicroSD card module.',
    installed: true,
    availableVersion: '1.2.4',
    sampleSnippet: '#include <SD.h>\nSD.begin(10);',
  },
  {
    id: 'tinygps_plus',
    name: 'TinyGPSPlus (NEO-6M GPS)',
    version: '1.0.3',
    author: 'Mikal Hart',
    category: 'Sensors',
    headers: ['TinyGPSPlus.h', 'TinyGPS++.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Penghuraian koordinat latitud, longitud, satelit, dan kelajuan daripada modul GPS NEO-6M.',
    descriptionEn: 'Parse GPS latitude, longitude, satellites, and speed from NEO-6M receivers.',
    installed: true,
    availableVersion: '1.0.3',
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
    descriptionMs: 'Penjejakan kedudukan langkah pengekod putar kuadratur KY-040.',
    descriptionEn: 'Quadrature rotary encoder step tracking for KY-040 modules.',
    installed: true,
    availableVersion: '1.4.4',
    sampleSnippet: '#include <Encoder.h>\nEncoder myEnc(2, 3);',
  },
  {
    id: 'lora_sx1278',
    name: 'LoRa (SX1278 / SX1276)',
    version: '0.8.0',
    author: 'Sandeep Mistry',
    category: 'Communication',
    headers: ['LoRa.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Komunikasi radio jarak jauh LoRa (433/868/915 MHz) SPI untuk paket & RSSI maya.',
    descriptionEn: 'Long-range LoRa (433/868/915 MHz) SPI packet radio transmission and RSSI telemetry.',
    installed: true,
    availableVersion: '0.8.0',
    sampleSnippet: '#include <LoRa.h>\nLoRa.begin(433E6);',
  },
  {
    id: 'espnow_webserver',
    name: 'ESP-NOW, WebServer & UDP (ESP32/ESP8266)',
    version: '2.0.0',
    author: 'Espressif / Virtual Sim',
    category: 'Communication',
    headers: ['esp_now.h', 'WebServer.h', 'ESP8266WebServer.h', 'WiFiUdp.h'],
    simStatus: 'SIMULATED',
    descriptionMs: 'Komunikasi peer-to-peer ESP-NOW antara beberapa ESP32, pelayan web HTTP & paket UDP.',
    descriptionEn: 'Multi-ESP32 ESP-NOW peer-to-peer messaging, HTTP WebServer routing, and WiFiUDP packets.',
    installed: true,
    availableVersion: '2.0.0',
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
    descriptionMs: 'Port bersiri UART perisian pada mana-mana pin GPIO untuk modul GSM SIM800L & GPS NEO-6M.',
    descriptionEn: 'Software UART serial port on GPIO pins for GSM SIM800L AT commands and NEO-6M GPS.',
    installed: true,
    availableVersion: '1.0.0',
    sampleSnippet: '#include <SoftwareSerial.h>\nSoftwareSerial sim800(7, 8);',
  },
];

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
      let cleanedRel = rel.replace(/^src\//i, '');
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
        headerCandidates.push(cleanedRel);
      }
    } else if (/^library\.properties$/i.test(base)) {
      propsText = (await item.contentPromise()).replace(/\r\n/g, '\n');
      if (!seenFilePaths.has('library.properties')) {
        seenFilePaths.add('library.properties');
        extractedFiles.push({ name: 'library.properties', content: propsText });
      }
    }
  }

  let libName = file.name.replace(/\.zip$/i, '').replace(/-[\d.]+(?:-[a-z0-9]+)?$/i, '').replace(/-(master|main)$/i, '');
  let version = '1.0.0';
  let author = 'Custom (.zip)';
  let category = 'Custom';
  let description = 'Library dipasang daripada arkib .zip dan disimpan dalam folder bersama.';
  let propsIncludes: string[] = [];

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
    const rawIncludes = getProp('includes');
    if (rawIncludes) {
      propsIncludes = rawIncludes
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
  return {
    id: `zip_${safeId}_${Date.now()}`,
    name: libName,
    version,
    author,
    category,
    headers: uniqueHeaders,
    simStatus: extractedFiles.length > 0 ? 'SIMULATED' : 'STUB',
    descriptionMs: description,
    descriptionEn: description,
    installed: true,
    availableVersion: version,
    isCustomZip: true,
    files: extractedFiles,
    ...(examples.length > 0 ? { examples } : {}),
    sampleSnippet: `#include <${mainHeader}>`,
  };
}

export async function parseUploadedLibraryFiles(files: File[]): Promise<ArduinoLibrary> {
  const extractedFiles: SketchFileTab[] = [];
  const headerFiles: string[] = [];
  let propsText: string | null = null;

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

  if (propsText) {
    const getProp = (key: string): string | null => {
      const m = new RegExp(`^${key}\\s*=\\s*(.+)$`, 'mi').exec(propsText!);
      return m ? m[1].trim() : null;
    };
    libName = getProp('name') ?? libName;
    version = getProp('version') ?? version;
    author = getProp('author') ?? author;
    description = getProp('sentence') ?? getProp('paragraph') ?? description;
  }

  const safeId = libName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'custom_lib';
  return {
    id: `files_${safeId}_${Date.now()}`,
    name: libName,
    version,
    author,
    category: 'Custom',
    headers: uniqueHeaders,
    simStatus: 'SIMULATED',
    descriptionMs: description,
    descriptionEn: description,
    installed: true,
    availableVersion: version,
    isCustomCreated: true,
    files: extractedFiles,
    sampleSnippet: `#include <${uniqueHeaders[0]}>`,
  };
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
  const author = params.author?.trim() || 'Pengguna ArduinoSim';
  const desc =
    params.description?.trim() ||
    `Library tersuai '${displayName}' disimpan dalam folder libraries ArduinoSim Droid.`;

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

