const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { execFile, exec } = require('child_process');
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

const ADDITIONAL_BOARD_URLS = [
  'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
  'https://arduino.esp8266.com/stable/package_esp8266com_index.json',
  'https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json',
].join(',');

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
            /cp210|ch34|ch910|uart|usb.?serial|esp32|jtag/i.test(name))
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

    const args = ['compile', '--fqbn', fqbn || 'arduino:avr:uno', '--output-dir', buildDir];
    if (doUpload && port) {
      args.push('--upload', '-p', port);
    }
    args.push(sketchDir);

    const proc = await runExecFile(bin, args, { timeout: 120000 });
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
    return {
      cliAvailable: Boolean(bin),
      cliPath: bin || null,
      portCount: ports.length,
      missingDriverDevices: cachedMissingDrivers,
    };
  });

  ipcMain.handle('serial:install-core', async (_ev, coreId) => {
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
    await runExecFile(bin, ['core', 'update-index', '--additional-urls', ADDITIONAL_BOARD_URLS], {
      timeout: 120000,
    });
    const res = await runExecFile(
      bin,
      ['core', 'install', cleanCore, '--additional-urls', ADDITIONAL_BOARD_URLS],
      { timeout: 300000 }
    );
    return {
      success: res.ok,
      stdout: res.stdout,
      stderr: res.stderr,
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
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
