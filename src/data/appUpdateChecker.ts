import type { ReleaseUpdateInfo } from '../types/models';

export const DEFAULT_GITHUB_REPO = 'lele59-png/Arduinosim-compiler-zer0';
export const INSTALLED_VERSION_NAME = '1.0.2';
export const INSTALLED_VERSION_CODE = 3;

export interface VersionChangelogItem {
  version: string;
  date: string;
  titleMs: string;
  titleEn: string;
  highlightsMs: string[];
  highlightsEn: string[];
}

export const VERSION_CHANGELOG: VersionChangelogItem[] = [
  {
    version: '1.0.2',
    date: '2026-12-06',
    titleMs: 'Ikon APK & EXE Baharu serta Pembaikan Enjin Simulator',
    titleEn: 'New APK & EXE Icons and Simulator Engine Fixes',
    highlightsMs: [
      'Ikon aplikasi baharu untuk Android APK dan Windows EXE yang menampilkan cip mikropengawal, jejak PCB, LED dan gelombang isyarat.',
      'Pembaikan pengkompil (do-while, switch/case, tatasusunan, prototaip fungsi), ESP32 LEDC PWM, IRrecv dan pengesanan litar pintas kuasa luaran.',
      'Penstabilan sentuhan kanvas 2D/3D (pinch-to-zoom, pad kekunci sentuh), paparan Serial.print langsung dan penjajaran lipatan kod.',
    ],
    highlightsEn: [
      'New custom application icons for Android APK and Windows EXE featuring a microcontroller chip, PCB traces, power LED, and signal waveform.',
      'Compiler & VM fixes (do-while, switch/case fall-through, fixed arrays, prototypes, ESP32 LEDC PWM, IRrecv, external power short detection).',
      'Smoother 2D/3D touch interactions (midpoint pinch-to-zoom, touch keypad), live Serial.print streaming, and aligned code folding.',
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-05',
    titleMs: 'Menu Utama, Simulator 3D PBR & Integrasi GitHub',
    titleEn: 'Main Menu Hub, PBR 3D Simulator & GitHub Sync',
    highlightsMs: [
      'Menu Utama baharu dengan pengurusan fail simulator (Simpan Storan, Duplicate, Padam, Eksport/Import).',
      'Menu garis tiga di atas kanan dengan akses Settings, Maklumat Update mengikut versi, Plugins, GitHub (.ino upload), dan Example mengikut Board.',
      'Simulator 3D WebGL bertekstur realistik menggunakan Three.js bersama paparan split adaptif orientasi potret dan landskap.',
    ],
    highlightsEn: [
      'New Main Menu hub with full simulator file management (Save to Storage, Duplicate, Delete, Export/Import).',
      'Top-right hamburger menu with Settings, Version Update Info, Plugins, GitHub (.ino upload), and Board-grouped Examples.',
      'Realistic textured WebGL Three.js 3D simulator with orientation-aware portrait/landscape resizable split layout.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-11-18',
    titleMs: 'Enjin Pengkompil, Breadboard 2D & Papan ESP32/RP2040',
    titleEn: 'Compiler Engine, 2D Breadboard & ESP32/RP2040 Boards',
    highlightsMs: [
      'Pengkompil C++ Arduino & MicroPython dengan diagnostik Flash/SRAM dan Serial Monitor/Plotter.',
      'Penyelesai litar Union-Find untuk 26 board (Uno, Mega, Nano, ESP32-S2/S3/C3/C6, Pico, Teensy, STM32).',
      'Sokongan muat naik USB Serial & protokol Wi-Fi/MQTT/BLE maya.',
    ],
    highlightsEn: [
      'Arduino C++ & MicroPython compiler with Flash/SRAM diagnostics and Serial Monitor/Plotter.',
      'Union-Find netlist circuit solver across 26 boards (Uno, Mega, Nano, ESP32-S2/S3/C3/C6, Pico, Teensy, STM32).',
      'USB Web Serial upload and virtual Wi-Fi/MQTT/BLE simulation support.',
    ],
  },
];

export function normalizeRepoSlug(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = trimmed.split('/').filter(Boolean);
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : DEFAULT_GITHUB_REPO;
}

function parseVersionSegments(raw: string): number[] {
  const cleaned = raw.trim().replace(/^[vV]/, '').split('-')[0].split('+')[0];
  const matches = cleaned.match(/\d+/g);
  return matches ? matches.map(Number) : [0];
}

export function compareSemVer(remote: string, local: string): number {
  const rNums = parseVersionSegments(remote);
  const lNums = parseVersionSegments(local);
  const maxLen = Math.max(rNums.length, lNums.length);
  for (let i = 0; i < maxLen; i++) {
    const rv = rNums[i] ?? 0;
    const lv = lNums[i] ?? 0;
    if (rv !== lv) return rv > lv ? 1 : -1;
  }
  return 0;
}

export async function checkLatestRelease(repoInput: string): Promise<ReleaseUpdateInfo> {
  const repoSlug = normalizeRepoSlug(repoInput);
  const res = await fetch(`https://api.github.com/repos/${repoSlug}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (res.status === 404) {
    throw new Error(`No published GitHub Release yet for ${repoSlug}.`);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub API HTTP ${res.status} ${errText.slice(0, 120)}`);
  }

  const dto = (await res.json()) as {
    tag_name?: string;
    name?: string;
    html_url?: string;
    body?: string;
    published_at?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const remoteTag = dto.tag_name || dto.name || `v${INSTALLED_VERSION_NAME}`;
  const remoteVer = remoteTag.trim().replace(/^[vV]/, '') || INSTALLED_VERSION_NAME;
  const assets = dto.assets ?? [];
  const apkAsset =
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk') && !a.name.toLowerCase().includes('latest')) ??
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));
  const exeAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));

  return {
    repoSlug,
    installedVersionName: INSTALLED_VERSION_NAME,
    installedVersionCode: INSTALLED_VERSION_CODE,
    latestTag: remoteTag,
    latestVersionName: remoteVer,
    hasUpdate: compareSemVer(remoteVer, INSTALLED_VERSION_NAME) > 0,
    releaseUrl: dto.html_url || `https://github.com/${repoSlug}/releases/latest`,
    apkDownloadUrl: apkAsset?.browser_download_url || null,
    exeDownloadUrl: exeAsset?.browser_download_url || null,
    publishedAt: dto.published_at || null,
    releaseNotes: (dto.body || '').trim(),
  };
}
