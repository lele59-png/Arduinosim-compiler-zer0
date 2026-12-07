const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { execFile, exec, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.zer0.arduinosimdroid');
}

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

function getManagedArduinoDataDir() {
  const base = process.env.LOCALAPPDATA || app.getPath('userData');
  return path.join(base, 'ArduinoSimDroid', 'arduino-data');
}

function getManagedArduinoDownloadsDir() {
  const base = process.env.LOCALAPPDATA || app.getPath('userData');
  const dir = path.join(base, 'ArduinoSimDroid', 'arduino-downloads');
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
          stderr += '\nMasa tamat semasa memasang board core.';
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
const SEED_MARKER_FILE = '.seeded-esp32-v1';

async function syncBundledDataToManaged() {
  if (activeSeedPromise) return activeSeedPromise;
  activeSeedPromise = (async () => {
    const bundled = getBundledArduinoDataDir();
    const managed = getManagedArduinoDataDir();
    if (!hasCoreInDataDir(bundled, 'esp32', 'esp32')) return false;
    if (hasCoreInDataDir(managed, 'esp32', 'esp32') && fs.existsSync(path.join(managed, SEED_MARKER_FILE))) {
      return true;
    }
    fs.mkdirSync(managed, { recursive: true });
    if (process.platform === 'win32') {
      await new Promise((resolve) => {
        execFile(
          'robocopy.exe',
          [bundled, managed, '/E', '/MT:8', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'],
          { timeout: 180000 },
          () => resolve(true)
        );
      });
    }
    if (!hasCoreInDataDir(managed, 'esp32', 'esp32')) {
      fs.cpSync(bundled, managed, { recursive: true, force: true });
    }
    if (hasCoreInDataDir(managed, 'esp32', 'esp32')) {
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

async function resolveArduinoCliDataDir({ requireWrite = false } = {}) {
  const bundled = getBundledArduinoDataDir();
  const managed = getManagedArduinoDataDir();
  const systemDir = getSystemArduino15Dir();
  const bundledHasEsp = hasCoreInDataDir(bundled, 'esp32', 'esp32');
  const managedReady =
    hasCoreInDataDir(managed, 'esp32', 'esp32') &&
    (!bundledHasEsp || fs.existsSync(path.join(managed, SEED_MARKER_FILE)));

  if (managedReady) {
    return managed;
  }
  if (bundledHasEsp) {
    if (requireWrite && !isDirWritable(bundled)) {
      const ok = await syncBundledDataToManaged();
      if (ok) return managed;
    }
    return bundled;
  }
  if (hasCoreInDataDir(systemDir, 'esp32', 'esp32')) {
    return systemDir;
  }
  fs.mkdirSync(managed, { recursive: true });
  return managed;
}

function buildArduinoCliEnv(dataDir) {
  return {
    ...process.env,
    ARDUINO_DIRECTORIES_DATA: dataDir,
    ARDUINO_DIRECTORIES_DOWNLOADS: getManagedArduinoDownloadsDir(),
    ARDUINO_DIRECTORIES_USER: getArduinoSimStorageDir(),
    ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS: ADDITIONAL_BOARD_URLS,
  };
}

async function listInstalledArduinoCores(bin) {
  if (!bin) return [];
  const dataDir = await resolveArduinoCliDataDir({ requireWrite: false });
  const env = buildArduinoCliEnv(dataDir);
  const res = await runExecFile(bin, ['core', 'list', '--format', 'json'], { timeout: 15000, env });
  const detected = new Set();
  if (res.ok && res.stdout) {
    try {
      const parsed = JSON.parse(res.stdout);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.platforms) ? parsed.platforms : [];
      for (const p of arr) {
        const id = String(p?.id || '').trim();
        if (id) detected.add(id);
      }
    } catch {
      // fall through to folder check
    }
  }
  if (hasCoreInDataDir(dataDir, 'esp32', 'esp32')) {
    detected.add('esp32:esp32');
  }
  if (hasCoreInDataDir(dataDir, 'arduino', 'avr')) {
    detected.add('arduino:avr');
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

  const USB_BOARD_VIDS = new Set([0x10c4, 0x1a86, 0x303a, 0x2341, 0x2a03, 0x0403, 0x2e8a]);
  const list = Array.from(byPort.values());
  list.sort((a, b) => {
    const aUsb = a.vendorId && USB_BOARD_VIDS.has(a.vendorId) ? 0 : 1;
    const bUsb = b.vendorId && USB_BOARD_VIDS.has(b.vendorId) ? 0 : 1;
    if (aUsb !== bUsb) return aUsb - bUsb;
    const aBt = /bluetooth/i.test(a.label || '') ? 1 : 0;
    const bBt = /bluetooth/i.test(b.label || '') ? 1 : 0;
    if (aBt !== bBt) return aBt - bBt;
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

async function resolveArduinoCliBinary() {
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
    if (res.ok) return bin;
  }

  if (process.platform === 'win32') {
    const whereRes = await runExec('where arduino-cli', { timeout: 2500 });
    if (whereRes.ok && whereRes.stdout.trim()) {
      const first = whereRes.stdout.trim().split(/\r?\n/)[0].trim();
      if (first && fs.existsSync(first)) return first;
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

async function compileOrUploadWithArduinoCli({ fqbn, files, port, doUpload }) {
  const bin = await resolveArduinoCliBinary();
  if (!bin) {
    return {
      available: false,
      success: false,
      stderr:
        'arduino-cli tidak ditemui pada PC ini. Sila pasang arduino-cli atau Arduino IDE 2.x (mengandungi arduino-cli terbina dalam).',
    };
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arduinosim-'));
  try {
    const sketchDir = path.join(tmpDir, 'sketch');
    const buildDir = path.join(tmpDir, 'build');
    fs.mkdirSync(sketchDir, { recursive: true });
    fs.mkdirSync(buildDir, { recursive: true });
    (files || []).forEach((f, idx) => {
      const safeName = idx === 0 ? 'sketch.ino' : path.basename(String(f.name || `tab_${idx}.h`));
      fs.writeFileSync(path.join(sketchDir, safeName), String(f.content || ''), 'utf8');
    });

    const libsDir = getArduinoSimLibrariesDir();
    const args = [
      'compile',
      '--fqbn',
      fqbn || 'arduino:avr:uno',
      '--libraries',
      libsDir,
      '--output-dir',
      buildDir,
    ];
    if (doUpload && port) {
      args.push('--upload', '-p', port);
    }
    args.push(sketchDir);

    let dataDir = await resolveArduinoCliDataDir({ requireWrite: false });
    let proc = await runExecFile(bin, args, { timeout: 300000, env: buildArduinoCliEnv(dataDir) });
    if (
      !proc.ok &&
      dataDir === getBundledArduinoDataDir() &&
      /access is denied|permission denied|read-only|inventory\.yaml/i.test(String(proc.stderr || ''))
    ) {
      const seeded = await syncBundledDataToManaged();
      if (seeded) {
        dataDir = getManagedArduinoDataDir();
        proc = await runExecFile(bin, args, { timeout: 300000, env: buildArduinoCliEnv(dataDir) });
      }
    }
    let hex = null;
    let binBase64 = null;
    let binOffset = 0x10000;
    let fileName = null;

    if (fs.existsSync(buildDir)) {
      const built = fs.readdirSync(buildDir).sort();
      for (const fn of built) {
        const fp = path.join(buildDir, fn);
        if (fn.endsWith('.ino.hex') || (fn.endsWith('.hex') && !fn.endsWith('.with_bootloader.hex'))) {
          hex = fs.readFileSync(fp, 'utf8');
          fileName = fn;
        } else if (fn.endsWith('.merged.bin')) {
          binBase64 = fs.readFileSync(fp).toString('base64');
          binOffset = 0x0;
          fileName = fn;
          break;
        } else if (fn.endsWith('.ino.bin') && !binBase64) {
          binBase64 = fs.readFileSync(fp).toString('base64');
          binOffset = 0x10000;
          fileName = fn;
        }
      }
    }

    const missingCore = proc.ok ? null : extractMissingCoreFromStderr(proc.stderr, fqbn);

    return {
      available: true,
      success: proc.ok,
      hex,
      binBase64,
      binOffset,
      fileName,
      missingCore,
      stdout: proc.stdout,
      stderr: proc.stderr,
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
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
    const dataDir = await resolveArduinoCliDataDir({ requireWrite: true });
    const env = buildArduinoCliEnv(dataDir);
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

  ipcMain.handle('serial:compile-sketch', async (_ev, payload) => {
    return compileOrUploadWithArduinoCli({
      fqbn: payload?.fqbn,
      files: payload?.files,
      doUpload: false,
    });
  });

  ipcMain.handle('serial:upload-sketch', async (_ev, payload) => {
    return compileOrUploadWithArduinoCli({
      fqbn: payload?.fqbn,
      files: payload?.files,
      port: payload?.port,
      doUpload: true,
    });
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
  // Seed bundled esp32:esp32 core into writable AppData in background if app is in read-only Program Files
  setTimeout(() => {
    const bundled = getBundledArduinoDataDir();
    const managed = getManagedArduinoDataDir();
    if (
      hasCoreInDataDir(bundled, 'esp32', 'esp32') &&
      !hasCoreInDataDir(managed, 'esp32', 'esp32') &&
      !isDirWritable(bundled)
    ) {
      void syncBundledDataToManaged();
    }
  }, 3000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
