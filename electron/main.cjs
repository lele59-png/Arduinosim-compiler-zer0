const { app, BrowserWindow, dialog, ipcMain, net, shell, screen } = require('electron');
const { execFile, exec, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { StringDecoder } = require('string_decoder');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.zer0.microcontrolsim');
}

const shortPathCache = new Map();
const spaceFreeDirCache = new Map();

function getArduinoSimStorageDir() {
  const dir = path.join(app.getPath('documents'), 'MicroControlSim');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getArduinoSimLibrariesDir() {
  const dir = path.join(getArduinoSimStorageDir(), 'libraries');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getBundledArduinoDataDir() {
  return path.join(process.resourcesPath || '', 'bin', 'arduino-data');
}

function getBundledLibrariesDir() {
  const exeDir = app.isPackaged ? path.dirname(process.execPath) : '';
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', 'bundled-libraries'),
    exeDir ? path.join(exeDir, 'resources', 'bin', 'bundled-libraries') : '',
    exeDir ? path.join(exeDir, 'bundled-libraries') : '',
    path.join(__dirname, '..', 'build', 'bin', 'bundled-libraries'),
  ].filter(Boolean);
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {
      // ignore
    }
  }
  return '';
}

const BUNDLED_LIBS_SEED_MARKER = '.seeded-bundled-libs-v1';
let activeLibsSeedPromise = null;

function hasAnyCodeFilesOutsideArch(dirPath) {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isDirectory()) {
        if (/^arch$/i.test(ent.name) || /^(?:extras|docs?|tests?|\.git)$/i.test(ent.name)) continue;
        if (/^src$/i.test(ent.name)) {
          const srcEntries = fs.readdirSync(path.join(dirPath, ent.name));
          if (srcEntries.some((f) => /\.(h|hpp|cpp|c)$/i.test(f))) return true;
        }
      } else if (ent.isFile() && /\.(h|hpp|cpp|c)$/i.test(ent.name)) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

function copyDirContentsRecursiveSync(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, ent.name);
    const dst = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      copyDirContentsRecursiveSync(src, dst);
    } else if (ent.isFile() && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }
}

function removeOrQuarantineArchFolder(archPath, labelPrefix) {
  try {
    if (!fs.existsSync(archPath)) return false;
    const quarantineDir = path.join(getManagedRootDir(), 'legacy-arch-quarantine');
    fs.mkdirSync(quarantineDir, { recursive: true });
    const dest = path.join(
      quarantineDir,
      `${String(labelPrefix || 'lib').replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}`
    );
    try {
      fs.renameSync(archPath, dest);
    } catch {
      fs.rmSync(archPath, { recursive: true, force: true });
    }
    if (fs.existsSync(archPath)) {
      fs.rmSync(archPath, { recursive: true, force: true });
    }
    return true;
  } catch {
    try {
      fs.rmSync(archPath, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  }
}

function sanitizeLegacyArchFoldersInDir(libsDir) {
  let fixedCount = 0;
  if (!libsDir || !fs.existsSync(libsDir)) return fixedCount;
  try {
    const topEntries = fs.readdirSync(libsDir, { withFileTypes: true });
    for (const ent of topEntries) {
      if (!ent.isDirectory()) continue;
      const libPath = path.join(libsDir, ent.name);
      // Direct <libsDir>/arch folder is invalid for arduino-cli
      if (/^arch$/i.test(ent.name)) {
        if (removeOrQuarantineArchFolder(libPath, 'root_arch')) fixedCount++;
        continue;
      }
      try {
        const subEntries = fs.readdirSync(libPath, { withFileTypes: true });
        for (const sub of subEntries) {
          if (!sub.isDirectory()) continue;
          const subPath = path.join(libPath, sub.name);
          if (/^arch$/i.test(sub.name)) {
            // If this library had ALL its code only inside arch/<archName>, rescue avr/generic headers into src/
            if (!hasAnyCodeFilesOutsideArch(libPath)) {
              try {
                const archSubDirs = fs
                  .readdirSync(subPath, { withFileTypes: true })
                  .filter((d) => d.isDirectory())
                  .sort((a, b) => (/^avr$/i.test(a.name) ? -1 : /^avr$/i.test(b.name) ? 1 : a.name.localeCompare(b.name)));
                if (archSubDirs.length > 0) {
                  copyDirContentsRecursiveSync(
                    path.join(subPath, archSubDirs[0].name),
                    path.join(libPath, 'src')
                  );
                }
              } catch {
                // ignore rescue failure
              }
              const propsPath = path.join(libPath, 'library.properties');
              if (!fs.existsSync(propsPath)) {
                try {
                  fs.writeFileSync(
                    propsPath,
                    `name=${ent.name}\nversion=1.0.0\nauthor=ArduinoSim\nmaintainer=ArduinoSim\nsentence=Auto-migrated library\nparagraph=Migrated legacy arch library\ncategory=Other\narchitectures=*\n`,
                    'utf8'
                  );
                } catch {
                  // ignore
                }
              }
            }
            if (removeOrQuarantineArchFolder(subPath, ent.name)) fixedCount++;
          } else if (!/^(?:src|examples?|extras|docs?|tests?|\.git)$/i.test(sub.name)) {
            // Check 1 level deeper in case a wrapper folder held <Wrapper>/<Lib>/arch
            try {
              const nested = fs.readdirSync(subPath, { withFileTypes: true });
              for (const n of nested) {
                if (n.isDirectory() && /^arch$/i.test(n.name)) {
                  if (removeOrQuarantineArchFolder(path.join(subPath, n.name), `${ent.name}_${sub.name}`)) {
                    fixedCount++;
                  }
                }
              }
            } catch {
              // ignore unreadable nested dir
            }
          }
        }
      } catch {
        // ignore unreadable library folder
      }
    }
  } catch {
    // ignore
  }
  return fixedCount;
}

function isBrokenArchIncludeLibrary(libDir) {
  if (!libDir || !fs.existsSync(libDir)) return false;
  const dirsToCheck = [libDir, path.join(libDir, 'src')];
  for (const dir of dirsToCheck) {
    if (!fs.existsSync(dir)) continue;
    try {
      for (const fn of fs.readdirSync(dir)) {
        if (!/\.(h|hpp)$/i.test(fn)) continue;
        const fp = path.join(dir, fn);
        try {
          if (!fs.statSync(fp).isFile()) continue;
          const txt = fs.readFileSync(fp, 'utf8');
          const matches = txt.matchAll(/^\s*#\s*include\s*["<](arch\/[^">]+)[">]/gim);
          for (const m of matches) {
            const relTarget = m[1].replace(/\//g, path.sep);
            if (!fs.existsSync(path.join(dir, relTarget))) {
              return true;
            }
          }
        } catch {
          // ignore unreadable header
        }
      }
    } catch {
      // ignore unreadable dir
    }
  }
  return false;
}

function repairBrokenArchLibrariesInDir(libsDir, { onProgress } = {}) {
  let repaired = 0;
  if (!libsDir || !fs.existsSync(libsDir)) return repaired;
  const bundledLibsDir = getBundledLibrariesDir();
  try {
    for (const ent of fs.readdirSync(libsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const libDir = path.join(libsDir, ent.name);
      const isBroken = isBrokenArchIncludeLibrary(libDir);
      if (!isBroken) continue;

      // 1. Clean-replace with healthy bundled copy if available (fixes corrupted Adafruit_GFX_Library v2.0.0 leftovers)
      if (bundledLibsDir) {
        const bundledMatch = path.join(bundledLibsDir, ent.name);
        if (fs.existsSync(bundledMatch) && !isBrokenArchIncludeLibrary(bundledMatch)) {
          onProgress?.(`Membaiki library '${ent.name}' daripada salinan terbina...`);
          try {
            fs.rmSync(libDir, { recursive: true, force: true });
            fs.cpSync(bundledMatch, libDir, { recursive: true, force: true });
            repaired++;
            continue;
          } catch {
            // fall through to rescue attempt
          }
        }
      }

      // 2. Otherwise, if legacy_arch / extras/legacy_arch exists alongside root files, migrate to valid Arduino 1.5 src/ layout
      const legacyArchCandidates = [
        path.join(libDir, 'extras', 'legacy_arch'),
        path.join(libDir, 'legacy_arch'),
      ];
      const foundLegacyArch = legacyArchCandidates.find((p) => fs.existsSync(p));
      if (foundLegacyArch && !fs.existsSync(path.join(libDir, 'src'))) {
        try {
          const srcDir = path.join(libDir, 'src');
          fs.mkdirSync(srcDir, { recursive: true });
          for (const item of fs.readdirSync(libDir, { withFileTypes: true })) {
            if (item.name === 'src' || item.name === 'examples' || item.name === 'extras' || item.name === 'legacy_arch' || item.name === 'library.properties' || item.name === '.arduinosim.lib.json' || /^(license|licence|copying|readme)/i.test(item.name)) {
              continue;
            }
            const oldPath = path.join(libDir, item.name);
            const newPath = path.join(srcDir, item.name);
            try {
              fs.renameSync(oldPath, newPath);
            } catch {
              // ignore move error
            }
          }
          fs.cpSync(foundLegacyArch, path.join(srcDir, 'arch'), { recursive: true, force: true });
          repaired++;
        } catch {
          // ignore migration failure
        }
      }
    }
  } catch {
    // ignore scan failure
  }
  return repaired;
}

function sanitizeAllLibraryRoots({ extraDirs = [], dataDir = '' } = {}) {
  let fixed = 0;
  const userLibsDir = path.join(getManagedRootDir(), 'arduino-user', 'libraries');
  const targets = Array.from(
    new Set([getArduinoSimLibrariesDir(), userLibsDir, ...extraDirs].filter(Boolean))
  );
  for (const dir of targets) {
    fixed += sanitizeLegacyArchFoldersInDir(dir);
    fixed += repairBrokenArchLibrariesInDir(dir);
  }
  if (dataDir && fs.existsSync(path.join(dataDir, 'packages'))) {
    try {
      const pkgsDir = path.join(dataDir, 'packages');
      for (const vendorEnt of fs.readdirSync(pkgsDir, { withFileTypes: true })) {
        if (!vendorEnt.isDirectory()) continue;
        const hwDir = path.join(pkgsDir, vendorEnt.name, 'hardware');
        if (!fs.existsSync(hwDir)) continue;
        for (const archEnt of fs.readdirSync(hwDir, { withFileTypes: true })) {
          if (!archEnt.isDirectory()) continue;
          const archDir = path.join(hwDir, archEnt.name);
          for (const verEnt of fs.readdirSync(archDir, { withFileTypes: true })) {
            if (!verEnt.isDirectory()) continue;
            fixed += sanitizeLegacyArchFoldersInDir(path.join(archDir, verEnt.name, 'libraries'));
          }
        }
      }
    } catch {
      // ignore package scan error
    }
  }
  return fixed;
}

async function syncBundledLibrariesToUserDir(onProgress) {
  if (activeLibsSeedPromise) {
    return activeLibsSeedPromise;
  }
  activeLibsSeedPromise = (async () => {
    const destLibsDir = getArduinoSimLibrariesDir();
    const bundledLibsDir = getBundledLibrariesDir();
    if (!bundledLibsDir) {
      sanitizeLegacyArchFoldersInDir(destLibsDir);
      repairBrokenArchLibrariesInDir(destLibsDir, { onProgress });
      return false;
    }

    let bundledFolders = [];
    try {
      bundledFolders = fs
        .readdirSync(bundledLibsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !/^arch$/i.test(d.name))
        .map((d) => d.name);
    } catch {
      bundledFolders = [];
    }

    if (bundledFolders.length === 0) {
      sanitizeLegacyArchFoldersInDir(destLibsDir);
      repairBrokenArchLibrariesInDir(destLibsDir, { onProgress });
      return false;
    }

    const appVer = typeof app.getVersion === 'function' ? app.getVersion() : '1.0.0';
    const markerDir = getManagedRootDir();
    fs.mkdirSync(markerDir, { recursive: true });
    const markerPath = path.join(markerDir, BUNDLED_LIBS_SEED_MARKER);

    let versionMatched = false;
    let allPresent = false;
    if (fs.existsSync(markerPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
        allPresent = bundledFolders.every((fn) => fs.existsSync(path.join(destLibsDir, fn)));
        versionMatched = parsed?.appVersion === appVer;
      } catch {
        versionMatched = false;
      }
    }

    // Detect legacy/broken src/arch leftovers or missing arch/arch.h includes (e.g. broken Adafruit_GFX_Library)
    const brokenArchFolders = bundledFolders.filter((fn) => {
      const dstLibDir = path.join(destLibsDir, fn);
      const dstSrcArch = path.join(dstLibDir, 'src', 'arch');
      const srcSrcArch = path.join(bundledLibsDir, fn, 'src', 'arch');
      return (
        (fs.existsSync(dstSrcArch) && !fs.existsSync(srcSrcArch)) ||
        isBrokenArchIncludeLibrary(dstLibDir)
      );
    });

    const seededAlready = versionMatched && allPresent && brokenArchFolders.length === 0;

    if (!seededAlready) {
      const missingFolders = bundledFolders.filter((fn) => !fs.existsSync(path.join(destLibsDir, fn)));
      const foldersToSync = !versionMatched
        ? bundledFolders
        : Array.from(new Set([...missingFolders, ...brokenArchFolders]));
      if (foldersToSync.length > 0) {
        onProgress?.(`Menyediakan ${foldersToSync.length} library terbina dalam .exe...`);
      }
      for (const fn of foldersToSync) {
        const srcFolder = path.join(bundledLibsDir, fn);
        const dstFolder = path.join(destLibsDir, fn);
        const isBrokenTarget = brokenArchFolders.includes(fn) || isBrokenArchIncludeLibrary(dstFolder);
        // Never overwrite user's healthy custom-edited library folder that already has .arduinosim.lib.json
        if (fs.existsSync(path.join(dstFolder, '.arduinosim.lib.json')) && !isBrokenTarget) {
          continue;
        }
        // Clean-replace existing bundled library folder so stale files (e.g. v2.0.0 src/arch or broken Adafruit_SPITFT.h) never linger
        if (fs.existsSync(dstFolder)) {
          try {
            fs.rmSync(dstFolder, { recursive: true, force: true });
          } catch {
            // ignore removal error and overwrite in-place below
          }
        }
        try {
          fs.cpSync(srcFolder, dstFolder, { recursive: true, force: true });
        } catch {
          if (process.platform === 'win32') {
            await new Promise((resolve) => {
              execFile(
                'robocopy.exe',
                [srcFolder, dstFolder, '/E', '/MT:8', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'],
                { timeout: 60000 },
                () => resolve(true)
              );
            });
          }
        }
      }
      try {
        fs.writeFileSync(
          markerPath,
          JSON.stringify({ appVersion: appVer, count: bundledFolders.length, updatedAt: Date.now() }),
          'utf8'
        );
      } catch {
        // ignore marker write failure
      }
    }

    sanitizeLegacyArchFoldersInDir(destLibsDir);
    repairBrokenArchLibrariesInDir(destLibsDir, { onProgress });
    return true;
  })().finally(() => {
    activeLibsSeedPromise = null;
  });
  return activeLibsSeedPromise;
}

function getManagedRootDir() {
  const base = process.env.LOCALAPPDATA || app.getPath('userData');
  return path.join(base, 'MicroControlSim');
}

function getManagedArduinoDataDir() {
  return path.join(getManagedRootDir(), 'arduino-data');
}

function getManagedArduinoDownloadsDir() {
  const dir = path.join(getManagedRootDir(), 'arduino-downloads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getSystemArduino15Dir() {
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA || '', 'Arduino15');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Arduino15');
  }
  return path.join(os.homedir(), '.arduino15');
}

function hasCoreInDataDir(dataDir, vendor, arch) {
  if (!dataDir) return false;
  try {
    return fs.existsSync(path.join(dataDir, 'packages', vendor, 'hardware', arch));
  } catch {
    return false;
  }
}

function isDirWritable(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return false;
  const probe = path.join(dirPath, `.write-probe-${process.pid}-${Date.now()}`);
  try {
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function runExec(cmd, opts = {}) {
  return new Promise((resolve) => {
    exec(cmd, { timeout: 15000, maxBuffer: 4 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? err.code : 0, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function runExecFile(file, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 90000, maxBuffer: 12 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? err.code : 0, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

async function resolveWindowsShortPath(targetPath) {
  if (process.platform !== 'win32' || !targetPath) return targetPath;
  if (!/\s/.test(targetPath)) return targetPath;
  if (shortPathCache.has(targetPath)) {
    const cached = shortPathCache.get(targetPath);
    if (cached && fs.existsSync(cached)) return cached;
  }
  const safeTarget = String(targetPath).replace(/"/g, '');
  const res = await runExec(`for %I in ("${safeTarget}") do @echo %~sI`, { timeout: 3000 });
  const shortOut = String(res.stdout || '').trim().split(/\r?\n/)[0]?.trim();
  if (res.ok && shortOut && !/\s/.test(shortOut) && fs.existsSync(shortOut)) {
    shortPathCache.set(targetPath, shortOut);
    return shortOut;
  }
  return targetPath;
}

async function resolveSpaceFreeDir(preferredDir, publicFallbackSubdir) {
  if (spaceFreeDirCache.has(preferredDir)) {
    const cached = spaceFreeDirCache.get(preferredDir);
    if (cached && fs.existsSync(cached)) return cached;
  }
  fs.mkdirSync(preferredDir, { recursive: true });
  if (process.platform !== 'win32' || !/\s/.test(preferredDir)) {
    spaceFreeDirCache.set(preferredDir, preferredDir);
    return preferredDir;
  }
  const shortDir = await resolveWindowsShortPath(preferredDir);
  if (!/\s/.test(shortDir)) {
    spaceFreeDirCache.set(preferredDir, shortDir);
    return shortDir;
  }
  if (publicFallbackSubdir) {
    const pubBase = process.env.PUBLIC || 'C:\\Users\\Public';
    const pubDir = path.join(pubBase, 'MicroControlSim', publicFallbackSubdir);
    try {
      fs.mkdirSync(pubDir, { recursive: true });
      if (!/\s/.test(pubDir) && isDirWritable(pubDir)) {
        spaceFreeDirCache.set(preferredDir, pubDir);
        return pubDir;
      }
    } catch {
      // ignore fallback failure
    }
  }
  spaceFreeDirCache.set(preferredDir, shortDir);
  return shortDir;
}

async function resolveSafeLibrariesDir(onProgress) {
  await syncBundledLibrariesToUserDir(onProgress);
  const libsDir = getArduinoSimLibrariesDir();
  sanitizeLegacyArchFoldersInDir(libsDir);
  let hasEntries = false;
  try {
    hasEntries = fs.readdirSync(libsDir).length > 0;
  } catch {
    hasEntries = false;
  }
  const safeRoot = await resolveSpaceFreeDir(getManagedRootDir(), 'root');
  if (!hasEntries) {
    const emptyLibs = path.join(safeRoot, 'empty-libraries');
    fs.mkdirSync(emptyLibs, { recursive: true });
    return emptyLibs;
  }
  if (process.platform !== 'win32' || !/\s/.test(libsDir)) {
    return libsDir;
  }
  const shortLibs = await resolveWindowsShortPath(libsDir);
  if (!/\s/.test(shortLibs)) {
    return shortLibs;
  }
  // NTFS directory junction requires no Admin privileges and gives a space-free path
  const junctionDir = path.join(safeRoot, 'libraries-link');
  try {
    if (fs.existsSync(junctionDir)) {
      const target = fs.readlinkSync(junctionDir);
      if (path.resolve(target) === path.resolve(libsDir)) {
        return junctionDir;
      }
      fs.rmSync(junctionDir, { recursive: true, force: true });
    }
    fs.symlinkSync(libsDir, junctionDir, 'junction');
    return junctionDir;
  } catch {
    return shortLibs;
  }
}

function runSpawnStream(file, args, opts = {}, onLine) {
  return new Promise((resolve) => {
    const child = spawn(file, args, {
      windowsHide: true,
      ...opts,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (ok, code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ ok, code, stdout, stderr });
    };
    const timer = opts.timeout
      ? setTimeout(() => {
          try {
            child.kill();
          } catch {
            // ignore
          }
          stderr += '\nMasa tamat semasa operasi arduino-cli.';
          finish(false, -1);
        }, opts.timeout)
      : null;

    const emitLines = (chunk) => {
      if (!onLine) return;
      const lines = String(chunk || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const ln of lines) onLine(ln);
    };

    child.stdout?.on('data', (d) => {
      const txt = d.toString('utf8');
      stdout += txt;
      emitLines(txt);
    });
    child.stderr?.on('data', (d) => {
      const txt = d.toString('utf8');
      stderr += txt;
      emitLines(txt);
    });
    child.on('error', (err) => {
      stderr += `\n${err?.message || String(err)}`;
      finish(false, -1);
    });
    child.on('close', (code) => {
      finish(code === 0, code ?? 0);
    });
  });
}

const ADDITIONAL_BOARD_URL_LIST = [
  'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
  'https://arduino.esp8266.com/stable/package_esp8266com_index.json',
  'https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json',
  'https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json',
  'https://www.pjrc.com/teensy/package_teensy_index.json',
];
const ADDITIONAL_BOARD_URLS = ADDITIONAL_BOARD_URL_LIST.join(',');

function getAdditionalBoardUrlsForCore(coreId) {
  const low = String(coreId || '').trim().toLowerCase();
  if (low.startsWith('esp32:')) return ADDITIONAL_BOARD_URL_LIST[0];
  if (low.startsWith('esp8266:')) return ADDITIONAL_BOARD_URL_LIST[1];
  if (low.startsWith('rp2040:')) return ADDITIONAL_BOARD_URL_LIST[2];
  if (low.startsWith('stm') || low.includes('stmicroelectronics')) return ADDITIONAL_BOARD_URL_LIST[3];
  if (low.startsWith('teensy:')) return ADDITIONAL_BOARD_URL_LIST[4];
  if (low.startsWith('arduino:')) return '';
  return ADDITIONAL_BOARD_URLS;
}

let activeSeedPromise = null;
const SEED_MARKER_FILE = '.seeded-bundled-v3';

let lastWrittenYamlKey = '';

function getExistingAdditionalBoardUrls(dataDir) {
  if (!dataDir || !fs.existsSync(dataDir)) return [];
  return ADDITIONAL_BOARD_URL_LIST.filter((u) => {
    try {
      const fileName = path.basename(new URL(u).pathname);
      return Boolean(fileName && fs.existsSync(path.join(dataDir, fileName)));
    } catch {
      return false;
    }
  });
}

function writeCleanArduinoCliYaml(dataDir, downloadsDir, userDir, { includeAllBoardUrls = false } = {}) {
  const yamlPath = path.join(dataDir, 'arduino-cli.yaml');
  try {
    const urls = includeAllBoardUrls ? ADDITIONAL_BOARD_URL_LIST : getExistingAdditionalBoardUrls(dataDir);
    const sig = `${yamlPath}|${downloadsDir}|${userDir}|${urls.join(',')}`;
    if (lastWrittenYamlKey === sig && fs.existsSync(yamlPath)) return yamlPath;
    const urlsYaml =
      urls.length > 0
        ? ['board_manager:', '  additional_urls:', ...urls.map((u) => `    - ${u}`)]
        : ['board_manager:', '  additional_urls: []'];
    const yaml = [
      ...urlsYaml,
      'directories:',
      `  data: ${dataDir}`,
      `  downloads: ${downloadsDir}`,
      `  user: ${userDir}`,
      'metrics:',
      '  enabled: false',
      'updater:',
      '  enable_notification: false',
      '',
    ].join('\n');
    if (fs.existsSync(yamlPath)) {
      try {
        if (fs.readFileSync(yamlPath, 'utf8') === yaml) {
          lastWrittenYamlKey = sig;
          return yamlPath;
        }
      } catch {
        // rewrite below
      }
    }
    fs.writeFileSync(yamlPath, yaml, 'utf8');
    lastWrittenYamlKey = sig;
  } catch {
    // ignore yaml write failure
  }
  return yamlPath;
}

function linkOrCopyCoreVendorDir(srcVendorDir, dstVendorDir) {
  try {
    if (!fs.existsSync(srcVendorDir)) return false;
    fs.mkdirSync(path.dirname(dstVendorDir), { recursive: true });
    if (fs.existsSync(dstVendorDir)) {
      // Skip if hardware versions already exist in destination
      const hwDir = path.join(dstVendorDir, 'hardware');
      if (fs.existsSync(hwDir) && fs.readdirSync(hwDir).length > 0) return true;
      fs.rmSync(dstVendorDir, { recursive: true, force: true });
    }
    if (process.platform === 'win32') {
      try {
        fs.symlinkSync(srcVendorDir, dstVendorDir, 'junction');
        return true;
      } catch {
        // fallback to recursive copy
      }
    }
    fs.cpSync(srcVendorDir, dstVendorDir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

function syncSystemArduino15Esp32ToManaged(managedDir) {
  try {
    const systemDir = getSystemArduino15Dir();
    if (!systemDir || path.resolve(systemDir) === path.resolve(managedDir)) return false;
    if (!hasCoreInDataDir(systemDir, 'esp32', 'esp32')) return false;
    fs.mkdirSync(managedDir, { recursive: true });
    const srcEsp32 = path.join(systemDir, 'packages', 'esp32');
    const dstEsp32 = path.join(managedDir, 'packages', 'esp32');
    const linked = linkOrCopyCoreVendorDir(srcEsp32, dstEsp32);
    // Also copy esp32 index & builtin tools if missing in managed
    const esp32Idx = path.join(systemDir, 'package_esp32_index.json');
    const dstIdx = path.join(managedDir, 'package_esp32_index.json');
    if (fs.existsSync(esp32Idx) && !fs.existsSync(dstIdx)) {
      fs.copyFileSync(esp32Idx, dstIdx);
    }
    const srcBuiltin = path.join(systemDir, 'packages', 'builtin');
    const dstBuiltin = path.join(managedDir, 'packages', 'builtin');
    if (fs.existsSync(srcBuiltin) && !fs.existsSync(dstBuiltin)) {
      linkOrCopyCoreVendorDir(srcBuiltin, dstBuiltin);
    }
    return linked && hasCoreInDataDir(managedDir, 'esp32', 'esp32');
  } catch {
    return false;
  }
}

function hasAllBundledCoresInDir(bundledCores, targetDir) {
  if (!bundledCores || bundledCores.length === 0) return false;
  return bundledCores.every((id) => {
    const [vendor, arch] = String(id).split(':');
    return vendor && arch && hasCoreInDataDir(targetDir, vendor, arch);
  });
}

async function syncBundledDataToManaged(onProgress) {
  if (activeSeedPromise) {
    onProgress?.('Menyediakan data core terbina ke folder cache pantas...');
    return activeSeedPromise;
  }
  activeSeedPromise = (async () => {
    const bundled = getBundledArduinoDataDir();
    const bundledCores = Array.from(scanInstalledCoresFromDisk(bundled));
    const managed = await resolveSpaceFreeDir(getManagedArduinoDataDir(), 'arduino-data');
    const downloadsDir = await resolveSpaceFreeDir(getManagedArduinoDownloadsDir(), 'arduino-downloads');
    const userDir = await resolveSpaceFreeDir(path.join(getManagedRootDir(), 'arduino-user'), 'arduino-user');

    syncSystemArduino15Esp32ToManaged(managed);

    if (bundledCores.length === 0) return false;
    if (hasAllBundledCoresInDir(bundledCores, managed) && fs.existsSync(path.join(managed, SEED_MARKER_FILE))) {
      writeCleanArduinoCliYaml(managed, downloadsDir, userDir);
      return true;
    }

    onProgress?.(`Menyalin core terbina (${bundledCores.join(', ')}) ke folder tanpa ruang...`);
    fs.mkdirSync(managed, { recursive: true });
    if (process.platform === 'win32') {
      await new Promise((resolve) => {
        execFile(
          'robocopy.exe',
          [bundled, managed, '/E', '/MT:16', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'],
          { timeout: 240000 },
          () => resolve(true)
        );
      });
    }
    if (!hasAllBundledCoresInDir(bundledCores, managed)) {
      fs.cpSync(bundled, managed, { recursive: true, force: true });
    }
    syncSystemArduino15Esp32ToManaged(managed);
    if (hasAllBundledCoresInDir(bundledCores, managed)) {
      writeCleanArduinoCliYaml(managed, downloadsDir, userDir);
      try {
        fs.writeFileSync(path.join(managed, SEED_MARKER_FILE), 'ok', 'utf8');
      } catch {
        // ignore marker write failure
      }
      return true;
    }
    return false;
  })().finally(() => {
    activeSeedPromise = null;
  });
  return activeSeedPromise;
}

async function resolveArduinoCliDataDir({ requireWrite = false, onProgress } = {}) {
  const bundled = getBundledArduinoDataDir();
  const managed = await resolveSpaceFreeDir(getManagedArduinoDataDir(), 'arduino-data');
  const systemDir = getSystemArduino15Dir();
  const bundledCores = Array.from(scanInstalledCoresFromDisk(bundled));

  // Ensure any ESP32 core installed in %LOCALAPPDATA%\Arduino15 is visible inside managed
  syncSystemArduino15Esp32ToManaged(managed);

  const managedHasBundled =
    bundledCores.length > 0 &&
    hasAllBundledCoresInDir(bundledCores, managed) &&
    fs.existsSync(path.join(managed, SEED_MARKER_FILE));

  if (managedHasBundled) {
    return managed;
  }
  if (bundledCores.length > 0) {
    const ok = await syncBundledDataToManaged(onProgress);
    if (ok) return managed;
    if (scanInstalledCoresFromDisk(managed).size > 0) return managed;
    if (!requireWrite && isDirWritable(bundled) && !/\s/.test(bundled)) return bundled;
    return bundled;
  }
  if (scanInstalledCoresFromDisk(managed).size > 0) {
    return managed;
  }
  if (hasCoreInDataDir(systemDir, 'esp32', 'esp32') || hasCoreInDataDir(systemDir, 'arduino', 'avr')) {
    return resolveSpaceFreeDir(systemDir, null);
  }
  return managed;
}

async function buildArduinoCliEnv(dataDir, { includeAllBoardUrls = false, coreUrls = '' } = {}) {
  const downloadsDir = await resolveSpaceFreeDir(getManagedArduinoDownloadsDir(), 'arduino-downloads');
  const userDir = await resolveSpaceFreeDir(path.join(getManagedRootDir(), 'arduino-user'), 'arduino-user');
  let yamlPath = '';
  if (dataDir && isDirWritable(dataDir)) {
    yamlPath = writeCleanArduinoCliYaml(dataDir, downloadsDir, userDir, { includeAllBoardUrls });
  }
  const urlItems = coreUrls
    ? String(coreUrls).split(',').map((s) => s.trim()).filter(Boolean)
    : includeAllBoardUrls
    ? ADDITIONAL_BOARD_URL_LIST
    : getExistingAdditionalBoardUrls(dataDir);
  return {
    ...process.env,
    ...(yamlPath ? { ARDUINO_CONFIG_FILE: yamlPath } : {}),
    ARDUINO_DIRECTORIES_DATA: dataDir,
    ARDUINO_DIRECTORIES_DOWNLOADS: downloadsDir,
    ARDUINO_DIRECTORIES_USER: userDir,
    ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS: urlItems.join(' '),
    ARDUINO_LIBRARY_ENABLE_UNSAFE_INSTALL: 'true',
    ARDUINO_METRICS_ENABLED: 'false',
    ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false',
  };
}

function syncUserCliLibsIntoSharedDir(userDir, sharedLibsDir) {
  try {
    const cliLibsDir = path.join(userDir, 'libraries');
    if (!fs.existsSync(cliLibsDir)) return;
    fs.mkdirSync(sharedLibsDir, { recursive: true });
    for (const ent of fs.readdirSync(cliLibsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const srcFolder = path.join(cliLibsDir, ent.name);
      const dstFolder = path.join(sharedLibsDir, ent.name);
      try {
        if (fs.existsSync(dstFolder)) {
          fs.rmSync(dstFolder, { recursive: true, force: true });
        }
        fs.cpSync(srcFolder, dstFolder, { recursive: true, force: true });
      } catch {
        // ignore individual copy failure
      }
    }
    sanitizeLegacyArchFoldersInDir(sharedLibsDir);
    repairBrokenArchLibrariesInDir(sharedLibsDir);
  } catch {
    // ignore
  }
}

function scanInstalledCoresFromDisk(dataDir) {
  const detected = new Set();
  try {
    const pkgsDir = path.join(dataDir, 'packages');
    if (!fs.existsSync(pkgsDir)) return detected;
    for (const vendorEnt of fs.readdirSync(pkgsDir, { withFileTypes: true })) {
      if (!vendorEnt.isDirectory() && !vendorEnt.isSymbolicLink()) continue;
      const hwDir = path.join(pkgsDir, vendorEnt.name, 'hardware');
      if (!fs.existsSync(hwDir)) continue;
      for (const archEnt of fs.readdirSync(hwDir, { withFileTypes: true })) {
        if (!archEnt.isDirectory() && !archEnt.isSymbolicLink()) continue;
        const archPath = path.join(hwDir, archEnt.name);
        try {
          const versions = fs.readdirSync(archPath, { withFileTypes: true }).filter((v) => v.isDirectory() || v.isSymbolicLink());
          if (versions.length > 0) {
            detected.add(`${vendorEnt.name}:${archEnt.name}`);
          }
        } catch {
          // ignore unreadable arch dir
        }
      }
    }
  } catch {
    // ignore
  }
  return detected;
}

async function listInstalledArduinoCores(bin) {
  if (!bin) return [];
  const dataDir = await resolveArduinoCliDataDir({ requireWrite: false });
  const detected = scanInstalledCoresFromDisk(dataDir);
  if (detected.size > 0) {
    return Array.from(detected);
  }
  const env = await buildArduinoCliEnv(dataDir);
  const res = await runExecFile(bin, ['core', 'list', '--format', 'json'], { timeout: 15000, env });
  if (res.ok && res.stdout) {
    try {
      const parsed = JSON.parse(res.stdout);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.platforms) ? parsed.platforms : [];
      for (const p of arr) {
        const id = String(p?.id || '').trim();
        if (id) detected.add(id);
      }
    } catch {
      // ignore parse error
    }
  }
  return Array.from(detected);
}

let activeSerialScanPromise = null;
let cachedMissingDrivers = [];

function normalizeDeviceLabel(rawName, portPath) {
  const escaped = portPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(rawName || '')
    .replace(new RegExp(`\\s*\\(${escaped}\\)\\s*$`, 'i'), '')
    .replace(/\s*\(COM\d+\)\s*/gi, ' ')
    .replace(new RegExp(`^${escaped}\\s*[—:-]\\s*`, 'i'), '')
    .trim();
}

async function scanWindowsPortsUncached() {
  const byPort = new Map();

  // 1) Always read live kernel COM ports from registry (~20-40ms) so ESP32/CP210x/CH9102/CH340 never get missed
  const regRes = await runExec('reg query HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM', { timeout: 3500 });
  if (regRes.stdout) {
    const lines = regRes.stdout.split(/\r?\n/);
    for (const ln of lines) {
      const m = ln.match(/REG_SZ\s+(COM\d+)\b/i) || ln.match(/\b(COM\d+)\b/i);
      if (m) {
        const portPath = m[1].toUpperCase();
        if (!byPort.has(portPath)) {
          const hint = ln.toLowerCase().includes('silabser')
            ? 'Silicon Labs CP210x USB-UART'
            : ln.toLowerCase().includes('vcp') || ln.toLowerCase().includes('ch34')
            ? 'USB-SERIAL CH340 / CH9102'
            : ln.toLowerCase().includes('usbser')
            ? 'USB Serial (CDC / Native USB)'
            : ln.toLowerCase().includes('bthmodem')
            ? 'Bluetooth Serial Port'
            : 'USB Serial Device';
          byPort.set(portPath, {
            id: `os:${portPath}`,
            path: portPath,
            portPath,
            label: hint,
            source: 'ELECTRON_OS',
          });
        }
      }
    }
  }

  // 2) Enrich with targeted PnP + Win32_SerialPort query (much faster than scanning all PnP entities)
  const psScript = [
    '$ErrorActionPreference="SilentlyContinue"',
    '$pnp = Get-CimInstance Win32_PnPEntity -Filter "ClassGuid=\'{4d36e978-e325-11ce-bfc1-08002be10318}\' OR PNPDeviceID LIKE \'USB\\\\VID_%\' OR PNPDeviceID LIKE \'FTDIBUS\\\\VID_%\'" | Select-Object Name, Manufacturer, PNPDeviceID, ConfigManagerErrorCode',
    '$ser = Get-CimInstance Win32_SerialPort | Select-Object DeviceID, Name, Description, PNPDeviceID',
    '@{ pnp = @($pnp); ser = @($ser) } | ConvertTo-Json -Compress -Depth 3',
  ].join('; ');
  const psRes = await runExecFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    { timeout: 6500 }
  );

  const missingDrivers = [];
  if (psRes.stdout && psRes.stdout.trim()) {
    try {
      const parsed = JSON.parse(psRes.stdout.trim());
      const pnpList = Array.isArray(parsed?.pnp) ? parsed.pnp : parsed?.pnp ? [parsed.pnp] : [];
      const serList = Array.isArray(parsed?.ser) ? parsed.ser : parsed?.ser ? [parsed.ser] : [];

      for (const s of serList) {
        const devId = String(s?.DeviceID || '').toUpperCase();
        if (!/^COM\d+$/.test(devId)) continue;
        const pnpId = String(s?.PNPDeviceID || '');
        const vidMatch = pnpId.match(/VID_([0-9A-Fa-f]{4})/i);
        const pidMatch = pnpId.match(/PID_([0-9A-Fa-f]{4})/i);
        const existing = byPort.get(devId);
        const cleanName = normalizeDeviceLabel(s?.Description || s?.Name || '', devId);
        byPort.set(devId, {
          id: `os:${devId}`,
          path: devId,
          portPath: devId,
          label: cleanName || existing?.label || 'USB Serial',
          manufacturer: existing?.manufacturer,
          vendorId: vidMatch ? parseInt(vidMatch[1], 16) : existing?.vendorId,
          productId: pidMatch ? parseInt(pidMatch[1], 16) : existing?.productId,
          source: 'ELECTRON_OS',
        });
      }

      for (const item of pnpList) {
        const name = String(item?.Name || '');
        const pnp = String(item?.PNPDeviceID || '');
        const vidMatch = pnp.match(/VID_([0-9A-Fa-f]{4})/i);
        const pidMatch = pnp.match(/PID_([0-9A-Fa-f]{4})/i);
        const vendorId = vidMatch ? parseInt(vidMatch[1], 16) : undefined;
        const productId = pidMatch ? parseInt(pidMatch[1], 16) : undefined;
        const errCode = Number(item?.ConfigManagerErrorCode ?? 0);

        const comMatch = name.match(/\((COM\d+)\)/i);
        if (comMatch) {
          const portPath = comMatch[1].toUpperCase();
          const existing = byPort.get(portPath);
          const cleanName = normalizeDeviceLabel(name, portPath);
          byPort.set(portPath, {
            id: `os:${portPath}`,
            path: portPath,
            portPath,
            label: cleanName || existing?.label || 'USB Serial',
            manufacturer: item?.Manufacturer ? String(item.Manufacturer) : existing?.manufacturer,
            vendorId: vendorId ?? existing?.vendorId,
            productId: productId ?? existing?.productId,
            source: 'ELECTRON_OS',
          });
        } else if (
          errCode !== 0 &&
          (vendorId === 0x10c4 ||
            vendorId === 0x1a86 ||
            vendorId === 0x303a ||
            vendorId === 0x0403 ||
            /cp210|ch34|ch910|uart|usb.?serial|usb2\.0-serial|single\s*serial|esp32|jtag|silicon\s*labs|wch|espressif/i.test(
              name
            ))
        ) {
          missingDrivers.push(
            `${name || 'USB Serial Bridge'} (${vidMatch ? `VID_${vidMatch[1].toUpperCase()}` : 'USB'} · Driver Code ${errCode})`
          );
        }
      }
    } catch {
      // keep registry-discovered ports
    }
  }

  cachedMissingDrivers = Array.from(new Set(missingDrivers));

  const USB_BOARD_VIDS = new Set([0x10c4, 0x303a, 0x1a86, 0x2341, 0x2a03, 0x0403, 0x2e8a]);
  const ESP32_PREFERRED_VIDS = new Set([0x10c4, 0x303a, 0x1a86]);
  const list = Array.from(byPort.values());
  list.sort((a, b) => {
    const aBt = /bluetooth/i.test(a.label || '') ? 1 : 0;
    const bBt = /bluetooth/i.test(b.label || '') ? 1 : 0;
    if (aBt !== bBt) return aBt - bBt;
    const aEsp = (a.vendorId && ESP32_PREFERRED_VIDS.has(a.vendorId)) || /cp210|silabser|esp32|ch910|ch34/i.test(a.label || '') ? 0 : 1;
    const bEsp = (b.vendorId && ESP32_PREFERRED_VIDS.has(b.vendorId)) || /cp210|silabser|esp32|ch910|ch34/i.test(b.label || '') ? 0 : 1;
    if (aEsp !== bEsp) return aEsp - bEsp;
    const aUsb = a.vendorId && USB_BOARD_VIDS.has(a.vendorId) ? 0 : 1;
    const bUsb = b.vendorId && USB_BOARD_VIDS.has(b.vendorId) ? 0 : 1;
    if (aUsb !== bUsb) return aUsb - bUsb;
    const aNum = parseInt(String(a.portPath || '').replace(/\D+/g, ''), 10) || 999;
    const bNum = parseInt(String(b.portPath || '').replace(/\D+/g, ''), 10) || 999;
    return aNum - bNum;
  });
  return list;
}

async function listNativeSerialPorts() {
  if (activeSerialScanPromise) return activeSerialScanPromise;
  activeSerialScanPromise = (async () => {
    const ports = [];
    if (process.platform === 'win32') {
      return scanWindowsPortsUncached();
    }

    if (process.platform === 'darwin') {
      try {
        const devs = fs.readdirSync('/dev').filter((d) => /^cu\.(usb|wchusb|SLAB|usbmodem|usbserial)/i.test(d));
        for (const d of devs) {
          const full = `/dev/${d}`;
          ports.push({
            id: `os:${full}`,
            path: full,
            portPath: full,
            label: d,
            source: 'ELECTRON_OS',
          });
        }
      } catch {
        // ignore
      }
      return ports;
    }

    // Linux
    try {
      const devs = fs.readdirSync('/dev').filter((d) => /^(ttyUSB|ttyACM|rfcomm)\d+$/i.test(d));
      for (const d of devs) {
        const full = `/dev/${d}`;
        ports.push({
          id: `os:${full}`,
          path: full,
          portPath: full,
          label: `USB Serial (${d})`,
          source: 'ELECTRON_OS',
        });
      }
    } catch {
      // ignore
    }
    return ports;
  })().finally(() => {
    activeSerialScanPromise = null;
  });
  return activeSerialScanPromise;
}

let cachedArduinoCliBin = null;
const compiledArtifactCache = new Map();

async function ensureSpaceFreeCliBinary(rawBin) {
  if (process.platform !== 'win32' || !rawBin || !/\s/.test(rawBin)) {
    return rawBin;
  }
  if (fs.existsSync(rawBin)) {
    try {
      const safeRoot = await resolveSpaceFreeDir(getManagedRootDir(), 'root');
      const binDir = path.join(safeRoot, 'bin');
      fs.mkdirSync(binDir, { recursive: true });
      const targetBin = path.join(binDir, path.basename(rawBin));
      const srcStat = fs.statSync(rawBin);
      const dstStat = fs.existsSync(targetBin) ? fs.statSync(targetBin) : null;
      if (!dstStat || dstStat.size !== srcStat.size) {
        fs.copyFileSync(rawBin, targetBin);
      }
      if (!/\s/.test(targetBin) && fs.existsSync(targetBin)) {
        return targetBin;
      }
    } catch {
      // fall back to 8.3 short path
    }
    const shortBin = await resolveWindowsShortPath(rawBin);
    if (!/\s/.test(shortBin)) return shortBin;
  }
  return rawBin;
}

async function resolveArduinoCliBinary() {
  if (cachedArduinoCliBin && fs.existsSync(cachedArduinoCliBin)) {
    return cachedArduinoCliBin;
  }

  const bundledBin = path.join(
    process.resourcesPath || '',
    'bin',
    process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli'
  );
  const candidates =
    process.platform === 'win32'
      ? [
          bundledBin,
          'C:\\arduino-cli\\arduino-cli.exe',
          path.join(process.env.LOCALAPPDATA || '', 'Programs', 'arduino-cli', 'arduino-cli.exe'),
          path.join(os.homedir(), 'arduino-cli', 'arduino-cli.exe'),
          path.join(os.homedir(), 'scoop', 'shims', 'arduino-cli.exe'),
          path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'arduino-cli.exe'),
          'C:\\ProgramData\\chocolatey\\bin\\arduino-cli.exe',
          'C:\\Program Files\\Arduino CLI\\arduino-cli.exe',
          path.join(
            process.env.LOCALAPPDATA || '',
            'Programs',
            'Arduino IDE',
            'resources',
            'app',
            'lib',
            'backend',
            'resources',
            'arduino-cli.exe'
          ),
          'C:\\Program Files\\Arduino IDE\\resources\\app\\lib\\backend\\resources\\arduino-cli.exe',
          'arduino-cli.exe',
          'arduino-cli',
        ]
      : [
          bundledBin,
          'arduino-cli',
          '/usr/local/bin/arduino-cli',
          '/opt/homebrew/bin/arduino-cli',
          path.join(os.homedir(), 'bin', 'arduino-cli'),
          path.join(os.homedir(), '.local', 'bin', 'arduino-cli'),
        ];

  for (const bin of candidates) {
    if (!bin) continue;
    if ((bin.includes(path.sep) || bin.includes('/')) && !fs.existsSync(bin)) {
      continue;
    }
    const res = await runExecFile(bin, ['version'], { timeout: 3000 });
    if (res.ok) {
      cachedArduinoCliBin = await ensureSpaceFreeCliBinary(bin);
      return cachedArduinoCliBin;
    }
  }

  if (process.platform === 'win32') {
    const whereRes = await runExec('where arduino-cli', { timeout: 2500 });
    if (whereRes.ok && whereRes.stdout.trim()) {
      const first = whereRes.stdout.trim().split(/\r?\n/)[0].trim();
      if (first && fs.existsSync(first)) {
        cachedArduinoCliBin = await ensureSpaceFreeCliBinary(first);
        return cachedArduinoCliBin;
      }
    }
  }
  return null;
}

function extractMissingCoreFromStderr(stderr, fqbn) {
  const m = String(stderr || '').match(/Platform\s+['"]([^'"]+)['"]\s+not found/i);
  if (m) return m[1];
  const parts = String(fqbn || '').split(':');
  if (parts.length >= 2 && /not found|core install/i.test(String(stderr || ''))) {
    return `${parts[0]}:${parts[1]}`;
  }
  return null;
}

function getLibrariesFingerprint(libsDir) {
  if (!libsDir || !fs.existsSync(libsDir)) return 'empty';
  try {
    const entries = fs.readdirSync(libsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    if (entries.length === 0) return 'empty';
    const parts = [];
    for (const ent of entries) {
      const full = path.join(libsDir, ent.name);
      try {
        const st = fs.statSync(full);
        parts.push(`${ent.name}:${Math.floor(st.mtimeMs)}:${st.size}`);
      } catch {
        parts.push(ent.name);
      }
    }
    return parts.join('|');
  } catch {
    return 'empty';
  }
}

function computeSketchCacheKey(fqbn, files, extraSignature = '') {
  const normalized = (files || [])
    .map((f, idx) => `${idx === 0 ? 'sketch.ino' : path.basename(String(f.name || ''))}:${String(f.content || '')}`)
    .join('\n---FILE---\n');
  let h = 2166136261;
  const full = `${fqbn || ''}::${extraSignature}::${normalized}`;
  for (let i = 0; i < full.length; i++) {
    h ^= full.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

const FILES_MANIFEST_NAME = '.arduinosim-files-manifest.json';

function computeContentHash(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function invalidateSketchBuildObjectsSelectively({
  buildDir,
  sketchDirName,
  changedFiles,
  removedFiles,
  libsChanged,
  fqbnChanged,
}) {
  if (!buildDir || !fs.existsSync(buildDir)) return;
  const buildSketchDir = path.join(buildDir, 'sketch');
  const buildPreprocDir = path.join(buildDir, 'preproc');
  const buildLibsDir = path.join(buildDir, 'libraries');

  if (fqbnChanged) {
    fs.rmSync(buildSketchDir, { recursive: true, force: true });
    fs.rmSync(buildPreprocDir, { recursive: true, force: true });
    return;
  }

  if (libsChanged && fs.existsSync(buildLibsDir)) {
    fs.rmSync(buildLibsDir, { recursive: true, force: true });
  }

  const touched = [...changedFiles, ...removedFiles];
  if (touched.length === 0) return;

  const hasInoChange = touched.some((f) => /\.ino$/i.test(f));
  const changedHeaders = touched.filter((f) => /\.(h|hpp)$/i.test(f));
  const changedSources = touched.filter((f) => /\.(cpp|c|s|sx)$/i.test(f));

  if (hasInoChange && fs.existsSync(buildPreprocDir)) {
    fs.rmSync(buildPreprocDir, { recursive: true, force: true });
  }

  if (!fs.existsSync(buildSketchDir)) return;

  const removeObjAndDep = (baseFileName) => {
    for (const suffix of ['.o', '.d']) {
      const candidate = path.join(buildSketchDir, `${baseFileName}${suffix}`);
      if (fs.existsSync(candidate)) {
        fs.rmSync(candidate, { force: true });
      }
    }
  };

  if (hasInoChange) {
    removeObjAndDep(`${sketchDirName}.ino.cpp`);
  }

  for (const srcName of changedSources) {
    removeObjAndDep(srcName);
  }

  // If a header changed, inspect .d dependency files and only remove .o/.d units that include it
  if (changedHeaders.length > 0) {
    try {
      const entries = fs.readdirSync(buildSketchDir);
      for (const fn of entries) {
        if (!fn.endsWith('.d')) continue;
        const depPath = path.join(buildSketchDir, fn);
        try {
          const depContent = fs.readFileSync(depPath, 'utf8');
          const matchesHeader = changedHeaders.some((hdr) => depContent.includes(hdr));
          if (matchesHeader) {
            const objPath = path.join(buildSketchDir, fn.replace(/\.d$/i, '.o'));
            if (fs.existsSync(objPath)) fs.rmSync(objPath, { force: true });
            fs.rmSync(depPath, { force: true });
          }
        } catch {
          // ignore unreadable .d file
        }
      }
    } catch {
      // ignore buildSketchDir read error
    }
  }
}

function syncSketchAndInvalidateBuildCache({ sketchDir, buildDir, files, fqbn, libsFingerprint }) {
  fs.mkdirSync(sketchDir, { recursive: true });
  fs.mkdirSync(buildDir, { recursive: true });

  const manifestPath = path.join(buildDir, FILES_MANIFEST_NAME);
  let prevManifest = { fqbn: '', libsFingerprint: '', fileHashes: {} };
  try {
    if (fs.existsSync(manifestPath)) {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        prevManifest = {
          fqbn: String(parsed.fqbn || ''),
          libsFingerprint: String(parsed.libsFingerprint || ''),
          fileHashes: parsed.fileHashes && typeof parsed.fileHashes === 'object' ? parsed.fileHashes : {},
        };
      }
    }
  } catch {
    // start fresh manifest
  }

  const sketchDirName = path.basename(sketchDir);
  const wanted = new Map();
  const nextHashes = {};
  (files || []).forEach((f, idx) => {
    // Arduino CLI requires the main .ino file to match the sketch folder name
    const safeName = idx === 0 ? `${sketchDirName}.ino` : path.basename(String(f.name || `tab_${idx}.h`));
    const content = String(f.content || '');
    wanted.set(safeName, content);
    nextHashes[safeName] = computeContentHash(content);
  });

  const removedFiles = [];
  for (const existing of fs.readdirSync(sketchDir)) {
    if (!wanted.has(existing)) {
      fs.rmSync(path.join(sketchDir, existing), { recursive: true, force: true });
      removedFiles.push(existing);
    }
  }
  for (const oldKey of Object.keys(prevManifest.fileHashes)) {
    if (!wanted.has(oldKey) && !removedFiles.includes(oldKey)) {
      removedFiles.push(oldKey);
    }
  }

  const changedFiles = [];
  let unchangedCount = 0;
  for (const [name, content] of wanted.entries()) {
    const fp = path.join(sketchDir, name);
    const exists = fs.existsSync(fp);
    let unchanged = false;
    if (exists && prevManifest.fileHashes[name] === nextHashes[name]) {
      unchanged = true;
    } else if (exists) {
      try {
        unchanged = fs.readFileSync(fp, 'utf8') === content;
      } catch {
        unchanged = false;
      }
    }
    if (!unchanged) {
      fs.writeFileSync(fp, content, 'utf8');
      changedFiles.push(name);
    } else {
      unchangedCount++;
    }
  }

  const fqbnChanged = Boolean(prevManifest.fqbn && prevManifest.fqbn !== fqbn);
  const libsChanged = Boolean(prevManifest.libsFingerprint && prevManifest.libsFingerprint !== libsFingerprint);

  invalidateSketchBuildObjectsSelectively({
    buildDir,
    sketchDirName,
    changedFiles,
    removedFiles,
    libsChanged,
    fqbnChanged,
  });

  try {
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        fqbn,
        libsFingerprint,
        fileHashes: nextHashes,
        updatedAt: Date.now(),
      }),
      'utf8'
    );
  } catch {
    // ignore manifest write error
  }

  return { changedFiles, removedFiles, unchangedCount, libsChanged, fqbnChanged };
}

function isStaleBuildCacheError(stderr) {
  const txt = String(stderr || '');
  // Only treat build-cache / archive / linker artifact corruption as stale-cache, never user syntax errors
  return (
    /core\.a.*(no such file|corrupt|truncated|malformed|error adding symbols)/i.test(txt) ||
    /archive has no index/i.test(txt) ||
    /preproc\.macros.*no such file/i.test(txt) ||
    /build\.options\.json.*(unexpected end|invalid|cannot)/i.test(txt)
  );
}

function sanitizeSketchFolderName(sketchName, fallback = 'ArduinoSimSketch') {
  const clean = String(sketchName || '')
    .trim()
    .replace(/\.(ino|cpp|c|h|hpp|py)$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!clean) return fallback;
  return /^[0-9]/.test(clean) ? `S_${clean}` : clean;
}

const cachedCliVersionByBin = new Map();
const cachedOmittedFlagsByBin = new Map();

async function detectArduinoCliVersion(bin, env) {
  if (cachedCliVersionByBin.has(bin)) {
    return cachedCliVersionByBin.get(bin);
  }
  try {
    const res = await runExecFile(bin, ['version'], { timeout: 4000, env });
    const text = `${res.stdout || ''} ${res.stderr || ''}`.trim();
    const m = text.match(/Version:\s*v?(\d+)\.(\d+)\.(\d+)/i) || text.match(/\b(\d+)\.(\d+)\.(\d+)\b/);
    if (!m) return null;
    const parsed = {
      raw: `${m[1]}.${m[2]}.${m[3]}`,
      major: parseInt(m[1], 10),
      minor: parseInt(m[2], 10),
      patch: parseInt(m[3], 10),
    };
    cachedCliVersionByBin.set(bin, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function buildVersionAdaptedCompileArgs({
  cliVersion,
  targetFqbn,
  libsDir,
  buildDir,
  coreCacheDir,
  outDir,
  port,
  doUpload,
  sketchDir,
  omittedFlags = new Set(),
}) {
  const major = cliVersion?.major ?? 1;
  const minor = cliVersion?.minor ?? 0;

  const supportsBuildPath = (major >= 1 || (major === 0 && minor >= 19)) && !omittedFlags.has('--build-path');
  const supportsBuildCachePath =
    Boolean(coreCacheDir) &&
    (major >= 1 || (major === 0 && minor >= 19)) &&
    !omittedFlags.has('--build-cache-path');
  const supportsOutputDir = (major >= 1 || (major === 0 && minor >= 15)) && !omittedFlags.has('--output-dir');
  const supportsJobs = (major >= 1 || (major === 0 && minor >= 27)) && !omittedFlags.has('--jobs');
  const supportsNoColor = (major >= 1 || (major === 0 && minor >= 21)) && !omittedFlags.has('--no-color');

  const args = ['compile', '--fqbn', targetFqbn];
  if (libsDir && !omittedFlags.has('--libraries')) {
    args.push('--libraries', libsDir);
  }
  if (supportsBuildPath) {
    args.push('--build-path', buildDir);
  }
  if (supportsBuildCachePath) {
    args.push('--build-cache-path', coreCacheDir);
  }
  if (supportsOutputDir) {
    args.push('--output-dir', outDir);
  }
  if (supportsJobs) {
    args.push('--jobs', '0');
  }
  if (supportsNoColor) {
    args.push('--no-color');
  }
  if (doUpload && port) {
    args.push('--upload', '-p', port);
  }
  args.push(sketchDir);
  return args;
}

function extractUnknownOrDeprecatedFlag(stderr) {
  const txt = String(stderr || '');
  const m =
    txt.match(/unknown flag:\s*(--[a-z0-9_-]+)/i) ||
    txt.match(/flag provided but not defined:\s*(-{1,2}[a-z0-9_-]+)/i) ||
    txt.match(/Flag\s+(--[a-z0-9_-]+)\s+has been deprecated/i);
  return m ? m[1] : null;
}

function formatReadableArduinoCliStderr(rawStderr, { fqbn, port, missingCore } = {}) {
  const cleanedRaw = String(rawStderr || '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\r\n/g, '\n')
    .trim();

  if (!cleanedRaw) {
    return 'Kompilasi atau muat naik gagal tanpa butiran ralat daripada arduino-cli. Cadangan: Semak sambungan board dan kod sketch anda.';
  }

  const lines = cleanedRaw
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => {
      const trimmed = l.trim();
      if (!trimmed) return false;
      if (/^(Used library|Using library|Using board|Using platform|Used platform)/i.test(trimmed)) return false;
      return true;
    });

  // Drop benign missing-index initialization noise if real compile/upload lines exist
  const nonIndexLines = lines.filter(
    (l) => !/^Error initializing instance:\s*(?:Some indexes could not be updated|Loading index file:.*package_[^\\/\s]+_index\.json)/i.test(l.trim())
  );
  const effectiveLines = nonIndexLines.length > 0 ? nonIndexLines : lines;

  const joined = effectiveLines.join('\n');
  const translatedNotices = [];

  if (/['"]?arch['"]?\s+folder is no longer supported/i.test(joined)) {
    translatedNotices.push(
      '[Struktur Library Lama ("arch")] Terdapat folder "arch" lama di dalam salah satu folder library yang tidak lagi disokong oleh arduino-cli.\nCadangan: Aplikasi cuba membaiki struktur ini secara automatik. Klik Compile semula; jika masih berlaku, buang atau kemas kini library lama di Documents\\MicroControlSim\\libraries.'
    );
  }

  if (/unknown flag|flag provided but not defined|has been deprecated|deprecated/i.test(joined)) {
    translatedNotices.push(
      '[Flag CLI Lapuk / Tidak Disokong] Terdapat flag arduino-cli yang lapuk (deprecated) atau tidak serasi dengan versi CLI pada PC anda.\nCadangan: Kemas kini arduino-cli ke versi terkini atau cuba compile semula supaya aplikasi menyesuaikan argumen automatik.'
    );
  }

  if (
    /can'?t open sketch|no \.ino|main file.*missing|must have the same name|sketch.*does not exist|no such file or directory.*\.ino/i.test(
      joined
    )
  ) {
    translatedNotices.push(
      '[Fail Utama Sketch Hilang / Nama Tidak Sepadan] Fail utama (.ino) tidak ditemui atau namanya tidak sepadan dengan folder sketch.\nCadangan: Pastikan tab pertama bernama sama dengan nama folder projek dan berakhir dengan ".ino".'
    );
  }

  if (missingCore || /Platform\s+['"][^'"]+['"]\s+not found|unknown board|core install/i.test(joined)) {
    const coreHint = missingCore || (fqbn ? fqbn.split(':').slice(0, 2).join(':') : 'board');
    translatedNotices.push(
      `[Core Board Tidak Dipasang] Teras (core) "${coreHint}" belum dipasang pada arduino-cli.\nCadangan: Klik butang "Pasang Core ${coreHint}" di dialog Muat Naik USB atau jalankan "arduino-cli core install ${coreHint}".`
    );
  }

  const missingHeaderMatch = joined.match(/fatal error:\s*([^:\n]+\.(?:h|hpp)):\s*No such file or directory/i);
  if (missingHeaderMatch) {
    if (/^arch\//i.test(missingHeaderMatch[1])) {
      translatedNotices.push(
        `[Struktur Library Rosak (${missingHeaderMatch[1]})] Fail "${missingHeaderMatch[1]}" hilang (biasanya berpunca daripada fail lama Adafruit_GFX_Library v2.0.0 yang tidak serasi).\nCadangan: Klik "Build Recovery & Cuba Semula" untuk memulihkan Adafruit_GFX_Library@1.12.1 dan membersihkan cache binaan.`
      );
    } else {
      translatedNotices.push(
        `[Library / Header Hilang] Fail header "${missingHeaderMatch[1]}" tidak ditemui.\nCadangan: Pasang library berkaitan dalam Pengurus Library (.ZIP / Tersuai) atau semak ejaan #include.`
      );
    }
  }

  if (/access is denied|permission denied|could not open port|port.*busy|cannot configure port/i.test(joined)) {
    translatedNotices.push(
      `[Port Serial Sibuk / Tiada Akses] Port ${port || 'COM'} sedang digunakan oleh program lain atau akses ditolak.\nCadangan: Tutup Serial Monitor, Arduino IDE, atau aplikasi lain yang membuka port ini, kemudian cuba lagi.`
    );
  } else if (/serial port.*not found|port.*does not exist|can'?t open device/i.test(joined)) {
    translatedNotices.push(
      `[Port COM Tidak Ditemui] Port ${port || 'COM'} tidak dikesan oleh sistem.\nCadangan: Pastikan kabel USB DATA disambung kemas, pemacu CP210x/CH340 dipasang, dan tekan "Imbas".`
    );
  }

  if (/failed to connect to esp32|wrong boot mode|timed out waiting for packet header/i.test(joined)) {
    translatedNotices.push(
      '[Gagal Sambung ke ESP32] Bootloader ESP32 tidak membalas.\nCadangan: Tahan butang BOOT (IO0), tekan butang EN/RESET sekali, kemudian lepaskan BOOT apabila proses "Connecting..." bermula.'
    );
  } else if (/stk500_recv|programmer is not responding|not in sync/i.test(joined)) {
    translatedNotices.push(
      '[Bootloader AVR Tidak Bertindak Balas] Board Arduino AVR tidak membalas.\nCadangan: Semak pilihan board (Uno / Nano Old Bootloader / Mega) dan pastikan port COM yang betul dipilih.'
    );
  }

  if (/sketch too big|text section exceeds available space|region .* overflowed/i.test(joined)) {
    translatedNotices.push(
      '[Memori Flash Penuh] Saiz program melebihi ruang Flash board.\nCadangan: Ringankan kod/data PROGMEM atau tukar skema partition jika menggunakan ESP32.'
    );
  }

  if (translatedNotices.length === 0 && /\berror:/i.test(joined)) {
    translatedNotices.push(
      '[Ralat Sintaks / Kompilasi C++] Terdapat ralat dalam kod sumber sketch.\nCadangan: Semak nombor baris di bawah (cth. tanda ";" tertinggal, jenis data, atau pemboleh ubah belum diisytiharkan).'
    );
  }

  const filteredDetail = effectiveLines.slice(-24).join('\n');
  if (translatedNotices.length === 0) {
    return filteredDetail;
  }
  return `${translatedNotices.join('\n\n')}\n\n--- Butiran Teknikal arduino-cli ---\n${filteredDetail}`;
}

const BUILD_META_FILENAME = '.arduinosim-build-meta.json';

function readOutDirOutputs(outDir) {
  let hex = null;
  let binBase64 = null;
  let binOffset = 0x10000;
  let fileName = null;
  if (!fs.existsSync(outDir)) {
    return { hex, binBase64, binOffset, fileName };
  }
  const built = fs.readdirSync(outDir).sort();
  for (const fn of built) {
    if (fn === BUILD_META_FILENAME) continue;
    const fp = path.join(outDir, fn);
    if (fn.endsWith('.ino.hex') || (fn.endsWith('.hex') && !fn.endsWith('.with_bootloader.hex'))) {
      hex = fs.readFileSync(fp, 'utf8');
      if (!fileName) fileName = fn;
    } else if (fn.endsWith('.merged.bin')) {
      binBase64 = fs.readFileSync(fp).toString('base64');
      binOffset = 0x0;
      fileName = fn;
    } else if (fn.endsWith('.ino.bin') && !binBase64) {
      binBase64 = fs.readFileSync(fp).toString('base64');
      binOffset = 0x10000;
      if (!fileName) fileName = fn;
    }
  }
  return { hex, binBase64, binOffset, fileName };
}

function loadPersistedArtifact(outDir, expectedHash) {
  try {
    const metaPath = path.join(outDir, BUILD_META_FILENAME);
    if (!fs.existsSync(metaPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!meta || meta.hash !== expectedHash) return null;
    const outs = readOutDirOutputs(outDir);
    if (!outs.hex && !outs.binBase64) return null;
    return {
      hash: expectedHash,
      hex: outs.hex,
      binBase64: outs.binBase64,
      binOffset: meta.binOffset ?? outs.binOffset,
      fileName: meta.fileName || outs.fileName,
    };
  } catch {
    return null;
  }
}

function savePersistedArtifactMeta(outDir, meta) {
  try {
    fs.writeFileSync(
      path.join(outDir, BUILD_META_FILENAME),
      JSON.stringify({
        hash: meta.hash,
        binOffset: meta.binOffset,
        fileName: meta.fileName,
        updatedAt: Date.now(),
      }),
      'utf8'
    );
  } catch {
    // ignore metadata write failure
  }
}

function pruneOldCacheBuckets(parentDir, maxKeep, protectNames = new Set()) {
  if (!fs.existsSync(parentDir)) return;
  try {
    const dirs = fs
      .readdirSync(parentDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        const full = path.join(parentDir, d.name);
        let mtime = 0;
        try {
          mtime = fs.statSync(full).mtimeMs;
        } catch {
          mtime = 0;
        }
        return { name: d.name, full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime);

    if (dirs.length <= maxKeep) return;
    for (let i = maxKeep; i < dirs.length; i++) {
      if (protectNames.has(dirs[i].name)) continue;
      try {
        fs.rmSync(dirs[i].full, { recursive: true, force: true });
      } catch {
        // ignore prune failure
      }
    }
  } catch {
    // ignore prune error
  }
}

function pruneBuildCacheIfNeeded(cacheRoot, activeFqbnSlug, activeFolderSlug) {
  try {
    const protectFqbn = new Set([activeFqbnSlug]);
    pruneOldCacheBuckets(path.join(cacheRoot, 'core-cache'), 6, protectFqbn);
    for (const bucket of ['boards', 'out', 'sketches']) {
      pruneOldCacheBuckets(path.join(cacheRoot, bucket, activeFqbnSlug), 12, new Set([activeFolderSlug]));
    }
  } catch {
    // ignore
  }
}

async function compileOrUploadWithArduinoCli({ fqbn, sketchName, files, port, doUpload, onProgress }) {
  const compileStartMs = Date.now();
  const totalSketchFiles = Math.max(1, Array.isArray(files) ? files.length : 1);
  const bin = await resolveArduinoCliBinary();
  if (!bin) {
    return {
      available: false,
      success: false,
      stderr:
        'arduino-cli tidak ditemui pada PC ini. Cadangan: Pasang arduino-cli atau Arduino IDE 2.x (mengandungi arduino-cli terbina dalam).',
    };
  }

  const targetFqbn = fqbn || 'arduino:avr:uno';
  const fqbnSlug = targetFqbn.replace(/[^a-z0-9_-]+/gi, '_');
  const folderSlug = sanitizeSketchFolderName(sketchName || files?.[0]?.name, fqbnSlug);
  const cacheKey = `${fqbnSlug}::${folderSlug}`;

  const [safeRoot, dataDir, libsDir] = await Promise.all([
    resolveSpaceFreeDir(getManagedRootDir(), 'root'),
    resolveArduinoCliDataDir({ requireWrite: true, onProgress }),
    resolveSafeLibrariesDir(onProgress),
  ]);

  sanitizeAllLibraryRoots({ extraDirs: [libsDir], dataDir });

  const cacheRoot = path.join(safeRoot, 'build-cache');
  const coreCacheDir = path.join(cacheRoot, 'core-cache', fqbnSlug);
  // Per-sketch buildDir preserves ESP32 incremental .o/.d & core.a so switching sketches never wipes build.options.json
  const buildDir = path.join(cacheRoot, 'boards', fqbnSlug, folderSlug);
  const sketchDir = path.join(cacheRoot, 'sketches', fqbnSlug, folderSlug);
  const outDir = path.join(cacheRoot, 'out', fqbnSlug, folderSlug);
  fs.mkdirSync(coreCacheDir, { recursive: true });
  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  let hadCoreCache = false;
  try {
    hadCoreCache = fs.readdirSync(coreCacheDir).length > 0;
  } catch {
    hadCoreCache = false;
  }

  let libsFingerprint = getLibrariesFingerprint(libsDir);
  const sketchHash = computeSketchCacheKey(targetFqbn, files, libsFingerprint);
  const baseEnv = await buildArduinoCliEnv(dataDir);
  const env = { ...baseEnv, NO_COLOR: '1', ARDUINO_BUILD_CACHE_PATH: coreCacheDir };

  // Auto-detect arduino-cli version (cached per binary) so arguments match the installed CLI
  const cliVersion = await detectArduinoCliVersion(bin, env);
  if (cliVersion) {
    onProgress?.(`Versi arduino-cli: v${cliVersion.raw}`);
  }

  const supportsNoColor = !cliVersion || cliVersion.major >= 1 || (cliVersion.major === 0 && cliVersion.minor >= 21);

  // Fast-path artifact reuse: check memory cache first, then persisted outDir metadata across app restarts
  let cachedMeta = compiledArtifactCache.get(cacheKey);
  if (!cachedMeta || cachedMeta.hash !== sketchHash) {
    const diskMeta = loadPersistedArtifact(outDir, sketchHash);
    if (diskMeta) {
      compiledArtifactCache.set(cacheKey, diskMeta);
      cachedMeta = diskMeta;
    }
  }

  const hasOutBinary =
    cachedMeta &&
    cachedMeta.hash === sketchHash &&
    fs.existsSync(outDir) &&
    fs.readdirSync(outDir).some((fn) => fn.endsWith('.bin') || fn.endsWith('.hex'));

  if (hasOutBinary && !doUpload) {
    onProgress?.(`Menggunakan cache binaan pantas (${cachedMeta.fileName || folderSlug})...`);
    return {
      available: true,
      success: true,
      cliVersion: cliVersion?.raw || null,
      hex: cachedMeta.hex,
      binBase64: cachedMeta.binBase64,
      binOffset: cachedMeta.binOffset,
      fileName: cachedMeta.fileName,
      missingCore: null,
      stdout: `Dimuat dari cache binaan pantas (${cachedMeta.fileName || folderSlug}).`,
      stderr: '',
      cacheStats: {
        mode: 'FULL_HIT',
        hits: totalSketchFiles + 1,
        misses: 0,
        hitRatePct: 100,
        durationMs: Math.max(1, Date.now() - compileStartMs),
        changedFiles: 0,
        cachedFiles: totalSketchFiles,
        coreCached: true,
      },
    };
  }

  if (doUpload && port && hasOutBinary) {
    onProgress?.(`Firmware sudah dikompil — memuat naik terus ke ${port}...`);
    const fastArgs = ['upload', '--fqbn', targetFqbn, '-p', port, '--input-dir', outDir];
    if (supportsNoColor) fastArgs.push('--no-color');
    const fastProc = await runSpawnStream(bin, fastArgs, { timeout: 180000, env }, onProgress);
    if (fastProc.ok) {
      return {
        available: true,
        success: true,
        cliVersion: cliVersion?.raw || null,
        hex: cachedMeta.hex,
        binBase64: cachedMeta.binBase64,
        binOffset: cachedMeta.binOffset,
        fileName: cachedMeta.fileName,
        missingCore: null,
        stdout: fastProc.stdout,
        stderr: fastProc.stderr,
        cacheStats: {
          mode: 'FULL_HIT',
          hits: totalSketchFiles + 1,
          misses: 0,
          hitRatePct: 100,
          durationMs: Math.max(1, Date.now() - compileStartMs),
          changedFiles: 0,
          cachedFiles: totalSketchFiles,
          coreCached: true,
        },
      };
    }
    const fastErr = String(fastProc.stderr || '');
    const isInputDirUnsupported = /unknown flag|flag provided but not defined|no such file|cannot find|--input-dir/i.test(
      fastErr
    );
    if (!isInputDirUnsupported) {
      // Preserve compiled binaries in outDir & return readable USB/bootloader error immediately without slow recompile
      const missingCoreFast = extractMissingCoreFromStderr(fastErr, targetFqbn);
      return {
        available: true,
        success: false,
        cliVersion: cliVersion?.raw || null,
        hex: cachedMeta.hex,
        binBase64: cachedMeta.binBase64,
        binOffset: cachedMeta.binOffset,
        fileName: cachedMeta.fileName,
        missingCore: missingCoreFast,
        stdout: fastProc.stdout,
        stderr: formatReadableArduinoCliStderr(fastErr, {
          fqbn: targetFqbn,
          port,
          missingCore: missingCoreFast,
        }),
      };
    }
  }

  let hadExistingCache = false;
  try {
    hadExistingCache = fs.readdirSync(buildDir).length > 0;
  } catch {
    hadExistingCache = false;
  }

  const cacheDelta = syncSketchAndInvalidateBuildCache({
    sketchDir,
    buildDir,
    files,
    fqbn: targetFqbn,
    libsFingerprint,
  });
  if (cacheDelta.unchangedCount > 0 || /^esp32:/i.test(targetFqbn)) {
    onProgress?.(
      `Cache inkremental (--build-path & --build-cache-path): ${cacheDelta.changedFiles.length} fail diubah, ${cacheDelta.unchangedCount} fail dikekalkan.`
    );
  }
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const omittedFlags = new Set(cachedOmittedFlagsByBin.get(bin) || []);
  const buildArgs = () =>
    buildVersionAdaptedCompileArgs({
      cliVersion,
      targetFqbn,
      libsDir,
      buildDir,
      coreCacheDir,
      outDir,
      port,
      doUpload,
      sketchDir,
      omittedFlags,
    });

  let proc = await runSpawnStream(bin, buildArgs(), { timeout: 600000, env }, onProgress);

  // If CLI complains about an unknown/deprecated flag, strip it automatically, remember for this binary, and retry
  for (let retryAttempt = 0; retryAttempt < 2 && !proc.ok; retryAttempt++) {
    const badFlag = extractUnknownOrDeprecatedFlag(proc.stderr);
    if (badFlag && !omittedFlags.has(badFlag)) {
      omittedFlags.add(badFlag);
      cachedOmittedFlagsByBin.set(bin, omittedFlags);
      onProgress?.(`Melaras argumen CLI (membuang flag ${badFlag}) & mengompil semula...`);
      proc = await runSpawnStream(bin, buildArgs(), { timeout: 600000, env }, onProgress);
    } else {
      break;
    }
  }

  let staleWiped = false;
  if (
    !proc.ok &&
    (/['"]?arch['"]?\s+folder is no longer supported/i.test(String(proc.stderr || '')) ||
      /fatal error:\s*arch\/[^:\n]+:\s*No such file or directory/i.test(String(proc.stderr || '')))
  ) {
    onProgress?.("Mengesan struktur library 'arch' rosak — membaiki automatik & mengompil semula...");
    sanitizeAllLibraryRoots({ extraDirs: [libsDir], dataDir });
    repairBrokenArchLibrariesInDir(libsDir, { onProgress });
    if (/Adafruit_GFX/i.test(String(proc.stderr || '')) && isBrokenArchIncludeLibrary(path.join(libsDir, 'Adafruit_GFX_Library'))) {
      onProgress?.('Memasang semula Adafruit GFX Library@1.12.1 yang stabil...');
      await runExecFile(bin, ['lib', 'install', 'Adafruit GFX Library@1.12.1', '--no-deps'], { timeout: 120000, env });
      syncUserCliLibsIntoSharedDir(env.ARDUINO_DIRECTORIES_USER, getArduinoSimLibrariesDir());
      repairBrokenArchLibrariesInDir(libsDir, { onProgress });
    }
    compiledArtifactCache.clear();
    const buildLibsDir = path.join(buildDir, 'libraries');
    if (fs.existsSync(buildLibsDir)) {
      fs.rmSync(buildLibsDir, { recursive: true, force: true });
    }
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    libsFingerprint = getLibrariesFingerprint(libsDir);
    proc = await runSpawnStream(bin, buildArgs(), { timeout: 600000, env }, onProgress);
  }

  if (!proc.ok && hadExistingCache && isStaleBuildCacheError(proc.stderr)) {
    staleWiped = true;
    onProgress?.('Membersihkan cache binaan lama & mengompil semula...');
    fs.rmSync(buildDir, { recursive: true, force: true });
    fs.mkdirSync(buildDir, { recursive: true });
    syncSketchAndInvalidateBuildCache({
      sketchDir,
      buildDir,
      files,
      fqbn: targetFqbn,
      libsFingerprint,
    });
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    proc = await runSpawnStream(bin, buildArgs(), { timeout: 600000, env }, onProgress);
  }

  const { hex, binBase64, binOffset, fileName } = readOutDirOutputs(outDir);

  if (proc.ok && (hex || binBase64)) {
    const artifactMeta = {
      hash: sketchHash,
      hex,
      binBase64,
      binOffset,
      fileName,
    };
    compiledArtifactCache.set(cacheKey, artifactMeta);
    savePersistedArtifactMeta(outDir, artifactMeta);
    setImmediate(() => pruneBuildCacheIfNeeded(cacheRoot, fqbnSlug, folderSlug));
  } else if (!proc.ok) {
    compiledArtifactCache.delete(cacheKey);
  }

  const coreCached = !staleWiped && hadCoreCache && !cacheDelta.fqbnChanged;
  const cachedFilesCount = staleWiped ? 0 : cacheDelta.unchangedCount;
  const changedFilesCount = staleWiped ? totalSketchFiles : Math.max(0, cacheDelta.changedFiles.length);
  const hits = cachedFilesCount + (coreCached ? 1 : 0);
  const misses = changedFilesCount + (coreCached ? 0 : 1);
  const hitRatePct = Math.round((hits / Math.max(1, hits + misses)) * 100);
  const cacheMode = hits === 0 ? 'COLD' : misses === 0 ? 'FULL_HIT' : 'INCREMENTAL';

  const missingCore = proc.ok ? null : extractMissingCoreFromStderr(proc.stderr, targetFqbn);
  const readableStderr = proc.ok
    ? proc.stderr
    : formatReadableArduinoCliStderr(proc.stderr, {
        fqbn: targetFqbn,
        port,
        missingCore,
      });

  return {
    available: true,
    success: proc.ok,
    cliVersion: cliVersion?.raw || null,
    hex,
    binBase64,
    binOffset,
    fileName,
    missingCore,
    stdout: proc.stdout,
    stderr: readableStderr,
    cacheStats: {
      mode: cacheMode,
      hits,
      misses,
      hitRatePct,
      durationMs: Math.max(1, Date.now() - compileStartMs),
      changedFiles: changedFilesCount,
      cachedFiles: cachedFilesCount,
      coreCached,
    },
  };
}

let preferredSerialPortHint = '';

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'dist', 'icon-512.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow() {
  const iconPath = resolveAppIcon();
  const workArea = screen.getPrimaryDisplay()?.workAreaSize ?? { width: 1366, height: 768 };
  const win = new BrowserWindow({
    width: workArea.width,
    height: workArea.height,
    minWidth: 800,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#101418',
    title: 'MicroControlSim',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => {
    try {
      if (!win.isMaximized()) win.maximize();
    } catch {
      // ignore maximize failure
    }
    win.show();
  });

  win.webContents.once('did-finish-load', () => {
    try {
      if (!win.isMaximized()) win.maximize();
    } catch {
      // ignore maximize failure
    }
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (input.key === 'Escape' && win.isFullScreen()) {
      event.preventDefault();
      win.setFullScreen(false);
    }
  });

  // Allow Web Serial inside Electron .exe without hanging on missing chooser UI
  win.webContents.session.setPermissionCheckHandler((_wc, permission) => {
    if (permission === 'serial') return true;
    return true;
  });
  win.webContents.session.setDevicePermissionHandler((details) => {
    if (details.deviceType === 'serial') return true;
    return false;
  });
  win.webContents.session.on('select-serial-port', (event, portList, _webContents, callback) => {
    event.preventDefault();
    if (!portList || portList.length === 0) {
      callback('');
      return;
    }
    const rawHint = String(preferredSerialPortHint || '').trim();
    const hint = rawHint.toLowerCase() === 'undefined' ? '' : rawHint.toLowerCase();
    const comMatch = hint.match(/\b(com\d+)\b/i);
    const comHint = comMatch ? comMatch[1].toLowerCase() : hint;
    const matched = comHint
      ? portList.find(
          (p) =>
            String(p.portName || '').toLowerCase() === comHint ||
            String(p.displayName || '').toLowerCase().includes(comHint) ||
            String(p.portId || '').toLowerCase() === comHint
        )
      : null;
    if (matched) {
      callback(matched.portId);
      return;
    }
    const USB_VIDS = new Set(['10c4', '1a86', '303a', '2341', '2a03', '0403', '2e8a']);
    const usbPreferred = portList.find((p) => {
      const vidHex = p.vendorId ? Number(p.vendorId).toString(16).toLowerCase() : '';
      return USB_VIDS.has(vidHex);
    });
    callback((usbPreferred || portList[0]).portId);
  });

  // Prevent accidental window navigation when dropping project files onto the IDE
  win.webContents.on('will-navigate', (e, url) => {
    if (url && !url.startsWith('http://localhost') && !url.startsWith('http://127.0.0.1')) {
      e.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

function registerIpcHandlers() {
  ipcMain.handle('fs:get-storage-info', async () => {
    return { folderPath: getArduinoSimStorageDir() };
  });

  ipcMain.handle('fs:open-project-file', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Buka Fail Projek MicroControlSim',
      properties: ['openFile'],
      filters: [
        { name: 'MicroControlSim & Sketch', extensions: ['json', 'ino', 'cpp', 'c', 'h', 'py', 'zip'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const fp = res.filePaths[0];
    const name = path.basename(fp);
    const isBinary = name.toLowerCase().endsWith('.zip');
    const buf = fs.readFileSync(fp);
    return {
      name,
      path: fp,
      isBinary,
      base64: isBinary ? buf.toString('base64') : undefined,
      text: isBinary ? undefined : buf.toString('utf8'),
    };
  });

  ipcMain.handle('fs:open-folder', async () => {
    const dir = getArduinoSimStorageDir();
    await shell.openPath(dir);
    return { folderPath: dir };
  });

  ipcMain.handle('fs:list-storage-sketches', async () => {
    const dir = getArduinoSimStorageDir();
    const out = [];
    try {
      const files = fs.readdirSync(dir);
      for (const fn of files) {
        if (!fn.toLowerCase().endsWith('.arduinosim.json')) continue;
        try {
          const raw = fs.readFileSync(path.join(dir, fn), 'utf8');
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.files)) {
            out.push({
              ...parsed,
              saveLocation: 'STORAGE_ARDUINOSIM',
              storagePath: path.join(dir, fn),
            });
          }
        } catch {
          // ignore corrupt entry
        }
      }
    } catch {
      // ignore
    }
    return out;
  });

  ipcMain.handle('fs:write-storage-sketch', async (_ev, { fileName, payload, inoFileName, inoCode }) => {
    const dir = getArduinoSimStorageDir();
    const fullPath = path.join(dir, path.basename(fileName));
    fs.writeFileSync(fullPath, String(payload), 'utf8');
    if (inoFileName && typeof inoCode === 'string') {
      fs.writeFileSync(path.join(dir, path.basename(inoFileName)), inoCode, 'utf8');
    }
    return { ok: true, fullPath };
  });

  ipcMain.handle('fs:delete-storage-sketch', async (_ev, fileName) => {
    const dir = getArduinoSimStorageDir();
    const target = path.join(dir, path.basename(String(fileName)));
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
    return { ok: true };
  });

  ipcMain.handle('fs:list-libraries', async () => {
    await syncBundledLibrariesToUserDir();
    const libsDir = getArduinoSimLibrariesDir();
    try {
      const userDir = await resolveSpaceFreeDir(path.join(getManagedRootDir(), 'arduino-user'), 'arduino-user');
      syncUserCliLibsIntoSharedDir(userDir, libsDir);
    } catch {
      // ignore
    }
    sanitizeLegacyArchFoldersInDir(libsDir);
    const out = [];
    const parseProps = (propsPath) => {
      try {
        if (!fs.existsSync(propsPath)) return null;
        const txt = fs.readFileSync(propsPath, 'utf8');
        const getVal = (key) => {
          const m = new RegExp(`^${key}\\s*=\\s*(.+)$`, 'mi').exec(txt);
          return m ? m[1].trim() : null;
        };
        const rawIncludes = getVal('includes');
        const rawArch = getVal('architectures');
        const rawDeps = getVal('depends');
        return {
          name: getVal('name'),
          version: getVal('version'),
          author: getVal('author') || getVal('maintainer'),
          category: getVal('category'),
          description: getVal('sentence') || getVal('paragraph'),
          website: getVal('url'),
          includes: rawIncludes
            ? rawIncludes
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
          architectures: rawArch
            ? rawArch
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : ['*'],
          dependencies: rawDeps
            ? rawDeps
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        };
      } catch {
        return null;
      }
    };
    const collectHeadersFromDir = (dirPath) => {
      const found = [];
      try {
        for (const fn of fs.readdirSync(dirPath)) {
          const fp = path.join(dirPath, fn);
          if (fs.statSync(fp).isFile() && /\.(h|hpp)$/i.test(fn)) {
            found.push(fn);
          }
        }
      } catch {
        // ignore
      }
      return found;
    };
    const collectExamplesFromDir = (folder, libName) => {
      const examplesOut = [];
      const exRoot = path.join(folder, 'examples');
      if (!fs.existsSync(exRoot)) return examplesOut;
      try {
        const walk = (dir, relBase) => {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          const sketchFiles = [];
          for (const ent of entries) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
              walk(full, relBase ? `${relBase}/${ent.name}` : ent.name);
            } else if (/\.(ino|pde|h|hpp|cpp|c)$/i.test(ent.name)) {
              try {
                sketchFiles.push({ name: ent.name, content: fs.readFileSync(full, 'utf8') });
              } catch {
                // ignore
              }
            }
          }
          if (sketchFiles.some((f) => /\.(ino|pde)$/i.test(f.name)) && examplesOut.length < 12) {
            const title = relBase || path.basename(dir);
            examplesOut.push({
              id: `${libName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
              titleMs: title,
              titleEn: title,
              files: sketchFiles.slice(0, 8),
            });
          }
        };
        walk(exRoot, '');
      } catch {
        // ignore
      }
      return examplesOut;
    };

    try {
      const entries = fs.readdirSync(libsDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const folder = path.join(libsDir, ent.name);
        const metaPath = path.join(folder, '.arduinosim.lib.json');
        if (fs.existsSync(metaPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
            if (parsed && parsed.name) {
              out.push({ ...parsed, installed: true, folderPath: folder });
              continue;
            }
          } catch {
            // fall through to library.properties / header scan
          }
        }
        try {
          const props = parseProps(path.join(folder, 'library.properties'));
          const rootFiles = [];
          const rootHeaders = [];
          let detectedLicense = null;
          for (const fn of fs.readdirSync(folder)) {
            const fp = path.join(folder, fn);
            if (!fs.statSync(fp).isFile()) continue;
            if (/^(license|licence|copying)(?:\.(txt|md))?$/i.test(fn)) {
              try {
                const licTxt = fs.readFileSync(fp, 'utf8');
                rootFiles.push({ name: fn, content: licTxt });
                if (/mit license/i.test(licTxt)) detectedLicense = 'MIT';
                else if (/apache license/i.test(licTxt)) detectedLicense = 'Apache-2.0';
                else if (/lesser general public/i.test(licTxt)) detectedLicense = 'LGPL-2.1';
                else if (/general public license/i.test(licTxt)) detectedLicense = 'GPL-3.0';
                else if (/bsd/i.test(licTxt)) detectedLicense = 'BSD-3-Clause';
              } catch {
                // ignore
              }
            } else if (/\.(h|hpp|cpp|c)$/i.test(fn) || fn === 'library.properties') {
              if (!props) {
                rootFiles.push({ name: fn, content: fs.readFileSync(fp, 'utf8') });
              }
              if (/\.(h|hpp)$/i.test(fn)) rootHeaders.push(fn);
            }
          }
          const srcDir = path.join(folder, 'src');
          const srcHeaders = fs.existsSync(srcDir) ? collectHeadersFromDir(srcDir) : [];
          const headers = Array.from(
            new Set([...(props?.includes || []), ...rootHeaders, ...srcHeaders].filter(Boolean))
          );
          if (headers.length > 0 || props?.name) {
            const displayName = props?.name || ent.name;
            const examples = collectExamplesFromDir(folder, displayName);
            out.push({
              id: `bundled_${ent.name.toLowerCase()}`,
              name: displayName,
              version: props?.version || '1.0.0',
              author: props?.author || 'Arduino',
              category: props?.category || 'Other',
              headers: headers.length > 0 ? headers : [`${ent.name}.h`],
              architectures: props?.architectures || ['*'],
              dependencies: props?.dependencies || [],
              ...(detectedLicense ? { license: detectedLicense } : {}),
              ...(props?.website ? { website: props.website } : {}),
              source: 'CLI',
              simStatus: 'SIMULATED',
              descriptionMs: props?.description || `Library ${displayName} terpasang dalam ${ent.name}`,
              descriptionEn: props?.description || `Library ${displayName} installed in ${ent.name}`,
              installed: true,
              isCustomCreated: !props,
              folderPath: folder,
              ...(examples.length > 0 ? { examples } : {}),
              ...(rootFiles.length > 0 ? { files: rootFiles } : {}),
            });
          }
        } catch {
          // ignore unreadable library folder
        }
      }
    } catch {
      // ignore
    }
    return out;
  });

  ipcMain.handle('fs:write-library', async (_ev, payload) => {
    const libsDir = getArduinoSimLibrariesDir();
    const rawSlug =
      String(payload?.folderName || payload?.lib?.name || 'CustomLib')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .replace(/^_+|_+$/g, '') || 'CustomLib';
    const libDir = path.join(libsDir, rawSlug);
    const lib = payload?.lib || {};
    const files = Array.isArray(lib.files) ? lib.files : [];
    const hasSrcFiles = files.some((f) => /^src\//i.test(String(f.name || '').replace(/\\/g, '/')));
    const isFullReplace =
      files.length > 1 || files.some((f) => /^library\.properties$/i.test(String(f.name || '')));
    if (isFullReplace && fs.existsSync(libDir)) {
      try {
        for (const ent of fs.readdirSync(libDir, { withFileTypes: true })) {
          if (ent.isDirectory() && /^(src|arch|legacy_arch)$/i.test(ent.name)) {
            fs.rmSync(path.join(libDir, ent.name), { recursive: true, force: true });
          } else if (ent.isFile() && /\.(h|hpp|cpp|c)$/i.test(ent.name)) {
            fs.rmSync(path.join(libDir, ent.name), { force: true });
          }
        }
      } catch {
        // ignore stale cleanup failure
      }
    }
    fs.mkdirSync(libDir, { recursive: true });
    for (const f of files) {
      let relParts = String(f.name || 'lib.h')
        .replace(/\\/g, '/')
        .split('/')
        .map((p) => p.trim())
        .filter((p) => p && p !== '.' && p !== '..');
      if (relParts.length === 0) continue;
      // Never write a top-level 'arch' subfolder inside a library (arduino-cli rejects legacy 'arch' folders),
      // while preserving valid Arduino 1.5 'src/arch/...' headers when present.
      if (/^arch$/i.test(relParts[0])) {
        relParts = hasSrcFiles
          ? ['src', ...relParts]
          : ['extras', 'legacy_arch', ...relParts.slice(1)];
      }
      const destPath = path.join(libDir, ...relParts);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, String(f.content ?? ''), 'utf8');
    }
    const hasProps = files.some((f) => String(f.name).toLowerCase() === 'library.properties');
    if (!hasProps) {
      const props = [
        `name=${lib.name || rawSlug}`,
        `version=${lib.version || '1.0.0'}`,
        `author=${lib.author || 'MicroControlSim User'}`,
        `maintainer=${lib.author || 'MicroControlSim User'}`,
        `sentence=${lib.descriptionEn || lib.descriptionMs || 'Custom Arduino Library'}`,
        `paragraph=${lib.descriptionEn || lib.descriptionMs || 'Created in MicroControlSim'}`,
        `category=${lib.category || 'Other'}`,
        `architectures=*`,
      ].join('\n');
      fs.writeFileSync(path.join(libDir, 'library.properties'), props, 'utf8');
    }
    sanitizeLegacyArchFoldersInDir(libsDir);
    repairBrokenArchLibrariesInDir(libsDir);
    const metaToSave = { ...lib, folderPath: libDir };
    fs.writeFileSync(
      path.join(libDir, '.arduinosim.lib.json'),
      JSON.stringify(metaToSave, null, 2),
      'utf8'
    );
    compiledArtifactCache.clear();
    return { ok: true, folderPath: libDir };
  });

  ipcMain.handle('fs:delete-library', async (_ev, folderName) => {
    const libsDir = getArduinoSimLibrariesDir();
    const safeSlug = String(folderName || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!safeSlug) return { ok: false };
    const target = path.join(libsDir, safeSlug);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
    compiledArtifactCache.clear();
    return { ok: true };
  });

  ipcMain.handle('fs:export-file', async (_ev, { suggestedName, content }) => {
    const res = await dialog.showSaveDialog({
      defaultPath: path.join(getArduinoSimStorageDir(), suggestedName || 'sketch.arduinosim.json'),
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.writeFileSync(res.filePath, String(content), 'utf8');
    return { canceled: false, fullPath: res.filePath };
  });

  ipcMain.handle('serial:list-ports', async () => {
    return listNativeSerialPorts();
  });

  ipcMain.handle('serial:select-port-preference', async (_ev, portHint) => {
    const clean = String(portHint || '').trim();
    preferredSerialPortHint = clean.toLowerCase() === 'undefined' ? '' : clean;
    return { ok: true };
  });

  ipcMain.handle('serial:has-arduino-cli', async () => {
    const bin = await resolveArduinoCliBinary();
    return { available: Boolean(bin), path: bin || null };
  });

  const detectCliConnectedBoards = async (bin) => {
    if (!bin) return [];
    try {
      const dataDir = await resolveArduinoCliDataDir({ requireWrite: false });
      const env = await buildArduinoCliEnv(dataDir);
      const res = await runCliCommand(bin, ['board', 'list', '--format', 'json'], {
        timeout: 12000,
        env,
      });
      if (!res.ok) return [];
      const parsed = JSON.parse(String(res.stdout || '{}'));
      const rows = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.detected_ports)
        ? parsed.detected_ports
        : [];
      const out = [];
      for (const row of rows) {
        const portObj = row?.port || {};
        const address = String(portObj.address || row?.address || '').trim();
        if (!address) continue;
        const protocol = String(portObj.protocol || row?.protocol || 'serial').trim();
        const matching = Array.isArray(row?.matching_boards)
          ? row.matching_boards
          : Array.isArray(row?.boards)
          ? row.boards
          : [];
        const firstBoard = matching[0] || null;
        out.push({
          port: address,
          protocol,
          protocolLabel: String(portObj.protocol_label || protocol),
          boardName: firstBoard?.name ? String(firstBoard.name) : null,
          fqbn: firstBoard?.fqbn ? String(firstBoard.fqbn) : null,
          vid: portObj.properties?.vid ? String(portObj.properties.vid) : null,
          pid: portObj.properties?.pid ? String(portObj.properties.pid) : null,
        });
      }
      return out;
    } catch {
      return [];
    }
  };

  ipcMain.handle('serial:detect-boards', async () => {
    const bin = await resolveArduinoCliBinary();
    const detectedBoards = await detectCliConnectedBoards(bin);
    return { cliAvailable: Boolean(bin), detectedBoards };
  });

  ipcMain.handle('serial:get-diagnostics', async () => {
    const [bin, ports] = await Promise.all([resolveArduinoCliBinary(), listNativeSerialPorts()]);
    const [installedCores, detectedBoards] = await Promise.all([
      listInstalledArduinoCores(bin),
      detectCliConnectedBoards(bin),
    ]);
    return {
      cliAvailable: Boolean(bin),
      cliPath: bin || null,
      portCount: ports.length,
      missingDriverDevices: cachedMissingDrivers,
      installedCores,
      detectedBoards,
    };
  });

  const activeCoreInstallPromises = new Map();
  const activeCoreInstallListeners = new Map();

  ipcMain.handle('serial:install-core', async (ev, coreId) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) {
      return {
        success: false,
        stdout: '',
        stderr: 'arduino-cli tidak ditemui pada PC ini.',
      };
    }
    const cleanCore = String(coreId || '').trim();
    if (!/^[a-z0-9_.-]+:[a-z0-9_.-]+$/i.test(cleanCore)) {
      return {
        success: false,
        stdout: '',
        stderr: `ID core tidak sah: ${cleanCore}`,
      };
    }

    const listener = (line) => {
      try {
        if (!ev.sender.isDestroyed()) {
          ev.sender.send('serial:core-progress', { coreId: cleanCore, line });
        }
      } catch {
        // ignore closed window
      }
    };

    let listeners = activeCoreInstallListeners.get(cleanCore);
    if (!listeners) {
      listeners = new Set();
      activeCoreInstallListeners.set(cleanCore, listeners);
    }
    listeners.add(listener);

    if (activeCoreInstallPromises.has(cleanCore)) {
      listener(`Pemasangan core ${cleanCore} sedang berjalan di latar belakang...`);
      try {
        return await activeCoreInstallPromises.get(cleanCore);
      } finally {
        listeners.delete(listener);
      }
    }

    const broadcastProgress = (line) => {
      for (const fn of listeners) fn(line);
    };

    const installTask = (async () => {
      const coreUrls = getAdditionalBoardUrlsForCore(cleanCore);
      const dataDir = await resolveArduinoCliDataDir({ requireWrite: true, onProgress: broadcastProgress });
      const env = await buildArduinoCliEnv(dataDir, { includeAllBoardUrls: false, coreUrls });
      const urlArgs = coreUrls ? ['--additional-urls', coreUrls] : [];

      // Bersihkan folder tmp ekstraksi separuh yang mungkin rosak daripada cubaan terdahulu
      try {
        const tmpRoot = path.join(dataDir, 'tmp');
        if (fs.existsSync(tmpRoot)) {
          fs.rmSync(tmpRoot, { recursive: true, force: true });
        }
      } catch {
        // ignore cleanup failure
      }

      broadcastProgress(`Mengemas kini indeks board untuk ${cleanCore}...`);
      const idxRes = await runSpawnStream(
        bin,
        ['core', 'update-index', ...urlArgs],
        { timeout: 240000, env },
        broadcastProgress
      );
      if (!idxRes.ok) {
        broadcastProgress(`Cuba semula mengemas kini indeks board (${cleanCore})...`);
        await runSpawnStream(bin, ['core', 'update-index', ...urlArgs], { timeout: 240000, env }, broadcastProgress);
      }

      broadcastProgress(`Memuat turun & memasang core ${cleanCore}...`);
      let res = await runSpawnStream(
        bin,
        ['core', 'install', cleanCore, ...urlArgs],
        { timeout: 1200000, env },
        broadcastProgress
      );
      if (!res.ok) {
        try {
          const tmpRoot = path.join(dataDir, 'tmp');
          if (fs.existsSync(tmpRoot)) {
            fs.rmSync(tmpRoot, { recursive: true, force: true });
          }
        } catch {
          // ignore
        }
        broadcastProgress(`Percubaan kedua memasang core ${cleanCore}...`);
        res = await runSpawnStream(
          bin,
          ['core', 'install', cleanCore, ...urlArgs],
          { timeout: 1200000, env },
          broadcastProgress
        );
      }
      const installedCores = await listInstalledArduinoCores(bin);
      const baseCore = cleanCore.split('@')[0];
      const coreVerified = res.ok || installedCores.some((c) => c.toLowerCase() === baseCore.toLowerCase());
      return {
        success: coreVerified,
        stdout: res.stdout,
        stderr: res.stderr,
        installedCores,
      };
    })().finally(() => {
      activeCoreInstallPromises.delete(cleanCore);
      activeCoreInstallListeners.delete(cleanCore);
    });

    activeCoreInstallPromises.set(cleanCore, installTask);
    try {
      return await installTask;
    } finally {
      listeners.delete(listener);
    }
  });

  // --- Full Board Core Manager & Library Manager CLI IPC Handlers ---
  ipcMain.handle('core:update-index', async () => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui pada PC ini.' };
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir, { includeAllBoardUrls: true });
    const res = await runExecFile(
      bin,
      ['core', 'update-index', '--additional-urls', ADDITIONAL_BOARD_URLS],
      { timeout: 240000, env }
    );
    return { success: res.ok, stdout: res.stdout, stderr: res.stderr };
  });

  ipcMain.handle('core:list-all', async () => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, installed: [], available: [] };
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: false });
    const env = await buildArduinoCliEnv(dataDir, { includeAllBoardUrls: true });
    const [listRes, searchRes] = await Promise.all([
      runExecFile(bin, ['core', 'list', '--format', 'json'], { timeout: 15000, env }),
      runExecFile(bin, ['core', 'search', '--additional-urls', ADDITIONAL_BOARD_URLS, '--format', 'json'], { timeout: 20000, env }),
    ]);
    let installed = [];
    let available = [];
    try {
      const p = JSON.parse(listRes.stdout || '{}');
      installed = Array.isArray(p) ? p : Array.isArray(p.platforms) ? p.platforms : [];
    } catch {
      installed = [];
    }
    try {
      const p = JSON.parse(searchRes.stdout || '{}');
      available = Array.isArray(p) ? p : Array.isArray(p.platforms) ? p.platforms : [];
    } catch {
      available = [];
    }
    return { success: true, installed, available };
  });

  ipcMain.handle('core:upgrade', async (_ev, coreId) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui.' };
    const cleanCore = String(coreId || '').trim();
    if (!/^[a-z0-9_.-]+:[a-z0-9_.-]+$/i.test(cleanCore)) {
      return { success: false, stderr: `ID core tidak sah: ${cleanCore}` };
    }
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir, { includeAllBoardUrls: true });
    const res = await runExecFile(
      bin,
      ['core', 'upgrade', cleanCore, '--additional-urls', ADDITIONAL_BOARD_URLS],
      { timeout: 600000, env }
    );
    const installedCores = await listInstalledArduinoCores(bin);
    return { success: res.ok, stdout: res.stdout, stderr: res.stderr, installedCores };
  });

  ipcMain.handle('core:uninstall', async (_ev, coreId) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui.' };
    const cleanCore = String(coreId || '').trim();
    if (!/^[a-z0-9_.-]+:[a-z0-9_.-]+$/i.test(cleanCore)) {
      return { success: false, stderr: `ID core tidak sah: ${cleanCore}` };
    }
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir);
    const res = await runExecFile(bin, ['core', 'uninstall', cleanCore], { timeout: 180000, env });
    const installedCores = await listInstalledArduinoCores(bin);
    return { success: res.ok, stdout: res.stdout, stderr: res.stderr, installedCores };
  });

  ipcMain.handle('lib:update-index', async () => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui.' };
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir);
    const res = await runExecFile(bin, ['lib', 'update-index'], { timeout: 240000, env });
    return { success: res.ok, stdout: res.stdout, stderr: res.stderr };
  });

  ipcMain.handle('lib:search', async (_ev, query) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, libraries: [] };
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: false });
    const env = await buildArduinoCliEnv(dataDir);
    const args = ['lib', 'search', '--format', 'json'];
    const q = String(query || '').trim();
    if (q) args.push(q);
    const res = await runExecFile(bin, args, { timeout: 45000, env });
    try {
      const parsed = JSON.parse(res.stdout || '{}');
      return {
        success: true,
        libraries: Array.isArray(parsed.libraries) ? parsed.libraries : [],
      };
    } catch {
      return { success: false, libraries: [], stderr: res.stderr };
    }
  });

  ipcMain.handle('lib:install', async (_ev, payload) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui.' };
    const name = String(payload?.name || '').trim();
    let version = String(payload?.version || '').trim();
    if (!name) return { success: false, stderr: 'Nama library diperlukan.' };
    // Keep Adafruit GFX Library on 1.12.1 unless explicitly requested otherwise, avoiding v2.0.0 src/arch conflicts
    if (/^Adafruit[\s_]+GFX[\s_]+Library$/i.test(name) && (!version || /^2\./.test(version))) {
      version = '1.12.1';
    }
    const target = version ? `${name}@${version}` : name;
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir);
    const args = ['lib', 'install', target];
    if (payload?.noDeps) args.push('--no-deps');
    const res = await runExecFile(bin, args, { timeout: 300000, env });
    syncUserCliLibsIntoSharedDir(env.ARDUINO_DIRECTORIES_USER, getArduinoSimLibrariesDir());
    compiledArtifactCache.clear();
    return { success: res.ok, stdout: res.stdout, stderr: res.stderr };
  });

  ipcMain.handle('lib:upgrade', async (_ev, name) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui.' };
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir);
    const args = ['lib', 'upgrade'];
    if (name && String(name).trim()) args.push(String(name).trim());
    const res = await runExecFile(bin, args, { timeout: 300000, env });
    const sharedDir = getArduinoSimLibrariesDir();
    syncUserCliLibsIntoSharedDir(env.ARDUINO_DIRECTORIES_USER, sharedDir);
    const gfxDir = path.join(sharedDir, 'Adafruit_GFX_Library');
    if (fs.existsSync(path.join(gfxDir, 'src', 'arch')) || isBrokenArchIncludeLibrary(gfxDir)) {
      await runExecFile(bin, ['lib', 'install', 'Adafruit GFX Library@1.12.1', '--no-deps'], { timeout: 120000, env });
      syncUserCliLibsIntoSharedDir(env.ARDUINO_DIRECTORIES_USER, sharedDir);
    }
    compiledArtifactCache.clear();
    return { success: res.ok, stdout: res.stdout, stderr: res.stderr };
  });

  ipcMain.handle('lib:uninstall', async (_ev, name) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui.' };
    const cleanName = String(name || '').trim();
    if (!cleanName) return { success: false, stderr: 'Nama library diperlukan.' };
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir);
    const res = await runExecFile(bin, ['lib', 'uninstall', cleanName], { timeout: 120000, env });
    const sharedDir = getArduinoSimLibrariesDir();
    const candidateDir = path.join(sharedDir, cleanName.replace(/[^a-zA-Z0-9_-]/g, '_'));
    if (fs.existsSync(candidateDir)) {
      fs.rmSync(candidateDir, { recursive: true, force: true });
    }
    compiledArtifactCache.clear();
    return { success: res.ok, stdout: res.stdout, stderr: res.stderr };
  });

  ipcMain.handle('lib:install-git', async (_ev, gitUrl) => {
    const bin = await resolveArduinoCliBinary();
    if (!bin) return { success: false, stderr: 'arduino-cli tidak ditemui.' };
    const cleanUrl = String(gitUrl || '').trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      return { success: false, stderr: 'URL Git / ZIP tidak sah.' };
    }
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = await buildArduinoCliEnv(dataDir);
    const isZip = /\.zip(\?|$)/i.test(cleanUrl) || /codeload\.github\.com\/.*\/zip\//i.test(cleanUrl);
    let tempZipPath = null;
    try {
      let args;
      if (isZip) {
        const resp = await net.fetch(cleanUrl);
        if (!resp.ok) {
          return { success: false, stderr: `Gagal muat turun ZIP (HTTP ${resp.status}).` };
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        tempZipPath = path.join(os.tmpdir(), `arduinosim_lib_${Date.now()}.zip`);
        fs.writeFileSync(tempZipPath, buf);
        args = ['lib', 'install', '--zip-path', tempZipPath];
      } else {
        args = ['lib', 'install', '--git-url', cleanUrl];
      }
      const res = await runExecFile(bin, args, { timeout: 300000, env });
      syncUserCliLibsIntoSharedDir(env.ARDUINO_DIRECTORIES_USER, getArduinoSimLibrariesDir());
      compiledArtifactCache.clear();
      return { success: res.ok, stdout: res.stdout, stderr: res.stderr };
    } catch (err) {
      return { success: false, stderr: err instanceof Error ? err.message : String(err) };
    } finally {
      if (tempZipPath && fs.existsSync(tempZipPath)) {
        try { fs.rmSync(tempZipPath, { force: true }); } catch {}
      }
    }
  });

  const makeCompileProgressSender = (ev, fqbn) => (line) => {
    try {
      if (!ev.sender.isDestroyed()) {
        ev.sender.send('serial:compile-progress', { fqbn: fqbn || '', line });
      }
    } catch {
      // ignore closed window
    }
  };

  ipcMain.handle('serial:compile-sketch', async (ev, payload) => {
    return compileOrUploadWithArduinoCli({
      fqbn: payload?.fqbn,
      sketchName: payload?.sketchName,
      files: payload?.files,
      doUpload: false,
      onProgress: makeCompileProgressSender(ev, payload?.fqbn),
    });
  });

  ipcMain.handle('serial:upload-sketch', async (ev, payload) => {
    const targetPort = String(payload?.port || '').trim();
    if (
      activeSerialMonitor &&
      (!targetPort ||
        activeSerialMonitor.port.toUpperCase() === targetPort.toUpperCase())
    ) {
      await closeNativeSerialMonitor('upload');
      await new Promise((r) => setTimeout(r, 140));
    }
    return compileOrUploadWithArduinoCli({
      fqbn: payload?.fqbn,
      sketchName: payload?.sketchName,
      files: payload?.files,
      port: payload?.port,
      doUpload: true,
      onProgress: makeCompileProgressSender(ev, payload?.fqbn),
    });
  });

  ipcMain.handle('serial:repair-libraries', async () => {
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: false });
    const libsDir = getArduinoSimLibrariesDir();
    const fixedSanitize = sanitizeAllLibraryRoots({ extraDirs: [libsDir], dataDir });
    const fixedArch = repairBrokenArchLibrariesInDir(libsDir);
    const bin = await resolveArduinoCliBinary();
    if (bin && isBrokenArchIncludeLibrary(path.join(libsDir, 'Adafruit_GFX_Library'))) {
      const env = await buildArduinoCliEnv(dataDir);
      await runExecFile(bin, ['lib', 'install', 'Adafruit GFX Library@1.12.1', '--no-deps'], { timeout: 120000, env });
      syncUserCliLibsIntoSharedDir(env.ARDUINO_DIRECTORIES_USER, libsDir);
      repairBrokenArchLibrariesInDir(libsDir);
    }
    compiledArtifactCache.clear();
    return {
      ok: true,
      repairedCount: fixedSanitize + fixedArch,
      message: 'Library & indeks board disemak dan dibaiki.',
    };
  });

  ipcMain.handle('serial:clear-build-cache', async () => {
    compiledArtifactCache.clear();
    const safeRoot = await resolveSpaceFreeDir(getManagedRootDir(), 'root');
    const candidates = Array.from(
      new Set([
        path.join(safeRoot, 'build-cache'),
        path.join(getManagedRootDir(), 'build-cache'),
      ])
    );
    const removed = [];
    for (const cacheDir of candidates) {
      if (fs.existsSync(cacheDir)) {
        fs.rmSync(cacheDir, { recursive: true, force: true });
        removed.push(cacheDir);
      }
    }
    return {
      ok: true,
      clearedPath: removed[0] || path.join(safeRoot, 'build-cache'),
      message: 'Cache build berjaya dibersihkan.',
    };
  });

  ipcMain.handle('serial:install-usb-driver', async (_ev, payload) => {
    const mode = String(payload?.mode || 'auto');
    const hint = String(payload?.hint || '');
    const isCh340 = /1a86|ch34|ch91|wch/i.test(hint);
    const isFtdi = /0403|ftdi/i.test(hint);
    const driverName = isCh340 ? 'WCH CH340/CH9102' : isFtdi ? 'FTDI VCP' : 'Silicon Labs CP210x (CP2102/CP2104)';
    const downloadPageUrl = isCh340
      ? 'https://www.wch-ic.com/downloads/CH341SER_ZIP.html'
      : isFtdi
      ? 'https://ftdichip.com/drivers/vcp-drivers/'
      : 'https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers?tab=downloads';
    const directZipUrl = isCh340
      ? null
      : isFtdi
      ? null
      : 'https://www.silabs.com/documents/public/software/CP210x_Universal_Windows_Driver.zip';

    if (process.platform !== 'win32') {
      return {
        ok: false,
        message: 'Pemasangan pemacu automatik hanya untuk Windows.',
      };
    }

    if (mode === 'open_devmgmt') {
      await runExec('start "" devmgmt.msc', { timeout: 5000 });
      return {
        ok: true,
        message: 'Device Manager dibuka. Semak bahagian "Other devices" atau "Ports (COM & LPT)".',
      };
    }

    if (mode === 'open_download') {
      await shell.openExternal(downloadPageUrl);
      return {
        ok: true,
        downloadUrl: downloadPageUrl,
        message: `Halaman muat turun rasmi ${driverName} dibuka dalam pelayar. Selepas muat turun ZIP/EXE, klik "Pilih Fail .ZIP / .INF / .EXE".`,
      };
    }

    const escapePsSingle = (val) => String(val).replace(/'/g, "''");

    const installInfFileElevated = async (infPath) => {
      const escaped = escapePsSingle(infPath);
      const cmd = `Start-Process -FilePath 'pnputil.exe' -ArgumentList @('/add-driver', '${escaped}', '/install') -Verb RunAs -Wait`;
      const res = await runExecFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
        timeout: 120000,
      });
      await runExec('pnputil /scan-devices', { timeout: 15000 });
      return res;
    };

    const installArchiveOrInstaller = async (filePath) => {
      const lower = String(filePath).toLowerCase();
      if (lower.endsWith('.inf')) {
        const res = await installInfFileElevated(filePath);
        const ports = await listNativeSerialPorts();
        return {
          ok: res.ok || ports.length > 0,
          installed: res.ok || ports.length > 0,
          portsFound: ports.length,
          message:
            ports.length > 0
              ? `Pemacu dipasang! ${ports.length} port COM ditemui (${ports.map((p) => p.portPath).join(', ')}).`
              : res.ok
              ? 'Fail .inf dipasang. Sila cabut & cucuk semula kabel USB ESP32 jika port COM belum muncul.'
              : `Pemasangan dibatalkan atau gagal: ${res.stderr || 'Sila benarkan dialog UAC Administrator.'}`,
        };
      }

      if (lower.endsWith('.exe')) {
        const escaped = escapePsSingle(filePath);
        const cmd = `Start-Process -FilePath '${escaped}' -Verb RunAs -Wait`;
        const res = await runExecFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
          timeout: 180000,
        });
        await runExec('pnputil /scan-devices', { timeout: 15000 });
        const ports = await listNativeSerialPorts();
        return {
          ok: res.ok || ports.length > 0,
          installed: res.ok || ports.length > 0,
          portsFound: ports.length,
          message:
            ports.length > 0
              ? `Pemasang selesai! Port COM ditemui: ${ports.map((p) => p.portPath).join(', ')}.`
              : 'Pemasang pemacu dijalankan. Jika port COM masih belum muncul, cabut & cucuk semula kabel USB ESP32.',
        };
      }

      if (lower.endsWith('.zip')) {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arduinosim-drv-'));
        try {
          const escZip = escapePsSingle(filePath);
          const escTmp = escapePsSingle(tmpDir);
          const exRes = await runExecFile(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `Expand-Archive -LiteralPath '${escZip}' -DestinationPath '${escTmp}' -Force`,
            ],
            { timeout: 60000 }
          );
          if (!exRes.ok) {
            return {
              ok: false,
              message: `Gagal mengekstrak ZIP: ${exRes.stderr || 'Fail ZIP rosak.'}`,
            };
          }

          const findFiles = (dir, ext) => {
            const found = [];
            for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
              const full = path.join(dir, ent.name);
              if (ent.isDirectory()) found.push(...findFiles(full, ext));
              else if (ent.name.toLowerCase().endsWith(ext)) found.push(full);
            }
            return found;
          };

          const infFiles = findFiles(tmpDir, '.inf');
          const preferredInf =
            infFiles.find((f) => /silabser|ch341ser|ftdiport/i.test(path.basename(f))) || infFiles[0];
          if (preferredInf) {
            const res = await installInfFileElevated(preferredInf);
            const ports = await listNativeSerialPorts();
            return {
              ok: res.ok || ports.length > 0,
              installed: res.ok || ports.length > 0,
              portsFound: ports.length,
              message:
                ports.length > 0
                  ? `Pemacu ${path.basename(preferredInf)} dipasang! Port dikesan: ${ports
                      .map((p) => p.portPath)
                      .join(', ')}.`
                  : res.ok
                  ? `Pemacu ${path.basename(preferredInf)} dipasang. Sila cabut & cucuk semula USB ESP32 jika perlu.`
                  : `Gagal pasang ${path.basename(preferredInf)}: ${res.stderr || 'Pastikan kebenaran Administrator diberikan.'}`,
            };
          }

          const exeFiles = findFiles(tmpDir, '.exe');
          const preferredExe =
            exeFiles.find((f) => /x64|setup|install|ch341/i.test(path.basename(f))) || exeFiles[0];
          if (preferredExe) {
            const escExe = escapePsSingle(preferredExe);
            await runExecFile(
              'powershell.exe',
              ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath '${escExe}' -Verb RunAs -Wait`],
              { timeout: 180000 }
            );
            await runExec('pnputil /scan-devices', { timeout: 15000 });
            const ports = await listNativeSerialPorts();
            return {
              ok: ports.length > 0,
              installed: true,
              portsFound: ports.length,
              message:
                ports.length > 0
                  ? `Pemacu dipasang! Port dikesan: ${ports.map((p) => p.portPath).join(', ')}.`
                  : 'Pemasang daripada ZIP selesai dijalankan. Sila klik Imbas atau cucuk semula USB ESP32.',
            };
          }

          return {
            ok: false,
            message: 'Tiada fail .inf atau .exe ditemui di dalam arkib ZIP tersebut.',
          };
        } finally {
          try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
          } catch {
            // ignore cleanup
          }
        }
      }

      return { ok: false, message: 'Format fail tidak disokong. Pilih fail .zip, .inf, atau .exe.' };
    };

    if (mode === 'pick_file') {
      const picked = await dialog.showOpenDialog({
        title: `Pilih Fail Pemacu ${driverName} (.zip / .inf / .exe)`,
        defaultPath: app.getPath('downloads'),
        properties: ['openFile'],
        filters: [
          { name: 'Driver Package (.zip, .inf, .exe)', extensions: ['zip', 'inf', 'exe'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (picked.canceled || !picked.filePaths[0]) {
        return { ok: false, message: 'Pemilihan fail pemacu dibatalkan.' };
      }
      return installArchiveOrInstaller(picked.filePaths[0]);
    }

    // mode === 'auto': 1) Cari fail sedia ada di Windows DriverStore / Arduino / Downloads
    const targetInfRegex = isCh340
      ? /ch341ser|ch34x|wch/i
      : isFtdi
      ? /ftdiport|ftdibus/i
      : /silabser|cp210/i;

    const searchDirs = [
      app.getPath('downloads'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Arduino IDE'),
      'C:\\Program Files (x86)\\Arduino\\drivers',
      'C:\\Program Files\\Arduino\\drivers',
      path.join(process.env.WINDIR || 'C:\\Windows', 'INF'),
    ];

    for (const dir of searchDirs) {
      if (!dir || !fs.existsSync(dir)) continue;
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const ent of entries) {
          const nm = ent.name.toLowerCase();
          if (ent.isFile() && targetInfRegex.test(nm) && /\.(zip|inf|exe)$/.test(nm)) {
            const res = await installArchiveOrInstaller(path.join(dir, ent.name));
            if (res.installed) return res;
          }
        }
      } catch {
        // ignore unreadable dir
      }
    }

    // Semak Windows DriverStore\FileRepository secara langsung
    try {
      const repoDir = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'DriverStore', 'FileRepository');
      if (fs.existsSync(repoDir)) {
        const folders = fs.readdirSync(repoDir).filter((f) => targetInfRegex.test(f));
        for (const folder of folders) {
          const fullFolder = path.join(repoDir, folder);
          const infs = fs.readdirSync(fullFolder).filter((f) => f.toLowerCase().endsWith('.inf'));
          if (infs[0]) {
            const res = await installInfFileElevated(path.join(fullFolder, infs[0]));
            const ports = await listNativeSerialPorts();
            if (ports.length > 0 || res.ok) {
              return {
                ok: true,
                installed: true,
                portsFound: ports.length,
                message:
                  ports.length > 0
                    ? `Pemacu ${driverName} ditemui dalam Windows DriverStore dan diaktifkan (${ports
                        .map((p) => p.portPath)
                        .join(', ')})!`
                    : `Pemacu ${driverName} diaktifkan daripada Windows DriverStore. Sila cabut & cucuk semula USB jika perlu.`,
              };
            }
          }
        }
      }
    } catch {
      // ignore
    }

    // 2) Cuba muat turun arkib rasmi terus melalui Electron Chromium net.fetch
    if (directZipUrl && typeof require('electron').net?.fetch === 'function') {
      const tmpZip = path.join(os.tmpdir(), `arduinosim-cp210x-${Date.now()}.zip`);
      try {
        const resp = await require('electron').net.fetch(directZipUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          },
        });
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer());
          if (buf.length > 20480 && buf[0] === 0x50 && buf[1] === 0x4b) {
            fs.writeFileSync(tmpZip, buf);
            const res = await installArchiveOrInstaller(tmpZip);
            return res;
          }
        }
      } catch {
        // fallback to official download page
      } finally {
        try {
          if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip);
        } catch {
          // ignore
        }
      }
    }

    // 3) Buka halaman muat turun rasmi dalam pelayar pengguna untuk muat turun pantas + 1-klik pasang ZIP
    await shell.openExternal(downloadPageUrl);
    return {
      ok: false,
      needsManualDownload: true,
      downloadUrl: downloadPageUrl,
      message: `Pemacu ${driverName} tiada pada Windows PC ini lagi. Halaman muat turun rasmi telah dibuka — muat turun ZIP/EXE, kemudian klik "Pilih Fail .ZIP / .INF / .EXE" untuk memasangnya automatik.`,
    };
  });
  registerSerialMonitorIpcHandlers();
  registerOllamaIpcHandlers();
}

// ============================================================================
// NATIVE OS SERIAL MONITOR (COM / ttyUSB / cu.*) FOR REAL HARDWARE BOARDS
// ============================================================================
let activeSerialMonitor = null;

function sendMonitorStatus(webContents, statusPayload) {
  try {
    if (webContents && !webContents.isDestroyed()) {
      webContents.send('serial:monitor-status', statusPayload);
    }
  } catch {
    // ignore destroyed renderer
  }
}

function sendMonitorData(webContents, port, text) {
  if (!text) return;
  try {
    if (webContents && !webContents.isDestroyed()) {
      webContents.send('serial:monitor-data', { port, text });
    }
  } catch {
    // ignore destroyed renderer
  }
}

async function closeNativeSerialMonitor(reason = 'user') {
  const mon = activeSerialMonitor;
  if (!mon) return { ok: true };
  activeSerialMonitor = null;
  mon.closingReason = reason;

  if (mon.platform === 'win32' && mon.child) {
    try {
      if (mon.child.stdin && !mon.child.stdin.destroyed) {
        mon.child.stdin.write('Q:\n');
        mon.child.stdin.end();
      }
    } catch {
      // ignore stdin write errors
    }
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      mon.child.once('exit', finish);
      setTimeout(() => {
        try {
          mon.child.kill();
        } catch {
          // ignore
        }
        finish();
      }, 350);
    });
    if (reason === 'reopen' || reason === 'upload') {
      await new Promise((r) => setTimeout(r, 80));
    }
  } else {
    try {
      mon.readStream?.destroy();
    } catch {
      // ignore
    }
    if (typeof mon.fd === 'number') {
      try {
        fs.closeSync(mon.fd);
      } catch {
        // ignore
      }
    }
  }

  sendMonitorStatus(mon.webContents, {
    connected: false,
    port: mon.port,
    baudRate: mon.baudRate,
    reason,
  });
  return { ok: true };
}

function buildWindowsSerialMonitorPsCommand(portName, baudRate) {
  const safePort = String(portName).replace(/[^A-Za-z0-9._-]/g, '');
  const safeBaud = Math.max(300, Math.min(4000000, Number(baudRate) || 115200));
  const script = `
$ErrorActionPreference = 'Stop'
$sp = New-Object System.IO.Ports.SerialPort '${safePort}', ${safeBaud}, 'None', 8, 'One'
$sp.ReadTimeout = 40
$sp.WriteTimeout = 1000
try { $sp.DtrEnable = $true } catch {}
try { $sp.RtsEnable = $false } catch {}
try {
  $sp.Open()
} catch {
  [Console]::Out.WriteLine('__ASIM_ERR__:' + $_.Exception.Message)
  [Console]::Out.Flush()
  exit 1
}
[Console]::Out.WriteLine('__ASIM_OPENED__')
[Console]::Out.Flush()
$buf = New-Object byte[] 4096
$readTask = [Console]::In.ReadLineAsync()
try {
  while ($sp.IsOpen) {
    $didWork = $false
    try {
      while ($sp.BytesToRead -gt 0) {
        $toRead = [Math]::Min($buf.Length, $sp.BytesToRead)
        $count = $sp.Read($buf, 0, $toRead)
        if ($count -gt 0) {
          $b64 = [Convert]::ToBase64String($buf, 0, $count)
          [Console]::Out.WriteLine('__ASIM_DATA__:' + $b64)
          [Console]::Out.Flush()
          $didWork = $true
        }
      }
      if ($readTask.IsCompleted) {
        $cmd = $readTask.Result
        if ($null -eq $cmd) { break }
        if ($cmd -eq 'Q:') { break }
        elseif ($cmd -eq 'R:') {
          try {
            $sp.DtrEnable = $false
            $sp.RtsEnable = $true
            Start-Sleep -Milliseconds 120
            $sp.DtrEnable = $true
            $sp.RtsEnable = $false
          } catch {}
        }
        elseif ($cmd.StartsWith('W:')) {
          $bytes = [Convert]::FromBase64String($cmd.Substring(2))
          if ($bytes.Length -gt 0) {
            $sp.Write($bytes, 0, $bytes.Length)
            try { $sp.BaseStream.Flush() } catch {}
          }
        }
        $readTask = [Console]::In.ReadLineAsync()
        $didWork = $true
      }
    } catch {
      [Console]::Out.WriteLine('__ASIM_ERR__:' + $_.Exception.Message)
      [Console]::Out.Flush()
      break
    }
    if (-not $didWork) {
      Start-Sleep -Milliseconds 15
    }
  }
} finally {
  try { if ($sp.IsOpen) { $sp.Close() } } catch {}
  try { $sp.Dispose() } catch {}
}
`;
  return Buffer.from(script, 'utf16le').toString('base64');
}

function registerSerialMonitorIpcHandlers() {
  ipcMain.handle('serial:monitor-open', async (ev, payload) => {
    const rawPort = String(payload?.port || '').trim();
    const baudRate = Math.max(300, Math.min(4000000, Number(payload?.baudRate) || 115200));
    if (!rawPort) {
      return { ok: false, error: 'Port bersiri tidak dinyatakan.' };
    }

    await closeNativeSerialMonitor('reopen');

    if (process.platform === 'win32') {
      const normalizedPort = /^com\d+$/i.test(rawPort) ? rawPort.toUpperCase() : rawPort;
      const encoded = buildWindowsSerialMonitorPsCommand(normalizedPort, baudRate);

      return new Promise((resolve) => {
        const child = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
          {
            windowsHide: true,
            stdio: ['pipe', 'pipe', 'pipe'],
          }
        );

        const decoder = new StringDecoder('utf8');
        const session = {
          platform: 'win32',
          port: normalizedPort,
          baudRate,
          child,
          webContents: ev.sender,
          closingReason: null,
        };

        let resolved = false;
        let lineBuf = '';
        let openError = '';

        const finishOpen = (result) => {
          if (resolved) return;
          resolved = true;
          clearTimeout(openTimer);
          resolve(result);
        };

        const openTimer = setTimeout(() => {
          if (!resolved) {
            try {
              child.kill();
            } catch {
              // ignore
            }
            finishOpen({
              ok: false,
              error: `Masa tamat membuka port ${normalizedPort}. Pastikan kabel USB dan driver berfungsi.`,
            });
          }
        }, 5000);

        child.stdout.on('data', (chunk) => {
          lineBuf += chunk.toString('utf8');
          const lines = lineBuf.split(/\r?\n/);
          lineBuf = lines.pop() ?? '';
          for (const ln of lines) {
            if (!ln) continue;
            if (ln === '__ASIM_OPENED__') {
              activeSerialMonitor = session;
              sendMonitorStatus(ev.sender, {
                connected: true,
                port: normalizedPort,
                baudRate,
              });
              finishOpen({ ok: true, port: normalizedPort, baudRate });
            } else if (ln.startsWith('__ASIM_ERR__:')) {
              openError = ln.slice('__ASIM_ERR__:'.length).trim();
              finishOpen({
                ok: false,
                error: openError || `Gagal membuka ${normalizedPort}.`,
              });
            } else if (ln.startsWith('__ASIM_DATA__:')) {
              try {
                const rawBytes = Buffer.from(ln.slice('__ASIM_DATA__:'.length), 'base64');
                const decoded = decoder.write(rawBytes);
                if (decoded) {
                  sendMonitorData(ev.sender, normalizedPort, decoded);
                }
              } catch {
                // ignore malformed chunk
              }
            }
          }
        });

        child.stderr.on('data', (d) => {
          const msg = d.toString('utf8').trim();
          if (msg && !openError) openError = msg;
        });

        child.on('error', (err) => {
          const msg = err?.message || String(err);
          if (!resolved) {
            finishOpen({ ok: false, error: msg });
          } else if (activeSerialMonitor === session) {
            activeSerialMonitor = null;
            sendMonitorStatus(ev.sender, {
              connected: false,
              port: normalizedPort,
              baudRate,
              error: msg,
            });
          }
        });

        child.on('exit', (code) => {
          const tail = decoder.end();
          if (tail) sendMonitorData(ev.sender, normalizedPort, tail);
          if (!resolved) {
            finishOpen({
              ok: false,
              error: openError || `Gagal membuka port ${normalizedPort} (kod ${code ?? -1}).`,
            });
            return;
          }
          if (activeSerialMonitor === session) {
            activeSerialMonitor = null;
            sendMonitorStatus(ev.sender, {
              connected: false,
              port: normalizedPort,
              baudRate,
              reason: session.closingReason || undefined,
              error: session.closingReason ? undefined : openError || undefined,
            });
          }
        });
      });
    }

    // POSIX (macOS / Linux) serial tty open via stty + fs stream
    try {
      const sttyFlag = process.platform === 'darwin' ? '-f' : '-F';
      const sttyArgs =
        process.platform === 'linux'
          ? [sttyFlag, rawPort, String(baudRate), 'raw', '-echo', '-hupcl']
          : [sttyFlag, rawPort, String(baudRate), 'raw', '-echo'];
      await runExecFile('stty', sttyArgs, { timeout: 3000 });
      const fd = fs.openSync(rawPort, 'r+');
      const decoder = new StringDecoder('utf8');
      const readStream = fs.createReadStream('', { fd, autoClose: false, highWaterMark: 1024 });
      const session = {
        platform: process.platform,
        port: rawPort,
        baudRate,
        fd,
        readStream,
        webContents: ev.sender,
        closingReason: null,
      };
      activeSerialMonitor = session;

      readStream.on('data', (buf) => {
        const decoded = decoder.write(Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
        if (decoded) sendMonitorData(ev.sender, rawPort, decoded);
      });
      readStream.on('error', (err) => {
        if (activeSerialMonitor === session) {
          activeSerialMonitor = null;
          sendMonitorStatus(ev.sender, {
            connected: false,
            port: rawPort,
            baudRate,
            error: err?.message || String(err),
          });
        }
      });
      readStream.on('close', () => {
        if (activeSerialMonitor === session) {
          activeSerialMonitor = null;
          sendMonitorStatus(ev.sender, {
            connected: false,
            port: rawPort,
            baudRate,
            reason: session.closingReason || undefined,
          });
        }
      });

      sendMonitorStatus(ev.sender, {
        connected: true,
        port: rawPort,
        baudRate,
      });
      return { ok: true, port: rawPort, baudRate };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('serial:monitor-write', async (_ev, payload) => {
    const mon = activeSerialMonitor;
    if (!mon) {
      return { ok: false, error: 'Serial Monitor tidak disambungkan.' };
    }
    const text = String(payload?.text ?? '');
    if (!text) return { ok: true };
    try {
      if (mon.platform === 'win32' && mon.child?.stdin && !mon.child.stdin.destroyed) {
        const b64 = Buffer.from(text, 'utf8').toString('base64');
        mon.child.stdin.write(`W:${b64}\n`);
        return { ok: true };
      }
      if (typeof mon.fd === 'number') {
        const buf = Buffer.from(text, 'utf8');
        fs.writeSync(mon.fd, buf, 0, buf.length);
        return { ok: true };
      }
      return { ok: false, error: 'Saluran tulis serial tidak aktif.' };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('serial:monitor-reset', async () => {
    const mon = activeSerialMonitor;
    if (!mon) {
      return { ok: false, error: 'Serial Monitor tidak disambungkan.' };
    }
    try {
      if (mon.platform === 'win32' && mon.child?.stdin && !mon.child.stdin.destroyed) {
        mon.child.stdin.write('R:\n');
        return { ok: true };
      }
      return { ok: false, error: 'Reset DTR/RTS automatik hanya disokong di Windows buat masa ini.' };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('serial:monitor-close', async () => {
    return closeNativeSerialMonitor('user');
  });
}

// ============================================================================
// OFFLINE BLUETOOTH & WI-FI WEBSOCKET LAB HOST (.EXE)
// ============================================================================
let activeBtHost = null;
const btConnectedClients = new Map();
const btComMonitors = new Map();
let activeWifiWsServer = null;
let activeWifiWsPort = 8765;
const wifiWsClients = new Map();
let wifiWsSeq = 0;
let activeMouseHelperProc = null;

function getLanIpv4Addresses() {
  const result = [];
  try {
    const ifaces = os.networkInterfaces();
    for (const [name, addrs] of Object.entries(ifaces)) {
      if (!Array.isArray(addrs)) continue;
      for (const info of addrs) {
        if (info && info.family === 'IPv4' && !info.internal && info.address) {
          result.push({ iface: name, address: info.address });
        }
      }
    }
  } catch {
    // ignore interface enumeration failures
  }
  return result;
}

function buildWifiWsUrls(port = activeWifiWsPort) {
  const ips = getLanIpv4Addresses();
  const urls = ips.map((x) => `ws://${x.address}:${port}`);
  if (!urls.includes(`ws://127.0.0.1:${port}`)) {
    urls.push(`ws://127.0.0.1:${port}`);
  }
  return urls;
}

function encodeWsTextFrame(text) {
  const payload = Buffer.from(String(text || ''), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function sendWsPongFrame(socket, payloadBuf) {
  try {
    const body = Buffer.isBuffer(payloadBuf) ? payloadBuf.slice(0, 125) : Buffer.alloc(0);
    const hdr = Buffer.from([0x8a, body.length]);
    socket.write(Buffer.concat([hdr, body]));
  } catch {
    // ignore
  }
}

function broadcastBtRemoteEvent(payload) {
  try {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('bt:event', payload);
      }
    }
  } catch {
    // ignore destroyed window
  }
}

function emitCombinedHostStatus() {
  broadcastBtRemoteEvent({
    type: 'hostStatus',
    running: Boolean(activeBtHost?.running),
    wifiWsRunning: Boolean(activeWifiWsServer),
    wifiWsPort: activeWifiWsPort,
    lanUrls: activeWifiWsServer ? buildWifiWsUrls(activeWifiWsPort) : [],
    serviceName: activeBtHost?.serviceName || 'MicroControlSim Lab',
    clients: Array.from(btConnectedClients.values()),
  });
}

function stopWifiWsServer() {
  for (const [cid, entry] of wifiWsClients.entries()) {
    try {
      entry.socket.destroy();
    } catch {
      // ignore
    }
    wifiWsClients.delete(cid);
    btConnectedClients.delete(cid);
  }
  if (activeWifiWsServer) {
    try {
      activeWifiWsServer.close();
    } catch {
      // ignore
    }
    activeWifiWsServer = null;
  }
  emitCombinedHostStatus();
  return { ok: true, wifiWsRunning: false };
}

function startWifiWsServer(requestedPort = 8765) {
  const port = Math.max(1024, Math.min(65535, Number(requestedPort) || 8765));
  if (activeWifiWsServer && activeWifiWsPort === port) {
    return Promise.resolve({
      ok: true,
      wifiWsRunning: true,
      wifiWsPort: port,
      lanUrls: buildWifiWsUrls(port),
    });
  }
  if (activeWifiWsServer) {
    stopWifiWsServer();
  }

  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('MicroControlSim MCS-WP Wi-Fi WebSocket Host Active\n');
    });

    server.on('upgrade', (req, socket) => {
      const key = req.headers['sec-websocket-key'];
      if (!key || Array.isArray(key)) {
        socket.destroy();
        return;
      }
      const accept = crypto
        .createHash('sha1')
        .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest('base64');

      socket.write(
        [
          'HTTP/1.1 101 Switching Protocols',
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Accept: ${accept}`,
          '\r\n',
        ].join('\r\n')
      );

      wifiWsSeq += 1;
      const cid = `ws_${wifiWsSeq}`;
      const remoteAddr = String(socket.remoteAddress || 'WiFi-Client').replace('::ffff:', '');
      const displayName = `Wi-Fi Phone (${remoteAddr})`;
      const clientEntry = {
        clientId: cid,
        name: displayName,
        transport: 'WIFI_WS',
        connectedAt: Date.now(),
      };
      wifiWsClients.set(cid, { socket, buffer: Buffer.alloc(0) });
      btConnectedClients.set(cid, clientEntry);

      broadcastBtRemoteEvent({
        type: 'clientConnected',
        clientId: cid,
        name: displayName,
        transport: 'WIFI_WS',
      });
      emitCombinedHostStatus();

      let rxTextAccum = '';
      socket.on('data', (chunk) => {
        const entry = wifiWsClients.get(cid);
        if (!entry) return;
        entry.buffer = Buffer.concat([entry.buffer, chunk]);

        while (entry.buffer.length >= 2) {
          const b0 = entry.buffer[0];
          const b1 = entry.buffer[1];
          const opcode = b0 & 0x0f;
          const masked = (b1 & 0x80) !== 0;
          let payloadLen = b1 & 0x7f;
          let offset = 2;

          if (payloadLen === 126) {
            if (entry.buffer.length < 4) return;
            payloadLen = entry.buffer.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (entry.buffer.length < 10) return;
            const bigLen = entry.buffer.readBigUInt64BE(2);
            payloadLen = Number(bigLen > 4_194_304n ? 4_194_304n : bigLen);
            offset = 10;
          }

          const maskBytes = masked ? 4 : 0;
          if (entry.buffer.length < offset + maskBytes + payloadLen) return;

          const mask = masked ? entry.buffer.slice(offset, offset + 4) : null;
          const dataStart = offset + maskBytes;
          const rawPayload = entry.buffer.slice(dataStart, dataStart + payloadLen);
          entry.buffer = entry.buffer.slice(dataStart + payloadLen);

          if (mask) {
            for (let i = 0; i < rawPayload.length; i++) {
              rawPayload[i] ^= mask[i % 4];
            }
          }

          if (opcode === 0x8) {
            socket.end();
            return;
          }
          if (opcode === 0x9) {
            sendWsPongFrame(socket, rawPayload);
            continue;
          }
          if (opcode === 0x1 || opcode === 0x0 || opcode === 0x2) {
            rxTextAccum += rawPayload.toString('utf8');
            if (rxTextAccum.length > 2_097_152) {
              rxTextAccum = rxTextAccum.slice(-524_288);
            }
            const parts = rxTextAccum.split(/\r?\n/);
            rxTextAccum = parts.pop() ?? '';
            for (const ln of parts) {
              if (!ln.trim()) continue;
              broadcastBtRemoteEvent({
                type: 'packet',
                clientId: cid,
                line: `${ln}\n`,
                transport: 'WIFI_WS',
              });
            }
            if ((b0 & 0x80) !== 0 && rxTextAccum.trim().startsWith('{')) {
              const singleLine = rxTextAccum.trim();
              rxTextAccum = '';
              broadcastBtRemoteEvent({
                type: 'packet',
                clientId: cid,
                line: `${singleLine}\n`,
                transport: 'WIFI_WS',
              });
            }
          }
        }
      });

      const cleanup = () => {
        if (wifiWsClients.has(cid)) {
          wifiWsClients.delete(cid);
          btConnectedClients.delete(cid);
          broadcastBtRemoteEvent({ type: 'clientDisconnected', clientId: cid, name: displayName });
          emitCombinedHostStatus();
        }
      };

      socket.on('close', cleanup);
      socket.on('error', cleanup);
    });

    server.on('error', (err) => {
      activeWifiWsServer = null;
      resolve({
        ok: false,
        wifiWsRunning: false,
        error: err?.message || `Gagal buka port WebSocket ${port}`,
      });
    });

    server.listen(port, '0.0.0.0', () => {
      activeWifiWsServer = server;
      activeWifiWsPort = port;
      emitCombinedHostStatus();
      resolve({
        ok: true,
        wifiWsRunning: true,
        wifiWsPort: port,
        lanUrls: buildWifiWsUrls(port),
      });
    });
  });
}

function ensureWinMouseHelper() {
  if (process.platform !== 'win32') return null;
  if (activeMouseHelperProc && !activeMouseHelperProc.killed && activeMouseHelperProc.stdin && !activeMouseHelperProc.stdin.destroyed) {
    return activeMouseHelperProc;
  }
  const psMouseScript = [
    '$ErrorActionPreference = "SilentlyContinue"',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class McsWinMouse {',
    '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
    '  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT pt);',
    '  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);',
    '  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);',
    '}',
    '"@',
    'while ($true) {',
    '  $ln = [Console]::In.ReadLine()',
    '  if ($null -eq $ln -or $ln -eq "EXIT") { break }',
    '  $p = $ln.Split("|")',
    '  if ($p[0] -eq "M" -and $p.Length -ge 3) {',
    '    $pt = New-Object McsWinMouse+POINT',
    '    if ([McsWinMouse]::GetCursorPos([ref]$pt)) {',
    '      [void][McsWinMouse]::SetCursorPos($pt.X + [int]$p[1], $pt.Y + [int]$p[2])',
    '    }',
    '  } elseif ($p[0] -eq "C" -and $p.Length -ge 2) {',
    '    if ($p[1] -eq "LEFT") { [McsWinMouse]::mouse_event(0x0002,0,0,0,[UIntPtr]::Zero); [McsWinMouse]::mouse_event(0x0004,0,0,0,[UIntPtr]::Zero) }',
    '    elseif ($p[1] -eq "RIGHT") { [McsWinMouse]::mouse_event(0x0008,0,0,0,[UIntPtr]::Zero); [McsWinMouse]::mouse_event(0x0010,0,0,0,[UIntPtr]::Zero) }',
    '  } elseif ($p[0] -eq "W" -and $p.Length -ge 2) {',
    '    [McsWinMouse]::mouse_event(0x0800, 0, 0, [int]$p[1], [UIntPtr]::Zero)',
    '  }',
    '}',
  ].join('\n');

  const proc = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psMouseScript],
    { windowsHide: true }
  );
  proc.on('close', () => {
    if (activeMouseHelperProc === proc) activeMouseHelperProc = null;
  });
  activeMouseHelperProc = proc;
  return proc;
}

function writeBtHostCommand(cmdLine) {
  try {
    if (activeBtHost?.proc?.stdin && !activeBtHost.proc.stdin.destroyed) {
      activeBtHost.proc.stdin.write(`${cmdLine}\n`);
      return true;
    }
  } catch {
    // ignore write failure
  }
  return false;
}

function stopBtHostProcess() {
  if (activeBtHost) {
    try {
      writeBtHostCommand('STOP');
      setTimeout(() => {
        try {
          activeBtHost?.proc?.kill();
        } catch {
          // ignore
        }
      }, 150);
    } catch {
      // ignore
    }
    activeBtHost = null;
  }
  for (const [cid, entry] of btComMonitors.entries()) {
    try {
      entry.proc?.stdin?.write('CLOSE\n');
      entry.proc?.kill();
    } catch {
      // ignore
    }
    btConnectedClients.delete(cid);
  }
  btComMonitors.clear();
  for (const [cid] of btConnectedClients.entries()) {
    if (!wifiWsClients.has(cid)) {
      btConnectedClients.delete(cid);
    }
  }
  if (activeMouseHelperProc) {
    try {
      activeMouseHelperProc.stdin?.write('EXIT\n');
      activeMouseHelperProc.kill();
    } catch {
      // ignore
    }
    activeMouseHelperProc = null;
  }
  emitCombinedHostStatus();
}

function startWindowsWinRtRfcommHost(serviceName = 'MicroControlSim Lab') {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      running: false,
      error: 'Hos RFCOMM Windows natif hanya disokong dalam versi Windows .exe.',
    };
  }
  if (activeBtHost?.running) {
    return {
      ok: true,
      running: true,
      serviceName: activeBtHost.serviceName,
      clients: Array.from(btConnectedClients.values()),
    };
  }

  const psHostScript = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation`1" })[0]',
    '$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq "IAsyncAction" })[0]',
    'function Await($op, $type) { $m = $asTaskGeneric.MakeGenericMethod($type); $t = $m.Invoke($null, @($op)); $t.Wait(); return $t.Result }',
    'function AwaitAction($op) { $t = $asTaskAction.Invoke($null, @($op)); $t.Wait() }',
    '$null = [Windows.Devices.Bluetooth.Rfcomm.RfcommServiceProvider, Windows.Devices.Bluetooth, ContentType=WindowsRuntime]',
    '$null = [Windows.Networking.Sockets.StreamSocketListener, Windows.Networking.Sockets, ContentType=WindowsRuntime]',
    '$null = [Windows.Storage.Streams.DataWriter, Windows.Storage.Streams, ContentType=WindowsRuntime]',
    '$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime]',
    '$sppId = [Windows.Devices.Bluetooth.Rfcomm.RfcommServiceId]::SerialPort',
    '$provider = Await ([Windows.Devices.Bluetooth.Rfcomm.RfcommServiceProvider]::CreateAsync($sppId)) ([Windows.Devices.Bluetooth.Rfcomm.RfcommServiceProvider])',
    '$listener = New-Object Windows.Networking.Sockets.StreamSocketListener',
    '$clients = [System.Collections.Concurrent.ConcurrentDictionary[string, object]]::new()',
    '$emitLock = New-Object object',
    'function Emit($ht) { $json = ($ht | ConvertTo-Json -Compress -Depth 4); [System.Threading.Monitor]::Enter($emitLock); try { [Console]::Out.WriteLine("@EVT|$json"); [Console]::Out.Flush() } finally { [System.Threading.Monitor]::Exit($emitLock) } }',
    '$script:seq = 0',
    '$onConn = Register-ObjectEvent -InputObject $listener -EventName ConnectionReceived -Action {',
    '  $sock = $EventArgs.Socket',
    '  $idNum = [System.Threading.Interlocked]::Increment([ref]$script:seq)',
    '  $cid = "winrt_$idNum"',
    '  $remoteName = try { $sock.Information.RemoteAddress.DisplayName } catch { "Android Phone #$idNum" }',
    '  $writer = New-Object Windows.Storage.Streams.DataWriter($sock.OutputStream)',
    '  $writer.UnicodeEncoding = [Windows.Storage.Streams.UnicodeEncoding]::Utf8',
    '  $entry = [PSCustomObject]@{ Id = $cid; Socket = $sock; Writer = $writer; Name = $remoteName; Active = $true }',
    '  $clients[$cid] = $entry',
    '  Emit @{ type = "clientConnected"; clientId = $cid; name = $remoteName; transport = "RFCOMM" }',
    '  [System.Threading.Tasks.Task]::Run([Action]{',
    '    try {',
    '      $stream = $sock.InputStream.AsStreamForRead()',
    '      $sr = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)',
    '      while ($entry.Active) {',
    '        $ln = $sr.ReadLine()',
    '        if ($null -eq $ln) { break }',
    '        if ($ln.Length -gt 0) { Emit @{ type = "packet"; clientId = $cid; line = ($ln + "`n"); transport = "RFCOMM" } }',
    '      }',
    '    } catch {} finally {',
    '      $entry.Active = $false',
    '      $rem = $null; [void]$clients.TryRemove($cid, [ref]$rem)',
    '      try { $sock.Dispose() } catch {}',
    '      Emit @{ type = "clientDisconnected"; clientId = $cid; name = $remoteName }',
    '    }',
    '  }) | Out-Null',
    '}',
    'AwaitAction ($listener.BindServiceNameAsync($provider.ServiceId.AsString(), [Windows.Networking.Sockets.SocketProtectionLevel]::BluetoothEncryptionAllowNullAuthentication))',
    '$provider.StartAdvertising($listener, $true)',
    'Emit @{ type = "hostReady"; running = $true; serviceName = $provider.ServiceId.AsString() }',
    'while ($true) {',
    '  $cmd = [Console]::In.ReadLine()',
    '  if ($null -eq $cmd -or $cmd -eq "STOP") { break }',
    '  if ($cmd.StartsWith("BCAST|")) {',
    '    $b64 = $cmd.Substring(6)',
    '    $txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64))',
    '    foreach ($kv in $clients.ToArray()) {',
    '      try { $w = $kv.Value.Writer; [void]$w.WriteString($txt); $null = Await ($w.StoreAsync()) ([UInt32]) } catch {}',
    '    }',
    '  } elseif ($cmd.StartsWith("SEND|")) {',
    '    $parts = $cmd.Split("|", 3)',
    '    if ($parts.Length -eq 3 -and $clients.ContainsKey($parts[1])) {',
    '      $txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($parts[2]))',
    '      try { $w = $clients[$parts[1]].Writer; [void]$w.WriteString($txt); $null = Await ($w.StoreAsync()) ([UInt32]) } catch {}',
    '    }',
    '  } elseif ($cmd.StartsWith("DISC|")) {',
    '    $cid = $cmd.Substring(5)',
    '    if ($clients.ContainsKey($cid)) { try { $clients[$cid].Active = $false; $clients[$cid].Socket.Dispose() } catch {} }',
    '  }',
    '}',
    'try { $provider.StopAdvertising() } catch {}',
    'try { $listener.Dispose() } catch {}',
    'Unregister-Event -SourceIdentifier $onConn.Name -ErrorAction SilentlyContinue',
  ].join('\n');

  const proc = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psHostScript],
    { windowsHide: true }
  );

  activeBtHost = {
    proc,
    running: true,
    serviceName,
    lastError: '',
  };

  let outBuf = '';
  proc.stdout?.on('data', (chunk) => {
    outBuf += chunk.toString('utf8');
    const lines = outBuf.split(/\r?\n/);
    outBuf = lines.pop() ?? '';
    for (const ln of lines) {
      if (!ln.startsWith('@EVT|')) continue;
      try {
        const evt = JSON.parse(ln.slice(5));
        if (evt.type === 'clientConnected') {
          btConnectedClients.set(evt.clientId, {
            clientId: evt.clientId,
            name: evt.name || evt.clientId,
            transport: evt.transport || 'RFCOMM',
            connectedAt: Date.now(),
          });
        } else if (evt.type === 'clientDisconnected') {
          btConnectedClients.delete(evt.clientId);
        }
        broadcastBtRemoteEvent(evt);
      } catch {
        // ignore malformed host event
      }
    }
  });

  proc.stderr?.on('data', (chunk) => {
    const errTxt = chunk.toString('utf8').trim();
    if (errTxt && activeBtHost) {
      activeBtHost.lastError = errTxt.slice(0, 400);
      broadcastBtRemoteEvent({ type: 'hostError', error: activeBtHost.lastError });
    }
  });

  proc.on('close', () => {
    if (activeBtHost?.proc === proc) {
      activeBtHost.running = false;
      activeBtHost = null;
      for (const [cid] of btConnectedClients.entries()) {
        if (!wifiWsClients.has(cid)) {
          btConnectedClients.delete(cid);
        }
      }
      emitCombinedHostStatus();
    }
  });

  emitCombinedHostStatus();
  return {
    ok: true,
    running: true,
    serviceName,
    clients: Array.from(btConnectedClients.values()),
  };
}

function connectBluetoothComClient(comPort, baudRate = 115200) {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Port COM Bluetooth hanya tersedia pada Windows.' };
  }
  const cleanPort = String(comPort || '').trim().toUpperCase();
  if (!/^COM\d+$/.test(cleanPort)) {
    return { ok: false, error: 'Nama port COM tidak sah.' };
  }
  const clientId = `com_${cleanPort}`;
  if (btComMonitors.has(clientId)) {
    return { ok: true, clientId };
  }

  const psCom = [
    '$ErrorActionPreference="Stop"',
    `$sp = New-Object System.IO.Ports.SerialPort("${cleanPort}", ${Number(baudRate) || 115200}, [System.IO.Ports.Parity]::None, 8, [System.IO.Ports.StopBits]::One)`,
    '$sp.Encoding = [System.Text.Encoding]::UTF8',
    '$sp.ReadTimeout = 200',
    '$sp.Open()',
    '[Console]::Out.WriteLine("@OPEN")',
    '[Console]::Out.Flush()',
    'try {',
    '  while ($sp.IsOpen) {',
    '    try { $ln = $sp.ReadLine(); if ($ln) { [Console]::Out.WriteLine("@LINE|" + $ln); [Console]::Out.Flush() } } catch [System.TimeoutException] {}',
    '    if ([Console]::In.Peek() -ge 0) {',
    '      $cmd = [Console]::In.ReadLine()',
    '      if ($null -eq $cmd -or $cmd -eq "CLOSE") { break }',
    '      if ($cmd.StartsWith("TX|")) {',
    '        $txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($cmd.Substring(3)))',
    '        $sp.Write($txt)',
    '      }',
    '    }',
    '  }',
    '} finally { try { $sp.Close(); $sp.Dispose() } catch {} }',
  ].join('\n');

  const proc = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCom],
    { windowsHide: true }
  );

  btComMonitors.set(clientId, { proc, port: cleanPort });
  btConnectedClients.set(clientId, {
    clientId,
    name: `Bluetooth ${cleanPort}`,
    transport: 'COM_SPP',
    connectedAt: Date.now(),
  });

  let buf = '';
  proc.stdout?.on('data', (d) => {
    buf += d.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? '';
    for (const ln of lines) {
      if (ln === '@OPEN') {
        broadcastBtRemoteEvent({
          type: 'clientConnected',
          clientId,
          name: `Bluetooth ${cleanPort}`,
          transport: 'COM_SPP',
        });
      } else if (ln.startsWith('@LINE|')) {
        broadcastBtRemoteEvent({
          type: 'packet',
          clientId,
          line: `${ln.slice(6)}\n`,
          transport: 'COM_SPP',
        });
      }
    }
  });

  proc.on('close', () => {
    btComMonitors.delete(clientId);
    btConnectedClients.delete(clientId);
    broadcastBtRemoteEvent({ type: 'clientDisconnected', clientId, name: `Bluetooth ${cleanPort}` });
  });

  return { ok: true, clientId };
}

function registerBluetoothRemoteIpcHandlers() {
  ipcMain.handle('bt:start-host', async (_ev, opts) => {
    return startWindowsWinRtRfcommHost(String(opts?.serviceName || 'MicroControlSim Lab'));
  });

  ipcMain.handle('bt:stop-host', async () => {
    stopBtHostProcess();
    return {
      ok: true,
      running: false,
      wifiWsRunning: Boolean(activeWifiWsServer),
      clients: Array.from(btConnectedClients.values()),
    };
  });

  ipcMain.handle('bt:start-wifi-ws', async (_ev, opts) => {
    return startWifiWsServer(Number(opts?.port) || 8765);
  });

  ipcMain.handle('bt:stop-wifi-ws', async () => {
    return stopWifiWsServer();
  });

  ipcMain.handle('bt:get-status', async () => {
    return {
      isElectron: true,
      platform: process.platform,
      running: Boolean(activeBtHost?.running),
      wifiWsRunning: Boolean(activeWifiWsServer),
      wifiWsPort: activeWifiWsPort,
      lanUrls: activeWifiWsServer ? buildWifiWsUrls(activeWifiWsPort) : buildWifiWsUrls(activeWifiWsPort),
      serviceName: activeBtHost?.serviceName || 'MicroControlSim Lab',
      lastError: activeBtHost?.lastError || '',
      clients: Array.from(btConnectedClients.values()),
    };
  });

  ipcMain.handle('bt:list-ports', async () => {
    const allPorts = await listNativeSerialPorts();
    return allPorts.filter((p) => /bluetooth|bthmodem|rfcomm/i.test(`${p.label} ${p.portPath}`));
  });

  ipcMain.handle('bt:connect-com', async (_ev, payload) => {
    return connectBluetoothComClient(payload?.port, payload?.baudRate);
  });

  ipcMain.handle('bt:disconnect-client', async (_ev, clientId) => {
    const cid = String(clientId || '');
    if (wifiWsClients.has(cid)) {
      const wsEntry = wifiWsClients.get(cid);
      try {
        wsEntry.socket.end();
      } catch {
        // ignore
      }
      wifiWsClients.delete(cid);
      btConnectedClients.delete(cid);
      emitCombinedHostStatus();
      return { ok: true };
    }
    if (btComMonitors.has(cid)) {
      const entry = btComMonitors.get(cid);
      try {
        entry.proc?.stdin?.write('CLOSE\n');
        entry.proc?.kill();
      } catch {
        // ignore
      }
      btComMonitors.delete(cid);
      btConnectedClients.delete(cid);
      broadcastBtRemoteEvent({ type: 'clientDisconnected', clientId: cid });
      return { ok: true };
    }
    writeBtHostCommand(`DISC|${cid}`);
    btConnectedClients.delete(cid);
    return { ok: true };
  });

  ipcMain.handle('bt:send-packet', async (_ev, payload) => {
    const data = String(payload?.data || '');
    const clientId = payload?.clientId ? String(payload.clientId) : '';
    if (!data) return { ok: false };
    const wsFrame = encodeWsTextFrame(data);
    if (clientId && wifiWsClients.has(clientId)) {
      try {
        wifiWsClients.get(clientId).socket.write(wsFrame);
      } catch {
        // ignore
      }
      return { ok: true };
    }
    const b64 = Buffer.from(data, 'utf8').toString('base64');
    if (clientId && btComMonitors.has(clientId)) {
      const entry = btComMonitors.get(clientId);
      try {
        entry.proc?.stdin?.write(`TX|${b64}\n`);
      } catch {
        // ignore
      }
      return { ok: true };
    }
    if (clientId) {
      writeBtHostCommand(`SEND|${clientId}|${b64}`);
    } else {
      for (const [, entry] of wifiWsClients.entries()) {
        try {
          entry.socket.write(wsFrame);
        } catch {
          // ignore
        }
      }
      writeBtHostCommand(`BCAST|${b64}`);
      for (const [, entry] of btComMonitors.entries()) {
        try {
          entry.proc?.stdin?.write(`TX|${b64}\n`);
        } catch {
          // ignore
        }
      }
    }
    return { ok: true };
  });

  ipcMain.handle('bt:inject-mouse', async (_ev, payload) => {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'Win32 cursor control requires Windows EXE' };
    }
    const helper = ensureWinMouseHelper();
    if (!helper?.stdin || helper.stdin.destroyed) {
      return { ok: false, error: 'Mouse helper unavailable' };
    }
    try {
      const dx = Math.trunc(Number(payload?.dx) || 0);
      const dy = Math.trunc(Number(payload?.dy) || 0);
      if (dx !== 0 || dy !== 0) {
        helper.stdin.write(`M|${dx}|${dy}\n`);
      }
      if (payload?.click === 'LEFT' || payload?.click === 'RIGHT') {
        helper.stdin.write(`C|${payload.click}\n`);
      }
      const scroll = Math.trunc(Number(payload?.scroll) || 0);
      if (scroll !== 0) {
        helper.stdin.write(`W|${scroll}\n`);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });
}

// ============================================================================
// OFFLINE OLLAMA CODING ASSISTANT (.EXE ONLY — PRE-BUNDLED MODEL READY)
// ============================================================================
// Dedicated port 11435 avoids colliding with any separate system Ollama on 11434 whose models folder lacks bundled models.
const OLLAMA_HOST = process.env.ASIM_OLLAMA_HOST || 'http://127.0.0.1:11435';
const PREBUNDLED_OLLAMA_MODELS = ['qwen2.5-coder:1.5b', 'qwen2.5-coder:0.5b'];
const PRIORITY_OLLAMA_7B_MODEL = 'qwen2.5-coder:7b';
const AUTO_INSTALL_OLLAMA_MODELS = [PRIORITY_OLLAMA_7B_MODEL, 'qwen3:4b', 'qwen3:8b'];
const DEFAULT_OLLAMA_MODEL = PREBUNDLED_OLLAMA_MODELS[0];
const OLLAMA_SEED_MARKER = '.seeded-ollama-v4';
let cachedOllamaBin = null;
let spawnedOllamaProc = null;
let activeOllamaSeedPromise = null;
let activeAutoInstallPromise = null;
let activeAutoInstallingModel = null;
let activeAutoInstallPct = null;
let lastAutoInstallAttemptAt = 0;
let seededBundledModels = false;
const activeOllamaChats = new Map();

const DEFAULT_OLLAMA_RAM_GPU = {
  numCtx: 4096,
  numGpu: -1,
  numThread: 0,
  lowVram: false,
  numBatch: 256,
  maxLoadedModels: 1,
};

function normalizeOllamaRamGpu(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const clampInt = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  return {
    numCtx: clampInt(src.numCtx, 512, 32768, DEFAULT_OLLAMA_RAM_GPU.numCtx),
    numGpu: clampInt(src.numGpu, -1, 128, DEFAULT_OLLAMA_RAM_GPU.numGpu),
    numThread: clampInt(src.numThread, 0, 64, DEFAULT_OLLAMA_RAM_GPU.numThread),
    lowVram: Boolean(src.lowVram),
    numBatch: clampInt(src.numBatch, 32, 1024, DEFAULT_OLLAMA_RAM_GPU.numBatch),
    maxLoadedModels: clampInt(src.maxLoadedModels, 1, 4, DEFAULT_OLLAMA_RAM_GPU.maxLoadedModels),
  };
}

function getOllamaSettingsPath() {
  return path.join(getManagedRootDir(), 'ollama-settings.json');
}

function readPersistedOllamaSettings() {
  try {
    const p = getOllamaSettingsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      return {
        enabled: typeof parsed?.enabled === 'boolean' ? parsed.enabled : true,
        ramGpu: normalizeOllamaRamGpu(parsed?.ramGpu),
      };
    }
  } catch {
    // ignore corrupt settings
  }
  return {
    enabled: true,
    ramGpu: { ...DEFAULT_OLLAMA_RAM_GPU },
  };
}

function writePersistedOllamaSettings(next) {
  try {
    const root = getManagedRootDir();
    fs.mkdirSync(root, { recursive: true });
    const current = readPersistedOllamaSettings();
    const merged = {
      enabled: typeof next?.enabled === 'boolean' ? next.enabled : current.enabled,
      ramGpu: next?.ramGpu ? normalizeOllamaRamGpu(next.ramGpu) : current.ramGpu,
    };
    fs.writeFileSync(getOllamaSettingsPath(), JSON.stringify(merged, null, 2), 'utf8');
    return merged;
  } catch {
    return null;
  }
}

function writePersistedOllamaEnabled(enabled) {
  writePersistedOllamaSettings({ enabled: Boolean(enabled) });
}

const initialOllamaSettings = readPersistedOllamaSettings();
let ollamaEnabledByUser = initialOllamaSettings.enabled;
let ollamaRamGpuSettings = initialOllamaSettings.ramGpu;

function getManagedOllamaModelsDir() {
  return path.join(getManagedRootDir(), 'ollama-models');
}

function getBundledOllamaModelsDirCandidates() {
  const exeDir = app.isPackaged ? path.dirname(process.execPath) : '';
  return [
    path.join(process.resourcesPath || '', 'bin', 'ollama-models'),
    exeDir ? path.join(exeDir, 'ollama-models') : '',
    exeDir ? path.join(exeDir, 'resources', 'bin', 'ollama-models') : '',
    path.join(__dirname, '..', 'build', 'bin', 'ollama-models'),
  ].filter(Boolean);
}

function tryHardlinkOllamaTree(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const ent of entries) {
    const srcPath = path.join(srcDir, ent.name);
    const dstPath = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      tryHardlinkOllamaTree(srcPath, dstPath);
    } else if (ent.isFile()) {
      if (fs.existsSync(dstPath)) continue;
      fs.linkSync(srcPath, dstPath);
    }
  }
}

function findBundledSourceOllamaModelsDir() {
  for (const dir of getBundledOllamaModelsDirCandidates()) {
    try {
      if (!fs.existsSync(dir)) continue;
      if (scanOllamaModelsOnDisk(dir).length > 0 || fs.existsSync(path.join(dir, 'manifests'))) {
        return dir;
      }
    } catch {
      // ignore unreadable dir
    }
  }
  return null;
}

async function seedBundledOllamaModelsToManagedAsync() {
  const managedDir = getManagedOllamaModelsDir();
  const bundledSource = findBundledSourceOllamaModelsDir();
  if (!bundledSource) return null;

  const sourceModels = scanOllamaModelsOnDisk(bundledSource);
  const existingManagedModels = scanOllamaModelsOnDisk(managedDir);
  const allBundledPresent =
    sourceModels.length > 0
      ? sourceModels.every((m) => existingManagedModels.includes(m))
      : existingManagedModels.length > 0;

  const markerPath = path.join(managedDir, OLLAMA_SEED_MARKER);
  if ((seededBundledModels || fs.existsSync(markerPath)) && allBundledPresent) {
    seededBundledModels = true;
    return managedDir;
  }

  if (activeOllamaSeedPromise) {
    return activeOllamaSeedPromise;
  }

  activeOllamaSeedPromise = (async () => {
    try {
      fs.mkdirSync(managedDir, { recursive: true });
      // Fast O(1) NTFS hardlink first when on the same volume with link permissions
      try {
        tryHardlinkOllamaTree(bundledSource, managedDir);
      } catch {
        // Cross-drive or Program Files ACL fallback: async non-blocking copy
        if (process.platform === 'win32') {
          await new Promise((resolve) => {
            execFile(
              'robocopy.exe',
              [bundledSource, managedDir, '/E', '/MT:8', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'],
              { timeout: 240000 },
              () => resolve(true)
            );
          });
        }
        const afterRobo = scanOllamaModelsOnDisk(managedDir);
        const missingAfterRobo =
          sourceModels.length > 0
            ? sourceModels.some((m) => !afterRobo.includes(m))
            : afterRobo.length === 0;
        if (missingAfterRobo) {
          await fs.promises.cp(bundledSource, managedDir, { recursive: true, force: true });
        }
      }

      const finalManagedModels = scanOllamaModelsOnDisk(managedDir);
      const seededAll =
        sourceModels.length > 0
          ? sourceModels.every((m) => finalManagedModels.includes(m))
          : finalManagedModels.length > 0;
      if (seededAll) {
        try {
          fs.writeFileSync(markerPath, JSON.stringify({ models: finalManagedModels }), 'utf8');
        } catch {
          // ignore marker write failure
        }
        seededBundledModels = true;
        return managedDir;
      }
      if (finalManagedModels.length > 0) {
        return managedDir;
      }
    } catch {
      // fall through to direct bundled directory
    }
    return bundledSource;
  })().finally(() => {
    activeOllamaSeedPromise = null;
  });

  return activeOllamaSeedPromise;
}

function getSystemOllamaModelsDirCandidates() {
  const candidates = [
    process.env.OLLAMA_MODELS || '',
    path.join(os.homedir(), '.ollama', 'models'),
    path.join(process.env.USERPROFILE || '', '.ollama', 'models'),
    path.join(process.env.LOCALAPPDATA || '', 'Ollama', 'models'),
  ].filter(Boolean);
  return Array.from(new Set(candidates));
}

function linkOrCopyFileSync(srcPath, dstPath) {
  if (fs.existsSync(dstPath)) return;
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  try {
    fs.linkSync(srcPath, dstPath);
  } catch {
    fs.copyFileSync(srcPath, dstPath);
  }
}

function tryImportModelFromSystemOllamaSync(modelName, managedDir) {
  const [fam, tag = 'latest'] = String(modelName || '').split(':');
  if (!fam || !managedDir) return false;
  const dstManifest = path.join(managedDir, 'manifests', 'registry.ollama.ai', 'library', fam, tag);
  if (fs.existsSync(dstManifest)) return true;

  for (const sysDir of getSystemOllamaModelsDirCandidates()) {
    if (!sysDir || path.resolve(sysDir) === path.resolve(managedDir)) continue;
    const srcManifest = path.join(sysDir, 'manifests', 'registry.ollama.ai', 'library', fam, tag);
    if (!fs.existsSync(srcManifest)) continue;

    try {
      const parsed = JSON.parse(fs.readFileSync(srcManifest, 'utf8'));
      const digests = [];
      if (parsed?.config?.digest) digests.push(String(parsed.config.digest));
      if (Array.isArray(parsed?.layers)) {
        for (const layer of parsed.layers) {
          if (layer?.digest) digests.push(String(layer.digest));
        }
      }
      if (digests.length === 0) continue;

      const blobPairs = [];
      let allBlobsPresent = true;
      for (const d of digests) {
        const fileKey = d.replace(':', '-');
        const srcBlob = path.join(sysDir, 'blobs', fileKey);
        const dstBlob = path.join(managedDir, 'blobs', fileKey);
        if (!fs.existsSync(srcBlob)) {
          allBlobsPresent = false;
          break;
        }
        blobPairs.push([srcBlob, dstBlob]);
      }
      if (!allBlobsPresent) continue;

      for (const [srcBlob, dstBlob] of blobPairs) {
        linkOrCopyFileSync(srcBlob, dstBlob);
      }
      linkOrCopyFileSync(srcManifest, dstManifest);
      return true;
    } catch {
      // ignore invalid manifest or unreadable system Ollama dir
    }
  }
  return false;
}

function scanOllamaModelsOnDisk(modelsDir) {
  const found = [];
  if (!modelsDir) return found;
  const libDir = path.join(modelsDir, 'manifests', 'registry.ollama.ai', 'library');
  if (!fs.existsSync(libDir)) return found;
  try {
    const families = fs.readdirSync(libDir, { withFileTypes: true });
    for (const fam of families) {
      if (!fam.isDirectory()) continue;
      const tagDir = path.join(libDir, fam.name);
      const tags = fs.readdirSync(tagDir, { withFileTypes: true });
      for (const t of tags) {
        if (t.isFile()) {
          found.push(`${fam.name}:${t.name}`);
        }
      }
    }
  } catch {
    // ignore scan failure
  }
  found.sort((a, b) => {
    const ia = PREBUNDLED_OLLAMA_MODELS.indexOf(a);
    const ib = PREBUNDLED_OLLAMA_MODELS.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
  return found;
}

function readOllamaManifestSize(modelsDir, modelName) {
  try {
    const [fam, tag = 'latest'] = String(modelName || '').split(':');
    if (modelsDir && fam) {
      const manifestPath = path.join(modelsDir, 'manifests', 'registry.ollama.ai', 'library', fam, tag);
      if (fs.existsSync(manifestPath)) {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        let total = Number(parsed?.config?.size || 0);
        if (Array.isArray(parsed?.layers)) {
          for (const layer of parsed.layers) {
            total += Number(layer?.size || 0);
          }
        }
        if (total > 0) return total;
      }
    }
  } catch {
    // ignore manifest parse error
  }
  if (modelName === 'qwen3:4b') return 2500 * 1024 * 1024;
  if (modelName === 'qwen2.5-coder:7b') return 4700 * 1024 * 1024;
  if (modelName === 'qwen3:8b') return 5200 * 1024 * 1024;
  if (modelName === 'qwen2.5-coder:1.5b') return 986 * 1024 * 1024;
  if (modelName === 'qwen2.5-coder:0.5b') return 398 * 1024 * 1024;
  if (modelName === 'gemma3:270m') return 291 * 1024 * 1024;
  return 0;
}

async function resolveBundledOllamaModelsDirAsync() {
  const managed = getManagedOllamaModelsDir();
  const seeded = await seedBundledOllamaModelsToManagedAsync();
  const targetDir = seeded && fs.existsSync(seeded) ? seeded : managed;
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  // If user already has qwen2.5-coder:7b (or other auto-install models) in ~/.ollama/models, reuse them offline immediately
  if (path.resolve(targetDir) === path.resolve(managed)) {
    for (const m of AUTO_INSTALL_OLLAMA_MODELS) {
      tryImportModelFromSystemOllamaSync(m, targetDir);
    }
  }
  return targetDir;
}

function buildOllamaEnv(bundledModelsDir) {
  const cfg = normalizeOllamaRamGpu(ollamaRamGpuSettings);
  const env = {
    ...process.env,
    OLLAMA_HOST,
    OLLAMA_MAX_LOADED_MODELS: String(cfg.maxLoadedModels),
    OLLAMA_NUM_PARALLEL: '1',
  };
  if (cfg.lowVram) {
    env.OLLAMA_LOW_VRAM = '1';
  }
  if (bundledModelsDir) {
    env.OLLAMA_MODELS = bundledModelsDir;
  }
  return env;
}

async function resolveOllamaBinary() {
  if (cachedOllamaBin && fs.existsSync(cachedOllamaBin)) {
    return cachedOllamaBin;
  }
  const exeDir = app.isPackaged ? path.dirname(process.execPath) : '';
  const exeName = process.platform === 'win32' ? 'ollama.exe' : 'ollama';
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.resourcesPath || '', 'bin', exeName),
          path.join(__dirname, '..', 'build', 'bin', exeName),
          exeDir ? path.join(exeDir, exeName) : '',
          path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe'),
          'C:\\Program Files\\Ollama\\ollama.exe',
          path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Ollama', 'ollama.exe'),
          path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ollama.exe'),
          'ollama.exe',
          'ollama',
        ]
      : [
          path.join(process.resourcesPath || '', 'bin', exeName),
          '/usr/local/bin/ollama',
          '/opt/homebrew/bin/ollama',
          '/usr/bin/ollama',
          'ollama',
        ];

  for (const bin of candidates) {
    if (!bin) continue;
    if ((bin.includes(path.sep) || bin.includes('/')) && !fs.existsSync(bin)) {
      continue;
    }
    const res = await runExecFile(bin, ['--version'], { timeout: 3000 });
    if (res.ok || /ollama/i.test(`${res.stdout}${res.stderr}`)) {
      cachedOllamaBin = bin;
      return bin;
    }
  }

  if (process.platform === 'win32') {
    const whereRes = await runExec('where ollama', { timeout: 2500 });
    if (whereRes.ok && whereRes.stdout.trim()) {
      const first = whereRes.stdout.trim().split(/\r?\n/)[0].trim();
      if (first && fs.existsSync(first)) {
        cachedOllamaBin = first;
        return first;
      }
    }
  }
  return null;
}

async function fetchOllamaJson(pathname, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || 2000);
  try {
    const resp = await fetch(`${OLLAMA_HOST}${pathname}`, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      return { ok: false, status: resp.status, data: null };
    }
    const data = await resp.json().catch(() => null);
    return { ok: true, status: resp.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || String(err), data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function getOllamaStatus() {
  const bundledModelsDir = await resolveBundledOllamaModelsDirAsync();
  const [binPath, tagsRes, verRes] = await Promise.all([
    resolveOllamaBinary(),
    fetchOllamaJson('/api/tags', { timeoutMs: 1400 }),
    fetchOllamaJson('/api/version', { timeoutMs: 1200 }),
  ]);

  const diskModels = scanOllamaModelsOnDisk(bundledModelsDir);
  const running = tagsRes.ok;
  const rawModels = Array.isArray(tagsRes.data?.models) ? tagsRes.data.models : [];
  let models = rawModels
    .map((m) => ({
      name: String(m?.name || m?.model || '').trim(),
      size: Number(m?.size || 0),
      modifiedAt: String(m?.modified_at || m?.modifiedAt || ''),
    }))
    .filter((m) => m.name);

  if (models.length === 0 && diskModels.length > 0) {
    models = diskModels.map((name) => ({
      name,
      size: readOllamaManifestSize(bundledModelsDir, name),
      modifiedAt: '',
    }));
  } else if (diskModels.length > 0) {
    const existingSet = new Set(models.map((m) => m.name));
    for (const dm of diskModels) {
      if (!existingSet.has(dm)) {
        models.push({
          name: dm,
          size: readOllamaManifestSize(bundledModelsDir, dm),
          modifiedAt: '',
        });
      }
    }
  }

  let version = verRes.data?.version ? String(verRes.data.version) : null;
  if (!version && binPath) {
    const vRes = await runExecFile(binPath, ['--version'], { timeout: 2500 });
    const m = `${vRes.stdout} ${vRes.stderr}`.match(/(\d+\.\d+\.\d+)/);
    if (m) version = m[1];
  }

  const bundledModelReady =
    PREBUNDLED_OLLAMA_MODELS.some(
      (bm) => diskModels.includes(bm) || models.some((m) => m.name === bm)
    ) || diskModels.length > 0;

  const has7bModel = models.some(
    (m) => m.name === PRIORITY_OLLAMA_7B_MODEL || /(?:^|:)(?:7b|8b)\b/i.test(m.name)
  );

  return {
    isElectron: true,
    enabled: ollamaEnabledByUser,
    installed: Boolean(binPath || running),
    running,
    binPath: binPath || null,
    bundledModelsDir: bundledModelsDir || null,
    bundledModelReady,
    bundledModels: diskModels,
    version,
    host: OLLAMA_HOST,
    defaultModel: has7bModel
      ? PRIORITY_OLLAMA_7B_MODEL
      : diskModels[0] || models[0]?.name || DEFAULT_OLLAMA_MODEL,
    priorityModel: PRIORITY_OLLAMA_7B_MODEL,
    has7bModel,
    autoInstallingModel: activeAutoInstallingModel,
    autoInstallPct: activeAutoInstallPct,
    models,
  };
}

let activeOllamaStartPromise = null;

async function stopOllamaServer() {
  ollamaEnabledByUser = false;
  writePersistedOllamaEnabled(false);

  for (const [reqId, ctrl] of activeOllamaChats.entries()) {
    try {
      ctrl.abort();
    } catch {
      // ignore abort error
    }
    activeOllamaChats.delete(reqId);
  }

  const proc = spawnedOllamaProc;
  spawnedOllamaProc = null;
  if (proc) {
    const pid = proc.pid;
    if (process.platform === 'win32' && pid) {
      await runExecFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { timeout: 4000 });
    } else {
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore kill error
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  return { ok: true, status: await getOllamaStatus() };
}

async function startOllamaServer() {
  ollamaEnabledByUser = true;
  writePersistedOllamaEnabled(true);

  if (activeOllamaStartPromise) return activeOllamaStartPromise;
  activeOllamaStartPromise = (async () => {
    const bundledModelsDir = await resolveBundledOllamaModelsDirAsync();
    const current = await getOllamaStatus();
    if (current.running) {
      scheduleAutoInstallOllamaModels();
      return { ok: true, status: current };
    }
    const bin = current.binPath || (await resolveOllamaBinary());
    if (!bin) {
      return {
        ok: false,
        status: current,
        error: 'Enjin Ollama belum ditemui pada pemasangan ini.',
      };
    }

    const env = buildOllamaEnv(bundledModelsDir);

    try {
      const child = spawn(bin, ['serve'], {
        windowsHide: true,
        detached: false,
        stdio: 'ignore',
        env,
      });
      spawnedOllamaProc = child;
      child.once('exit', () => {
        if (spawnedOllamaProc === child) {
          spawnedOllamaProc = null;
        }
      });
    } catch (err) {
      return {
        ok: false,
        status: await getOllamaStatus(),
        error: err?.message || String(err),
      };
    }

    for (let i = 0; i < 32; i++) {
      await new Promise((r) => setTimeout(r, 300));
      const st = await getOllamaStatus();
      if (st.running) {
        scheduleAutoInstallOllamaModels();
        return { ok: true, status: st };
      }
    }

    return {
      ok: false,
      status: await getOllamaStatus(),
      error: `Pelayan Ollama gagal bertindak balas pada ${OLLAMA_HOST}.`,
    };
  })().finally(() => {
    activeOllamaStartPromise = null;
  });
  return activeOllamaStartPromise;
}

async function installOllamaWindows(onProgress) {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      status: await getOllamaStatus(),
      error: 'Pemasangan Ollama automatik disokong pada Windows (.exe).',
    };
  }

  onProgress?.('Memeriksa pemasangan Ollama sedia ada...', 10);
  const existing = await resolveOllamaBinary();
  if (existing) {
    const started = await startOllamaServer();
    return started;
  }

  onProgress?.('Memasang Ollama melalui WinGet (senyap)...', 25);
  const wingetRes = await runSpawnStream(
    'winget.exe',
    [
      'install',
      '--id',
      'Ollama.Ollama',
      '-e',
      '--accept-package-agreements',
      '--accept-source-agreements',
      '--silent',
    ],
    { timeout: 300000 },
    (ln) => onProgress?.(`WinGet: ${ln}`, 45)
  );

  cachedOllamaBin = null;
  let bin = await resolveOllamaBinary();
  if (!bin && wingetRes.ok) {
    await new Promise((r) => setTimeout(r, 1500));
    bin = await resolveOllamaBinary();
  }

  if (!bin) {
    // Fallback to official Ollama Windows installer via Electron net.fetch
    const netMod = require('electron').net;
    if (typeof netMod?.fetch === 'function') {
      const tmpExe = path.join(os.tmpdir(), `OllamaSetup-${Date.now()}.exe`);
      try {
        onProgress?.('Memuat turun OllamaSetup.exe rasmi...', 55);
        const resp = await netMod.fetch('https://ollama.com/download/OllamaSetup.exe');
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer());
          fs.writeFileSync(tmpExe, buf);
          onProgress?.('Menjalankan pemasang OllamaSetup.exe...', 80);
          await runExecFile(tmpExe, ['/VERYSILENT', '/NORESTART'], { timeout: 300000 });
          cachedOllamaBin = null;
          bin = await resolveOllamaBinary();
        }
      } catch {
        // handled below
      } finally {
        try {
          if (fs.existsSync(tmpExe)) fs.unlinkSync(tmpExe);
        } catch {
          // ignore cleanup
        }
      }
    }
  }

  if (!bin) {
    return {
      ok: false,
      status: await getOllamaStatus(),
      error:
        'Gagal memasang Ollama secara automatik. Sila pasang Ollama dari https://ollama.com/download kemudian buka semula aplikasi ini.',
    };
  }

  onProgress?.('Memulakan pelayan Ollama tempatan...', 95);
  return startOllamaServer();
}

async function pullOllamaModel(modelName, onPullProgress) {
  const cleanModel = String(modelName || DEFAULT_OLLAMA_MODEL).trim();
  const started = await startOllamaServer();
  if (!started.ok) {
    return {
      ok: false,
      status: started.status,
      error: started.error || 'Pelayan Ollama tidak berjalan.',
    };
  }

  try {
    const resp = await fetch(`${OLLAMA_HOST}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleanModel, stream: true }),
    });
    if (!resp.ok || !resp.body) {
      return {
        ok: false,
        status: await getOllamaStatus(),
        error: `Pelayan Ollama memulangkan status ${resp.status}.`,
      };
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let lineBuf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuf += decoder.decode(value, { stream: true });
      const lines = lineBuf.split(/\r?\n/);
      lineBuf = lines.pop() ?? '';
      for (const ln of lines) {
        if (!ln.trim()) continue;
        try {
          const obj = JSON.parse(ln);
          if (obj.error) {
            onPullProgress?.({
              model: cleanModel,
              status: obj.error,
              pct: null,
              error: obj.error,
            });
            return {
              ok: false,
              status: await getOllamaStatus(),
              error: String(obj.error),
            };
          }
          const completed = Number(obj.completed || 0);
          const total = Number(obj.total || 0);
          const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : null;
          onPullProgress?.({
            model: cleanModel,
            status: String(obj.status || 'pulling'),
            completed,
            total,
            pct,
            error: null,
          });
        } catch {
          // ignore malformed ndjson line
        }
      }
    }

    const st = await getOllamaStatus();
    return { ok: true, status: st };
  } catch (err) {
    return {
      ok: false,
      status: await getOllamaStatus(),
      error: err?.message || String(err),
    };
  }
}

function broadcastOllamaPullProgress(progress) {
  try {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('ollama:pull-progress', progress);
      }
    }
  } catch {
    // ignore destroyed window
  }
}

function scheduleAutoInstallOllamaModels(forceRetry = false) {
  if (activeAutoInstallPromise || !ollamaEnabledByUser) return;
  const now = Date.now();
  if (!forceRetry && lastAutoInstallAttemptAt > 0 && now - lastAutoInstallAttemptAt < 45000) {
    return;
  }
  lastAutoInstallAttemptAt = now;

  activeAutoInstallPromise = (async () => {
    try {
      const managedDir = getManagedOllamaModelsDir();
      for (const model of AUTO_INSTALL_OLLAMA_MODELS) {
        if (!ollamaEnabledByUser) break;
        tryImportModelFromSystemOllamaSync(model, managedDir);
        const st = await getOllamaStatus();
        if (!st.running) break;
        if (st.models.some((m) => m.name === model)) continue;

        activeAutoInstallingModel = model;
        activeAutoInstallPct = 0;
        broadcastOllamaPullProgress({
          model,
          status: `Memasang ${model}...`,
          pct: 0,
          autoInstall: true,
          error: null,
        });

        const res = await pullOllamaModel(model, (progress) => {
          activeAutoInstallingModel = model;
          activeAutoInstallPct = typeof progress?.pct === 'number' ? progress.pct : activeAutoInstallPct;
          broadcastOllamaPullProgress({ ...progress, autoInstall: true });
        });

        if (res?.ok) {
          broadcastOllamaPullProgress({
            model,
            status: 'completed',
            pct: 100,
            autoInstall: true,
            error: null,
          });
        }
      }
    } catch {
      // ignore offline or transient pull failure — bundled qwen2.5-coder:1.5b remains usable
    } finally {
      activeAutoInstallingModel = null;
      activeAutoInstallPct = null;
      activeAutoInstallPromise = null;
    }
  })();
}

function registerOllamaIpcHandlers() {
  ipcMain.handle('ollama:get-status', async () => {
    const st = await getOllamaStatus();
    if (st.running && ollamaEnabledByUser && !st.models.some((m) => m.name === PRIORITY_OLLAMA_7B_MODEL)) {
      scheduleAutoInstallOllamaModels(false);
    }
    return st;
  });

  ipcMain.handle('ollama:get-settings', async () => {
    const latest = readPersistedOllamaSettings();
    ollamaRamGpuSettings = latest.ramGpu;
    return {
      ok: true,
      enabled: ollamaEnabledByUser,
      ramGpu: ollamaRamGpuSettings,
    };
  });

  ipcMain.handle('ollama:save-settings', async (_ev, payload) => {
    const prev = { ...ollamaRamGpuSettings };
    const nextCfg = normalizeOllamaRamGpu(payload?.ramGpu || payload);
    ollamaRamGpuSettings = nextCfg;
    writePersistedOllamaSettings({ ramGpu: nextCfg });

    const envChanged =
      prev.lowVram !== nextCfg.lowVram || prev.maxLoadedModels !== nextCfg.maxLoadedModels;
    let status = await getOllamaStatus();
    if (envChanged && status.running && ollamaEnabledByUser && payload?.restartIfRunning !== false) {
      await stopOllamaServer();
      const restarted = await startOllamaServer();
      status = restarted.status || (await getOllamaStatus());
    }
    return {
      ok: true,
      enabled: ollamaEnabledByUser,
      ramGpu: ollamaRamGpuSettings,
      status,
    };
  });

  ipcMain.handle('ollama:start-server', async () => {
    return startOllamaServer();
  });

  ipcMain.handle('ollama:stop-server', async () => {
    return stopOllamaServer();
  });

  ipcMain.handle('ollama:set-enabled', async (_ev, payload) => {
    const enabled = Boolean(payload?.enabled);
    if (enabled) {
      return startOllamaServer();
    }
    return stopOllamaServer();
  });

  ipcMain.handle('ollama:install', async (ev) => {
    return installOllamaWindows((message, pct) => {
      try {
        if (!ev.sender.isDestroyed()) {
          ev.sender.send('ollama:install-progress', { message, pct });
        }
      } catch {
        // ignore destroyed sender
      }
    });
  });

  ipcMain.handle('ollama:pull-model', async (ev, payload) => {
    const model = String(payload?.model || DEFAULT_OLLAMA_MODEL).trim();
    return pullOllamaModel(model, (progress) => {
      try {
        if (!ev.sender.isDestroyed()) {
          ev.sender.send('ollama:pull-progress', progress);
        }
      } catch {
        // ignore destroyed sender
      }
    });
  });

  ipcMain.handle('ollama:ensure-ready', async (ev, payload) => {
    const targetModel = String(payload?.model || DEFAULT_OLLAMA_MODEL).trim();
    const sendInstall = (message, pct) => {
      try {
        if (!ev.sender.isDestroyed()) {
          ev.sender.send('ollama:install-progress', { message, pct });
        }
      } catch {
        // ignore
      }
    };
    const sendPull = (progress) => {
      try {
        if (!ev.sender.isDestroyed()) {
          ev.sender.send('ollama:pull-progress', progress);
        }
      } catch {
        // ignore
      }
    };

    let status = await getOllamaStatus();
    if (!status.installed) {
      const inst = await installOllamaWindows(sendInstall);
      if (!inst.ok) return inst;
      status = inst.status || (await getOllamaStatus());
    }
    if (!status.running) {
      sendInstall('Memulakan pelayan Ollama tempatan...', 40);
      const started = await startOllamaServer();
      if (!started.ok) return started;
      status = started.status || (await getOllamaStatus());
    }

    const alreadyInstalled = status.models.some((m) => m.name === targetModel);
    if (alreadyInstalled) {
      scheduleAutoInstallOllamaModels(false);
      return { ok: true, status };
    }

    sendInstall(`Memuat turun model offline ${targetModel}...`, 55);
    const pulled = await pullOllamaModel(targetModel, sendPull);
    if (pulled.ok) {
      scheduleAutoInstallOllamaModels(false);
    }
    return pulled;
  });

  ipcMain.handle('ollama:delete-model', async (_ev, payload) => {
    const model = String(payload?.model || '').trim();
    if (!model) {
      return { ok: false, status: await getOllamaStatus(), error: 'Nama model kosong.' };
    }
    const protectedModels = new Set([
      ...PREBUNDLED_OLLAMA_MODELS,
      ...scanOllamaModelsOnDisk(findBundledSourceOllamaModelsDir()),
    ]);
    if (protectedModels.has(model)) {
      return {
        ok: false,
        status: await getOllamaStatus(),
        error: `Model ${model} terpasang kekal dalam .exe dan tidak boleh dipadam.`,
      };
    }
    const res = await fetchOllamaJson('/api/delete', {
      method: 'DELETE',
      body: { name: model },
      timeoutMs: 10000,
    });
    const status = await getOllamaStatus();
    if (!res.ok) {
      return {
        ok: false,
        status,
        error: res.error || `Gagal memadam model ${model}.`,
      };
    }
    return { ok: true, status };
  });

  ipcMain.handle('ollama:chat', async (ev, payload) => {
    if (!ollamaEnabledByUser) {
      return { ok: false, error: 'Ollama sedang dimatikan (OFF). Klik butang ON untuk mengaktifkannya.' };
    }
    const requestId = String(payload?.requestId || `chat_${Date.now()}`);
    const model = String(payload?.model || DEFAULT_OLLAMA_MODEL).trim();
    const messages = Array.isArray(payload?.messages) ? payload.messages : [];

    const started = await startOllamaServer();
    if (!started.ok) {
      return { ok: false, error: started.error || 'Pelayan Ollama tidak aktif.' };
    }

    const ctrl = new AbortController();
    activeOllamaChats.set(requestId, ctrl);
    let fullContent = '';

    try {
      const cfg = normalizeOllamaRamGpu(
        payload?.options && typeof payload.options === 'object'
          ? { ...ollamaRamGpuSettings, ...payload.options }
          : ollamaRamGpuSettings
      );
      const chatOptions = {
        num_ctx: cfg.numCtx,
        num_batch: cfg.numBatch,
        low_vram: cfg.lowVram,
      };
      if (cfg.numGpu >= 0) {
        chatOptions.num_gpu = cfg.numGpu;
      }
      if (cfg.numThread > 0) {
        chatOptions.num_thread = cfg.numThread;
      }

      const resp = await fetch(`${OLLAMA_HOST}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          keep_alive: '15m',
          options: chatOptions,
        }),
      });

      if (!resp.ok || !resp.body) {
        const errText = await resp.text().catch(() => '');
        return {
          ok: false,
          error: errText || `Pelayan Ollama memulangkan ralat HTTP ${resp.status}.`,
        };
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let lineBuf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        lineBuf += decoder.decode(value, { stream: true });
        const lines = lineBuf.split(/\r?\n/);
        lineBuf = lines.pop() ?? '';
        for (const ln of lines) {
          if (!ln.trim()) continue;
          try {
            const obj = JSON.parse(ln);
            const delta = obj?.message?.content || '';
            if (delta) fullContent += delta;
            const chunkDone = Boolean(obj?.done);
            if (!ev.sender.isDestroyed()) {
              ev.sender.send('ollama:chat-chunk', {
                requestId,
                delta,
                done: chunkDone,
              });
            }
          } catch {
            // ignore partial chunk
          }
        }
      }

      if (!ev.sender.isDestroyed()) {
        ev.sender.send('ollama:chat-chunk', { requestId, delta: '', done: true });
      }
      return { ok: true, content: fullContent };
    } catch (err) {
      if (ctrl.signal.aborted) {
        if (!ev.sender.isDestroyed()) {
          ev.sender.send('ollama:chat-chunk', { requestId, delta: '', done: true });
        }
        return { ok: true, content: fullContent };
      }
      return { ok: false, error: err?.message || String(err) };
    } finally {
      activeOllamaChats.delete(requestId);
    }
  });

  ipcMain.handle('ollama:stop-chat', async (_ev, requestId) => {
    const key = String(requestId || '');
    const ctrl = activeOllamaChats.get(key);
    if (ctrl) {
      ctrl.abort();
      activeOllamaChats.delete(key);
    }
    return { ok: true };
  });
}

let activeUpdaterDownload = { cancelled: false, running: false, req: null };

function resolveRedirectUrlWithNet(initialUrl, maxHops = 8) {
  return new Promise((resolve) => {
    let current = initialUrl;
    let hops = 0;

    const step = () => {
      if (hops >= maxHops) {
        resolve(current);
        return;
      }
      hops++;
      try {
        const req = net.request({ method: 'HEAD', url: current, redirect: 'manual' });
        req.setHeader('User-Agent', 'MicroControlSim-Updater/1.0');
        const timer = setTimeout(() => {
          try { req.abort(); } catch {}
          resolve(current);
        }, 20000);
        req.on('response', (res) => {
          clearTimeout(timer);
          const loc = res.headers?.location;
          const locStr = Array.isArray(loc) ? loc[0] : loc;
          if (res.statusCode >= 300 && res.statusCode < 400 && locStr) {
            try {
              current = new URL(locStr, current).toString();
            } catch {
              current = locStr;
            }
            step();
          } else {
            resolve(current);
          }
        });
        req.on('redirect', (statusCode, _method, redirectUrl) => {
          clearTimeout(timer);
          if (statusCode >= 300 && statusCode < 400 && redirectUrl) {
            current = redirectUrl;
            try { req.abort(); } catch {}
            step();
          }
        });
        req.on('error', () => {
          clearTimeout(timer);
          resolve(current);
        });
        req.end();
      } catch {
        resolve(current);
      }
    };

    step();
  });
}

async function fetchSha256TextWithNet(shaUrl) {
  if (!shaUrl) return null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await net.fetch(shaUrl, { headers: { 'User-Agent': 'MicroControlSim-Updater/1.0' } });
      if (resp.ok) {
        const txt = await resp.text();
        const m = txt.match(/\b([a-fA-F0-9]{64})\b/);
        if (m) return m[1].toLowerCase();
      }
    } catch {
      // retry on transient VPN/network error
    }
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  return null;
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const rs = fs.createReadStream(filePath);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('end', () => resolve(hash.digest('hex')));
    rs.on('error', reject);
  });
}

function verifyWindowsNsisExeIntegrity(filePath) {
  let fd = null;
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size < 10 * 1024 * 1024) {
      return {
        ok: false,
        reason: `Fail installer terlalu kecil atau terpotong (${(st.size / (1024 * 1024)).toFixed(1)} MB).`,
      };
    }
    fd = fs.openSync(filePath, 'r');
    const dos = Buffer.alloc(64);
    fs.readSync(fd, dos, 0, 64, 0);
    if (dos[0] !== 0x4d || dos[1] !== 0x5a) {
      return { ok: false, reason: 'Header MZ tidak sah pada fail .exe (fail rosak atau halaman ralat HTML).' };
    }
    const peOffset = dos.readUInt32LE(0x3c);
    if (peOffset < 64 || peOffset + 24 > st.size) {
      return { ok: false, reason: 'Ofset PE tidak sah pada fail .exe.' };
    }
    const peHdr = Buffer.alloc(24);
    fs.readSync(fd, peHdr, 0, 24, peOffset);
    if (peHdr.toString('ascii', 0, 4) !== 'PE\0\0') {
      return { ok: false, reason: 'Header PE tidak sah pada fail .exe.' };
    }
    const numSections = peHdr.readUInt16LE(6);
    const optHeaderSize = peHdr.readUInt16LE(20);
    const secStart = peOffset + 24 + optHeaderSize;
    let peEnd = secStart + numSections * 40;
    const secBuf = Buffer.alloc(40);
    for (let i = 0; i < numSections; i++) {
      fs.readSync(fd, secBuf, 0, 40, secStart + i * 40);
      const rawSize = secBuf.readUInt32LE(16);
      const rawPtr = secBuf.readUInt32LE(20);
      if (rawPtr + rawSize > peEnd) peEnd = rawPtr + rawSize;
    }

    const searchStart = Math.max(0, peEnd - 4096);
    const searchLen = Math.min(65536, st.size - searchStart);
    if (searchLen < 28) {
      return { ok: false, reason: 'Arkib data NSIS hilang daripada fail .exe.' };
    }
    const win = Buffer.alloc(searchLen);
    fs.readSync(fd, win, 0, searchLen, searchStart);
    const sig = Buffer.from([
      0xef, 0xbe, 0xad, 0xde,
      0x4e, 0x75, 0x6c, 0x6c, 0x73, 0x6f, 0x66, 0x74, 0x49, 0x6e, 0x73, 0x74,
    ]);
    const idx = win.indexOf(sig, 4);
    if (idx < 4) {
      return { ok: false, reason: 'Tandatangan NSIS tidak ditemui — fail .exe rosak atau terpotong.' };
    }
    const firstHeaderOffset = searchStart + (idx - 4);
    const flags = win.readUInt32LE(idx - 4);
    const headerLen = win.readUInt32LE(idx - 4 + 20);
    const allFollowingLen = win.readUInt32LE(idx - 4 + 24);
    const expectedEnd = firstHeaderOffset + allFollowingLen;
    if (
      headerLen <= 0 ||
      allFollowingLen < 1024 * 1024 ||
      st.size < expectedEnd ||
      st.size - expectedEnd > 65536
    ) {
      return {
        ok: false,
        reason: `Semakan integriti saiz NSIS gagal (dijangka >= ${(expectedEnd / (1024 * 1024)).toFixed(1)} MB, ditemui ${(st.size / (1024 * 1024)).toFixed(1)} MB).`,
      };
    }

    if ((flags & 4) === 0 && expectedEnd > 520) {
      const dataEnd = expectedEnd - 4;
      const chunkBuf = Buffer.alloc(256 * 1024);
      let pos = 512;
      let crc = 0;
      const hasNativeCrc = typeof zlib.crc32 === 'function';
      if (!hasNativeCrc) {
        if (!verifyWindowsNsisExeIntegrity._crcTable) {
          const tbl = new Uint32Array(256);
          for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) {
              c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            }
            tbl[n] = c >>> 0;
          }
          verifyWindowsNsisExeIntegrity._crcTable = tbl;
        }
        crc = 0xffffffff;
      }
      while (pos < dataEnd) {
        const toRead = Math.min(chunkBuf.length, dataEnd - pos);
        const n = fs.readSync(fd, chunkBuf, 0, toRead, pos);
        if (n <= 0) break;
        if (hasNativeCrc) {
          crc = zlib.crc32(chunkBuf.subarray(0, n), crc);
        } else {
          const tbl = verifyWindowsNsisExeIntegrity._crcTable;
          for (let i = 0; i < n; i++) {
            crc = tbl[(crc ^ chunkBuf[i]) & 0xff] ^ (crc >>> 8);
          }
        }
        pos += n;
      }
      if (!hasNativeCrc) crc = (crc ^ 0xffffffff) >>> 0;
      else crc = crc >>> 0;
      const tail = Buffer.alloc(4);
      fs.readSync(fd, tail, 0, 4, dataEnd);
      const storedCrc = tail.readUInt32LE(0) >>> 0;
      if (pos !== dataEnd || crc !== storedCrc) {
        return {
          ok: false,
          reason: `Semakan CRC32 NSIS tidak sepadan (dijangka ${storedCrc.toString(16)}, dapat ${crc.toString(16)}).`,
        };
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err?.message || 'Gagal membaca fail .exe.' };
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function registerUpdaterIpcHandlers() {
  ipcMain.handle('updater:cancel-download', async () => {
    activeUpdaterDownload.cancelled = true;
    try { activeUpdaterDownload.req?.abort(); } catch {}
    return { ok: true };
  });

  ipcMain.handle('updater:launch-installer', async (_ev, filePath) => {
    const clean = String(filePath || '').trim();
    if (!clean) {
      return { ok: false, error: 'Fail installer tidak ditemui.' };
    }
    if (clean.includes('::{') || /MTP/i.test(clean)) {
      return {
        ok: false,
        error: 'Jangan jalankan .exe terus dari storan telefon (USB MTP). Salin fail ke folder PC tempatan dahulu.',
      };
    }
    if (!fs.existsSync(clean)) {
      return { ok: false, error: 'Fail installer tidak ditemui.' };
    }
    if (clean.toLowerCase().endsWith('.exe')) {
      const check = verifyWindowsNsisExeIntegrity(clean);
      if (!check.ok) {
        return {
          ok: false,
          error: `Fail pemasang rosak / tidak lengkap (${check.reason}). Sila muat turun semula ke folder PC tempatan.`,
        };
      }
    }
    const errMsg = await shell.openPath(clean);
    if (errMsg) return { ok: false, error: errMsg };
    return { ok: true };
  });

  ipcMain.handle('updater:reveal-in-folder', async (_ev, filePath) => {
    const clean = String(filePath || '').trim();
    if (!clean || !fs.existsSync(clean)) {
      return { ok: false, error: 'Fail tidak ditemui.' };
    }
    shell.showItemInFolder(clean);
    return { ok: true };
  });

  ipcMain.handle('updater:import-from-usb-phone', async (ev, payload) => {
    const rawName = String(payload?.fileName || 'MicroControlSim-Setup.exe').trim();
    const fileName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'MicroControlSim-Setup.exe';
    let targetSha = String(payload?.expectedSha256 || '').trim().toLowerCase();
    if (targetSha.length !== 64) targetSha = '';
    const sha256Url = String(payload?.sha256Url || '').trim();
    const mode = String(payload?.mode || 'auto');

    const emitProgress = (info) => {
      if (!ev.sender.isDestroyed()) {
        ev.sender.send('updater:progress', { fileName, ...info });
      }
    };

    try {
      const downloadsDir = path.join(app.getPath('downloads'), 'MicroControlSim');
      fs.mkdirSync(downloadsDir, { recursive: true });

      let sourceExePath = '';
      let matchedName = fileName;
      let phoneName = '';
      let copiedShaPath = '';
      let cleanupStagingDir = '';

      if (mode === 'browse' || process.platform !== 'win32') {
        const picked = await dialog.showOpenDialog(mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined, {
          title: 'Pilih Fail Pemasang Windows (.exe)',
          defaultPath: downloadsDir,
          properties: ['openFile'],
          filters: [{ name: 'Windows Installer (.exe)', extensions: ['exe'] }],
        });
        if (picked.canceled || !picked.filePaths || picked.filePaths.length === 0) {
          return { ok: false, cancelled: true };
        }
        const chosen = picked.filePaths[0];
        if (chosen.includes('::{') || /MTP/i.test(chosen)) {
          return {
            ok: false,
            error: 'Laluan MTP maya dipilih. Sila gunakan butang "Salin dari Telefon (USB)" atau salin fail ke C:\\Users\\...\\Downloads dahulu.',
          };
        }
        sourceExePath = chosen;
        matchedName = path.basename(chosen).replace(/[^a-zA-Z0-9._-]/g, '_') || fileName;
      } else {
        emitProgress({
          receivedBytes: 0,
          totalBytes: -1,
          percent: 5,
          speedBps: 0,
          attempt: 1,
          status: 'Mengimbas telefon Android pada sambungan USB (MTP)...',
        });

        const stagingDir = path.join(downloadsDir, `_usb_staging_${Date.now()}`);
        fs.mkdirSync(stagingDir, { recursive: true });
        cleanupStagingDir = stagingDir;

        const psScriptPath = path.join(stagingDir, '_mtp_pull.ps1');
        const psScript = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$targetFileName = $env:MCS_TARGET_FILENAME
$stagingDir = $env:MCS_STAGING_DIR

$shell = New-Object -ComObject Shell.Application
$thisPc = $shell.NameSpace(17)
if (-not $thisPc) {
  Write-Output (@{ ok = $false; reason = 'shell_unavailable' } | ConvertTo-Json -Compress)
  exit 0
}

function Find-SubFolder($parentFolder, [string[]]$names) {
  if (-not $parentFolder) { return $null }
  foreach ($it in $parentFolder.Items()) {
    if ($it.IsFolder) {
      foreach ($nm in $names) {
        if ($it.Name -ieq $nm) {
          return $it.GetFolder
        }
      }
    }
  }
  return $null
}

function Find-ExeInFolder($folder, [string]$preferredName) {
  if (-not $folder) { return $null }
  $exact = $null
  $fallback = $null
  $shaItem = $null
  foreach ($it in $folder.Items()) {
    if (-not $it.IsFolder) {
      if ($it.Name -ieq $preferredName) {
        $exact = $it
      } elseif (-not $fallback -and ($it.Name -match '(?i)^(MicroControlSim|ArduinoSim).*\\.exe$')) {
        $fallback = $it
      }
    }
  }
  $chosen = if ($exact) { $exact } else { $fallback }
  if (-not $chosen) { return $null }
  $shaName = "$($chosen.Name).sha256"
  foreach ($it in $folder.Items()) {
    if (-not $it.IsFolder -and $it.Name -ieq $shaName) {
      $shaItem = $it
      break
    }
  }
  return @{ exe = $chosen; sha = $shaItem }
}

$mtpDevices = @()
$foundMatch = $null

foreach ($dev in $thisPc.Items()) {
  if (-not $dev.IsFolder) { continue }
  $p = [string]$dev.Path
  if ($p -match '^[A-Za-z]:\\\\?$') { continue }
  if ($p -notmatch '^::\\{' -and $dev.Type -match '(?i)Local Disk|CD|Network|DVD') { continue }
  $mtpDevices += $dev.Name
  $devFolder = $dev.GetFolder
  if (-not $devFolder) { continue }

  foreach ($stor in $devFolder.Items()) {
    if (-not $stor.IsFolder) { continue }
    $storFolder = $stor.GetFolder
    if (-not $storFolder) { continue }

    $dlFolder = Find-SubFolder $storFolder @('Download', 'Downloads')
    if (-not $dlFolder) { continue }

    $mcsFolder = Find-SubFolder $dlFolder @('MicroControlSim')
    if ($mcsFolder) {
      $res = Find-ExeInFolder $mcsFolder $targetFileName
      if ($res) {
        $foundMatch = @{ phone = $dev.Name; exe = $res.exe; sha = $res.sha }
        break
      }
    }

    $resRoot = Find-ExeInFolder $dlFolder $targetFileName
    if ($resRoot) {
      $foundMatch = @{ phone = $dev.Name; exe = $resRoot.exe; sha = $resRoot.sha }
      break
    }
  }
  if ($foundMatch) { break }
}

if (-not $foundMatch) {
  $reason = if ($mtpDevices.Count -eq 0) { 'no_device' } else { 'not_found' }
  Write-Output (@{ ok = $false; reason = $reason; devices = $mtpDevices } | ConvertTo-Json -Compress)
  exit 0
}

$dstFolder = $shell.NameSpace($stagingDir)
if (-not $dstFolder) {
  Write-Output (@{ ok = $false; reason = 'staging_unavailable' } | ConvertTo-Json -Compress)
  exit 0
}

$exeName = [string]$foundMatch.exe.Name
$dstPath = Join-Path $stagingDir $exeName
$dstFolder.CopyHere($foundMatch.exe, 16)

$deadline = (Get-Date).AddMinutes(10)
$lastSize = -1L
$stableCount = 0
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 400
  if (Test-Path -LiteralPath $dstPath) {
    $fi = Get-Item -LiteralPath $dstPath
    if ($fi.Length -gt 0 -and $fi.Length -eq $lastSize) {
      try {
        $fs = [System.IO.File]::Open($dstPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
        $fs.Close()
        $stableCount++
        if ($stableCount -ge 3) { break }
      } catch {
        $stableCount = 0
      }
    } else {
      $lastSize = $fi.Length
      $stableCount = 0
    }
  }
}

if (-not (Test-Path -LiteralPath $dstPath)) {
  Write-Output (@{ ok = $false; reason = 'copy_failed'; phoneName = $foundMatch.phone } | ConvertTo-Json -Compress)
  exit 0
}

$shaOutPath = ''
if ($foundMatch.sha) {
  $dstFolder.CopyHere($foundMatch.sha, 16)
  $shaCandidate = Join-Path $stagingDir ([string]$foundMatch.sha.Name)
  for ($w = 0; $w -lt 15; $w++) {
    if (Test-Path -LiteralPath $shaCandidate) {
      $shaOutPath = $shaCandidate
      break
    }
    Start-Sleep -Milliseconds 200
  }
}

Write-Output (@{
  ok = $true
  phoneName = [string]$foundMatch.phone
  fileName = $exeName
  stagedPath = $dstPath
  shaPath = $shaOutPath
} | ConvertTo-Json -Compress)
`;
        fs.writeFileSync(psScriptPath, psScript, 'utf8');

        emitProgress({
          receivedBytes: 0,
          totalBytes: -1,
          percent: 35,
          speedBps: 0,
          attempt: 1,
          status: 'Menyalin fail .exe dari telefon melalui kabel USB ke PC...',
        });

        const psResult = await new Promise((resolve, reject) => {
          execFile(
            'powershell.exe',
            ['-Sta', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', psScriptPath],
            {
              env: {
                ...process.env,
                MCS_TARGET_FILENAME: fileName,
                MCS_STAGING_DIR: stagingDir,
              },
              windowsHide: false,
              maxBuffer: 4 * 1024 * 1024,
              timeout: 12 * 60 * 1000,
            },
            (err, stdout, stderr) => {
              if (err) {
                reject(new Error(stderr?.trim() || err.message));
                return;
              }
              const lines = String(stdout || '')
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean);
              const lastLine = lines[lines.length - 1] || '';
              try {
                resolve(JSON.parse(lastLine));
              } catch {
                reject(new Error(lastLine || 'Output MTP PowerShell tidak sah.'));
              }
            }
          );
        });

        try { fs.unlinkSync(psScriptPath); } catch {}

        if (!psResult?.ok) {
          try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch {}
          cleanupStagingDir = '';
          if (psResult?.reason === 'no_device') {
            return {
              ok: false,
              canBrowseLocal: true,
              error: 'Tiada telefon Android dikesan pada USB MTP. Pastikan kabel USB menyokong data, pilih mod "File Transfer / Android Auto" pada telefon, dan buka kunci skrin telefon.',
            };
          }
          if (psResult?.reason === 'not_found') {
            const devNames = Array.isArray(psResult.devices) && psResult.devices.length > 0
              ? ` (${psResult.devices.join(', ')})`
              : '';
            return {
              ok: false,
              canBrowseLocal: true,
              error: `Telefon dikesan${devNames}, tetapi fail ${fileName} tidak ditemui dalam folder Download\\MicroControlSim atau Download telefon. Tekan "Sedia untuk USB (MTP)" di telefon dahulu.`,
            };
          }
          return {
            ok: false,
            canBrowseLocal: true,
            error: `Gagal menyalin fail daripada USB MTP (${psResult?.reason || 'ralat'}).`,
          };
        }

        sourceExePath = String(psResult.stagedPath || '');
        matchedName = String(psResult.fileName || fileName).replace(/[^a-zA-Z0-9._-]/g, '_') || fileName;
        phoneName = String(psResult.phoneName || '');
        copiedShaPath = String(psResult.shaPath || '');
      }

      if (!sourceExePath || !fs.existsSync(sourceExePath)) {
        if (cleanupStagingDir) {
          try { fs.rmSync(cleanupStagingDir, { recursive: true, force: true }); } catch {}
        }
        return { ok: false, error: 'Fail .exe yang disalin tidak ditemui di cakera PC.' };
      }

      emitProgress({
        receivedBytes: fs.statSync(sourceExePath).size,
        totalBytes: fs.statSync(sourceExePath).size,
        percent: 90,
        speedBps: 0,
        attempt: 1,
        status: 'Mengesahkan SHA-256 & CRC32 NSIS...',
      });

      if (!targetSha && sha256Url) {
        targetSha = (await fetchSha256TextWithNet(sha256Url).catch(() => '')) || '';
      }
      if (!targetSha && copiedShaPath && fs.existsSync(copiedShaPath)) {
        try {
          const shaTxt = fs.readFileSync(copiedShaPath, 'utf8');
          const m = shaTxt.match(/\b([a-fA-F0-9]{64})\b/);
          if (m) targetSha = m[1].toLowerCase();
        } catch {}
      }

      const exeCheck = verifyWindowsNsisExeIntegrity(sourceExePath);
      if (!exeCheck.ok) {
        if (cleanupStagingDir) {
          try { fs.rmSync(cleanupStagingDir, { recursive: true, force: true }); } catch {}
        }
        return {
          ok: false,
          error: `Fail .exe daripada USB gagal semakan NSIS (${exeCheck.reason}). Sila tekan "Sahkan .EXE Chrome (USB)" atau "Muat Turun Windows EXE (Auto-Resume)" pada telefon dahulu.`,
        };
      }

      const actualSha = await computeFileSha256(sourceExePath);
      if (targetSha && actualSha.toLowerCase() !== targetSha) {
        if (cleanupStagingDir) {
          try { fs.rmSync(cleanupStagingDir, { recursive: true, force: true }); } catch {}
        }
        return {
          ok: false,
          error: `Semakan SHA-256 tidak sepadan (dijangka ${targetSha.slice(0, 12)}..., dapat ${actualSha.slice(0, 12)}...). Fail di telefon atau salinan USB telah rosak.`,
        };
      }

      let finalPath = sourceExePath;
      if (cleanupStagingDir) {
        finalPath = path.join(downloadsDir, matchedName);
        if (fs.existsSync(finalPath)) {
          try { fs.unlinkSync(finalPath); } catch {}
        }
        try {
          fs.renameSync(sourceExePath, finalPath);
        } catch {
          fs.copyFileSync(sourceExePath, finalPath);
        }
        try {
          fs.writeFileSync(path.join(downloadsDir, `${matchedName}.sha256`), `${actualSha}  ${matchedName}\n`, 'utf8');
        } catch {}
        try { fs.rmSync(cleanupStagingDir, { recursive: true, force: true }); } catch {}
      }

      const st = fs.statSync(finalPath);
      emitProgress({
        receivedBytes: st.size,
        totalBytes: st.size,
        percent: 100,
        speedBps: 0,
        attempt: 1,
        status: phoneName ? `Disalin dari ${phoneName} & disahkan!` : 'Fail PC disahkan!',
      });

      return {
        ok: true,
        fileName: matchedName,
        localPath: finalPath,
        publicPath: finalPath,
        sizeBytes: st.size,
        sha256: actualSha,
        sha256Verified: Boolean(targetSha),
        phoneName: phoneName || undefined,
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('updater:download-asset', async (ev, payload) => {
    const sourceUrl = String(payload?.url || '').trim();
    const rawName = String(payload?.fileName || 'download.bin').trim();
    const fileName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'download.bin';
    let targetSha = String(payload?.expectedSha256 || '').trim().toLowerCase();
    if (targetSha.length !== 64) targetSha = '';
    const sha256Url = String(payload?.sha256Url || '').trim();

    if (!sourceUrl) {
      return { ok: false, error: 'URL muat turun kosong.' };
    }
    if (activeUpdaterDownload.running) {
      return { ok: false, error: 'Muat turun sedang berjalan.' };
    }

    activeUpdaterDownload = { cancelled: false, running: true, req: null };

    const emitProgress = (info) => {
      if (!ev.sender.isDestroyed()) {
        ev.sender.send('updater:progress', { fileName, ...info });
      }
    };

    try {
      if (!targetSha && sha256Url) {
        targetSha = (await fetchSha256TextWithNet(sha256Url)) || '';
      }

      const downloadsDir = path.join(app.getPath('downloads'), 'MicroControlSim');
      fs.mkdirSync(downloadsDir, { recursive: true });
      const partPath = path.join(downloadsDir, `${fileName}.part`);
      const metaPath = path.join(downloadsDir, `${fileName}.part.meta.json`);
      const finalPath = path.join(downloadsDir, fileName);

      // Guard resume against stale .part leftovers from older builds or changed URLs
      let savedEtag = '';
      let savedTotalBytes = -1;
      if (fs.existsSync(partPath)) {
        let metaValid = false;
        if (fs.existsSync(metaPath)) {
          try {
            const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
            const shaOk =
              !targetSha ||
              !meta?.expectedSha256 ||
              String(meta.expectedSha256).toLowerCase() === targetSha;
            if (meta?.sourceUrl === sourceUrl && shaOk) {
              metaValid = true;
              savedEtag = String(meta?.etag || '');
              savedTotalBytes = Number(meta?.totalBytes || -1);
            }
          } catch {
            metaValid = false;
          }
        }
        if (!metaValid) {
          try { fs.unlinkSync(partPath); } catch {}
          try { fs.unlinkSync(metaPath); } catch {}
        }
      }

      let downloadedBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
      let totalBytes = Number.isFinite(savedTotalBytes) && savedTotalBytes > 0 ? savedTotalBytes : -1;
      let attempt = 0;
      const maxAttempts = 25;
      let completed = false;

      emitProgress({
        receivedBytes: downloadedBytes,
        totalBytes,
        percent: 0,
        speedBps: 0,
        attempt: 1,
        status: 'Menyambung (sokongan VPN & resume aktif)...',
      });

      while (attempt < maxAttempts && !activeUpdaterDownload.cancelled) {
        attempt++;
        downloadedBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
        if (totalBytes > 0 && downloadedBytes > totalBytes) {
          try { fs.unlinkSync(partPath); } catch {}
          try { fs.unlinkSync(metaPath); } catch {}
          savedEtag = '';
          totalBytes = -1;
          downloadedBytes = 0;
        }
        try {
          const finalUrl = await resolveRedirectUrlWithNet(sourceUrl);
          const result = await new Promise((resolve, reject) => {
            const req = net.request({ method: 'GET', url: finalUrl });
            activeUpdaterDownload.req = req;
            req.setHeader('User-Agent', 'MicroControlSim-Updater/1.0');
            req.setHeader('Accept-Encoding', 'identity');
            if (downloadedBytes > 0) {
              req.setHeader('Range', `bytes=${downloadedBytes}-`);
              if (savedEtag) {
                req.setHeader('If-Range', savedEtag);
              }
            }

            let stallTimer = null;
            const bumpStall = () => {
              if (stallTimer) clearTimeout(stallTimer);
              stallTimer = setTimeout(() => {
                try { req.abort(); } catch {}
                reject(new Error('Sambungan terhenti (timeout)'));
              }, 45000);
            };
            bumpStall();

            req.on('response', (res) => {
              const code = res.statusCode;
              if (code === 416) {
                if (stallTimer) clearTimeout(stallTimer);
                const cr = Array.isArray(res.headers['content-range'])
                  ? res.headers['content-range'][0]
                  : res.headers['content-range'];
                const crTotal = cr ? Number(String(cr).split('/').pop()) : -1;
                if (crTotal > 0 && downloadedBytes === crTotal) {
                  totalBytes = crTotal;
                  resolve('done');
                } else {
                  try { fs.unlinkSync(partPath); } catch {}
                  try { fs.unlinkSync(metaPath); } catch {}
                  savedEtag = '';
                  downloadedBytes = 0;
                  resolve('retry');
                }
                return;
              }

              if (code === 403 || code === 410 || code === 429 || code >= 500) {
                if (stallTimer) clearTimeout(stallTimer);
                resolve(`retry_http_${code}`);
                return;
              }

              if (code !== 200 && code !== 206) {
                if (stallTimer) clearTimeout(stallTimer);
                reject(new Error(`Pelayan memulangkan HTTP ${code}`));
                return;
              }

              const etagHdr = Array.isArray(res.headers.etag) ? res.headers.etag[0] : res.headers.etag;
              const remoteEtag = String(etagHdr || '').trim();

              if (code === 200) {
                if (downloadedBytes > 0) {
                  try { fs.unlinkSync(partPath); } catch {}
                  downloadedBytes = 0;
                }
                if (remoteEtag) savedEtag = remoteEtag;
              }

              const clHdr = Array.isArray(res.headers['content-length'])
                ? res.headers['content-length'][0]
                : res.headers['content-length'];
              const crHdr = Array.isArray(res.headers['content-range'])
                ? res.headers['content-range'][0]
                : res.headers['content-range'];

              let remoteTotal = -1;
              if (code === 206 && crHdr) {
                const crTotal = Number(String(crHdr).split('/').pop());
                if (Number.isFinite(crTotal) && crTotal > 0) remoteTotal = crTotal;
              } else if (clHdr) {
                const clNum = Number(clHdr);
                if (Number.isFinite(clNum) && clNum > 0) {
                  remoteTotal = code === 206 ? downloadedBytes + clNum : clNum;
                }
              }

              if (code === 206) {
                const etagMismatch = savedEtag && remoteEtag && savedEtag !== remoteEtag;
                const totalMismatch = totalBytes > 0 && remoteTotal > 0 && totalBytes !== remoteTotal;
                if (etagMismatch || totalMismatch) {
                  if (stallTimer) clearTimeout(stallTimer);
                  try { fs.unlinkSync(partPath); } catch {}
                  try { fs.unlinkSync(metaPath); } catch {}
                  try { req.abort(); } catch {}
                  savedEtag = '';
                  totalBytes = -1;
                  downloadedBytes = 0;
                  resolve('retry_changed_remote');
                  return;
                }
                if (!savedEtag && remoteEtag) savedEtag = remoteEtag;
              }

              if (remoteTotal > 0) totalBytes = remoteTotal;

              try {
                fs.writeFileSync(
                  metaPath,
                  JSON.stringify({
                    sourceUrl,
                    expectedSha256: targetSha,
                    etag: savedEtag,
                    totalBytes,
                  }),
                  'utf8'
                );
              } catch {
                // non-fatal
              }

              const ws = fs.createWriteStream(partPath, {
                flags: code === 206 && downloadedBytes > 0 ? 'a' : 'w',
              });
              let wsWriteErr = null;
              ws.on('error', (wErr) => {
                wsWriteErr = wErr;
              });

              let lastEmitAt = 0;
              let bytesSinceTick = 0;
              let speedStart = Date.now();
              let speedBps = 0;

              res.on('data', (chunk) => {
                bumpStall();
                if (activeUpdaterDownload.cancelled) {
                  try { req.abort(); } catch {}
                  ws.close();
                  return;
                }
                ws.write(chunk);
                downloadedBytes += chunk.length;
                bytesSinceTick += chunk.length;

                const now = Date.now();
                const elapsed = now - speedStart;
                if (elapsed >= 1000) {
                  speedBps = Math.round((bytesSinceTick * 1000) / elapsed);
                  bytesSinceTick = 0;
                  speedStart = now;
                }
                if (now - lastEmitAt >= 350) {
                  lastEmitAt = now;
                  const pct = totalBytes > 0 ? Math.min(98, Math.floor((downloadedBytes * 98) / totalBytes)) : 0;
                  emitProgress({
                    receivedBytes: downloadedBytes,
                    totalBytes,
                    percent: pct,
                    speedBps,
                    attempt,
                    status: 'Memuat turun...',
                  });
                }
              });

              res.on('end', () => {
                if (stallTimer) clearTimeout(stallTimer);
                ws.end(() => {
                  if (wsWriteErr) {
                    reject(wsWriteErr);
                  } else if (activeUpdaterDownload.cancelled) {
                    reject(new Error('Muat turun dibatalkan.'));
                  } else if (totalBytes > 0 && downloadedBytes < totalBytes) {
                    resolve('retry_incomplete');
                  } else {
                    resolve('done');
                  }
                });
              });

              res.on('error', (err) => {
                if (stallTimer) clearTimeout(stallTimer);
                ws.close();
                reject(err);
              });
            });

            req.on('error', (err) => {
              if (stallTimer) clearTimeout(stallTimer);
              reject(err);
            });

            req.end();
          });

          if (result === 'done') {
            completed = true;
            break;
          }

          emitProgress({
            receivedBytes: downloadedBytes,
            totalBytes,
            percent: totalBytes > 0 ? Math.min(98, Math.floor((downloadedBytes * 98) / totalBytes)) : 0,
            speedBps: 0,
            attempt,
            status: `Sambungan terputus (${result}) — menyambung semula...`,
          });
          await new Promise((r) => setTimeout(r, Math.min(12000, 1500 * attempt)));
        } catch (err) {
          if (activeUpdaterDownload.cancelled) {
            return { ok: false, error: 'Muat turun dibatalkan.' };
          }
          if (attempt >= maxAttempts) {
            throw err;
          }
          emitProgress({
            receivedBytes: downloadedBytes,
            totalBytes,
            percent: totalBytes > 0 ? Math.min(98, Math.floor((downloadedBytes * 98) / totalBytes)) : 0,
            speedBps: 0,
            attempt,
            status: `Cuba sambung semula (#${attempt}): ${err?.message || 'Ralat rangkaian'}`,
          });
          await new Promise((r) => setTimeout(r, Math.min(12000, 1500 * attempt)));
        }
      }

      if (!completed) {
        return { ok: false, error: `Muat turun gagal disiapkan selepas ${maxAttempts} cubaan.` };
      }

      emitProgress({
        receivedBytes: downloadedBytes,
        totalBytes: totalBytes > 0 ? totalBytes : downloadedBytes,
        percent: 99,
        speedBps: 0,
        attempt,
        status: 'Mengesahkan SHA-256 & integriti fail...',
      });

      if (!targetSha && sha256Url) {
        targetSha = (await fetchSha256TextWithNet(sha256Url)) || '';
      }

      const actualSha = await computeFileSha256(partPath);
      if (targetSha && actualSha.toLowerCase() !== targetSha) {
        try { fs.unlinkSync(partPath); } catch {}
        try { fs.unlinkSync(metaPath); } catch {}
        return {
          ok: false,
          error: `Semakan SHA-256 tidak sepadan (dijangka ${targetSha.slice(0, 12)}..., dapat ${actualSha.slice(0, 12)}...).`,
        };
      }

      if (fileName.toLowerCase().endsWith('.exe')) {
        const exeCheck = verifyWindowsNsisExeIntegrity(partPath);
        if (!exeCheck.ok) {
          try { fs.unlinkSync(partPath); } catch {}
          try { fs.unlinkSync(metaPath); } catch {}
          return {
            ok: false,
            error: `Fail pemasang Windows (.exe) gagal semakan integriti NSIS (${exeCheck.reason}). Sila cuba muat turun semula.`,
          };
        }
      }

      if (fs.existsSync(finalPath)) {
        try { fs.unlinkSync(finalPath); } catch {}
      }
      fs.renameSync(partPath, finalPath);
      try { fs.unlinkSync(metaPath); } catch {}
      const st = fs.statSync(finalPath);

      emitProgress({
        receivedBytes: st.size,
        totalBytes: st.size,
        percent: 100,
        speedBps: 0,
        attempt,
        status: 'Selesai & disahkan!',
      });

      return {
        ok: true,
        fileName,
        localPath: finalPath,
        publicPath: finalPath,
        sizeBytes: st.size,
        sha256: actualSha,
        sha256Verified: Boolean(targetSha),
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    } finally {
      activeUpdaterDownload.running = false;
      activeUpdaterDownload.req = null;
    }
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  registerBluetoothRemoteIpcHandlers();
  registerUpdaterIpcHandlers();
  createWindow();
  // Seed bundled libraries & sanitize any legacy 'arch' folders immediately on launch
  setTimeout(() => {
    void syncBundledLibrariesToUserDir();
    sanitizeAllLibraryRoots();
  }, 150);
  // Seed bundled cores (arduino:avr / esp32:esp32) & link existing %LOCALAPPDATA%\Arduino15 cores immediately
  setTimeout(() => {
    const bundled = getBundledArduinoDataDir();
    const managed = getManagedArduinoDataDir();
    const bundledCores = Array.from(scanInstalledCoresFromDisk(bundled));
    syncSystemArduino15Esp32ToManaged(managed);
    const needsSeed =
      bundledCores.length > 0 &&
      (!hasAllBundledCoresInDir(bundledCores, managed) || !fs.existsSync(path.join(managed, SEED_MARKER_FILE)));
    if (needsSeed) {
      void syncBundledDataToManaged();
    }
  }, 250);
  // Seed bundled offline Ollama model asynchronously and auto-start Ollama only if enabled by user
  setTimeout(() => {
    void (async () => {
      await seedBundledOllamaModelsToManagedAsync();
      if (ollamaEnabledByUser) {
        await startOllamaServer().catch(() => undefined);
      }
    })();
  }, 450);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  stopBtHostProcess();
  stopWifiWsServer();
  void closeNativeSerialMonitor('quit');
  if (spawnedOllamaProc) {
    const pid = spawnedOllamaProc.pid;
    try {
      if (process.platform === 'win32' && pid) {
        spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, detached: true });
      } else {
        spawnedOllamaProc.kill('SIGTERM');
      }
    } catch {
      // ignore
    }
    spawnedOllamaProc = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
