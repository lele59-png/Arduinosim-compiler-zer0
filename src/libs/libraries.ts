import JSZip from 'jszip';

export type LibrarySupportStatus = 'simulated' | 'stub' | 'unsupported';

export interface ArduinoLibrary {
  id: string;
  name: string;
  version: string;
  latestVersion: string;
  author: string;
  headers: string[];
  descriptionMs: string;
  descriptionEn: string;
  status: LibrarySupportStatus;
  installed: boolean;
  builtIn?: boolean;
  source?: 'builtin' | 'registry' | 'zip';
}

export const DEFAULT_LIBRARIES: ArduinoLibrary[] = [
  {
    id: 'servo',
    name: 'Servo',
    version: '1.2.1',
    latestVersion: '1.2.1',
    author: 'Arduino',
    headers: ['Servo.h'],
    descriptionMs: 'Kawalan motor servo RC (SG90/MG996R) sehingga 180 darjah melalui PWM.',
    descriptionEn: 'Control RC servo motors (SG90/MG996R) up to 180 degrees via PWM.',
    status: 'simulated',
    installed: true,
    builtIn: true,
    source: 'builtin',
  },
  {
    id: 'liquidcrystal',
    name: 'LiquidCrystal',
    version: '1.0.7',
    latestVersion: '1.0.7',
    author: 'Arduino',
    headers: ['LiquidCrystal.h'],
    descriptionMs: 'Paparan aksara LCD 16x2 dalam mod selari 4-bit atau 8-bit.',
    descriptionEn: 'Drive 16x2 character LCD displays in parallel 4-bit or 8-bit mode.',
    status: 'simulated',
    installed: true,
    builtIn: true,
    source: 'builtin',
  },
  {
    id: 'liquidcrystal_i2c',
    name: 'LiquidCrystal_I2C',
    version: '1.1.2',
    latestVersion: '1.1.4',
    author: 'Frank de Brabander',
    headers: ['LiquidCrystal_I2C.h'],
    descriptionMs: 'Paparan LCD 16x2 melalui bas I2C (PCF8574) dengan hanya 2 wayar SDA/SCL.',
    descriptionEn: 'Drive 16x2 LCD displays over I2C (PCF8574) using only SDA/SCL.',
    status: 'simulated',
    installed: true,
    source: 'registry',
  },
  {
    id: 'wire',
    name: 'Wire',
    version: '1.0.0',
    latestVersion: '1.0.0',
    author: 'Arduino',
    headers: ['Wire.h'],
    descriptionMs: 'Protokol komunikasi bersiri I2C / TWI (Two-Wire Interface).',
    descriptionEn: 'I2C / TWI (Two-Wire Interface) synchronous serial bus.',
    status: 'simulated',
    installed: true,
    builtIn: true,
    source: 'builtin',
  },
  {
    id: 'spi',
    name: 'SPI',
    version: '1.0.0',
    latestVersion: '1.0.0',
    author: 'Arduino',
    headers: ['SPI.h'],
    descriptionMs: 'Komunikasi bas pantas Serial Peripheral Interface (MOSI, MISO, SCK, SS).',
    descriptionEn: 'High-speed Serial Peripheral Interface (MOSI, MISO, SCK, SS).',
    status: 'simulated',
    installed: true,
    builtIn: true,
    source: 'builtin',
  },
  {
    id: 'adafruit_gfx',
    name: 'Adafruit_GFX',
    version: '1.11.9',
    latestVersion: '1.11.11',
    author: 'Adafruit',
    headers: ['Adafruit_GFX.h'],
    descriptionMs: 'Teras grafik untuk melukis teks, piksel, garis, dan bentuk pada OLED/TFT.',
    descriptionEn: 'Core graphics primitives for text, pixels, lines, and shapes on OLED/TFT.',
    status: 'simulated',
    installed: true,
    source: 'registry',
  },
  {
    id: 'adafruit_ssd1306',
    name: 'Adafruit_SSD1306',
    version: '2.5.9',
    latestVersion: '2.5.13',
    author: 'Adafruit',
    headers: ['Adafruit_SSD1306.h'],
    descriptionMs: 'Pemacu paparan OLED I2C/SPI 128x64 dengan penimbal piksel langsung.',
    descriptionEn: 'Driver for 128x64 I2C/SPI OLED displays with live pixel framebuffer.',
    status: 'simulated',
    installed: true,
    source: 'registry',
  },
  {
    id: 'dht_sensor',
    name: 'DHT sensor library',
    version: '1.4.6',
    latestVersion: '1.4.6',
    author: 'Adafruit',
    headers: ['DHT.h', 'DHT_U.h'],
    descriptionMs: 'Bacaan suhu (°C/°F) dan kelembapan (%) daripada sensor DHT11/DHT22.',
    descriptionEn: 'Read temperature (°C/°F) and humidity (%) from DHT11/DHT22 sensors.',
    status: 'simulated',
    installed: true,
    source: 'registry',
  },
  {
    id: 'newping',
    name: 'NewPing',
    version: '1.9.7',
    latestVersion: '1.9.7',
    author: 'Tim Eckel',
    headers: ['NewPing.h'],
    descriptionMs: 'Pengukuran jarak ultrasonik HC-SR04 yang pantas (ping_cm()).',
    descriptionEn: 'Fast HC-SR04 ultrasonic distance measurement (ping_cm()).',
    status: 'simulated',
    installed: false,
    source: 'registry',
  },
  {
    id: 'mfrc522',
    name: 'MFRC522',
    version: '1.4.11',
    latestVersion: '1.4.11',
    author: 'GithubCommunity',
    headers: ['MFRC522.h'],
    descriptionMs: 'Pembaca kad RFID 13.56MHz RC522 melalui bas SPI.',
    descriptionEn: '13.56MHz RC522 RFID card reader over SPI bus.',
    status: 'simulated',
    installed: true,
    source: 'registry',
  },
  {
    id: 'keypad',
    name: 'Keypad',
    version: '3.1.1',
    latestVersion: '3.1.1',
    author: 'Mark Stanley',
    headers: ['Keypad.h'],
    descriptionMs: 'Imbasan matriks kekunci 4x4 dan 4x3 untuk input PIN/menu.',
    descriptionEn: '4x4 and 4x3 matrix keypad scanning for PIN/menu entry.',
    status: 'simulated',
    installed: true,
    source: 'registry',
  },
  {
    id: 'irremote',
    name: 'IRremote',
    version: '4.3.1',
    latestVersion: '4.4.0',
    author: 'shirriff',
    headers: ['IRremote.h', 'IRremote.hpp'],
    descriptionMs: 'Penyahkodan isyarat inframerah NEC daripada penerima VS1838B.',
    descriptionEn: 'NEC infrared signal decoding from VS1838B receiver.',
    status: 'simulated',
    installed: true,
    source: 'registry',
  },
  {
    id: 'arduinojson',
    name: 'ArduinoJson',
    version: '7.1.0',
    latestVersion: '7.2.1',
    author: 'Benoit Blanchon',
    headers: ['ArduinoJson.h'],
    descriptionMs: 'Penghuraian dan serialisasi JSON cekap memori untuk IoT (Stub API).',
    descriptionEn: 'Memory-efficient JSON parsing and serialization for IoT (API Stub).',
    status: 'stub',
    installed: false,
    source: 'registry',
  },
  {
    id: 'fastled',
    name: 'FastLED',
    version: '3.7.0',
    latestVersion: '3.7.8',
    author: 'Daniel Garcia',
    headers: ['FastLED.h'],
    descriptionMs: 'Kawalan jalur LED beralamat WS2812B/NeoPixel (Stub API tanpa pemasaan masa nyata).',
    descriptionEn: 'WS2812B/NeoPixel addressable LED control (API Stub without cycle-exact timing).',
    status: 'stub',
    installed: false,
    source: 'registry',
  },
  {
    id: 'wifi_esp',
    name: 'WiFi (ESP32/ESP8266)',
    version: '2.0.0',
    latestVersion: '2.0.0',
    author: 'Espressif',
    headers: ['WiFi.h', 'ESP8266WiFi.h'],
    descriptionMs: 'Rangkaian WiFi perkakasan ESP32/ESP8266 memerlukan perkakasan sebenar atau pelayan jauh.',
    descriptionEn: 'ESP32/ESP8266 hardware WiFi stack requires physical hardware or remote compile.',
    status: 'unsupported',
    installed: false,
    source: 'registry',
  },
];

export function detectIncludesInCode(code: string): string[] {
  const regex = /^\s*#include\s*[<"]([^>"]+)[>"]/gm;
  const headers = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(code)) !== null) {
    headers.add(match[1].trim());
  }
  return Array.from(headers);
}

export function findLibrariesForIncludes(
  includes: string[],
  libraries: ArduinoLibrary[]
): {
  header: string;
  library?: ArduinoLibrary;
}[] {
  return includes.map((header) => {
    const library = libraries.find((lib) =>
      lib.headers.some((h) => h.toLowerCase() === header.toLowerCase())
    );
    return { header, library };
  });
}

export async function parseLibraryZip(file: File): Promise<ArduinoLibrary> {
  const zip = await JSZip.loadAsync(file);
  const paths = Object.keys(zip.files).filter((p) => !zip.files[p].dir);

  const headerFiles = paths.filter((p) => p.endsWith('.h') || p.endsWith('.hpp'));
  if (headerFiles.length === 0) {
    throw new Error('NO_HEADERS');
  }

  let name = file.name.replace(/\.zip$/i, '').replace(/-[\d.]+$/, '');
  let version = '1.0.0';
  let author = 'Custom (.zip)';
  let description = 'Library dipasang daripada arkib .zip tempatan.';

  const propsPath = paths.find((p) => p.endsWith('library.properties'));
  if (propsPath) {
    const propsText = await zip.files[propsPath].async('string');
    const getProp = (key: string) => {
      const m = propsText.match(new RegExp(`^${key}\\s*=\\s*(.+)$`, 'm'));
      return m ? m[1].trim() : undefined;
    };
    name = getProp('name') || name;
    version = getProp('version') || version;
    author = getProp('author') || author;
    description = getProp('sentence') || getProp('paragraph') || description;
  }

  const headers = Array.from(
    new Set(
      headerFiles
        .map((p) => p.split('/').pop() || '')
        .filter(Boolean)
    )
  ).slice(0, 6);

  return {
    id: `zip_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`,
    name,
    version,
    latestVersion: version,
    author,
    headers,
    descriptionMs: description,
    descriptionEn: description,
    status: 'stub',
    installed: true,
    source: 'zip',
  };
}
