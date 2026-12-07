const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { execFile, exec, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.zer0.arduinosimdroid');
}

const shortPathCache = new Map();

function getArduinoSimStorageDir() {
  const dir = path.join(app.getPath('documents'), 'ArduinoSim Droid');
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

function getManagedRootDir() {
  const base = process.env.LOCALAPPDATA || app.getPath('userData');
  return path.join(base, 'ArduinoSimDroid');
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
  fs.mkdirSync(preferredDir, { recursive: true });
  if (process.platform !== 'win32' || !/\s/.test(preferredDir)) {
    return preferredDir;
  }
  const shortDir = await resolveWindowsShortPath(preferredDir);
  if (!/\s/.test(shortDir)) {
    return shortDir;
  }
  if (publicFallbackSubdir) {
    const pubBase = process.env.PUBLIC || 'C:\\Users\\Public';
    const pubDir = path.join(pubBase, 'ArduinoSimDroid', publicFallbackSubdir);
    try {
      fs.mkdirSync(pubDir, { recursive: true });
      if (!/\s/.test(pubDir) && isDirWritable(pubDir)) {
        return pubDir;
      }
    } catch {
      // ignore fallback failure
    }
  }
  return shortDir;
}

async function resolveSafeLibrariesDir() {
  const libsDir = getArduinoSimLibrariesDir();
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

const ADDITIONAL_BOARD_URLS = [
  'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
  'https://arduino.esp8266.com/stable/package_esp8266com_index.json',
  'https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json',
].join(',');

let activeSeedPromise = null;
const SEED_MARKER_FILE = '.seeded-esp32-v2';

function writeCleanArduinoCliYaml(dataDir, downloadsDir, userDir) {
  try {
    const urlsYaml = ADDITIONAL_BOARD_URLS.split(',')
      .map((u) => `    - ${u}`)
      .join('\n');
    const yaml = [
      'board_manager:',
      '  additional_urls:',
      urlsYaml,
      'directories:',
      `  data: ${dataDir}`,
      `  downloads: ${downloadsDir}`,
      `  user: ${userDir}`,
      '',
    ].join('\n');
    fs.writeFileSync(path.join(dataDir, 'arduino-cli.yaml'), yaml, 'utf8');
  } catch {
    // ignore yaml write failure
  }
}

async function syncBundledDataToManaged(onProgress) {
  if (activeSeedPromise) {
    onProgress?.('Menyediakan data core ESP32 ke folder cache pantas...');
    return activeSeedPromise;
  }
  activeSeedPromise = (async () => {
    const bundled = getBundledArduinoDataDir();
    const managed = await resolveSpaceFreeDir(getManagedArduinoDataDir(), 'arduino-data');
    const downloadsDir = await resolveSpaceFreeDir(getManagedArduinoDownloadsDir(), 'arduino-downloads');
    const userDir = await resolveSpaceFreeDir(path.join(getManagedRootDir(), 'arduino-user'), 'arduino-user');

    if (!hasCoreInDataDir(bundled, 'esp32', 'esp32')) return false;
    if (hasCoreInDataDir(managed, 'esp32', 'esp32') && fs.existsSync(path.join(managed, SEED_MARKER_FILE))) {
      writeCleanArduinoCliYaml(managed, downloadsDir, userDir);
      return true;
    }

    onProgress?.('Menyalin core ESP32 ke folder tanpa ruang (sekali sahaja)...');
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
    if (!hasCoreInDataDir(managed, 'esp32', 'esp32')) {
      fs.cpSync(bundled, managed, { recursive: true, force: true });
    }
    if (hasCoreInDataDir(managed, 'esp32', 'esp32')) {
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
  const bundledHasEsp = hasCoreInDataDir(bundled, 'esp32', 'esp32');
  const managedReady =
    hasCoreInDataDir(managed, 'esp32', 'esp32') &&
    (!bundledHasEsp || fs.existsSync(path.join(managed, SEED_MARKER_FILE)));

  if (managedReady) {
    return managed;
  }
  if (bundledHasEsp) {
    const bundledUnsafeOrReadonly = !isDirWritable(bundled) || /\s/.test(bundled);
    if (requireWrite || bundledUnsafeOrReadonly) {
      const ok = await syncBundledDataToManaged(onProgress);
      if (ok) return managed;
    }
    return bundled;
  }
  if (hasCoreInDataDir(managed, 'esp32', 'esp32') || hasCoreInDataDir(managed, 'arduino', 'avr')) {
    return managed;
  }
  if (hasCoreInDataDir(systemDir, 'esp32', 'esp32')) {
    return resolveSpaceFreeDir(systemDir, null);
  }
  return managed;
}

async function buildArduinoCliEnv(dataDir) {
  const downloadsDir = await resolveSpaceFreeDir(getManagedArduinoDownloadsDir(), 'arduino-downloads');
  const userDir = await resolveSpaceFreeDir(path.join(getManagedRootDir(), 'arduino-user'), 'arduino-user');
  return {
    ...process.env,
    ARDUINO_DIRECTORIES_DATA: dataDir,
    ARDUINO_DIRECTORIES_DOWNLOADS: downloadsDir,
    ARDUINO_DIRECTORIES_USER: userDir,
    ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS: ADDITIONAL_BOARD_URLS,
  };
}

function scanInstalledCoresFromDisk(dataDir) {
  const detected = new Set();
  try {
    const pkgsDir = path.join(dataDir, 'packages');
    if (!fs.existsSync(pkgsDir)) return detected;
    for (const vendorEnt of fs.readdirSync(pkgsDir, { withFileTypes: true })) {
      if (!vendorEnt.isDirectory()) continue;
      const hwDir = path.join(pkgsDir, vendorEnt.name, 'hardware');
      if (!fs.existsSync(hwDir)) continue;
      for (const archEnt of fs.readdirSync(hwDir, { withFileTypes: true })) {
        if (!archEnt.isDirectory()) continue;
        const archPath = path.join(hwDir, archEnt.name);
        try {
          const versions = fs.readdirSync(archPath, { withFileTypes: true }).filter((v) => v.isDirectory());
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

function computeSketchCacheKey(fqbn, files) {
  const normalized = (files || [])
    .map((f, idx) => `${idx === 0 ? 'sketch.ino' : path.basename(String(f.name || ''))}:${String(f.content || '')}`)
    .join('\n---FILE---\n');
  let h = 2166136261;
  const full = `${fqbn || ''}::${normalized}`;
  for (let i = 0; i < full.length; i++) {
    h ^= full.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function syncSketchFilesPreservingMtime(sketchDir, files) {
  fs.mkdirSync(sketchDir, { recursive: true });
  const wanted = new Map();
  (files || []).forEach((f, idx) => {
    // Arduino CLI mesti jumpa fail utama dengan nama sama seperti folder sketch (cth. esp32_esp32_esp32.ino)
    const safeName = idx === 0 ? `${path.basename(sketchDir)}.ino` : path.basename(String(f.name || `tab_${idx}.h`));
    wanted.set(safeName, String(f.content || ''));
  });
  for (const existing of fs.readdirSync(sketchDir)) {
    if (!wanted.has(existing)) {
      fs.rmSync(path.join(sketchDir, existing), { recursive: true, force: true });
    }
  }
  for (const [name, content] of wanted.entries()) {
    const fp = path.join(sketchDir, name);
    let unchanged = false;
    if (fs.existsSync(fp)) {
      try {
        unchanged = fs.readFileSync(fp, 'utf8') === content;
      } catch {
        unchanged = false;
      }
    }
    if (!unchanged) {
      fs.writeFileSync(fp, content, 'utf8');
    }
  }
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

async function detectArduinoCliVersion(bin, env) {
  try {
    const res = await runExecFile(bin, ['version'], { timeout: 4000, env });
    const text = `${res.stdout || ''} ${res.stderr || ''}`.trim();
    const m = text.match(/Version:\s*v?(\d+)\.(\d+)\.(\d+)/i) || text.match(/\b(\d+)\.(\d+)\.(\d+)\b/);
    if (!m) return null;
    return {
      raw: `${m[1]}.${m[2]}.${m[3]}`,
      major: parseInt(m[1], 10),
      minor: parseInt(m[2], 10),
      patch: parseInt(m[3], 10),
    };
  } catch {
    return null;
  }
}

function buildVersionAdaptedCompileArgs({
  cliVersion,
  targetFqbn,
  libsDir,
  buildDir,
  outDir,
  port,
  doUpload,
  sketchDir,
  omittedFlags = new Set(),
}) {
  const major = cliVersion?.major ?? 1;
  const minor = cliVersion?.minor ?? 0;

  const supportsBuildPath = (major >= 1 || (major === 0 && minor >= 19)) && !omittedFlags.has('--build-path');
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

  const joined = lines.join('\n');
  const translatedNotices = [];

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
    translatedNotices.push(
      `[Library / Header Hilang] Fail header "${missingHeaderMatch[1]}" tidak ditemui.\nCadangan: Pasang library berkaitan dalam Pengurus Library (.ZIP / Tersuai) atau semak ejaan #include.`
    );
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

  const filteredDetail = lines.slice(-24).join('\n');
  if (translatedNotices.length === 0) {
    return filteredDetail;
  }
  return `${translatedNotices.join('\n\n')}\n\n--- Butiran Teknikal arduino-cli ---\n${filteredDetail}`;
}

async function compileOrUploadWithArduinoCli({ fqbn, sketchName, files, port, doUpload, onProgress }) {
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
  const safeRoot = await resolveSpaceFreeDir(getManagedRootDir(), 'root');
  const cacheRoot = path.join(safeRoot, 'build-cache');
  const coreCacheDir = path.join(cacheRoot, 'core-cache');
  const buildDir = path.join(cacheRoot, 'boards', fqbnSlug);
  const sketchDir = path.join(cacheRoot, 'sketches', fqbnSlug, folderSlug);
  const outDir = path.join(cacheRoot, 'out', fqbnSlug);
  fs.mkdirSync(coreCacheDir, { recursive: true });
  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  const sketchHash = computeSketchCacheKey(targetFqbn, files);
  const dataDir = await resolveArduinoCliDataDir({ requireWrite: true, onProgress });
  const baseEnv = await buildArduinoCliEnv(dataDir);
  const env = { ...baseEnv, NO_COLOR: '1' };

  // Auto-detect arduino-cli version before compile so arguments match the installed CLI
  const cliVersion = await detectArduinoCliVersion(bin, env);
  if (cliVersion) {
    onProgress?.(`Versi arduino-cli dikesan: v${cliVersion.raw}`);
  }

  const supportsNoColor = !cliVersion || cliVersion.major >= 1 || (cliVersion.major === 0 && cliVersion.minor >= 21);

  // Fast-path upload: if sketch was just compiled for this exact FQBN+code and output binaries exist, upload directly!
  if (doUpload && port) {
    const cachedMeta = compiledArtifactCache.get(fqbnSlug);
    if (
      cachedMeta &&
      cachedMeta.hash === sketchHash &&
      fs.existsSync(outDir) &&
      fs.readdirSync(outDir).some((fn) => fn.endsWith('.bin') || fn.endsWith('.hex'))
    ) {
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
        };
      }
    }
  }

  syncSketchFilesPreservingMtime(sketchDir, files);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const libsDir = await resolveSafeLibrariesDir();
  const omittedFlags = new Set();
  const buildArgs = () =>
    buildVersionAdaptedCompileArgs({
      cliVersion,
      targetFqbn,
      libsDir,
      buildDir,
      outDir,
      port,
      doUpload,
      sketchDir,
      omittedFlags,
    });

  let hadExistingCache = false;
  try {
    hadExistingCache = fs.readdirSync(buildDir).length > 0;
  } catch {
    hadExistingCache = false;
  }

  let proc = await runSpawnStream(bin, buildArgs(), { timeout: 600000, env }, onProgress);

  // If CLI complains about an unknown/deprecated flag, strip it automatically and retry once
  if (!proc.ok) {
    const badFlag = extractUnknownOrDeprecatedFlag(proc.stderr);
    if (badFlag && !omittedFlags.has(badFlag)) {
      omittedFlags.add(badFlag);
      onProgress?.(`Melaras argumen CLI (membuang flag ${badFlag}) & mengompil semula...`);
      proc = await runSpawnStream(bin, buildArgs(), { timeout: 600000, env }, onProgress);
    }
  }

  if (!proc.ok && hadExistingCache && isStaleBuildCacheError(proc.stderr)) {
    onProgress?.('Membersihkan cache binaan lama & mengompil semula...');
    fs.rmSync(buildDir, { recursive: true, force: true });
    fs.mkdirSync(buildDir, { recursive: true });
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    proc = await runSpawnStream(bin, buildArgs(), { timeout: 600000, env }, onProgress);
  }

  let hex = null;
  let binBase64 = null;
  let binOffset = 0x10000;
  let fileName = null;

  if (fs.existsSync(outDir)) {
    const built = fs.readdirSync(outDir).sort();
    for (const fn of built) {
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
  }

  if (proc.ok && (hex || binBase64)) {
    compiledArtifactCache.set(fqbnSlug, {
      hash: sketchHash,
      hex,
      binBase64,
      binOffset,
      fileName,
    });
  } else if (!proc.ok) {
    compiledArtifactCache.delete(fqbnSlug);
  }

  const missingCore = proc.ok ? null : extractMissingCoreFromStderr(proc.stderr, targetFqbn);
  const readableStderr = proc.ok
    ? proc.stderr
    : formatReadableArduinoCliStderr(proc.stderr, {
        fqbn: targetFqbn,
        port,
        missingCore,
        cliVersion,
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
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: '#101418',
    title: 'ArduinoSim Droid',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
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
      title: 'Buka Fail Projek ArduinoSim',
      properties: ['openFile'],
      filters: [
        { name: 'ArduinoSim & Sketch', extensions: ['json', 'ino', 'cpp', 'c', 'h', 'py', 'zip'] },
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
    const libsDir = getArduinoSimLibrariesDir();
    const out = [];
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
              out.push({ ...parsed, folderPath: folder });
              continue;
            }
          } catch {
            // fall through to folder file scan
          }
        }
        try {
          const files = [];
          const headers = [];
          for (const fn of fs.readdirSync(folder)) {
            const fp = path.join(folder, fn);
            if (!fs.statSync(fp).isFile()) continue;
            if (/\.(h|hpp|cpp|c)$/i.test(fn) || fn === 'library.properties') {
              const content = fs.readFileSync(fp, 'utf8');
              files.push({ name: fn, content });
              if (/\.(h|hpp)$/i.test(fn)) headers.push(fn);
            }
          }
          if (headers.length > 0) {
            out.push({
              id: `custom_${ent.name.toLowerCase()}`,
              name: ent.name,
              version: '1.0.0',
              author: 'Custom',
              category: 'Custom',
              headers,
              simStatus: 'SIMULATED',
              descriptionMs: `Library tersuai dalam folder ${ent.name}`,
              descriptionEn: `Custom library in folder ${ent.name}`,
              installed: true,
              isCustomCreated: true,
              folderPath: folder,
              files,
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
    const rawSlug = String(payload?.folderName || payload?.lib?.name || 'CustomLib')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/^_+|_+$/g, '') || 'CustomLib';
    const libDir = path.join(libsDir, rawSlug);
    fs.mkdirSync(libDir, { recursive: true });
    const lib = payload?.lib || {};
    const files = Array.isArray(lib.files) ? lib.files : [];
    for (const f of files) {
      const safeName = path.basename(String(f.name || 'lib.h'));
      fs.writeFileSync(path.join(libDir, safeName), String(f.content ?? ''), 'utf8');
    }
    const hasProps = files.some((f) => String(f.name).toLowerCase() === 'library.properties');
    if (!hasProps) {
      const props = [
        `name=${lib.name || rawSlug}`,
        `version=${lib.version || '1.0.0'}`,
        `author=${lib.author || 'ArduinoSim User'}`,
        `maintainer=${lib.author || 'ArduinoSim User'}`,
        `sentence=${lib.descriptionEn || lib.descriptionMs || 'Custom Arduino Library'}`,
        `paragraph=${lib.descriptionEn || lib.descriptionMs || 'Created in ArduinoSim Droid'}`,
        `category=${lib.category || 'Other'}`,
        `architectures=*`,
      ].join('\n');
      fs.writeFileSync(path.join(libDir, 'library.properties'), props, 'utf8');
    }
    const metaToSave = { ...lib, folderPath: libDir };
    fs.writeFileSync(
      path.join(libDir, '.arduinosim.lib.json'),
      JSON.stringify(metaToSave, null, 2),
      'utf8'
    );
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

  ipcMain.handle('serial:get-diagnostics', async () => {
    const [bin, ports] = await Promise.all([resolveArduinoCliBinary(), listNativeSerialPorts()]);
    const installedCores = await listInstalledArduinoCores(bin);
    return {
      cliAvailable: Boolean(bin),
      cliPath: bin || null,
      portCount: ports.length,
      missingDriverDevices: cachedMissingDrivers,
      installedCores,
    };
  });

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

    const sendProgress = (line) => {
      try {
        if (!ev.sender.isDestroyed()) {
          ev.sender.send('serial:core-progress', { coreId: cleanCore, line });
        }
      } catch {
        // ignore closed window
      }
    };

    // Pastikan config arduino-cli mempunyai URL board ESP32/ESP8266/RP2040
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true, onProgress: sendProgress });
    const env = await buildArduinoCliEnv(dataDir);
    await runExecFile(bin, ['config', 'init'], { timeout: 10000, env });
    await runExecFile(
      bin,
      ['config', 'add', 'board_manager.additional_urls', ...ADDITIONAL_BOARD_URLS.split(',')],
      { timeout: 10000, env }
    );

    sendProgress(`Mengemas kini indeks board untuk ${cleanCore}...`);
    await runSpawnStream(
      bin,
      ['core', 'update-index', '--additional-urls', ADDITIONAL_BOARD_URLS],
      { timeout: 240000, env },
      sendProgress
    );

    sendProgress(`Memuat turun & memasang core ${cleanCore}...`);
    const res = await runSpawnStream(
      bin,
      ['core', 'install', cleanCore, '--additional-urls', ADDITIONAL_BOARD_URLS],
      { timeout: 1200000, env },
      sendProgress
    );
    const installedCores = await listInstalledArduinoCores(bin);
    return {
      success: res.ok,
      stdout: res.stdout,
      stderr: res.stderr,
      installedCores,
    };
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
    return compileOrUploadWithArduinoCli({
      fqbn: payload?.fqbn,
      sketchName: payload?.sketchName,
      files: payload?.files,
      port: payload?.port,
      doUpload: true,
      onProgress: makeCompileProgressSender(ev, payload?.fqbn),
    });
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
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
  // Seed bundled esp32:esp32 core into space-free writable AppData in background immediately
  setTimeout(() => {
    const bundled = getBundledArduinoDataDir();
    const managed = getManagedArduinoDataDir();
    const needsSeed =
      hasCoreInDataDir(bundled, 'esp32', 'esp32') &&
      (!hasCoreInDataDir(managed, 'esp32', 'esp32') || !fs.existsSync(path.join(managed, SEED_MARKER_FILE))) &&
      (!isDirWritable(bundled) || /\s/.test(bundled));
    if (needsSeed) {
      void syncBundledDataToManaged();
    }
  }, 250);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
