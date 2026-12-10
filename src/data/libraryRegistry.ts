import { Capacitor } from '@capacitor/core';
import { AppUpdaterNative } from '../hardware/releaseDownloader';
import type {
  ArduinoLibrary,
  BoardDefinition,
  DependencyDiagnosticReport,
  LibraryArchMismatch,
  LibraryVersionConflict,
} from '../types/models';
import {
  detectIncludesInCode,
  findLibraryForHeader,
  matchesLibraryHeader,
  normalizeHeaderPath,
  parseLibraryZip,
} from './defaultLibraries';
import { resolveBoardArchitectureToken } from './boardPackages';
import { findCoreVirtualHeader } from './coreHeaders';

export const OFFICIAL_LIBRARY_INDEX_GZ_URL =
  'https://downloads.arduino.cc/libraries/library_index.json.gz';
export const OFFICIAL_LIBRARY_INDEX_JSON_URL =
  'https://downloads.arduino.cc/libraries/library_index.json';

export interface RegistryLibraryRelease {
  version: string;
  url: string;
  archiveFileName?: string;
  size?: number;
  checksum?: string;
  architectures: string[];
  dependencies: string[];
}

export interface RegistryLibraryEntry {
  name: string;
  author: string;
  maintainer?: string;
  category: string;
  sentence: string;
  paragraph?: string;
  website?: string;
  repository?: string;
  license?: string;
  types?: string[];
  architectures: string[];
  dependencies: string[];
  headers: string[];
  latestVersion: string;
  versions: string[];
  releases: Record<string, RegistryLibraryRelease>;
  simStatus: 'SIMULATED' | 'STUB' | 'UNSUPPORTED';
  source: 'CURATED' | 'ARDUINO_REGISTRY' | 'CLI';
}

/**
 * Curated offline + online registry catalog covering official Arduino, Adafruit,
 * Espressif, ESP32, ESP8266, STM32, RP2040, sensors, displays, LEDs, motors,
 * robotics, IoT, Wi-Fi, BLE, MQTT, RFID, NFC, camera, audio, storage & CAN/ModBus.
 */
export const CURATED_ECOSYSTEM_REGISTRY: RegistryLibraryEntry[] = [
  {
    name: 'Adafruit BusIO',
    author: 'Adafruit',
    category: 'Communication',
    sentence: 'Helper library for abstracting away I2C, SPI & register transactions.',
    website: 'https://github.com/adafruit/Adafruit_BusIO',
    repository: 'https://github.com/adafruit/Adafruit_BusIO',
    license: 'MIT',
    architectures: ['*'],
    dependencies: [],
    headers: ['Adafruit_I2CDevice.h', 'Adafruit_SPIDevice.h', 'Adafruit_BusIO_Register.h'],
    latestVersion: '1.17.4',
    versions: ['1.17.4', '1.17.0', '1.16.2'],
    releases: {
      '1.17.4': {
        version: '1.17.4',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_BusIO-1.17.4.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'SIMULATED',
    source: 'CURATED',
  },
  {
    name: 'Adafruit Unified Sensor',
    author: 'Adafruit',
    category: 'Sensors',
    sentence: 'Required for all Adafruit Unified Sensor based libraries.',
    website: 'https://github.com/adafruit/Adafruit_Sensor',
    repository: 'https://github.com/adafruit/Adafruit_Sensor',
    license: 'Apache-2.0',
    architectures: ['*'],
    dependencies: [],
    headers: ['Adafruit_Sensor.h'],
    latestVersion: '1.1.15',
    versions: ['1.1.15', '1.1.14'],
    releases: {
      '1.1.15': {
        version: '1.1.15',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_Sensor-1.1.15.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'SIMULATED',
    source: 'CURATED',
  },
  {
    name: 'Adafruit GFX Library',
    author: 'Adafruit',
    category: 'Display',
    sentence: 'Adafruit GFX graphics core library for all Adafruit displays.',
    website: 'https://github.com/adafruit/Adafruit-GFX-Library',
    repository: 'https://github.com/adafruit/Adafruit-GFX-Library',
    license: 'BSD-3-Clause',
    architectures: ['*'],
    dependencies: ['Adafruit BusIO'],
    headers: ['Adafruit_GFX.h', 'gfxfont.h'],
    latestVersion: '1.11.11',
    versions: ['1.11.11', '1.11.9', '1.11.5'],
    releases: {
      '1.11.11': {
        version: '1.11.11',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_GFX_Library-1.11.11.zip',
        architectures: ['*'],
        dependencies: ['Adafruit BusIO'],
      },
    },
    simStatus: 'SIMULATED',
    source: 'CURATED',
  },
  {
    name: 'Adafruit SSD1306',
    author: 'Adafruit',
    category: 'Display',
    sentence: 'SSD1306 OLED driver library for monochrome 128x64 and 128x32 displays.',
    website: 'https://github.com/adafruit/Adafruit_SSD1306',
    repository: 'https://github.com/adafruit/Adafruit_SSD1306',
    license: 'BSD-3-Clause',
    architectures: ['*'],
    dependencies: ['Adafruit GFX Library', 'Adafruit BusIO'],
    headers: ['Adafruit_SSD1306.h'],
    latestVersion: '2.5.13',
    versions: ['2.5.13', '2.5.9'],
    releases: {
      '2.5.13': {
        version: '2.5.13',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_SSD1306-2.5.13.zip',
        architectures: ['*'],
        dependencies: ['Adafruit GFX Library'],
      },
    },
    simStatus: 'SIMULATED',
    source: 'CURATED',
  },
  {
    name: 'Adafruit VL53L0X',
    author: 'Adafruit',
    category: 'Sensors',
    sentence: 'Time-of-Flight laser ranging distance sensor over I2C.',
    website: 'https://github.com/adafruit/Adafruit_VL53L0X',
    repository: 'https://github.com/adafruit/Adafruit_VL53L0X',
    license: 'MIT',
    architectures: ['*'],
    dependencies: ['Adafruit BusIO'],
    headers: ['Adafruit_VL53L0X.h'],
    latestVersion: '1.2.4',
    versions: ['1.2.4', '1.2.2'],
    releases: {
      '1.2.4': {
        version: '1.2.4',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_VL53L0X-1.2.4.zip',
        architectures: ['*'],
        dependencies: ['Adafruit BusIO'],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'Adafruit INA219',
    author: 'Adafruit',
    category: 'Sensors',
    sentence: 'INA219 high-side current, voltage, and power I2C sensor library.',
    website: 'https://github.com/adafruit/Adafruit_INA219',
    repository: 'https://github.com/adafruit/Adafruit_INA219',
    license: 'BSD-3-Clause',
    architectures: ['*'],
    dependencies: ['Adafruit BusIO'],
    headers: ['Adafruit_INA219.h'],
    latestVersion: '1.2.3',
    versions: ['1.2.3'],
    releases: {
      '1.2.3': {
        version: '1.2.3',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_INA219-1.2.3.zip',
        architectures: ['*'],
        dependencies: ['Adafruit BusIO'],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'Adafruit ADS1X15',
    author: 'Adafruit',
    category: 'Sensors',
    sentence: 'Driver for ADS1015 12-bit and ADS1115 16-bit I2C precision ADCs.',
    website: 'https://github.com/adafruit/Adafruit_ADS1X15',
    repository: 'https://github.com/adafruit/Adafruit_ADS1X15',
    license: 'BSD-3-Clause',
    architectures: ['*'],
    dependencies: ['Adafruit BusIO'],
    headers: ['Adafruit_ADS1X15.h'],
    latestVersion: '2.5.0',
    versions: ['2.5.0'],
    releases: {
      '2.5.0': {
        version: '2.5.0',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_ADS1X15-2.5.0.zip',
        architectures: ['*'],
        dependencies: ['Adafruit BusIO'],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'Adafruit PN532',
    author: 'Adafruit',
    category: 'Communication',
    sentence: 'PN532 NFC/RFID 13.56MHz reader/writer library (I2C/SPI/HSU).',
    website: 'https://github.com/adafruit/Adafruit-PN532',
    repository: 'https://github.com/adafruit/Adafruit-PN532',
    license: 'BSD-3-Clause',
    architectures: ['*'],
    dependencies: ['Adafruit BusIO'],
    headers: ['Adafruit_PN532.h'],
    latestVersion: '1.3.4',
    versions: ['1.3.4', '1.3.3'],
    releases: {
      '1.3.4': {
        version: '1.3.4',
        url: 'https://downloads.arduino.cc/libraries/github.com/adafruit/Adafruit_PN532-1.3.4.zip',
        architectures: ['*'],
        dependencies: ['Adafruit BusIO'],
      },
    },
    simStatus: 'UNSUPPORTED',
    source: 'CURATED',
  },
  {
    name: 'ArduinoJson',
    author: 'Benoit Blanchon',
    category: 'Data Processing',
    sentence: 'An efficient and elegant JSON library for embedded systems.',
    website: 'https://arduinojson.org/',
    repository: 'https://github.com/bblanchon/ArduinoJson',
    license: 'MIT',
    architectures: ['*'],
    dependencies: [],
    headers: ['ArduinoJson.h'],
    latestVersion: '7.2.1',
    versions: ['7.2.1', '7.1.0', '6.21.5'],
    releases: {
      '7.2.1': {
        version: '7.2.1',
        url: 'https://downloads.arduino.cc/libraries/github.com/bblanchon/ArduinoJson-7.2.1.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'FastLED',
    author: 'Daniel Garcia',
    category: 'Display',
    sentence: 'Multi-platform library for controlling dozens of different types of LEDs like WS2812B/APA102.',
    website: 'https://fastled.io',
    repository: 'https://github.com/FastLED/FastLED',
    license: 'MIT',
    architectures: ['avr', 'esp32', 'esp8266', 'rp2040', 'stm32', 'teensy'],
    dependencies: [],
    headers: ['FastLED.h'],
    latestVersion: '3.9.4',
    versions: ['3.9.4', '3.7.8', '3.7.0'],
    releases: {
      '3.9.4': {
        version: '3.9.4',
        url: 'https://downloads.arduino.cc/libraries/github.com/FastLED/FastLED-3.9.4.zip',
        architectures: ['avr', 'esp32', 'esp8266', 'rp2040', 'stm32', 'teensy'],
        dependencies: [],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'TFT_eSPI',
    author: 'Bodmer',
    category: 'Display',
    sentence: 'A TFT and ePaper SPI graphics library with optimizations for ESP32, ESP8266, RP2040 & STM32.',
    website: 'https://github.com/Bodmer/TFT_eSPI',
    repository: 'https://github.com/Bodmer/TFT_eSPI',
    license: 'FreeBSD',
    architectures: ['esp32', 'esp8266', 'rp2040', 'stm32'],
    dependencies: [],
    headers: ['TFT_eSPI.h'],
    latestVersion: '2.5.43',
    versions: ['2.5.43', '2.5.34'],
    releases: {
      '2.5.43': {
        version: '2.5.43',
        url: 'https://downloads.arduino.cc/libraries/github.com/Bodmer/TFT_eSPI-2.5.43.zip',
        architectures: ['esp32', 'esp8266', 'rp2040', 'stm32'],
        dependencies: [],
      },
    },
    simStatus: 'SIMULATED',
    source: 'CURATED',
  },
  {
    name: 'NimBLE-Arduino',
    author: 'h2zero',
    category: 'Communication',
    sentence: 'Lightweight, low-RAM BLE stack for ESP32, ESP32-S3, ESP32-C3 & nRF52.',
    website: 'https://github.com/h2zero/NimBLE-Arduino',
    repository: 'https://github.com/h2zero/NimBLE-Arduino',
    license: 'Apache-2.0',
    architectures: ['esp32', 'nrf52'],
    dependencies: [],
    headers: ['NimBLEDevice.h'],
    latestVersion: '2.1.2',
    versions: ['2.1.2', '1.4.2'],
    releases: {
      '2.1.2': {
        version: '2.1.2',
        url: 'https://downloads.arduino.cc/libraries/github.com/h2zero/NimBLE_Arduino-2.1.2.zip',
        architectures: ['esp32', 'nrf52'],
        dependencies: [],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'ESPAsyncWebServer',
    author: 'ESP32Async / lacamera',
    category: 'Communication',
    sentence: 'Asynchronous HTTP & WebSocket server for ESP32 and ESP8266.',
    website: 'https://github.com/ESP32Async/ESPAsyncWebServer',
    repository: 'https://github.com/ESP32Async/ESPAsyncWebServer',
    license: 'LGPL-3.0',
    architectures: ['esp32', 'esp8266'],
    dependencies: ['AsyncTCP'],
    headers: ['ESPAsyncWebServer.h'],
    latestVersion: '3.6.0',
    versions: ['3.6.0', '3.3.22'],
    releases: {
      '3.6.0': {
        version: '3.6.0',
        url: 'https://github.com/ESP32Async/ESPAsyncWebServer/archive/refs/heads/main.zip',
        architectures: ['esp32', 'esp8266'],
        dependencies: ['AsyncTCP'],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'AsyncTCP',
    author: 'ESP32Async',
    category: 'Communication',
    sentence: 'Asynchronous TCP networking dependency for ESP32.',
    website: 'https://github.com/ESP32Async/AsyncTCP',
    repository: 'https://github.com/ESP32Async/AsyncTCP',
    license: 'LGPL-3.0',
    architectures: ['esp32'],
    dependencies: [],
    headers: ['AsyncTCP.h'],
    latestVersion: '3.3.2',
    versions: ['3.3.2'],
    releases: {
      '3.3.2': {
        version: '3.3.2',
        url: 'https://github.com/ESP32Async/AsyncTCP/archive/refs/heads/main.zip',
        architectures: ['esp32'],
        dependencies: [],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'RF24',
    author: 'TMRh20',
    category: 'Communication',
    sentence: 'nRF24L01+ 2.4GHz wireless SPI transceiver library for Arduino & ESP32.',
    website: 'https://github.com/nRF24/RF24',
    repository: 'https://github.com/nRF24/RF24',
    license: 'GPL-2.0',
    architectures: ['*'],
    dependencies: [],
    headers: ['RF24.h', 'nRF24L01.h'],
    latestVersion: '1.4.11',
    versions: ['1.4.11', '1.4.8'],
    releases: {
      '1.4.11': {
        version: '1.4.11',
        url: 'https://downloads.arduino.cc/libraries/github.com/nRF24/RF24-1.4.11.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'UNSUPPORTED',
    source: 'CURATED',
  },
  {
    name: 'RadioLib',
    author: 'Jan Gromes',
    category: 'Communication',
    sentence: 'Universal wireless radio library for SX126x, SX127x LoRa, CC1101, nRF24 & FSK.',
    website: 'https://github.com/jgromes/RadioLib',
    repository: 'https://github.com/jgromes/RadioLib',
    license: 'MIT',
    architectures: ['*'],
    dependencies: [],
    headers: ['RadioLib.h'],
    latestVersion: '7.1.2',
    versions: ['7.1.2', '6.6.0'],
    releases: {
      '7.1.2': {
        version: '7.1.2',
        url: 'https://downloads.arduino.cc/libraries/github.com/jgromes/RadioLib-7.1.2.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'UNSUPPORTED',
    source: 'CURATED',
  },
  {
    name: 'DFRobotDFPlayerMini',
    author: 'DFRobot',
    category: 'Signal Input/Output',
    sentence: 'Serial MP3 player control library for DFPlayer Mini YX5200 module.',
    website: 'https://github.com/DFRobot/DFRobotDFPlayerMini',
    repository: 'https://github.com/DFRobot/DFRobotDFPlayerMini',
    license: 'MIT',
    architectures: ['*'],
    dependencies: [],
    headers: ['DFRobotDFPlayerMini.h'],
    latestVersion: '1.0.6',
    versions: ['1.0.6'],
    releases: {
      '1.0.6': {
        version: '1.0.6',
        url: 'https://downloads.arduino.cc/libraries/github.com/DFRobot/DFRobotDFPlayerMini-1.0.6.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'UNSUPPORTED',
    source: 'CURATED',
  },
  {
    name: 'ESP32Servo',
    author: 'Kevin Harrington',
    category: 'Device Control',
    sentence: 'Allows ESP32 boards to control servo, tone and analogWrite motors using Arduino semantics.',
    website: 'https://github.com/madhephaestus/ESP32Servo',
    repository: 'https://github.com/madhephaestus/ESP32Servo',
    license: 'LGPL-2.1',
    architectures: ['esp32'],
    dependencies: [],
    headers: ['ESP32Servo.h'],
    latestVersion: '3.0.6',
    versions: ['3.0.6', '3.0.5'],
    releases: {
      '3.0.6': {
        version: '3.0.6',
        url: 'https://downloads.arduino.cc/libraries/github.com/madhephaestus/ESP32Servo-3.0.6.zip',
        architectures: ['esp32'],
        dependencies: [],
      },
    },
    simStatus: 'SIMULATED',
    source: 'CURATED',
  },
  {
    name: 'AccelStepper',
    author: 'Mike McCauley',
    category: 'Device Control',
    sentence: 'Object-oriented interface for 2, 3 or 4 wire stepper motors with acceleration & deceleration.',
    website: 'https://www.airspayce.com/mikem/arduino/AccelStepper/',
    repository: 'https://github.com/waspinator/AccelStepper',
    license: 'GPL-3.0',
    architectures: ['*'],
    dependencies: [],
    headers: ['AccelStepper.h'],
    latestVersion: '1.64.0',
    versions: ['1.64.0'],
    releases: {
      '1.64.0': {
        version: '1.64.0',
        url: 'https://downloads.arduino.cc/libraries/github.com/waspinator/AccelStepper-1.64.0.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'SIMULATED',
    source: 'CURATED',
  },
  {
    name: 'lvgl',
    author: 'kisvegabor',
    category: 'Display',
    sentence: 'Light and Versatile Embedded Graphics Library for TFT/touchscreen GUIs.',
    website: 'https://lvgl.io',
    repository: 'https://github.com/lvgl/lvgl',
    license: 'MIT',
    architectures: ['esp32', 'rp2040', 'stm32', 'teensy', 'samd', 'renesas_uno'],
    dependencies: [],
    headers: ['lvgl.h'],
    latestVersion: '9.2.2',
    versions: ['9.2.2', '8.4.0'],
    releases: {
      '9.2.2': {
        version: '9.2.2',
        url: 'https://downloads.arduino.cc/libraries/github.com/lvgl/lvgl-9.2.2.zip',
        architectures: ['esp32', 'rp2040', 'stm32', 'teensy', 'samd', 'renesas_uno'],
        dependencies: [],
      },
    },
    simStatus: 'UNSUPPORTED',
    source: 'CURATED',
  },
  {
    name: 'TinyGSM',
    author: 'Volodymyr Shymanskyy',
    category: 'Communication',
    sentence: 'A small Arduino library for GSM modules (SIM800L, SIM7600, A7670) supporting Client interface.',
    website: 'https://github.com/vshymanskyy/TinyGSM',
    repository: 'https://github.com/vshymanskyy/TinyGSM',
    license: 'LGPL-3.0',
    architectures: ['*'],
    dependencies: [],
    headers: ['TinyGsmClient.h'],
    latestVersion: '0.12.0',
    versions: ['0.12.0'],
    releases: {
      '0.12.0': {
        version: '0.12.0',
        url: 'https://downloads.arduino.cc/libraries/github.com/vshymanskyy/TinyGSM-0.12.0.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
  {
    name: 'SdFat',
    author: 'Bill Greiman',
    category: 'Data Storage',
    sentence: 'FAT16/FAT32/exFAT high-speed SD card storage library for Arduino, ESP32, RP2040, Teensy.',
    website: 'https://github.com/greiman/SdFat',
    repository: 'https://github.com/greiman/SdFat',
    license: 'MIT',
    architectures: ['*'],
    dependencies: [],
    headers: ['SdFat.h'],
    latestVersion: '2.2.3',
    versions: ['2.2.3'],
    releases: {
      '2.2.3': {
        version: '2.2.3',
        url: 'https://downloads.arduino.cc/libraries/github.com/greiman/SdFat-2.2.3.zip',
        architectures: ['*'],
        dependencies: [],
      },
    },
    simStatus: 'STUB',
    source: 'CURATED',
  },
];

// ---- IndexedDB cache for official 61MB Arduino library_index.json ----
const REGISTRY_DB_NAME = 'arduinosim_registry_db';
const REGISTRY_STORE_NAME = 'catalog_v1';
const REGISTRY_META_KEY = 'arduinosim_registry_updated_at';

interface StoredRegistryPayload {
  id: 'official_index';
  updatedAt: number;
  totalRawEntries: number;
  entries: RegistryLibraryEntry[];
}

function openRegistryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(REGISTRY_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(REGISTRY_STORE_NAME)) {
          db.createObjectStore(REGISTRY_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadCachedRegistryCatalog(): Promise<{
  entries: RegistryLibraryEntry[];
  updatedAt: number | null;
}> {
  const db = await openRegistryDb();
  if (!db) {
    return { entries: CURATED_ECOSYSTEM_REGISTRY, updatedAt: null };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(REGISTRY_STORE_NAME, 'readonly');
      const store = tx.objectStore(REGISTRY_STORE_NAME);
      const getReq = store.get('official_index');
      getReq.onsuccess = () => {
        const res = getReq.result as StoredRegistryPayload | undefined;
        if (res && Array.isArray(res.entries) && res.entries.length > 0) {
          resolve({ entries: mergeRegistryCatalogs(CURATED_ECOSYSTEM_REGISTRY, res.entries), updatedAt: res.updatedAt });
        } else {
          resolve({ entries: CURATED_ECOSYSTEM_REGISTRY, updatedAt: null });
        }
      };
      getReq.onerror = () => resolve({ entries: CURATED_ECOSYSTEM_REGISTRY, updatedAt: null });
    } catch {
      resolve({ entries: CURATED_ECOSYSTEM_REGISTRY, updatedAt: null });
    }
  });
}

async function saveRegistryCatalog(payload: StoredRegistryPayload): Promise<void> {
  try {
    localStorage.setItem(REGISTRY_META_KEY, String(payload.updatedAt));
  } catch {
    // ignore
  }
  const db = await openRegistryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(REGISTRY_STORE_NAME, 'readwrite');
      tx.objectStore(REGISTRY_STORE_NAME).put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getRegistryIndexLastUpdated(): number | null {
  try {
    const raw = localStorage.getItem(REGISTRY_META_KEY);
    return raw ? Number(raw) || null : null;
  } catch {
    return null;
  }
}

export function compareVersionsDesc(a: string, b: string): number {
  const pa = String(a || '0').replace(/^[vV]/, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^[vV]/, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return db - da;
  }
  return 0;
}

export function inferSimStatusForRegistryItem(
  name: string,
  headers: string[],
  sentence: string
): 'SIMULATED' | 'STUB' | 'UNSUPPORTED' {
  const joined = `${name} ${headers.join(' ')} ${sentence}`.toLowerCase();
  if (
    /esp_camera|ov2640|ov5640|driver\/i2s|audioi2s|audio\.h|mcp_can|nrf24|rf24|radiolib|pn532|dfplayer|lvgl|camera|microphone|fingerprint/.test(
      joined
    )
  ) {
    return 'UNSUPPORTED';
  }
  if (
    /servo|liquidcrystal|ssd1306|ili9341|tft_espi|u8g2|dht|newping|mfrc522|keypad|irremote|pubsubclient|bme280|bmp280|sht31|neopixel|mpu6050|hx711|stepper|accelstepper|pid_v1|ledcontrol|tm1637|dallastemperature|onewire|rtclib|bh1750|tinygps|encoder|lora|wire|spi|eeprom|preferences|busio|adafruit_sensor/.test(
      joined
    )
  ) {
    return 'SIMULATED';
  }
  return 'STUB';
}

interface RawArduinoLibRelease {
  name?: string;
  version?: string;
  author?: string;
  maintainer?: string;
  sentence?: string;
  paragraph?: string;
  website?: string;
  category?: string;
  architectures?: string[];
  types?: string[];
  repository?: string;
  url?: string;
  archiveFileName?: string;
  size?: number;
  checksum?: string;
  dependencies?: Array<{ name?: string; version?: string }>;
  providesIncludes?: string[];
}

export function parseOfficialArduinoLibraryIndexJson(rawText: string): {
  entries: RegistryLibraryEntry[];
  totalRawEntries: number;
} {
  const parsed = JSON.parse(rawText) as { libraries?: RawArduinoLibRelease[] };
  const rows = Array.isArray(parsed.libraries) ? parsed.libraries : [];
  const grouped = new Map<string, RegistryLibraryEntry>();

  for (const r of rows) {
    const name = String(r.name || '').trim();
    const version = String(r.version || '').trim();
    const url = String(r.url || '').trim();
    if (!name || !version || !url) continue;

    const key = name.toLowerCase();
    const deps = Array.isArray(r.dependencies)
      ? r.dependencies
          .map((d) => (d?.name ? (d.version ? `${d.name} (${d.version})` : d.name) : ''))
          .filter(Boolean)
      : [];
    const archs = Array.isArray(r.architectures) && r.architectures.length > 0 ? r.architectures : ['*'];
    const headers = Array.isArray(r.providesIncludes) ? r.providesIncludes.filter(Boolean) : [];

    const existing = grouped.get(key);
    const relObj: RegistryLibraryRelease = {
      version,
      url,
      archiveFileName: r.archiveFileName,
      size: r.size,
      checksum: r.checksum,
      architectures: archs,
      dependencies: deps,
    };

    if (!existing) {
      grouped.set(key, {
        name,
        author: String(r.author || r.maintainer || 'Arduino Community').trim(),
        maintainer: r.maintainer,
        category: String(r.category || 'Uncategorized').trim(),
        sentence: String(r.sentence || '').trim(),
        paragraph: r.paragraph,
        website: r.website,
        repository: r.repository || r.website,
        types: r.types,
        architectures: archs,
        dependencies: deps,
        headers,
        latestVersion: version,
        versions: [version],
        releases: { [version]: relObj },
        simStatus: inferSimStatusForRegistryItem(name, headers, String(r.sentence || '')),
        source: 'ARDUINO_REGISTRY',
      });
    } else {
      existing.releases[version] = relObj;
      if (!existing.versions.includes(version)) existing.versions.push(version);
      if (headers.length > 0 && existing.headers.length === 0) existing.headers = headers;
      if (compareVersionsDesc(version, existing.latestVersion) < 0) {
        existing.latestVersion = version;
        existing.sentence = String(r.sentence || existing.sentence).trim();
        existing.author = String(r.author || existing.author).trim();
        existing.category = String(r.category || existing.category).trim();
        existing.architectures = archs;
        existing.dependencies = deps;
        existing.website = r.website || existing.website;
        existing.repository = r.repository || existing.repository;
      }
    }
  }

  const entries = Array.from(grouped.values()).map((entry) => {
    const sorted = [...entry.versions].sort(compareVersionsDesc).slice(0, 10);
    // Keep only releases present in sorted top 10 to keep IndexedDB fast & lean
    const trimmedReleases: Record<string, RegistryLibraryRelease> = {};
    for (const v of sorted) {
      if (entry.releases[v]) trimmedReleases[v] = entry.releases[v];
    }
    return {
      ...entry,
      versions: sorted,
      latestVersion: sorted[0] || entry.latestVersion,
      releases: trimmedReleases,
    };
  });

  return { entries, totalRawEntries: rows.length };
}

function mergeRegistryCatalogs(
  base: RegistryLibraryEntry[],
  extra: RegistryLibraryEntry[]
): RegistryLibraryEntry[] {
  const byName = new Map<string, RegistryLibraryEntry>();
  for (const item of extra) {
    byName.set(item.name.toLowerCase(), item);
  }
  for (const curated of base) {
    const prev = byName.get(curated.name.toLowerCase());
    if (prev) {
      byName.set(curated.name.toLowerCase(), {
        ...prev,
        headers: prev.headers.length > 0 ? prev.headers : curated.headers,
        license: prev.license || curated.license,
        simStatus: curated.simStatus,
      });
    } else {
      byName.set(curated.name.toLowerCase(), curated);
    }
  }
  return Array.from(byName.values());
}

async function fetchTextDecompressingGzip(url: string): Promise<string> {
  if (Capacitor.isNativePlatform() && AppUpdaterNative) {
    try {
      const res = await AppUpdaterNative.fetchUrlText({ url, timeoutMs: 90000 });
      if (res?.text) return res.text;
    } catch {
      // fallback to browser fetch
    }
  }
  const resp = await fetch(url, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  if (url.endsWith('.gz') && typeof DecompressionStream !== 'undefined' && resp.body) {
    const ds = new DecompressionStream('gzip');
    const decompressed = resp.body.pipeThrough(ds);
    return await new Response(decompressed).text();
  }
  return await resp.text();
}

export async function updateOfficialLibraryRegistryIndex(): Promise<{
  entries: RegistryLibraryEntry[];
  count: number;
  rawReleaseCount: number;
}> {
  let rawText = '';
  try {
    rawText = await fetchTextDecompressingGzip(OFFICIAL_LIBRARY_INDEX_GZ_URL);
  } catch {
    rawText = await fetchTextDecompressingGzip(OFFICIAL_LIBRARY_INDEX_JSON_URL);
  }
  const parsed = parseOfficialArduinoLibraryIndexJson(rawText);
  const updatedAt = Date.now();
  await saveRegistryCatalog({
    id: 'official_index',
    updatedAt,
    totalRawEntries: parsed.totalRawEntries,
    entries: parsed.entries,
  });
  return {
    entries: mergeRegistryCatalogs(CURATED_ECOSYSTEM_REGISTRY, parsed.entries),
    count: parsed.entries.length,
    rawReleaseCount: parsed.totalRawEntries,
  };
}

export function searchRegistryEntries(
  entries: RegistryLibraryEntry[],
  query: string,
  limit = 60
): RegistryLibraryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return entries.slice(0, limit);
  }
  const scored: Array<{ score: number; entry: RegistryLibraryEntry }> = [];
  for (const e of entries) {
    const nameL = e.name.toLowerCase();
    const authL = e.author.toLowerCase();
    const sentL = e.sentence.toLowerCase();
    const hdrL = e.headers.join(' ').toLowerCase();
    const catL = e.category.toLowerCase();
    let score = 0;
    if (nameL === q) score = 100;
    else if (nameL.startsWith(q)) score = 80;
    else if (nameL.includes(q)) score = 60;
    else if (hdrL.includes(q)) score = 50;
    else if (authL.includes(q) || catL.includes(q)) score = 35;
    else if (sentL.includes(q)) score = 20;
    if (score > 0) scored.push({ score, entry: e });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return scored.slice(0, limit).map((s) => s.entry);
}

export function buildGitHubRepoZipCandidates(inputUrl: string): {
  owner: string;
  repo: string;
  candidates: string[];
} {
  const raw = inputUrl.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  const ghMatch = raw.match(/github\.com\/([^/]+)\/([^/#?]+)(?:\/tree\/([^/#?]+))?/i);
  if (!ghMatch) {
    return { owner: '', repo: '', candidates: [inputUrl.trim()] };
  }
  const owner = ghMatch[1];
  const repo = ghMatch[2];
  const explicitBranch = ghMatch[3];
  const candidates: string[] = [];
  if (explicitBranch) {
    candidates.push(`https://codeload.github.com/${owner}/${repo}/zip/refs/heads/${explicitBranch}`);
    candidates.push(`https://github.com/${owner}/${repo}/archive/refs/heads/${explicitBranch}.zip`);
  } else {
    candidates.push(`https://codeload.github.com/${owner}/${repo}/zip/refs/heads/main`);
    candidates.push(`https://codeload.github.com/${owner}/${repo}/zip/refs/heads/master`);
    candidates.push(`https://github.com/${owner}/${repo}/archive/refs/heads/main.zip`);
    candidates.push(`https://github.com/${owner}/${repo}/archive/refs/heads/master.zip`);
  }
  return { owner, repo, candidates };
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function downloadRemoteZipAsFile(url: string, fallbackName: string): Promise<File> {
  const fileName = fallbackName.endsWith('.zip') ? fallbackName : `${fallbackName}.zip`;
  if (Capacitor.isNativePlatform() && AppUpdaterNative) {
    try {
      const nativeRes = await AppUpdaterNative.downloadBinaryBase64({ url, timeoutMs: 60000 });
      if (nativeRes?.base64) {
        const bytes = base64ToUint8Array(nativeRes.base64);
        return new File([bytes.buffer as ArrayBuffer], fileName, { type: 'application/zip' });
      }
    } catch {
      // fall back to browser fetch
    }
  }
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} (${url})`);
  const buf = await resp.arrayBuffer();
  return new File([buf], fileName, { type: 'application/zip' });
}

export async function downloadAndParseLibraryFromUrl(
  urlOrRepo: string,
  metaOverrides?: Partial<ArduinoLibrary>
): Promise<ArduinoLibrary> {
  const trimmed = urlOrRepo.trim();
  const isGitHubRepo =
    /github\.com\/[^/]+\/[^/]+/i.test(trimmed) && !/\.zip(\?|$)/i.test(trimmed);
  const gh = isGitHubRepo ? buildGitHubRepoZipCandidates(trimmed) : null;
  const candidateUrls = gh ? gh.candidates : [trimmed];
  const fallbackZipName = gh?.repo || trimmed.split('/').pop()?.split('?')[0] || 'library.zip';

  let lastError: unknown = null;
  for (const url of candidateUrls) {
    try {
      const zipFile = await downloadRemoteZipAsFile(url, fallbackZipName);
      const parsed = await parseLibraryZip(zipFile);
      return {
        ...parsed,
        ...metaOverrides,
        source: isGitHubRepo ? 'GITHUB' : metaOverrides?.source ?? 'REGISTRY',
        repositoryUrl: isGitHubRepo ? trimmed : metaOverrides?.repositoryUrl ?? parsed.repositoryUrl,
        archiveUrl: url,
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError || 'Muat turun gagal.'));
}

export function parseDependencyToken(rawDep: string): {
  name: string;
  minVersion?: string;
} {
  const m = rawDep.trim().match(/^(.+?)\s*\(\s*>=?\s*([0-9][0-9a-zA-Z.-]*)\s*\)$/);
  if (m) {
    return { name: m[1].trim(), minVersion: m[2].trim() };
  }
  return { name: rawDep.trim() };
}

export function isLibraryCompatibleWithBoard(
  architectures: string[] | undefined,
  board: BoardDefinition
): boolean {
  if (!architectures || architectures.length === 0) return true;
  if (architectures.some((a) => a.trim() === '*')) return true;
  const boardArch = resolveBoardArchitectureToken(board);
  return architectures.some((a) => {
    const clean = a.trim().toLowerCase();
    if (clean === '*') return true;
    if (clean === boardArch) return true;
    if (boardArch === 'renesas_uno' && clean === 'renesas') return true;
    if (boardArch === 'mbed_giga' && (clean === 'mbed' || clean === 'stm32')) return true;
    return false;
  });
}

export function analyzeLibraryDependenciesAndConflicts(params: {
  files: Array<{ name: string; content: string }>;
  libraries: ArduinoLibrary[];
  board: BoardDefinition;
  registryEntries?: RegistryLibraryEntry[];
}): DependencyDiagnosticReport {
  const { files, libraries, board, registryEntries = CURATED_ECOSYSTEM_REGISTRY } = params;
  const combinedCode = files.map((f) => f.content).join('\n');
  const sketchIncludes = detectIncludesInCode(combinedCode);

  const installedLibs = libraries.filter((l) => l.installed);
  const localFileSet = new Set(files.map((f) => f.name.toLowerCase()));
  const boardArch = resolveBoardArchitectureToken(board);

  const missingHeaders: string[] = [];
  const usedLibraries = new Map<string, ArduinoLibrary>();

  for (const inc of sketchIncludes) {
    const base = inc.replace(/\\/g, '/').split('/').pop()?.toLowerCase() ?? inc.toLowerCase();
    if (localFileSet.has(base)) continue;
    const coreMatch = findCoreVirtualHeader(inc);
    const libMatch = findLibraryForHeader(inc, installedLibs);

    if (libMatch) {
      usedLibraries.set(libMatch.id, libMatch);
      continue;
    }

    if (coreMatch) {
      continue;
    }

    // Standard C/AVR/ESP toolchain headers
    if (
      /^(stdint|stdbool|stddef|math|string|stdlib|stdio|inttypes|ctype|limits|float|pgmspace|pins_arduino|esp_wifi|esp_system|esp_err|esp_log|functionalinterrupt|ticker)\.h$/i.test(
        base
      ) ||
      /^(avr|util|freertos)\//i.test(inc)
    ) {
      continue;
    }

    missingHeaders.push(inc);
  }

  // Also scan library source files of used libraries for transitive #include + `dependencies`
  const missingDependencies: DependencyDiagnosticReport['missingDependencies'] = [];
  const conflicts: LibraryVersionConflict[] = [];
  const seenMissingDepKeys = new Set<string>();
  const visitedLibIds = new Set<string>();
  const queue = Array.from(usedLibraries.values());

  while (queue.length > 0) {
    const lib = queue.shift()!;
    if (visitedLibIds.has(lib.id)) continue;
    visitedLibIds.add(lib.id);

    const declaredDeps = lib.dependencies ?? [];
    for (const rawDep of declaredDeps) {
      const { name: depName, minVersion } = parseDependencyToken(rawDep);
      if (!depName) continue;
      const depLow = depName.toLowerCase();
      const matchedInstalled = installedLibs.find(
        (l) =>
          l.name.toLowerCase() === depLow ||
          l.name.toLowerCase().replace(/[^a-z0-9]/g, '') === depLow.replace(/[^a-z0-9]/g, '') ||
          matchesLibraryHeader(l.headers, `${depName}.h`)
      );
      if (matchedInstalled) {
        queue.push(matchedInstalled);
        if (minVersion && compareVersionsDesc(matchedInstalled.version, minVersion) > 0) {
          conflicts.push({
            kind: 'VERSION_MISMATCH',
            libraryNames: [lib.name, matchedInstalled.name],
            messageMs: `${lib.name} memerlukan ${matchedInstalled.name} >= v${minVersion}, tetapi v${matchedInstalled.version} sedang dipasang.`,
            messageEn: `${lib.name} requires ${matchedInstalled.name} >= v${minVersion}, but v${matchedInstalled.version} is installed.`,
          });
        }
        continue;
      }

      const disabledLocal = libraries.find(
        (l) =>
          !l.installed &&
          (l.name.toLowerCase() === depLow ||
            l.name.toLowerCase().replace(/[^a-z0-9]/g, '') === depLow.replace(/[^a-z0-9]/g, ''))
      );
      const regMatch = registryEntries.find(
        (r) =>
          r.name.toLowerCase() === depLow ||
          r.name.toLowerCase().replace(/[^a-z0-9]/g, '') === depLow.replace(/[^a-z0-9]/g, '')
      );
      const key = `${depLow}:${lib.name}`;
      if (!seenMissingDepKeys.has(key)) {
        seenMissingDepKeys.add(key);
        missingDependencies.push({
          name: depName,
          requiredBy: lib.name,
          inLocalDisabledId: disabledLocal?.id,
          inRegistryName: regMatch?.name,
        });
      }
    }
  }

  // Detect duplicate headers across installed libraries
  const headerProviders = new Map<string, ArduinoLibrary[]>();
  for (const lib of installedLibs) {
    for (const hdr of lib.headers) {
      const norm = normalizeHeaderPath(hdr);
      const list = headerProviders.get(norm) ?? [];
      list.push(lib);
      headerProviders.set(norm, list);
    }
  }
  for (const [hdr, providers] of headerProviders.entries()) {
    if (providers.length > 1) {
      conflicts.push({
        kind: 'DUPLICATE_HEADER',
        header: hdr,
        libraryNames: providers.map((p) => `${p.name} (${p.version})`),
        messageMs: `Header '${hdr}' disediakan oleh beberapa library serentak: ${providers
          .map((p) => `${p.name} v${p.version}`)
          .join(', ')}.`,
        messageEn: `Header '${hdr}' is provided by multiple installed libraries: ${providers
          .map((p) => `${p.name} v${p.version}`)
          .join(', ')}.`,
      });
    }
  }

  // Detect architecture mismatches for libraries actively used in sketch
  const architectureMismatches: LibraryArchMismatch[] = [];
  const simulatedLibraries: string[] = [];
  const stubLibraries: string[] = [];
  const hardwareOnlyLibraries: DependencyDiagnosticReport['hardwareOnlyLibraries'] = [];

  for (const lib of usedLibraries.values()) {
    if (!isLibraryCompatibleWithBoard(lib.architectures, board)) {
      architectureMismatches.push({
        libraryId: lib.id,
        libraryName: lib.name,
        supportedArchitectures: lib.architectures ?? ['*'],
        boardArchitecture: boardArch,
        boardName: board.name,
      });
    }
    if (lib.simStatus === 'UNSUPPORTED') {
      hardwareOnlyLibraries.push({
        name: lib.name,
        noteMs:
          lib.hardwareNoteMs ||
          `${lib.name} memerlukan perkakasan fizikal sebenar atau arduino-cli pada PC.`,
        noteEn:
          lib.hardwareNoteEn ||
          `${lib.name} requires real physical hardware or desktop arduino-cli.`,
      });
    } else if (lib.simStatus === 'STUB') {
      stubLibraries.push(lib.name);
    } else {
      simulatedLibraries.push(lib.name);
    }
  }

  return {
    sketchIncludes,
    missingHeaders,
    missingDependencies,
    architectureMismatches,
    conflicts,
    simulatedLibraries,
    stubLibraries,
    hardwareOnlyLibraries,
  };
}
