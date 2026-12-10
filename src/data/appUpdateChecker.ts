import type {
  ReleaseCommitSummary,
  ReleaseSummaryEntry,
  ReleaseUpdateInfo,
} from '../types/models';

export const DEFAULT_GITHUB_REPO = 'lele59-png/Arduinosim-compiler-zer0';
export const INSTALLED_VERSION_NAME = '1.0.44';
export const INSTALLED_VERSION_CODE = 67;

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
    version: '1.0.39',
    date: '2026-12-09',
    titleMs: 'Osiloskop & Penganalisis Logik, Penyahkod Bas I2C/SPI, Pemeriksa HEX & Telemetri Sensor',
    titleEn: 'Oscilloscope & Logic Analyzer, I2C/SPI Bus Sniffer, HEX Inspector & Multi-Sensor Telemetry',
    highlightsMs: [
      'Penambahan komponen Sensor Mikrofon (KY-037) serta pembaikan penghurai kelas & pemula pembina C++.',
      'Panel Osiloskop & Penganalisis Logik berbilang saluran, Penyahkod Protokol Bas I2C/SPI masa nyata, dan carta Telemetri I2C serentak.',
      'Pemeriksa Binari HEX terkompil untuk menyemak ofset memori & segmen Flash, templat library sensor I2C (MPU6050, BME280), dan dialog konfigurasi eksport PNG/JSON lanjutan.',
    ],
    highlightsEn: [
      'Added Microphone sensor component (KY-037) and improved C++ constructor/initializer parsing.',
      'Added interactive Oscilloscope & multi-channel Logic Analyzer, real-time I2C/SPI Bus Protocol Sniffer, and simultaneous I2C Telemetry charts.',
      'Added compiled binary HEX Inspector, preset I2C sensor library templates (MPU6050, BME280), and advanced PNG DPI & JSON export configuration dialog.',
    ],
  },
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

export interface CheckUpdateOptions {
  token?: string | null;
  timeoutMs?: number;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function tryRawGithubFallback(
  repoSlug: string,
  timeoutMs: number
): Promise<ReleaseUpdateInfo | null> {
  const branches = ['main', 'master'];
  const ts = Date.now();

  for (const branch of branches) {
    try {
      const pkgUrl = `https://raw.githubusercontent.com/${repoSlug}/${branch}/package.json?ts=${ts}`;
      const pkgRes = await fetchWithTimeout(pkgUrl, { cache: 'no-store' }, timeoutMs);
      if (!pkgRes.ok) continue;
      const pkg = (await pkgRes.json()) as { version?: string };
      const remoteVer = (pkg.version || '').trim().replace(/^[vV]/, '');
      if (!remoteVer) continue;

      let remoteBuildCode: number | null = null;
      let remoteChangelogNotes = '';

      try {
        const checkerUrl = `https://raw.githubusercontent.com/${repoSlug}/${branch}/src/data/appUpdateChecker.ts?ts=${ts}`;
        const checkerRes = await fetchWithTimeout(checkerUrl, { cache: 'no-store' }, timeoutMs);
        if (checkerRes.ok) {
          const src = await checkerRes.text();
          const codeMatch = src.match(/INSTALLED_VERSION_CODE\s*=\s*(\d+)/);
          if (codeMatch) {
            const n = Number(codeMatch[1]);
            if (Number.isFinite(n)) remoteBuildCode = n;
          }
          const verEscaped = remoteVer.replace(/\./g, '\\.');
          const blockRe = new RegExp(
            `version:\\s*'${verEscaped}'[\\s\\S]*?highlightsMs:\\s*\\[([\\s\\S]*?)\\]`,
            'm'
          );
          const blockMatch = src.match(blockRe);
          if (blockMatch?.[1]) {
            const bullets = Array.from(blockMatch[1].matchAll(/['"]([^'"]+)['"]/g)).map((m) => `- ${m[1]}`);
            if (bullets.length > 0) {
              remoteChangelogNotes = bullets.join('\n');
            }
          }
        }
      } catch {
        // Optional metadata enrichment
      }

      const remoteTag = `v${remoteVer}`;
      const hasUpdate = isNewerThanInstalled(remoteVer, remoteBuildCode);

      return {
        repoSlug,
        installedVersionName: INSTALLED_VERSION_NAME,
        installedVersionCode: INSTALLED_VERSION_CODE,
        latestTag: remoteTag,
        latestVersionName: remoteVer,
        latestVersionCode: remoteBuildCode,
        hasUpdate,
        releaseUrl: `https://github.com/${repoSlug}/releases/tag/${encodeURIComponent(remoteTag)}`,
        apkDownloadUrl: remoteBuildCode
          ? `https://github.com/${repoSlug}/releases/download/${encodeURIComponent(
              remoteTag
            )}/ArduinoSim-Droid-${remoteVer}-build${remoteBuildCode}.apk`
          : null,
        exeDownloadUrl: remoteBuildCode
          ? `https://github.com/${repoSlug}/releases/download/${encodeURIComponent(
              remoteTag
            )}/ArduinoSim-Droid-Setup-${remoteVer}-build${remoteBuildCode}.exe`
          : null,
        apkSha256Url: remoteBuildCode
          ? `https://github.com/${repoSlug}/releases/download/${encodeURIComponent(
              remoteTag
            )}/ArduinoSim-Droid-${remoteVer}-build${remoteBuildCode}.apk.sha256`
          : null,
        exeSha256Url: remoteBuildCode
          ? `https://github.com/${repoSlug}/releases/download/${encodeURIComponent(
              remoteTag
            )}/ArduinoSim-Droid-Setup-${remoteVer}-build${remoteBuildCode}.exe.sha256`
          : null,
        apkSha256: null,
        exeSha256: null,
        publishedAt: null,
        releaseNotes: remoteChangelogNotes,
        newerReleases: [],
        recentCommits: [],
        checkedAt: new Date().toISOString(),
        source: 'RAW_FALLBACK',
      };
    } catch {
      // Try next branch
    }
  }
  return null;
}

export async function checkLatestRelease(
  repoInput: string,
  options: CheckUpdateOptions = {}
): Promise<ReleaseUpdateInfo> {
  const repoSlug = normalizeRepoSlug(repoInput);
  const timeoutMs = options.timeoutMs ?? 12000;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  const cleanToken = options.token?.trim();
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
  }

  let res: Response | null = null;
  let apiError: Error | null = null;

  try {
    res = await fetchWithTimeout(
      `https://api.github.com/repos/${repoSlug}/releases?per_page=15`,
      { cache: 'no-store', headers },
      timeoutMs
    );
  } catch (err) {
    apiError = err instanceof Error ? err : new Error('Network error while checking updates.');
  }

  if (!res || !res.ok) {
    const status = res?.status ?? 0;
    const isRateLimitedOrTransient =
      !res || status === 403 || status === 429 || status >= 500 || status === 404;

    if (isRateLimitedOrTransient) {
      const rawFallback = await tryRawGithubFallback(repoSlug, timeoutMs);
      if (rawFallback) {
        return rawFallback;
      }
    }

    if (apiError) {
      if (apiError.name === 'AbortError') {
        throw new Error('Timeout checking GitHub updates. Please check your internet connection.');
      }
      throw apiError;
    }
    if (status === 404) {
      throw new Error(`No published GitHub Release yet for ${repoSlug}.`);
    }
    if (status === 403 || status === 429) {
      throw new Error('GitHub API rate limit exceeded (403). Please try again shortly or connect a GitHub token.');
    }
    const errText = res ? await res.text().catch(() => '') : '';
    throw new Error(`GitHub API HTTP ${status} ${errText.slice(0, 120)}`);
  }

  const list = ((await res.json()) as GithubReleaseDto[]).filter((r) => !r.draft);

  // Also check /releases/latest in case latest release wasn't in the first 15 items
  try {
    const latestRes = await fetchWithTimeout(
      `https://api.github.com/repos/${repoSlug}/releases/latest`,
      { cache: 'no-store', headers },
      timeoutMs
    );
    if (latestRes.ok) {
      const latestDto = (await latestRes.json()) as GithubReleaseDto;
      if (
        latestDto &&
        !latestDto.draft &&
        latestDto.tag_name &&
        !list.some((item) => item.tag_name === latestDto.tag_name)
      ) {
        list.unshift(latestDto);
      }
    }
  } catch {
    // Non-fatal; proceed with releases list
  }

  let dto: GithubReleaseDto | undefined;
  let sortedList: GithubReleaseDto[] = [];
  if (list.length > 0) {
    sortedList = [...list].sort((a, b) => {
      const va = (a.tag_name || a.name || '0.0.0').trim().replace(/^[vV]/, '');
      const vb = (b.tag_name || b.name || '0.0.0').trim().replace(/^[vV]/, '');
      const cmp = compareSemVer(vb, va);
      if (cmp !== 0) return cmp;
      const codeDiff = (extractBuildCode(b) ?? 0) - (extractBuildCode(a) ?? 0);
      if (codeDiff !== 0) return codeDiff;
      const ta = a.published_at ? Date.parse(a.published_at) : 0;
      const tb = b.published_at ? Date.parse(b.published_at) : 0;
      return tb - ta;
    });
    dto = sortedList[0];
  } else {
    const tagRes = await fetchWithTimeout(
      `https://api.github.com/repos/${repoSlug}/tags?per_page=15`,
      { cache: 'no-store', headers },
      timeoutMs
    );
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
    const rawFallback = await tryRawGithubFallback(repoSlug, timeoutMs);
    if (rawFallback) {
      return rawFallback;
    }
    throw new Error(`No published GitHub Release yet for ${repoSlug}.`);
  }

  const remoteTag = dto.tag_name || dto.name || `v${INSTALLED_VERSION_NAME}`;
  const remoteVer = remoteTag.trim().replace(/^[vV]/, '') || INSTALLED_VERSION_NAME;
  const assets = dto.assets ?? [];
  const apkAsset =
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk') && !a.name.toLowerCase().includes('latest')) ??
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));
  const exeAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));
  const apkShaAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.apk.sha256'));
  const exeShaAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.exe.sha256'));

  const rawBody = (dto.body || '').trim();
  const apkShaBodyMatch = rawBody.match(/([a-fA-F0-9]{64})\s+\*?[^\r\n]*\.apk\b/i);
  const exeShaBodyMatch = rawBody.match(/([a-fA-F0-9]{64})\s+\*?[^\r\n]*\.exe\b/i);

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
      const cmpRes = await fetchWithTimeout(
        `https://api.github.com/repos/${repoSlug}/compare/${encodeURIComponent(baseTag)}...${encodeURIComponent(remoteTag)}`,
        { cache: 'no-store', headers },
        timeoutMs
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
        const commitsRes = await fetchWithTimeout(
          `https://api.github.com/repos/${repoSlug}/commits?per_page=12&sha=${encodeURIComponent(remoteTag)}`,
          { cache: 'no-store', headers },
          timeoutMs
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
    apkSha256Url: apkShaAsset?.browser_download_url || null,
    exeSha256Url: exeShaAsset?.browser_download_url || null,
    apkSha256: apkShaBodyMatch?.[1]?.toLowerCase() || null,
    exeSha256: exeShaBodyMatch?.[1]?.toLowerCase() || null,
    publishedAt: dto.published_at || null,
    releaseNotes: rawBody,
    newerReleases,
    recentCommits,
    checkedAt: new Date().toISOString(),
    source: 'GITHUB_API',
  };
}
