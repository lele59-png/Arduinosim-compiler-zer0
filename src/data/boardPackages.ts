import { Capacitor } from '@capacitor/core';
import type { BoardCorePackage, BoardDefinition } from '../types/models';
import { AppUpdaterNative } from '../hardware/releaseDownloader';

export const OFFICIAL_PACKAGE_INDEX_URL =
  'https://downloads.arduino.cc/packages/package_index.json';

export const ADDITIONAL_BOARD_MANAGER_URLS: string[] = [
  'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
  'https://arduino.esp8266.com/stable/package_esp8266com_index.json',
  'https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json',
  'https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json',
  'https://www.pjrc.com/teensy/package_teensy_index.json',
];

export const BUILTIN_BOARD_PACKAGES: BoardCorePackage[] = [
  {
    id: 'arduino:avr',
    name: 'Arduino AVR Boards',
    maintainer: 'Arduino',
    family: 'arduino',
    architectures: ['avr'],
    installedVersion: '1.8.6',
    latestVersion: '1.8.6',
    availableVersions: ['1.8.6', '1.8.5', '1.8.4', '1.8.3'],
    indexUrl: OFFICIAL_PACKAGE_INDEX_URL,
    boards: ['Arduino Uno R3', 'Arduino Mega 2560', 'Arduino Nano', 'Arduino Leonardo', 'Arduino Pro Mini'],
    installed: true,
    source: 'BUILTIN',
    descriptionMs: 'Teras rasmi MCU 8-bit AVR (ATmega328P, ATmega2560, ATmega32U4).',
    descriptionEn: 'Official 8-bit AVR MCU core (ATmega328P, ATmega2560, ATmega32U4).',
  },
  {
    id: 'arduino:renesas_uno',
    name: 'Arduino UNO R4 Boards',
    maintainer: 'Arduino',
    family: 'arduino',
    architectures: ['renesas_uno'],
    installedVersion: '1.2.2',
    latestVersion: '1.3.2',
    availableVersions: ['1.3.2', '1.2.2', '1.2.0', '1.1.0'],
    indexUrl: OFFICIAL_PACKAGE_INDEX_URL,
    boards: ['Arduino Uno R4 Minima', 'Arduino Uno R4 WiFi'],
    installed: true,
    source: 'BUILTIN',
    descriptionMs: 'Teras Renesas RA4M1 Cortex-M4 32-bit untuk Uno R4 Minima & WiFi.',
    descriptionEn: 'Renesas RA4M1 32-bit Cortex-M4 core for Uno R4 Minima & WiFi.',
  },
  {
    id: 'arduino:megaavr',
    name: 'Arduino megaAVR Boards',
    maintainer: 'Arduino',
    family: 'arduino',
    architectures: ['megaavr'],
    installedVersion: null,
    latestVersion: '1.8.8',
    availableVersions: ['1.8.8', '1.8.7', '1.8.6'],
    indexUrl: OFFICIAL_PACKAGE_INDEX_URL,
    boards: ['Arduino Nano Every', 'Arduino Uno WiFi Rev2'],
    installed: false,
    source: 'BUILTIN',
    descriptionMs: 'Teras ATmega4809 untuk Arduino Nano Every dan Uno WiFi Rev2.',
    descriptionEn: 'ATmega4809 core for Arduino Nano Every and Uno WiFi Rev2.',
  },
  {
    id: 'arduino:sam',
    name: 'Arduino SAM Boards (32-bits ARM Cortex-M3)',
    maintainer: 'Arduino',
    family: 'arm',
    architectures: ['sam'],
    installedVersion: null,
    latestVersion: '1.6.12',
    availableVersions: ['1.6.12', '1.6.11'],
    indexUrl: OFFICIAL_PACKAGE_INDEX_URL,
    boards: ['Arduino Due'],
    installed: false,
    source: 'BUILTIN',
    descriptionMs: 'Teras ARM Cortex-M3 ATSAM3X8E untuk Arduino Due.',
    descriptionEn: 'ARM Cortex-M3 ATSAM3X8E core for Arduino Due.',
  },
  {
    id: 'arduino:mbed_giga',
    name: 'Arduino Mbed OS Giga Boards',
    maintainer: 'Arduino',
    family: 'arm',
    architectures: ['mbed_giga', 'mbed'],
    installedVersion: null,
    latestVersion: '4.1.5',
    availableVersions: ['4.1.5', '4.1.1', '4.0.10'],
    indexUrl: OFFICIAL_PACKAGE_INDEX_URL,
    boards: ['Arduino GIGA R1 WiFi'],
    installed: false,
    source: 'BUILTIN',
    descriptionMs: 'Teras STM32H747XI dwi-teras Mbed OS untuk Arduino GIGA R1 WiFi.',
    descriptionEn: 'Dual-core STM32H747XI Mbed OS core for Arduino GIGA R1 WiFi.',
  },
  {
    id: 'esp32:esp32',
    name: 'esp32 by Espressif Systems',
    maintainer: 'Espressif Systems',
    family: 'esp32',
    architectures: ['esp32'],
    installedVersion: '3.0.7',
    latestVersion: '3.1.1',
    availableVersions: ['3.1.1', '3.0.7', '3.0.5', '2.0.17'],
    indexUrl: ADDITIONAL_BOARD_MANAGER_URLS[0],
    boards: ['ESP32 DevKit v1', 'ESP32-S2', 'ESP32-S3', 'ESP32-C3', 'ESP32-C6', 'ESP32-H2', 'ESP32-CAM'],
    installed: true,
    source: 'BUILTIN',
    descriptionMs: 'SDK rasmi Espressif ESP32 dengan Wi-Fi, BLE, FreeRTOS, ESP-NOW, dan I2S/Kamera.',
    descriptionEn: 'Official Espressif ESP32 SDK with Wi-Fi, BLE, FreeRTOS, ESP-NOW, and I2S/Camera.',
  },
  {
    id: 'esp8266:esp8266',
    name: 'esp8266 by ESP8266 Community',
    maintainer: 'ESP8266 Community',
    family: 'esp8266',
    architectures: ['esp8266'],
    installedVersion: '3.1.2',
    latestVersion: '3.1.2',
    availableVersions: ['3.1.2', '3.1.1', '3.0.2'],
    indexUrl: ADDITIONAL_BOARD_MANAGER_URLS[1],
    boards: ['ESP8266 NodeMCU', 'Wemos D1 Mini'],
    installed: true,
    source: 'BUILTIN',
    descriptionMs: 'Teras Wi-Fi Tensilica L106 80/160MHz untuk NodeMCU & Wemos D1 Mini.',
    descriptionEn: 'Tensilica L106 Wi-Fi core for NodeMCU & Wemos D1 Mini.',
  },
  {
    id: 'rp2040:rp2040',
    name: 'Raspberry Pi Pico/RP2040',
    maintainer: 'Earle F. Philhower, III',
    family: 'rp2040',
    architectures: ['rp2040'],
    installedVersion: '4.3.1',
    latestVersion: '4.4.1',
    availableVersions: ['4.4.1', '4.3.1', '4.2.0', '3.9.5'],
    indexUrl: ADDITIONAL_BOARD_MANAGER_URLS[2],
    boards: ['Raspberry Pi Pico', 'Raspberry Pi Pico W'],
    installed: true,
    source: 'BUILTIN',
    descriptionMs: 'Teras Arduino-Pico untuk Raspberry Pi RP2040 & Pico W (PIO, LittleFS, Wi-Fi CYW43).',
    descriptionEn: 'Arduino-Pico core for Raspberry Pi RP2040 & Pico W (PIO, LittleFS, CYW43 Wi-Fi).',
  },
  {
    id: 'STMicroelectronics:stm32',
    name: 'STM32 MCU based boards',
    maintainer: 'STMicroelectronics',
    family: 'arm',
    architectures: ['stm32'],
    installedVersion: null,
    latestVersion: '2.9.0',
    availableVersions: ['2.9.0', '2.8.1', '2.7.1'],
    indexUrl: ADDITIONAL_BOARD_MANAGER_URLS[3],
    boards: ['STM32F103C8 Blue Pill'],
    installed: false,
    source: 'BUILTIN',
    descriptionMs: 'Teras STM32duino untuk mikropengawal ARM Cortex-M STM32F1/F4/L4/H7.',
    descriptionEn: 'STM32duino core for STM32F1/F4/L4/H7 ARM Cortex-M microcontrollers.',
  },
  {
    id: 'teensy:avr',
    name: 'Teensy (for Arduino IDE 2.x)',
    maintainer: 'Paul Stoffregen',
    family: 'arm',
    architectures: ['teensy'],
    installedVersion: null,
    latestVersion: '1.59.0',
    availableVersions: ['1.59.0', '1.58.1'],
    indexUrl: ADDITIONAL_BOARD_MANAGER_URLS[4],
    boards: ['Teensy 4.0', 'Teensy 4.1'],
    installed: false,
    source: 'BUILTIN',
    descriptionMs: 'Teras prestasi tinggi NXP i.MX RT1062 Cortex-M7 600MHz untuk Teensy.',
    descriptionEn: 'High-speed NXP i.MX RT1062 Cortex-M7 600MHz core for Teensy 4.x.',
  },
];

const PACKAGE_INDEX_STORAGE_KEY = 'arduinosim_board_packages_v1';
const PACKAGE_INDEX_UPDATED_KEY = 'arduinosim_board_packages_updated_at';

export function resolveBoardCoreId(board: BoardDefinition): string {
  const parts = String(board.fqbn || '').split(':');
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `${parts[0]}:${parts[1]}`;
  }
  if (board.family === 'esp32') return 'esp32:esp32';
  if (board.family === 'esp8266' || board.id === 'esp8266') return 'esp8266:esp8266';
  if (board.family === 'rp2040' || board.id.startsWith('pico')) return 'rp2040:rp2040';
  return 'arduino:avr';
}

export function resolveBoardArchitectureToken(board: BoardDefinition): string {
  const parts = String(board.fqbn || '').split(':');
  const arch = (parts[1] || '').toLowerCase();
  if (arch) return arch;
  if (board.family === 'esp32') return 'esp32';
  if (board.family === 'esp8266' || board.id === 'esp8266') return 'esp8266';
  if (board.family === 'rp2040' || board.id.startsWith('pico')) return 'rp2040';
  if (board.id === 'bluepill') return 'stm32';
  if (board.id.startsWith('teensy')) return 'teensy';
  return 'avr';
}

export function compareSemverDesc(a: string, b: string): number {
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

export function loadPersistedBoardPackages(installedCoreIdsFromCli: string[] = []): BoardCorePackage[] {
  let saved: BoardCorePackage[] = [];
  try {
    const raw = localStorage.getItem(PACKAGE_INDEX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) saved = parsed;
    }
  } catch {
    // ignore storage errors
  }

  const byId = new Map<string, BoardCorePackage>();
  for (const pkg of BUILTIN_BOARD_PACKAGES) {
    byId.set(pkg.id, { ...pkg });
  }
  for (const pkg of saved) {
    if (!pkg || !pkg.id) continue;
    const base = byId.get(pkg.id);
    if (base) {
      byId.set(pkg.id, {
        ...base,
        ...pkg,
        availableVersions:
          pkg.availableVersions && pkg.availableVersions.length > 0
            ? pkg.availableVersions
            : base.availableVersions,
      });
    } else {
      byId.set(pkg.id, pkg);
    }
  }

  if (installedCoreIdsFromCli.length > 0) {
    const cliSet = new Set(installedCoreIdsFromCli.map((c) => c.toLowerCase()));
    for (const [id, pkg] of byId.entries()) {
      const isInstalledCli = cliSet.has(id.toLowerCase());
      byId.set(id, {
        ...pkg,
        installed: isInstalledCli || pkg.installed,
        installedVersion: isInstalledCli ? pkg.installedVersion || pkg.latestVersion : pkg.installedVersion,
      });
    }
  }

  return Array.from(byId.values());
}

export function persistBoardPackages(packages: BoardCorePackage[]): void {
  try {
    localStorage.setItem(PACKAGE_INDEX_STORAGE_KEY, JSON.stringify(packages));
  } catch {
    // ignore
  }
}

export function getBoardIndexLastUpdated(): number | null {
  try {
    const v = localStorage.getItem(PACKAGE_INDEX_UPDATED_KEY);
    return v ? Number(v) || null : null;
  } catch {
    return null;
  }
}

interface RawArduinoPackageIndex {
  packages?: Array<{
    name?: string;
    maintainer?: string;
    websiteURL?: string;
    platforms?: Array<{
      name?: string;
      architecture?: string;
      version?: string;
      boards?: Array<{ name?: string }>;
    }>;
  }>;
}

async function fetchUrlAsTextCrossPlatform(url: string): Promise<string> {
  if (Capacitor.isNativePlatform() && AppUpdaterNative) {
    try {
      const res = await AppUpdaterNative.fetchUrlText({ url, timeoutMs: 35000 });
      if (res?.text) return res.text;
    } catch {
      // fall back to standard fetch
    }
  }
  const resp = await fetch(url, { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} ${url}`);
  }
  return await resp.text();
}

export async function refreshOnlineBoardPackageIndex(
  currentPackages: BoardCorePackage[]
): Promise<{
  packages: BoardCorePackage[];
  updatedCount: number;
  sourcesQueried: number;
  errors: string[];
}> {
  const byId = new Map<string, BoardCorePackage>(
    currentPackages.map((p) => [p.id, { ...p }])
  );
  const errors: string[] = [];
  let updatedCount = 0;
  let sourcesQueried = 0;

  const urlsToFetch = [
    OFFICIAL_PACKAGE_INDEX_URL,
    ...ADDITIONAL_BOARD_MANAGER_URLS.slice(0, 4),
  ];

  await Promise.all(
    urlsToFetch.map(async (url) => {
      try {
        const text = await fetchUrlAsTextCrossPlatform(url);
        sourcesQueried += 1;
        const parsed = JSON.parse(text) as RawArduinoPackageIndex;
        const pkgList = parsed.packages ?? [];
        for (const pack of pkgList) {
          const packName = String(pack.name || '').trim();
          if (!packName) continue;
          const byArch = new Map<
            string,
            { name: string; versions: string[]; boards: Set<string> }
          >();
          for (const plat of pack.platforms ?? []) {
            const arch = String(plat.architecture || '').trim();
            const ver = String(plat.version || '').trim();
            if (!arch || !ver) continue;
            const entry = byArch.get(arch) ?? {
              name: String(plat.name || `${packName}:${arch}`),
              versions: [],
              boards: new Set<string>(),
            };
            if (!entry.versions.includes(ver)) entry.versions.push(ver);
            if (plat.name) entry.name = plat.name;
            for (const b of plat.boards ?? []) {
              if (b?.name) entry.boards.add(b.name);
            }
            byArch.set(arch, entry);
          }

          for (const [arch, info] of byArch.entries()) {
            const coreId = `${packName}:${arch}`;
            const sortedVers = [...info.versions].sort(compareSemverDesc);
            const latestVersion = sortedVers[0] ?? '1.0.0';
            const existing = byId.get(coreId);
            if (existing) {
              byId.set(coreId, {
                ...existing,
                name: info.name || existing.name,
                maintainer: pack.maintainer || existing.maintainer,
                latestVersion,
                availableVersions: sortedVers.slice(0, 12),
                boards:
                  info.boards.size > 0
                    ? Array.from(info.boards).slice(0, 20)
                    : existing.boards,
                indexUrl: url,
                source: existing.source === 'CLI' ? 'CLI' : 'INDEX',
              });
              updatedCount += 1;
            } else if (
              ['avr', 'renesas_uno', 'megaavr', 'sam', 'samd', 'mbed_giga', 'esp32', 'esp8266', 'rp2040', 'stm32'].includes(
                arch.toLowerCase()
              )
            ) {
              byId.set(coreId, {
                id: coreId,
                name: info.name,
                maintainer: pack.maintainer || packName,
                family:
                  arch === 'esp32'
                    ? 'esp32'
                    : arch === 'esp8266'
                    ? 'esp8266'
                    : arch === 'rp2040'
                    ? 'rp2040'
                    : packName === 'arduino'
                    ? 'arduino'
                    : 'arm',
                architectures: [arch],
                installedVersion: null,
                latestVersion,
                availableVersions: sortedVers.slice(0, 10),
                indexUrl: url,
                boards: Array.from(info.boards).slice(0, 15),
                installed: false,
                source: 'INDEX',
                descriptionMs: `Pakej board ${info.name} (${pack.maintainer || packName}) daripada indeks rasmi.`,
                descriptionEn: `${info.name} board core package (${pack.maintainer || packName}) from official index.`,
              });
              updatedCount += 1;
            }
          }
        }
      } catch (err) {
        errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
      }
    })
  );

  const merged = Array.from(byId.values());
  persistBoardPackages(merged);
  try {
    localStorage.setItem(PACKAGE_INDEX_UPDATED_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  return { packages: merged, updatedCount, sourcesQueried, errors };
}
