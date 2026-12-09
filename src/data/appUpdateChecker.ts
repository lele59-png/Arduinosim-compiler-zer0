import type {
  ReleaseCommitSummary,
  ReleaseSummaryEntry,
  ReleaseUpdateInfo,
} from '../types/models';

export const DEFAULT_GITHUB_REPO = 'lele59-png/Arduinosim-compiler-zer0';
export const INSTALLED_VERSION_NAME = '1.0.38';
export const INSTALLED_VERSION_CODE = 59;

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
    version: '1.0.38',
    date: '2026-12-09',
    titleMs: 'Import Library .ZIP/.h/.cpp, Sensor Mikrofon + LED, Ikon EXE Segerak & Semakan Apa Yang Terbaru',
    titleEn: 'Enhanced .ZIP/.h/.cpp Library Import, Microphone + LED Examples, Synced EXE Icon & What’s New Checker',
    highlightsMs: [
      'Pembaikan import library .zip dan fail .h/.cpp (termasuk sub-folder src/, library.properties, contoh .ino dalam .zip, senarai pemula pembina C++ dan pemboleh ubah ahli this).',
      'Komponen baharu Sensor Mikrofon / Bunyi (KY-037/MAX4466) bersama kawalan paras bunyi, butang Tepuk (Clap) & contoh litar Mikrofon + LED.',
      'Pembaikan penapis contoh mengikut keluarga board (Arduino, ESP32/ESP8266, Raspberry Pi Pico / STM32 / Teensy) serta contoh lengkap board & library.',
      'Ikon pemasang & aplikasi Windows (.exe) kini dijana terus daripada ikon rasmi APK supaya kedua-duanya sepadan.',
      'Bahagian Semakan Update kini memaparkan ringkasan "Apa Yang Terbaru" daripada keluaran GitHub baharu & senarai perubahan terkini secara automatik.',
    ],
    highlightsEn: [
      'Fixed .zip and .h/.cpp library imports (supporting src/ subfolders, library.properties, bundled .zip examples, C++ constructor initializer lists, and instance member access).',
      'Added Sound / Microphone Sensor component (KY-037/MAX4466) with live dB/level slider, Clap burst trigger, and Microphone + LED starter example.',
      'Fixed board family filtering and expanded ready-to-run examples across boards and libraries.',
      'Windows installer & executable (.exe) icon is now built directly from the official APK icon so both match identically.',
      'Update Checker now automatically fetches and highlights "What’s New" notes and recent commits whenever a newer release is available.',
    ],
  },
  {
    version: '1.0.25',
    date: '2026-12-07',
    titleMs: 'Auto-Detect USB & ESP32 di EXE, Auto-Save, Cari & Ganti, serta Pembaikan Navigasi',
    titleEn: 'USB & ESP32 Auto-Detect in EXE, Auto-Save, Search & Replace, and Navigation Polish',
    highlightsMs: [
      'Aliran baharu Muat Naik USB 3-langkah: pilih board -> port USB dikesan automatik (termasuk ESP32 CP210x/CH340 pada Windows .exe) -> Semak, Compile & Upload terus dengan arduino-cli.',
      'Sokongan Auto-Save berkala ke storan, pemilih tema warna sintaks editor (Monokai, Dracula, Solarized), dialog Pintasan Papan Kekunci, dan Cari & Ganti (Ctrl+F / Ctrl+H).',
      'Pembaikan tatal tetikus/keypad pada toolbar & kanvas, drag-and-drop komponen ke breadboard, menu klik-kanan komponen (Duplicate/Copy/Paste/Padam) serta klik-kanan luar breadboard untuk kembali ke ruang kerja utama.',
    ],
    highlightsEn: [
      'Streamlined 3-step USB Uploader: select board -> live USB port auto-detection (including ESP32 CP210x/CH340 in Windows .exe) -> Verify, Compile & Upload with arduino-cli.',
      'Periodic sketch Auto-Save, editor syntax highlighting themes (Monokai, Dracula, Solarized), Keyboard Shortcuts dialog, and Search & Replace (Ctrl+F / Ctrl+H).',
      'Fixed mouse-wheel/touchpad scrolling across toolbars and canvases, component drag-and-drop onto breadboard, right-click component actions, and quick return to main workspace.',
    ],
  },
  {
    version: '1.0.3',
    date: '2026-12-06',
    titleMs: 'Penjajaran Pin Breadboard Tepat & Auto-Versi Kemas Kini',
    titleEn: 'Exact Breadboard Pin Alignment & Auto-Increment Updates',
    highlightsMs: [
      'Semua komponen dan wayar dalam paparan 2D, 3D, auto-sync, dan litar contoh kini melekat tepat pada lubang breadboard tanpa tersambung terus pada objek komponen.',
      'Pembaikan pengesan sambungan netlist supaya pin tidak bersambung tidak menunjukkan status sambungan palsu serta laluan wayar 3D/2D tidak menembusi badan komponen.',
      'Sistem versi baharu automatik menaikkan nombor versi dan build setiap kali ada kemas kini baharu serta menyemak kemas kini secara automatik pada permulaan.',
    ],
    highlightsEn: [
      'All components and wires in 2D, 3D, auto-sync, and built-in examples snap accurately onto breadboard holes without attaching directly onto component bodies.',
      'Fixed netlist connectivity checks to prevent false-positive pin connections and routed 2D/3D wires cleanly out of breadboard sockets.',
      'Automatic version increment system bumps the release version and build code on every new update with background startup update detection.',
    ],
  },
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

interface GithubReleaseDto {
  tag_name?: string;
  name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  draft?: boolean;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
}

function extractBuildCode(dto: GithubReleaseDto): number | null {
  let remoteBuildCode: number | null = null;
  for (const a of dto.assets ?? []) {
    const m = a.name?.match(/-build(\d+)/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n)) {
        remoteBuildCode = remoteBuildCode === null ? n : Math.max(remoteBuildCode, n);
      }
    }
  }
  if (remoteBuildCode === null && dto.body) {
    const bodyMatch = dto.body.match(/Build\s*#?\s*(\d+)/i);
    if (bodyMatch) {
      const n = Number(bodyMatch[1]);
      if (Number.isFinite(n)) remoteBuildCode = n;
    }
  }
  return remoteBuildCode;
}

function isNewerThanInstalled(version: string, buildCode: number | null): boolean {
  const cmp = compareSemVer(version, INSTALLED_VERSION_NAME);
  return cmp > 0 || (cmp === 0 && buildCode !== null && buildCode > INSTALLED_VERSION_CODE);
}

export function extractWhatNewBullets(rawNotes: string): string[] {
  if (!rawNotes) return [];
  const lines = rawNotes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => {
      if (!l) return false;
      if (/^#{1,6}\s*/.test(l)) return false;
      if (/^Versi v[\d.]+ \(Build #\d+\) dari commit/i.test(l)) return false;
      if (/^Muat turun (APK untuk Android|installer Windows)/i.test(l)) return false;
      if (/^Untuk kemas kini Android/i.test(l)) return false;
      if (/^\*{0,2}Full Changelog\*{0,2}\s*:/i.test(l)) return false;
      return true;
    })
    .map((l) => l.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
  return Array.from(new Set(lines));
}

export async function checkLatestRelease(repoInput: string): Promise<ReleaseUpdateInfo> {
  const repoSlug = normalizeRepoSlug(repoInput);
  const res = await fetch(`https://api.github.com/repos/${repoSlug}/releases?per_page=15`, {
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (res.status === 404) {
    throw new Error(`No published GitHub Release yet for ${repoSlug}.`);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub API HTTP ${res.status} ${errText.slice(0, 120)}`);
  }

  const list = ((await res.json()) as GithubReleaseDto[]).filter((r) => !r.draft);

  let dto: GithubReleaseDto | undefined;
  let sortedList: GithubReleaseDto[] = [];
  if (list.length > 0) {
    sortedList = [...list].sort((a, b) => {
      const va = (a.tag_name || a.name || '0.0.0').trim().replace(/^[vV]/, '');
      const vb = (b.tag_name || b.name || '0.0.0').trim().replace(/^[vV]/, '');
      const cmp = compareSemVer(vb, va);
      if (cmp !== 0) return cmp;
      return (extractBuildCode(b) ?? 0) - (extractBuildCode(a) ?? 0);
    });
    dto = sortedList[0];
  } else {
    const tagRes = await fetch(`https://api.github.com/repos/${repoSlug}/tags?per_page=10`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (tagRes.ok) {
      const tags = (await tagRes.json()) as Array<{ name?: string }>;
      if (tags.length > 0) {
        const sortedTags = [...tags].sort((a, b) =>
          compareSemVer((b.name || '0.0.0').replace(/^[vV]/, ''), (a.name || '0.0.0').replace(/^[vV]/, ''))
        );
        const topTag = sortedTags[0]?.name;
        if (topTag) {
          dto = {
            tag_name: topTag,
            name: topTag,
            html_url: `https://github.com/${repoSlug}/releases/tag/${encodeURIComponent(topTag)}`,
            body: '',
            assets: [],
          };
          sortedList = [dto];
        }
      }
    }
  }

  if (!dto) {
    throw new Error(`No published GitHub Release yet for ${repoSlug}.`);
  }

  const remoteTag = dto.tag_name || dto.name || `v${INSTALLED_VERSION_NAME}`;
  const remoteVer = remoteTag.trim().replace(/^[vV]/, '') || INSTALLED_VERSION_NAME;
  const assets = dto.assets ?? [];
  const apkAsset =
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk') && !a.name.toLowerCase().includes('latest')) ??
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));
  const exeAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));

  const remoteBuildCode = extractBuildCode(dto);
  const hasUpdate = isNewerThanInstalled(remoteVer, remoteBuildCode);

  const newerReleases: ReleaseSummaryEntry[] = sortedList
    .map((item) => {
      const tag = (item.tag_name || item.name || '').trim();
      const ver = tag.replace(/^[vV]/, '') || '0.0.0';
      const bCode = extractBuildCode(item);
      return {
        tag: tag || `v${ver}`,
        name: (item.name || tag || `v${ver}`).trim(),
        version: ver,
        buildCode: bCode,
        publishedAt: item.published_at || null,
        notes: (item.body || '').trim(),
        htmlUrl: item.html_url || `https://github.com/${repoSlug}/releases/tag/${encodeURIComponent(tag)}`,
      };
    })
    .filter((entry) => isNewerThanInstalled(entry.version, entry.buildCode ?? null))
    .slice(0, 8);

  let recentCommits: ReleaseCommitSummary[] = [];
  if (hasUpdate) {
    try {
      const baseTag = `v${INSTALLED_VERSION_NAME}`;
      const cmpRes = await fetch(
        `https://api.github.com/repos/${repoSlug}/compare/${encodeURIComponent(baseTag)}...${encodeURIComponent(remoteTag)}`,
        {
          cache: 'no-store',
          headers: { Accept: 'application/vnd.github+json' },
        }
      );
      if (cmpRes.ok) {
        const cmpJson = (await cmpRes.json()) as {
          commits?: Array<{
            sha?: string;
            html_url?: string;
            commit?: { message?: string; author?: { date?: string } };
          }>;
        };
        recentCommits = (cmpJson.commits ?? [])
          .map((c) => ({
            sha: (c.sha || '').slice(0, 7),
            message: (c.commit?.message || '').split('\n')[0].trim(),
            date: c.commit?.author?.date || null,
            url: c.html_url,
          }))
          .filter((c) => c.message && !/\[skip ci\]/i.test(c.message))
          .reverse()
          .slice(0, 12);
      }
    } catch {
      // Ignore compare errors gracefully
    }

    if (recentCommits.length === 0) {
      try {
        const commitsRes = await fetch(
          `https://api.github.com/repos/${repoSlug}/commits?per_page=12&sha=${encodeURIComponent(remoteTag)}`,
          {
            cache: 'no-store',
            headers: { Accept: 'application/vnd.github+json' },
          }
        );
        if (commitsRes.ok) {
          const arr = (await commitsRes.json()) as Array<{
            sha?: string;
            html_url?: string;
            commit?: { message?: string; author?: { date?: string } };
          }>;
          recentCommits = arr
            .map((c) => ({
              sha: (c.sha || '').slice(0, 7),
              message: (c.commit?.message || '').split('\n')[0].trim(),
              date: c.commit?.author?.date || null,
              url: c.html_url,
            }))
            .filter((c) => c.message && !/\[skip ci\]/i.test(c.message))
            .slice(0, 10);
        }
      } catch {
        // Ignore commits fetch errors gracefully
      }
    }
  }

  return {
    repoSlug,
    installedVersionName: INSTALLED_VERSION_NAME,
    installedVersionCode: INSTALLED_VERSION_CODE,
    latestTag: remoteTag,
    latestVersionName: remoteVer,
    latestVersionCode: remoteBuildCode,
    hasUpdate,
    releaseUrl: dto.html_url || `https://github.com/${repoSlug}/releases/latest`,
    apkDownloadUrl: apkAsset?.browser_download_url || null,
    exeDownloadUrl: exeAsset?.browser_download_url || null,
    publishedAt: dto.published_at || null,
    releaseNotes: (dto.body || '').trim(),
    newerReleases,
    recentCommits,
  };
}
