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

async function listNativeSerialPorts() {
  const ports = [];
  if (process.platform === 'win32') {
    const psScript = [
      '$ErrorActionPreference="SilentlyContinue"',
      '$items = Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match "\\(COM\\d+\\)" } | Select-Object Name, Manufacturer, PNPDeviceID',
      'if ($items) { $items | ConvertTo-Json -Compress }',
    ].join('; ');
    const res = await runExecFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { timeout: 6000 });
    if (res.ok && res.stdout.trim()) {
      try {
        const parsed = JSON.parse(res.stdout.trim());
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of arr) {
          const name = String(item.Name || '');
          const m = name.match(/\((COM\d+)\)/i);
          if (!m) continue;
          const portPath = m[1].toUpperCase();
          const pnp = String(item.PNPDeviceID || '');
          const vidMatch = pnp.match(/VID_([0-9A-Fa-f]{4})/i);
          const pidMatch = pnp.match(/PID_([0-9A-Fa-f]{4})/i);
          ports.push({
            id: `os:${portPath}`,
            portPath,
            label: `${portPath} — ${name.replace(/\s*\(COM\d+\)\s*$/i, '').trim() || 'USB Serial'}`,
            manufacturer: item.Manufacturer ? String(item.Manufacturer) : undefined,
            vendorId: vidMatch ? parseInt(vidMatch[1], 16) : undefined,
            productId: pidMatch ? parseInt(pidMatch[1], 16) : undefined,
            source: 'ELECTRON_OS',
          });
        }
      } catch {
        // fallback below
      }
    }
    if (ports.length === 0) {
      const regRes = await runExec('reg query HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM', { timeout: 4000 });
      if (regRes.stdout) {
        const lines = regRes.stdout.split(/\r?\n/);
        for (const ln of lines) {
          const m = ln.match(/\b(COM\d+)\b/i);
          if (m) {
            const portPath = m[1].toUpperCase();
            if (!ports.some((p) => p.portPath === portPath)) {
              ports.push({
                id: `os:${portPath}`,
                portPath,
                label: `${portPath} — Serial Port`,
                source: 'ELECTRON_OS',
              });
            }
          }
        }
      }
    }
    return ports;
  }

  if (process.platform === 'darwin') {
    try {
      const devs = fs.readdirSync('/dev').filter((d) => /^cu\.(usb|wchusb|SLAB)/i.test(d));
      for (const d of devs) {
        const full = `/dev/${d}`;
        ports.push({
          id: `os:${full}`,
          portPath: full,
          label: `${full} — USB Serial`,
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
        portPath: full,
        label: `${full} — USB Serial`,
        source: 'ELECTRON_OS',
      });
    }
  } catch {
    // ignore
  }
  return ports;
}

async function resolveArduinoCliBinary() {
  const candidates =
    process.platform === 'win32'
      ? [
          'arduino-cli.exe',
          'arduino-cli',
          path.join(process.env.LOCALAPPDATA || '', 'Programs', 'arduino-cli', 'arduino-cli.exe'),
          'C:\\Program Files\\Arduino CLI\\arduino-cli.exe',
        ]
      : ['arduino-cli', '/usr/local/bin/arduino-cli', path.join(os.homedir(), 'bin', 'arduino-cli')];

  for (const bin of candidates) {
    if (!bin) continue;
    const res = await runExecFile(bin, ['version'], { timeout: 3000 });
    if (res.ok) return bin;
  }
  return null;
}

async function compileOrUploadWithArduinoCli({ fqbn, files, port, doUpload }) {
  const bin = await resolveArduinoCliBinary();
  if (!bin) {
    return {
      available: false,
      success: false,
      stderr: 'arduino-cli tidak ditemui pada sistem.',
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

    return {
      available: true,
      success: proc.ok,
      hex,
      binBase64,
      binOffset,
      fileName,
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
    const hint = preferredSerialPortHint.toLowerCase();
    const matched = hint
      ? portList.find(
          (p) =>
            String(p.portName || '').toLowerCase() === hint ||
            String(p.displayName || '').toLowerCase().includes(hint) ||
            String(p.portId || '').toLowerCase() === hint
        )
      : null;
    callback((matched || portList[0]).portId);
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
    preferredSerialPortHint = String(portHint || '');
    return { ok: true };
  });

  ipcMain.handle('serial:has-arduino-cli', async () => {
    const bin = await resolveArduinoCliBinary();
    return Boolean(bin);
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
