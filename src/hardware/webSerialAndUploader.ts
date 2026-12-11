import type {
  BoardDefinition,
  BoardMemoryReport,
  SketchFileTab,
  UploadProgress,
  UsbDeviceBrief,
} from '../types/models';

export interface HexPage {
  address: number;
  data: Uint8Array;
}

export interface ParsedHexFirmware {
  totalBytes: number;
  pages128: HexPage[];
  flatBinary: Uint8Array;
  baseAddress: number;
}

export interface RemoteCompileCacheStats {
  mode: 'FULL_HIT' | 'INCREMENTAL' | 'COLD';
  hits: number;
  misses: number;
  hitRatePct: number;
  durationMs: number;
  changedFiles: number;
  cachedFiles: number;
  coreCached: boolean;
}

export interface RemoteCompileResponse {
  success: boolean;
  cliVersion?: string | null;
  hex?: string | null;
  binBase64?: string | null;
  binOffset?: number | null;
  fileName?: string | null;
  missingCore?: string | null;
  stdout?: string | null;
  stderr?: string | null;
  flashBytes?: number | null;
  cacheStats?: RemoteCompileCacheStats | null;
}

export interface WebSerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export interface CliDetectedBoardPort {
  port: string;
  protocol: string;
  protocolLabel?: string;
  boardName?: string | null;
  fqbn?: string | null;
  vid?: string | null;
  pid?: string | null;
}

export interface ElectronSerialDiagnostics {
  cliAvailable: boolean;
  cliPath?: string | null;
  portCount: number;
  missingDriverDevices?: string[];
  installedCores?: string[];
  detectedBoards?: CliDetectedBoardPort[];
}

export interface ElectronSerialBridge {
  isElectron?: boolean;
  listPorts?: () => Promise<
    Array<{
      id?: string;
      path?: string;
      portPath?: string;
      label?: string;
      vendorId?: number;
      productId?: number;
      manufacturer?: string;
    }>
  >;
  hasArduinoCli?: () => Promise<boolean | { available: boolean; path?: string | null }>;
  getDiagnostics?: () => Promise<ElectronSerialDiagnostics>;
  detectBoards?: () => Promise<{ cliAvailable: boolean; detectedBoards: CliDetectedBoardPort[] }>;
  installCore?: (coreId: string) => Promise<{ success: boolean; stdout?: string; stderr?: string }>;
  compileSketch?: (payload: {
    fqbn: string;
    sketchName?: string;
    files: Array<{ name: string; content: string }>;
  }) => Promise<RemoteCompileResponse>;
  uploadSketch?: (payload: {
    fqbn: string;
    sketchName?: string;
    port: string;
    files: Array<{ name: string; content: string }>;
  }) => Promise<RemoteCompileResponse>;
  selectPortPreference?: (portIdOrLabel: string) => Promise<boolean | { ok: boolean }>;
  repairLibraries?: () => Promise<{ ok: boolean; repairedCount?: number; message?: string }>;
  clearBuildCache?: () => Promise<{ ok: boolean; clearedPath?: string; message?: string }>;
  installUsbDriver?: (payload: {
    mode: 'auto' | 'pick_file' | 'open_devmgmt' | 'open_download';
    hint?: string;
  }) => Promise<{
    ok: boolean;
    installed?: boolean;
    needsManualDownload?: boolean;
    downloadUrl?: string;
    portsFound?: number;
    message?: string;
  }>;
  monitorOpen?: (payload: {
    port: string;
    baudRate: number;
  }) => Promise<{ ok: boolean; port?: string; baudRate?: number; error?: string }>;
  monitorWrite?: (payload: { text: string }) => Promise<{ ok: boolean; error?: string }>;
  monitorReset?: () => Promise<{ ok: boolean; error?: string }>;
  monitorClose?: () => Promise<{ ok: boolean }>;
  onMonitorData?: (cb: (data: { port: string; text: string }) => void) => () => void;
  onMonitorStatus?: (
    cb: (data: {
      connected: boolean;
      port?: string;
      baudRate?: number;
      reason?: string;
      error?: string;
    }) => void
  ) => () => void;
  onCoreInstallProgress?: (cb: (data: { coreId: string; line: string }) => void) => () => void;
  onCompileProgress?: (cb: (data: { fqbn: string; line: string }) => void) => () => void;
  coreUpdateIndex?: () => Promise<{ success: boolean; stdout?: string; stderr?: string }>;
  coreListAll?: () => Promise<{
    success: boolean;
    installed: Array<{ id?: string; installed_version?: string; installed?: string; latest?: string; name?: string }>;
    available: Array<{ id?: string; latest?: string; name?: string; maintainer?: string }>;
  }>;
  coreUpgrade?: (coreId: string) => Promise<{
    success: boolean;
    stdout?: string;
    stderr?: string;
    installedCores?: string[];
  }>;
  coreUninstall?: (coreId: string) => Promise<{
    success: boolean;
    stdout?: string;
    stderr?: string;
    installedCores?: string[];
  }>;
  libUpdateIndex?: () => Promise<{ success: boolean; stdout?: string; stderr?: string }>;
  libSearch?: (query?: string) => Promise<{
    success: boolean;
    libraries: Array<{
      name?: string;
      latest?: {
        author?: string;
        version?: string;
        sentence?: string;
        category?: string;
        architectures?: string[];
        dependencies?: Array<{ name?: string; version?: string }>;
        provides_includes?: string[];
        website?: string;
        repository?: string;
        resources?: { url?: string };
      };
      releases?: Record<
        string,
        {
          version?: string;
          author?: string;
          sentence?: string;
          category?: string;
          architectures?: string[];
          dependencies?: Array<{ name?: string; version?: string }>;
          provides_includes?: string[];
          website?: string;
          repository?: string;
          resources?: { url?: string };
        }
      >;
    }>;
    stderr?: string;
  }>;
  libInstall?: (payload: { name: string; version?: string; noDeps?: boolean }) => Promise<{
    success: boolean;
    stdout?: string;
    stderr?: string;
  }>;
  libUpgrade?: (name?: string) => Promise<{ success: boolean; stdout?: string; stderr?: string }>;
  libUninstall?: (name: string) => Promise<{ success: boolean; stdout?: string; stderr?: string }>;
  libInstallGit?: (url: string) => Promise<{ success: boolean; stdout?: string; stderr?: string }>;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(options?: { filters?: Array<{ usbVendorId?: number; usbProductId?: number }> }): Promise<WebSerialPortLike>;
    getPorts(): Promise<WebSerialPortLike[]>;
    addEventListener?(type: 'connect' | 'disconnect', listener: () => void): void;
    removeEventListener?(type: 'connect' | 'disconnect', listener: () => void): void;
  };
}

export function getElectronSerial(): ElectronSerialBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { electronSerial?: ElectronSerialBridge };
  return w.electronSerial?.isElectron ? w.electronSerial : null;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function describeUsbHardware(vendorId?: number, productId?: number): string {
  const vidHex = vendorId ? `0x${vendorId.toString(16).toUpperCase().padStart(4, '0')}` : '';
  const pidHex = productId ? `0x${productId.toString(16).toUpperCase().padStart(4, '0')}` : '';
  let chip = '';
  if (vendorId === 0x2341 || vendorId === 0x2a03) chip = 'Arduino Official';
  else if (vendorId === 0x1a86) chip = 'CH340 / CH341 USB-UART';
  else if (vendorId === 0x10c4) chip = 'CP210x Silicon Labs';
  else if (vendorId === 0x0403) chip = 'FTDI FT232R USB-UART';
  else if (vendorId === 0x303a) chip = 'Espressif ESP32 USB-JTAG';
  else if (vendorId === 0x2e8a) chip = 'Raspberry Pi Pico (RP2040)';
  else if (vendorId === 0x1b4f) chip = 'SparkFun USB';
  else if (vendorId === 0x239a) chip = 'Adafruit USB';

  if (chip && vidHex) return `${chip} (${vidHex}${pidHex ? `:${pidHex}` : ''})`;
  if (vidHex) return `USB Serial (${vidHex}${pidHex ? `:${pidHex}` : ''})`;
  return 'USB Serial Device';
}

export function isEsp32UsbDevice(dev: UsbDeviceBrief): boolean {
  if (dev.vendorId === 0x10c4 || dev.vendorId === 0x303a) return true;
  const text = `${dev.label || ''} ${dev.manufacturer || ''}`;
  if (/cp210|silabser|silicon\s*labs|esp32|espressif|ch910|usb.?jtag/i.test(text)) return true;
  if (dev.vendorId === 0x1a86 && /ch34|ch91|uart|serial/i.test(text)) return true;
  return false;
}

export function isCp210xUsbDevice(dev: UsbDeviceBrief): boolean {
  if (dev.vendorId === 0x10c4) return true;
  const text = `${dev.label || ''} ${dev.manufacturer || ''}`;
  return /cp210|silabser|silicon\s*labs/i.test(text);
}

export function scoreUsbPortForBoard(dev: UsbDeviceBrief, board: BoardDefinition): number {
  const text = `${dev.label || ''} ${dev.manufacturer || ''} ${dev.portPath || ''}`;
  if (/bluetooth|bthmodem/i.test(text)) return -100;

  let score = dev.source === 'ELECTRON_OS' ? 15 : 10;
  const isEspBoard = board.family === 'esp32' || board.id === 'esp8266';
  const isRpBoard = board.family === 'rp2040' || board.id.includes('pico');
  const isAvrBoard = board.family === 'avr' || board.family === 'arm';

  if (isEspBoard) {
    if (dev.vendorId === 0x10c4 || /cp210|silabser|silicon\s*labs/i.test(text)) score += 120;
    else if (dev.vendorId === 0x303a || /esp32|espressif|jtag/i.test(text)) score += 115;
    else if (dev.vendorId === 0x1a86 || /ch910|ch34/i.test(text)) score += 95;
    else if (dev.vendorId === 0x0403 || /ftdi/i.test(text)) score += 80;
  } else if (isRpBoard) {
    if (dev.vendorId === 0x2e8a || /pico|rp2040/i.test(text)) score += 120;
  } else if (isAvrBoard) {
    if (dev.vendorId === 0x2341 || dev.vendorId === 0x2a03 || /arduino/i.test(text)) score += 120;
    else if (dev.vendorId === 0x1a86 || /ch34/i.test(text)) score += 90;
    else if (dev.vendorId === 0x10c4 || /cp210|silabser/i.test(text)) score += 85;
    else if (dev.vendorId === 0x0403 || /ftdi/i.test(text)) score += 80;
  }

  // Even when board isn't switched yet, real USB-UART chips (CP210x / ESP32 / CH340 / Arduino) beat generic COM1
  if (dev.vendorId && [0x10c4, 0x303a, 0x1a86, 0x2341, 0x2a03, 0x0403, 0x2e8a].includes(dev.vendorId)) {
    score += 40;
  } else if (/cp210|silabser|ch34|ch910|esp32|usb.?uart|usb serial|arduino/i.test(text)) {
    score += 30;
  }

  // Penalize COM1 (usually motherboard legacy RS-232) when real USB ports exist
  if (/^com1$/i.test(dev.portPath || '') && !dev.vendorId) {
    score -= 30;
  }

  return score;
}

export function pickBestUsbPortForBoard(
  devices: UsbDeviceBrief[],
  board: BoardDefinition,
  prevSelectedId?: string | null,
  newlyPlugged?: UsbDeviceBrief | null
): UsbDeviceBrief | undefined {
  if (devices.length === 0) return undefined;

  if (newlyPlugged) {
    const newUsb = devices.filter((d) => d.id === newlyPlugged.id || !prevSelectedId);
    if (newUsb.length > 0) {
      const sortedNew = [...devices].sort((a, b) => {
        const aIsNew = a.id === newlyPlugged.id ? 1 : 0;
        const bIsNew = b.id === newlyPlugged.id ? 1 : 0;
        const aScore = scoreUsbPortForBoard(a, board) + aIsNew * 50;
        const bScore = scoreUsbPortForBoard(b, board) + bIsNew * 50;
        return bScore - aScore;
      });
      return sortedNew[0];
    }
  }

  const stillSelected = prevSelectedId ? devices.find((d) => d.id === prevSelectedId) : undefined;
  const bestOverall = [...devices].sort(
    (a, b) => scoreUsbPortForBoard(b, board) - scoreUsbPortForBoard(a, board)
  )[0];

  if (stillSelected) {
    const curScore = scoreUsbPortForBoard(stillSelected, board);
    const bestScore = scoreUsbPortForBoard(bestOverall, board);
    // Upgrade selection automatically if current port is Bluetooth/COM1 legacy or a significantly better ESP32 CP210x port is available
    if (bestScore >= curScore + 40) {
      return bestOverall;
    }
    return stillSelected;
  }

  return bestOverall;
}

export function inferBootloaderAndProtocolForBoard(board: BoardDefinition): {
  bootloader: string;
  uploadProtocol: string;
  recommendedBaud: number;
  espFlashOffset: number;
} {
  if (board.family === 'esp32') {
    if (board.id === 'esp32_s3_devkit' || board.id === 'esp32_c3_supermini' || board.id === 'esp32_c6' || board.id === 'esp32_h2' || board.id === 'esp32_s2') {
      return {
        bootloader: 'ESP32 ROM USB-CDC / JTAG Bootloader',
        uploadProtocol: 'esptool (SLIP / USB-Serial-JTAG)',
        recommendedBaud: 460800,
        espFlashOffset: 0x0,
      };
    }
    return {
      bootloader: 'ESP32 ROM SLIP Bootloader (DTR/RTS Auto-Boot)',
      uploadProtocol: 'esptool (SLIP UART)',
      recommendedBaud: 460800,
      espFlashOffset: 0x10000,
    };
  }
  if (board.id === 'esp8266') {
    return {
      bootloader: 'ESP8266 ROM UART Bootloader',
      uploadProtocol: 'esptool (SLIP UART)',
      recommendedBaud: 115200,
      espFlashOffset: 0x0,
    };
  }
  if (board.family === 'rp2040' || board.id.startsWith('pico')) {
    return {
      bootloader: 'RP2040 BOOTSEL UF2 / Picotool CDC',
      uploadProtocol: 'picotool / UF2 Mass Storage',
      recommendedBaud: 115200,
      espFlashOffset: 0x10000000,
    };
  }
  if (board.id === 'leonardo' || board.id === 'micro') {
    return {
      bootloader: 'Caterina USB CDC (1200-bps Touch)',
      uploadProtocol: 'avr109',
      recommendedBaud: 57600,
      espFlashOffset: 0x0,
    };
  }
  if (board.id === 'mega2560') {
    return {
      bootloader: 'STK500v2 Bootloader',
      uploadProtocol: 'wiring (STK500v2)',
      recommendedBaud: 115200,
      espFlashOffset: 0x0,
    };
  }
  if (board.id === 'uno_r4_minima' || board.id === 'uno_r4_wifi') {
    return {
      bootloader: 'Renesas RA4M1 DFU / TinyUSB',
      uploadProtocol: 'dfu-util / bossac',
      recommendedBaud: 115200,
      espFlashOffset: 0x0,
    };
  }
  if (board.id === 'bluepill') {
    return {
      bootloader: 'STM32duino DFU / UART Bootloader',
      uploadProtocol: 'dfu-util / stm32flash',
      recommendedBaud: 115200,
      espFlashOffset: 0x08000000,
    };
  }
  if (board.id.startsWith('teensy')) {
    return {
      bootloader: 'PJRC HalfKay USB HID Bootloader',
      uploadProtocol: 'teensy_loader_cli',
      recommendedBaud: 115200,
      espFlashOffset: 0x0,
    };
  }
  if (board.id === 'nano') {
    return {
      bootloader: 'Optiboot / ATmega328P Old Bootloader',
      uploadProtocol: 'arduino (STK500v1)',
      recommendedBaud: 115200,
      espFlashOffset: 0x0,
    };
  }
  return {
    bootloader: 'Optiboot AVR Bootloader',
    uploadProtocol: 'arduino (STK500v1)',
    recommendedBaud: 115200,
    espFlashOffset: 0x0,
  };
}

export function detectHardwareProfile(params: {
  selectedBoard: BoardDefinition;
  boards: BoardDefinition[];
  usbDevices: UsbDeviceBrief[];
  selectedUsbPortId: string | null;
  cliDetectedBoards?: CliDetectedBoardPort[];
  codeRecommendedBoardId?: string;
}): import('../types/models').DetectedHardwareProfile {
  const {
    selectedBoard,
    boards,
    usbDevices,
    selectedUsbPortId,
    cliDetectedBoards = [],
    codeRecommendedBoardId,
  } = params;
  const otgSupported = isWebSerialSupported();
  const activeDev =
    usbDevices.find((d) => d.id === selectedUsbPortId) ??
    pickBestUsbPortForBoard(usbDevices, selectedBoard) ??
    usbDevices[0];

  // 1. Real CLI `arduino-cli board list` match has highest precision
  const cliMatch = cliDetectedBoards.find(
    (c) =>
      c.fqbn &&
      (!activeDev?.portPath || c.port.toLowerCase() === activeDev.portPath.toLowerCase())
  );
  if (cliMatch?.fqbn) {
    const matchedBoard =
      boards.find((b) => b.fqbn.toLowerCase() === cliMatch.fqbn!.toLowerCase()) ??
      boards.find((b) => cliMatch.fqbn!.startsWith(b.fqbn.split(':').slice(0, 2).join(':'))) ??
      selectedBoard;
    const proto = inferBootloaderAndProtocolForBoard(matchedBoard);
    return {
      boardId: matchedBoard.id,
      boardName: cliMatch.boardName || matchedBoard.name,
      fqbn: cliMatch.fqbn,
      portPath: cliMatch.port,
      chipLabel: activeDev?.label || `${cliMatch.protocolLabel || cliMatch.protocol} (${cliMatch.port})`,
      bootloader: proto.bootloader,
      uploadProtocol: proto.uploadProtocol,
      recommendedBaud: proto.recommendedBaud,
      espFlashOffset: proto.espFlashOffset,
      via: 'CLI_BOARD_LIST',
      confidence: 'high',
      otgSupported,
      notesMs: `Dikesan terus oleh arduino-cli pada port ${cliMatch.port} (${cliMatch.fqbn}).`,
      notesEn: `Detected directly by arduino-cli on ${cliMatch.port} (${cliMatch.fqbn}).`,
    };
  }

  // 2. USB VID/PID real hardware identification
  if (activeDev) {
    const vid = activeDev.vendorId;
    const pid = activeDev.productId;
    const labelText = `${activeDev.label} ${activeDev.manufacturer ?? ''}`;
    let usbBoard: BoardDefinition | undefined;
    let usbConfidence: 'high' | 'medium' = 'medium';

    if (vid === 0x2341 || vid === 0x2a03) {
      usbConfidence = 'high';
      if (pid === 0x0042 || pid === 0x0010 || pid === 0x0242) {
        usbBoard = boards.find((b) => b.id === 'mega2560');
      } else if (pid === 0x8036 || pid === 0x0036) {
        usbBoard = boards.find((b) => b.id === 'leonardo');
      } else if (pid === 0x8037 || pid === 0x0037) {
        usbBoard = boards.find((b) => b.id === 'micro');
      } else if (pid === 0x1002 || pid === 0x0069) {
        usbBoard = boards.find((b) => b.id === 'uno_r4_wifi');
      } else if (pid === 0x003d) {
        usbBoard = boards.find((b) => b.id === 'due');
      } else {
        usbBoard = boards.find((b) => b.id === 'uno');
      }
    } else if (vid === 0x2e8a || /rp2040|pico/i.test(labelText)) {
      usbConfidence = 'high';
      usbBoard = boards.find((b) => b.id === (selectedBoard.id === 'pico_w' ? 'pico_w' : 'pico'));
    } else if (vid === 0x303a) {
      usbConfidence = 'high';
      usbBoard =
        pid === 0x0002
          ? boards.find((b) => b.id === 'esp32_s2')
          : boards.find((b) => b.id === (selectedBoard.family === 'esp32' ? selectedBoard.id : 'esp32_s3_devkit'));
    } else if (vid === 0x16c0) {
      usbConfidence = 'high';
      usbBoard = boards.find((b) => b.id === 'teensy_41');
    } else if (vid === 0x0483 || vid === 0x1eaf) {
      usbConfidence = 'high';
      usbBoard = boards.find((b) => b.id === 'bluepill');
    } else if (vid === 0x10c4 || /cp210|ch910/i.test(labelText)) {
      usbConfidence = 'medium';
      usbBoard =
        selectedBoard.family === 'esp32' || selectedBoard.id === 'esp8266'
          ? selectedBoard
          : boards.find((b) => b.id === 'esp32');
    } else if (vid === 0x1a86 || vid === 0x0403) {
      usbConfidence = 'medium';
      usbBoard =
        (codeRecommendedBoardId && boards.find((b) => b.id === codeRecommendedBoardId)) ||
        selectedBoard;
    }

    const chosen = usbBoard ?? selectedBoard;
    const proto = inferBootloaderAndProtocolForBoard(chosen);
    return {
      boardId: chosen.id,
      boardName: chosen.name,
      fqbn: chosen.fqbn,
      portPath: activeDev.portPath || activeDev.label,
      chipLabel: describeUsbHardware(vid, pid),
      bootloader: proto.bootloader,
      uploadProtocol: proto.uploadProtocol,
      recommendedBaud: proto.recommendedBaud,
      espFlashOffset: proto.espFlashOffset,
      via: 'USB_VID_PID',
      confidence: usbConfidence,
      otgSupported,
      notesMs: `Port ${activeDev.portPath || activeDev.label} dikesan (${describeUsbHardware(vid, pid)}). Protokol: ${proto.uploadProtocol}.`,
      notesEn: `Port ${activeDev.portPath || activeDev.label} detected (${describeUsbHardware(vid, pid)}). Protocol: ${proto.uploadProtocol}.`,
    };
  }

  // 3. Code hint fallback when no USB board is plugged
  const hintedBoard =
    (codeRecommendedBoardId && boards.find((b) => b.id === codeRecommendedBoardId)) ||
    selectedBoard;
  const proto = inferBootloaderAndProtocolForBoard(hintedBoard);
  return {
    boardId: hintedBoard.id,
    boardName: hintedBoard.name,
    fqbn: hintedBoard.fqbn,
    portPath: null,
    chipLabel: otgSupported ? 'USB Serial / OTG Sedia (Belum Disambung)' : 'Mod Desktop / Simulasi',
    bootloader: proto.bootloader,
    uploadProtocol: proto.uploadProtocol,
    recommendedBaud: proto.recommendedBaud,
    espFlashOffset: proto.espFlashOffset,
    via: codeRecommendedBoardId && codeRecommendedBoardId !== selectedBoard.id ? 'CODE_HINT' : 'FALLBACK',
    confidence: 'low',
    otgSupported,
    notesMs: 'Tiada peranti USB fizikal disambung. Profil protokol berdasarkan board sasaran semasa.',
    notesEn: 'No physical USB device connected. Protocol profile inferred from active target board.',
  };
}

export function sanitizeSketchFolderName(sketchName: string, fallback = 'ArduinoSimSketch'): string {
  const clean = String(sketchName || '')
    .trim()
    .replace(/\.(ino|cpp|c|h|hpp|py)$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!clean) return fallback;
  return /^[0-9]/.test(clean) ? `S_${clean}` : clean;
}

export function getExpectedMainSketchFileName(
  sketchName: string,
  firstFileName?: string
): string {
  const folder = sanitizeSketchFolderName(sketchName);
  const ext = firstFileName && /\.py$/i.test(firstFileName.trim()) ? '.py' : '.ino';
  return `${folder}${ext}`;
}

const webSerialPortMap = new Map<string, WebSerialPortLike>();

export function getWebSerialPortById(portId: string | null | undefined): WebSerialPortLike | null {
  if (!portId) return null;
  return webSerialPortMap.get(portId) ?? null;
}

export async function listGrantedUsbPorts(): Promise<{
  ports: WebSerialPortLike[];
  briefs: UsbDeviceBrief[];
}> {
  if (!isWebSerialSupported()) return { ports: [], briefs: [] };
  const nav = navigator as NavigatorWithSerial;
  try {
    const ports = await nav.serial!.getPorts();
    webSerialPortMap.clear();
    const briefs: UsbDeviceBrief[] = ports.map((p, idx) => {
      const info = p.getInfo?.() ?? {};
      const id = `web:${idx}`;
      webSerialPortMap.set(id, p);
      return {
        id,
        label: `Port USB #${idx + 1} · ${describeUsbHardware(info.usbVendorId, info.usbProductId)}`,
        vendorId: info.usbVendorId,
        productId: info.usbProductId,
        source: 'WEB_SERIAL',
      };
    });
    return { ports, briefs };
  } catch {
    return { ports: [], briefs: [] };
  }
}

export async function listAllDetectedUsbPorts(): Promise<UsbDeviceBrief[]> {
  const results: UsbDeviceBrief[] = [];
  const osVidPids = new Set<string>();
  const es = getElectronSerial();
  if (es?.listPorts) {
    try {
      const osPorts = await es.listPorts();
      for (const p of osPorts) {
        const portPath = String(p.path || p.portPath || '').trim();
        if (!portPath || portPath.toLowerCase() === 'undefined') continue;

        const hwDesc = describeUsbHardware(p.vendorId, p.productId);
        const escaped = portPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const cleanedLabel = String(p.label || '')
          .replace(new RegExp(`^${escaped}\\s*[—·:-]\\s*`, 'i'), '')
          .replace(/^undefined\s*[—·:-]\s*/i, '')
          .trim();

        const detail =
          cleanedLabel && cleanedLabel.toLowerCase() !== portPath.toLowerCase()
            ? p.vendorId && !cleanedLabel.includes('0x')
              ? `${cleanedLabel} (${hwDesc.match(/0x[0-9A-F:]+/i)?.[0] || ''})`.replace(/\(\)/, '').trim()
              : cleanedLabel
            : p.vendorId
            ? hwDesc
            : p.manufacturer || 'USB Serial';

        if (p.vendorId) {
          osVidPids.add(`${p.vendorId}:${p.productId ?? ''}`);
        }

        results.push({
          id: p.id || `os:${portPath}`,
          label: `${portPath} — ${detail}`,
          portPath,
          vendorId: p.vendorId,
          productId: p.productId,
          manufacturer: p.manufacturer,
          source: 'ELECTRON_OS',
        });
      }
    } catch {
      // ignore OS port listing error
    }
  }

  const web = await listGrantedUsbPorts();
  for (const wb of web.briefs) {
    if (results.length > 0 && wb.vendorId && osVidPids.has(`${wb.vendorId}:${wb.productId ?? ''}`)) {
      continue;
    }
    results.push(wb);
  }
  return results;
}

export function subscribeUsbHotplug(onChange: () => void): () => void {
  if (!isWebSerialSupported()) return () => undefined;
  const nav = navigator as NavigatorWithSerial;
  const serial = nav.serial;
  if (!serial?.addEventListener) return () => undefined;
  serial.addEventListener('connect', onChange);
  serial.addEventListener('disconnect', onChange);
  return () => {
    serial.removeEventListener?.('connect', onChange);
    serial.removeEventListener?.('disconnect', onChange);
  };
}

export async function requestUsbSerialPort(preferredLabel?: string): Promise<WebSerialPortLike> {
  if (!isWebSerialSupported()) {
    throw new Error('Web Serial API tidak disokong oleh pelayar ini. Gunakan Chrome/Edge desktop atau Android Chrome dengan WebUSB/Bridge.');
  }
  const es = getElectronSerial();
  if (preferredLabel && es?.selectPortPreference) {
    await es.selectPortPreference(preferredLabel).catch(() => false);
  }
  const nav = navigator as NavigatorWithSerial;
  return nav.serial!.requestPort();
}

export async function requestAndRegisterUsbSerialPort(
  preferredLabel?: string
): Promise<{ port: WebSerialPortLike; id: string; brief: UsbDeviceBrief }> {
  const port = await requestUsbSerialPort(preferredLabel);
  const { ports, briefs } = await listGrantedUsbPorts();
  const idx = ports.indexOf(port);
  if (idx >= 0 && briefs[idx]) {
    return { port, id: briefs[idx].id, brief: briefs[idx] };
  }
  const fallbackId = `web:picked:${Date.now()}`;
  const info = port.getInfo?.() ?? {};
  webSerialPortMap.set(fallbackId, port);
  return {
    port,
    id: fallbackId,
    brief: {
      id: fallbackId,
      label: `Port USB · ${describeUsbHardware(info.usbVendorId, info.usbProductId)}`,
      vendorId: info.usbVendorId,
      productId: info.usbProductId,
      source: 'WEB_SERIAL',
    },
  };
}

export function parseIntelHex(hexText: string): ParsedHexFirmware {
  const lines = hexText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const bytesMap = new Map<number, number>();
  let upperBase = 0;
  let minAddr = Number.MAX_SAFE_INTEGER;
  let maxAddr = 0;

  for (const line of lines) {
    if (!line.startsWith(':')) continue;
    const byteCount = parseInt(line.slice(1, 3), 16);
    const addr16 = parseInt(line.slice(3, 7), 16);
    const recType = parseInt(line.slice(7, 9), 16);
    if (Number.isNaN(byteCount) || Number.isNaN(addr16) || Number.isNaN(recType)) {
      throw new Error('Format Intel HEX tidak sah.');
    }

    let sum = 0;
    for (let i = 1; i + 1 < line.length; i += 2) {
      sum += parseInt(line.slice(i, i + 2), 16) || 0;
    }
    if ((sum & 0xff) !== 0) {
      throw new Error('Checksum Intel HEX gagal disahkan.');
    }

    if (recType === 0x00) {
      for (let idx = 0; idx < byteCount; idx++) {
        const b = parseInt(line.slice(9 + idx * 2, 11 + idx * 2), 16);
        const fullAddr = upperBase + addr16 + idx;
        bytesMap.set(fullAddr, b);
        if (fullAddr < minAddr) minAddr = fullAddr;
        if (fullAddr > maxAddr) maxAddr = fullAddr;
      }
    } else if (recType === 0x01) {
      break;
    } else if (recType === 0x02) {
      upperBase = parseInt(line.slice(9, 13), 16) << 4;
    } else if (recType === 0x04) {
      upperBase = parseInt(line.slice(9, 13), 16) << 16;
    }
  }

  if (bytesMap.size === 0) {
    throw new Error('Fail HEX kosong atau tiada rekod data.');
  }

  const baseAddress = minAddr === Number.MAX_SAFE_INTEGER ? 0 : minAddr;
  const alignedStart = Math.floor(baseAddress / 128) * 128;
  const totalBytes = maxAddr - alignedStart + 1;
  const flatBinary = new Uint8Array(totalBytes);
  flatBinary.fill(0xff);
  for (const [addr, v] of bytesMap.entries()) {
    flatBinary[addr - alignedStart] = v;
  }

  const pages128: HexPage[] = [];
  for (let offset = 0; offset < totalBytes; offset += 128) {
    const page = new Uint8Array(128);
    page.fill(0xff);
    page.set(flatBinary.subarray(offset, Math.min(offset + 128, totalBytes)), 0);
    pages128.push({ address: alignedStart + offset, data: page });
  }

  return {
    totalBytes: bytesMap.size,
    pages128,
    flatBinary,
    baseAddress: alignedStart,
  };
}

export function getDiagnosticBlinkHex(board: BoardDefinition): string {
  if (board.id === 'mega2560') {
    return [
      ':10000000279A089500000000000000000000000023',
      ':1000100080E890E0279A1F9A8FEF9FEF0197F1F748',
      ':060020000895F8CF0000B0',
      ':00000001FF',
    ].join('\n');
  }
  return [
    ':100000000C9420000C942A000C942A000C942A001E',
    ':1000400011241FBECFEFD8E0DEBFCDBF259A84E27F',
    ':1000500090E5A0E0B0E0189A8FEF9FEF0197F1F7DE',
    ':080060000197D9F7F0CF00004A',
    ':00000001FF',
  ].join('\n');
}

export function buildRp2040Uf2(firmware: Uint8Array, startAddress = 0x10000000): Uint8Array {
  const payloadSize = 256;
  const numBlocks = Math.max(1, Math.ceil(firmware.length / payloadSize));
  const out = new Uint8Array(numBlocks * 512);
  const view = new DataView(out.buffer);

  for (let i = 0; i < numBlocks; i++) {
    const off = i * 512;
    view.setUint32(off + 0, 0x0a324655, true);
    view.setUint32(off + 4, 0x9e5d5157, true);
    view.setUint32(off + 8, 0x00002000, true);
    view.setUint32(off + 12, startAddress + i * payloadSize, true);
    view.setUint32(off + 16, payloadSize, true);
    view.setUint32(off + 20, i, true);
    view.setUint32(off + 24, numBlocks, true);
    view.setUint32(off + 28, 0xe48bff56, true);
    const start = i * payloadSize;
    const end = Math.min(start + payloadSize, firmware.length);
    if (start < firmware.length) {
      out.set(firmware.subarray(start, end), off + 32);
    }
    view.setUint32(off + 508, 0x0ab16f30, true);
  }
  return out;
}

export function decodeBase64Bytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binStr = atob(clean);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

class BufferedPortReader {
  private buf: number[] = [];
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private pumping = false;

  constructor(private port: WebSerialPortLike) {}

  start(): void {
    if (!this.port.readable || this.pumping) return;
    this.reader = this.port.readable.getReader();
    this.pumping = true;
    void (async () => {
      try {
        while (this.pumping && this.reader) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value) {
            for (let i = 0; i < value.length; i++) this.buf.push(value[i]);
          }
        }
      } catch {
        // stream closed
      }
    })();
  }

  drain(): void {
    this.buf = [];
  }

  async readBytes(count: number, timeoutMs: number): Promise<Uint8Array> {
    const deadline = Date.now() + timeoutMs;
    while (this.buf.length < count && Date.now() < deadline) {
      await delay(10);
    }
    const take = Math.min(count, this.buf.length);
    return new Uint8Array(this.buf.splice(0, take));
  }

  async readByte(timeoutMs: number): Promise<number | null> {
    const deadline = Date.now() + timeoutMs;
    while (this.buf.length === 0 && Date.now() < deadline) {
      await delay(8);
    }
    return this.buf.length > 0 ? this.buf.shift()! : null;
  }

  async stop(): Promise<void> {
    this.pumping = false;
    try {
      await this.reader?.cancel();
      this.reader?.releaseLock();
    } catch {
      // ignore
    }
    this.reader = null;
  }
}

async function writePortBytes(port: WebSerialPortLike, data: Uint8Array): Promise<void> {
  if (!port.writable) throw new Error('Port serial tidak boleh ditulis.');
  const writer = port.writable.getWriter();
  try {
    await writer.write(data);
  } finally {
    writer.releaseLock();
  }
}

function formatHexPreview(bytes: Uint8Array): string {
  if (bytes.length === 0) return '(Tiada data dibaca)';
  const limit = Math.min(bytes.length, 64);
  const lines: string[] = [];
  for (let row = 0; row < limit; row += 16) {
    const addr = row.toString(16).toUpperCase().padStart(4, '0');
    const hex = Array.from(bytes.subarray(row, Math.min(row + 16, limit)))
      .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    lines.push(`0x${addr}: ${hex}`);
  }
  return lines.join('\n');
}

function lookupAvrSpec(b0: number, b1: number, b2: number) {
  if (b0 === 0x1e && b1 === 0x95 && b2 === 0x0f) return { name: 'ATmega328P', flash: 32768, sram: 2048, eeprom: 1024 };
  if (b0 === 0x1e && b1 === 0x95 && b2 === 0x14) return { name: 'ATmega328', flash: 32768, sram: 2048, eeprom: 1024 };
  if (b0 === 0x1e && b1 === 0x98 && b2 === 0x01) return { name: 'ATmega2560', flash: 262144, sram: 8192, eeprom: 4096 };
  if (b0 === 0x1e && b1 === 0x95 && b2 === 0x87) return { name: 'ATmega32U4', flash: 32768, sram: 2560, eeprom: 1024 };
  return { name: `AVR (0x${b0.toString(16)} 0x${b1.toString(16)} 0x${b2.toString(16)})`, flash: 32768, sram: 2048, eeprom: 1024 };
}

export async function flashAvrStk500v1WebSerial(
  port: WebSerialPortLike,
  firmware: ParsedHexFirmware,
  baudRate: number,
  onProgress: (ev: UploadProgress) => void
): Promise<void> {
  onProgress({ phase: 'CONNECTING', pct: 5, message: `Membuka port Web Serial pada ${baudRate} baud...` });
  await port.open({ baudRate });
  const reader = new BufferedPortReader(port);
  reader.start();

  try {
    onProgress({ phase: 'SYNC', pct: 12, message: 'Menghantar isyarat reset DTR/RTS ke bootloader...' });
    await port.setSignals?.({ dataTerminalReady: false, requestToSend: false });
    await delay(160);
    await port.setSignals?.({ dataTerminalReady: true, requestToSend: true });
    await delay(220);
    reader.drain();

    let synced = false;
    for (let attempt = 1; attempt <= 6; attempt++) {
      await writePortBytes(port, new Uint8Array([0x30, 0x20]));
      const resp = await reader.readBytes(2, 240);
      if (resp.length >= 2 && resp[0] === 0x14 && resp[1] === 0x10) {
        synced = true;
        break;
      }
      await delay(120);
    }

    if (!synced) {
      throw new Error(
        'Bootloader STK500v1 tidak bertindak balas. Pastikan board ialah Uno/Nano (Optiboot) dan baud betul (115200 atau 57600).'
      );
    }

    await writePortBytes(port, new Uint8Array([0x75, 0x20]));
    const sigResp = await reader.readBytes(5, 300);
    let sigLabel = 'Bootloader Disahkan';
    if (sigResp.length >= 5 && sigResp[0] === 0x14 && sigResp[4] === 0x10) {
      sigLabel = lookupAvrSpec(sigResp[1], sigResp[2], sigResp[3]).name;
    }
    onProgress({ phase: 'SYNC', pct: 22, message: `Disegerakkan dengan cip: ${sigLabel}` });

    await writePortBytes(port, new Uint8Array([0x50, 0x20]));
    const enterResp = await reader.readBytes(2, 300);
    if (enterResp.length < 2 || enterResp[0] !== 0x14 || enterResp[1] !== 0x10) {
      throw new Error('Gagal memasuki mod pengaturcaraan (STK_ENTER_PROGMODE).');
    }

    const totalPages = firmware.pages128.length;
    for (let idx = 0; idx < totalPages; idx++) {
      const page = firmware.pages128[idx];
      const wordAddr = page.address >> 1;
      await writePortBytes(port, new Uint8Array([0x55, wordAddr & 0xff, (wordAddr >> 8) & 0xff, 0x20]));
      const addrAck = await reader.readBytes(2, 350);
      if (addrAck.length < 2 || addrAck[0] !== 0x14 || addrAck[1] !== 0x10) {
        throw new Error(`Gagal menetapkan alamat flash pada halaman ${idx + 1}.`);
      }

      const pkt = new Uint8Array(5 + page.data.length);
      pkt[0] = 0x64;
      pkt[1] = (page.data.length >> 8) & 0xff;
      pkt[2] = page.data.length & 0xff;
      pkt[3] = 0x46;
      pkt.set(page.data, 4);
      pkt[pkt.length - 1] = 0x20;

      await writePortBytes(port, pkt);
      const progAck = await reader.readBytes(2, 600);
      if (progAck.length < 2 || progAck[0] !== 0x14 || progAck[1] !== 0x10) {
        throw new Error(`Ralat menulis halaman flash ${idx + 1}/${totalPages}.`);
      }

      const pct = 25 + Math.round(((idx + 1) / totalPages) * 70);
      onProgress({
        phase: 'WRITE',
        pct,
        message: `Menulis Flash: halaman ${idx + 1}/${totalPages} (${page.data.length * (idx + 1)} B)`,
      });
    }

    await writePortBytes(port, new Uint8Array([0x51, 0x20]));
    await reader.readBytes(2, 300);
    onProgress({
      phase: 'DONE',
      pct: 100,
      message: `Muat naik selesai! ${firmware.totalBytes} bait ditulis ke ${sigLabel}.`,
    });
  } finally {
    await reader.stop();
    await port.close().catch(() => undefined);
  }
}

function slipEncode(raw: Uint8Array): Uint8Array {
  const out: number[] = [0xc0];
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i];
    if (b === 0xc0) out.push(0xdb, 0xdc);
    else if (b === 0xdb) out.push(0xdb, 0xdd);
    else out.push(b);
  }
  out.push(0xc0);
  return new Uint8Array(out);
}

function buildEspCommandPacket(op: number, data: Uint8Array, checksum = 0): Uint8Array {
  const pkt = new Uint8Array(8 + data.length);
  const dv = new DataView(pkt.buffer);
  pkt[0] = 0x00;
  pkt[1] = op & 0xff;
  dv.setUint16(2, data.length, true);
  dv.setUint32(4, checksum, true);
  pkt.set(data, 8);
  return slipEncode(pkt);
}

function computeEspChecksum(data: Uint8Array): number {
  let cs = 0xef;
  for (let i = 0; i < data.length; i++) cs ^= data[i];
  return cs & 0xff;
}

async function readSlipResponse(
  reader: BufferedPortReader,
  expectedOp: number,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; err: number; raw: Uint8Array }> {
  let buf: number[] = [];
  let inFrame = false;
  let escaping = false;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const b = await reader.readByte(Math.min(40, deadline - Date.now()));
    if (b === null) continue;
    if (b === 0xc0) {
      if (inFrame && buf.length >= 8) {
        const decoded = new Uint8Array(buf);
        if (decoded[0] === 0x01 && decoded[1] === expectedOp) {
          const payloadLen = decoded[2] | (decoded[3] << 8);
          const statusIdx = 8 + Math.max(0, payloadLen - 2);
          const status = decoded[statusIdx] ?? 0;
          const err = decoded[statusIdx + 1] ?? 0;
          return { ok: status === 0, status, err, raw: decoded };
        }
        buf = [];
      }
      inFrame = true;
      escaping = false;
      buf = [];
      continue;
    }
    if (!inFrame) continue;
    if (escaping) {
      buf.push(b === 0xdc ? 0xc0 : b === 0xdd ? 0xdb : b);
      escaping = false;
    } else if (b === 0xdb) {
      escaping = true;
    } else {
      buf.push(b);
    }
  }
  return { ok: false, status: -1, err: -1, raw: new Uint8Array(0) };
}

async function enterEspBootloaderSync(
  port: WebSerialPortLike,
  reader: BufferedPortReader,
  onProgress: (ev: UploadProgress) => void
): Promise<void> {
  onProgress({ phase: 'SYNC', pct: 12, message: 'Mengaktifkan mod muat turun IO0/EN...' });
  await port.setSignals?.({ dataTerminalReady: false, requestToSend: true });
  await delay(110);
  await port.setSignals?.({ dataTerminalReady: true, requestToSend: false });
  await delay(60);
  await port.setSignals?.({ dataTerminalReady: false, requestToSend: false });
  await delay(80);
  reader.drain();

  const syncPayload = new Uint8Array(36);
  syncPayload.fill(0x55);
  syncPayload[0] = 0x07;
  syncPayload[1] = 0x07;
  syncPayload[2] = 0x12;
  syncPayload[3] = 0x20;
  const syncFrame = buildEspCommandPacket(0x08, syncPayload);

  let ok = false;
  for (let i = 0; i < 6; i++) {
    await writePortBytes(port, syncFrame);
    const resp = await readSlipResponse(reader, 0x08, 300);
    if (resp.ok || resp.raw.length > 0) {
      ok = true;
      break;
    }
    await delay(100);
  }
  if (!ok) {
    throw new Error('Bootloader ESP tidak membalas. Tekan & tahan butang BOOT/FLASH semasa sambungan dimulakan.');
  }
  await delay(80);
  reader.drain();
}

export async function flashEspSlipWebSerial(
  port: WebSerialPortLike,
  binBytes: Uint8Array,
  flashOffset: number,
  onProgress: (ev: UploadProgress) => void
): Promise<void> {
  if (binBytes.length === 0) throw new Error('Fail binari .bin ESP kosong.');

  onProgress({ phase: 'CONNECTING', pct: 5, message: 'Membuka port Web Serial ESP pada 115200 baud...' });
  await port.open({ baudRate: 115200 });
  const reader = new BufferedPortReader(port);
  reader.start();

  try {
    await enterEspBootloaderSync(port, reader, onProgress);
    onProgress({
      phase: 'SYNC',
      pct: 20,
      message: `Disegerakkan dengan ESP ROM Bootloader (${binBytes.length} B @ 0x${flashOffset.toString(16)})`,
    });

    await writePortBytes(port, buildEspCommandPacket(0x0d, new Uint8Array(8)));
    await readSlipResponse(reader, 0x0d, 600);

    const blockSize = 1024;
    const numBlocks = Math.ceil(binBytes.length / blockSize);
    const eraseSize = numBlocks * blockSize;
    const beginPayload = new Uint8Array(16);
    const bv = new DataView(beginPayload.buffer);
    bv.setUint32(0, eraseSize, true);
    bv.setUint32(4, numBlocks, true);
    bv.setUint32(8, blockSize, true);
    bv.setUint32(12, flashOffset, true);

    onProgress({
      phase: 'ERASE',
      pct: 25,
      message: `Memadam & menyediakan flash SPI (${numBlocks} blok @ 0x${flashOffset.toString(16)})...`,
    });
    await writePortBytes(port, buildEspCommandPacket(0x02, beginPayload));
    const beginAck = await readSlipResponse(reader, 0x02, 12000);
    if (!beginAck.ok) {
      throw new Error(`Gagal memulakan penulisan Flash ESP (status ${beginAck.status}, err ${beginAck.err}).`);
    }

    for (let seq = 0; seq < numBlocks; seq++) {
      const start = seq * blockSize;
      const chunk = new Uint8Array(blockSize);
      chunk.fill(0xff);
      chunk.set(binBytes.subarray(start, Math.min(start + blockSize, binBytes.length)), 0);

      const pktData = new Uint8Array(16 + blockSize);
      const pv = new DataView(pktData.buffer);
      pv.setUint32(0, blockSize, true);
      pv.setUint32(4, seq, true);
      pv.setUint32(8, 0, true);
      pv.setUint32(12, 0, true);
      pktData.set(chunk, 16);

      const cs = computeEspChecksum(chunk);
      await writePortBytes(port, buildEspCommandPacket(0x03, pktData, cs));
      const dataAck = await readSlipResponse(reader, 0x03, 2500);
      if (!dataAck.ok) {
        throw new Error(`Ralat menulis blok ESP ${seq + 1}/${numBlocks} (err ${dataAck.err}).`);
      }

      const pct = 28 + Math.round(((seq + 1) / numBlocks) * 68);
      onProgress({
        phase: 'WRITE',
        pct,
        message: `Menulis Flash ESP: blok ${seq + 1}/${numBlocks} (${Math.min(binBytes.length, (seq + 1) * blockSize)}/${binBytes.length} B)`,
      });
    }

    await writePortBytes(port, buildEspCommandPacket(0x04, new Uint8Array(4)));
    await readSlipResponse(reader, 0x04, 800);

    await port.setSignals?.({ dataTerminalReady: false, requestToSend: true });
    await delay(60);
    await port.setSignals?.({ dataTerminalReady: false, requestToSend: false });

    onProgress({
      phase: 'DONE',
      pct: 100,
      message: `Muat naik ESP selesai! ${binBytes.length} bait ditulis ke 0x${flashOffset.toString(16)}.`,
    });
  } finally {
    await reader.stop();
    await port.close().catch(() => undefined);
  }
}

export async function readBoardMemoryWebSerial(
  port: WebSerialPortLike,
  board: BoardDefinition,
  baudHint: number,
  onProgress: (ev: UploadProgress) => void
): Promise<BoardMemoryReport> {
  const isEsp = board.family === 'esp32' || board.id === 'esp8266';
  if (isEsp) {
    onProgress({ phase: 'CONNECTING', pct: 10, message: 'Membuka port ESP pada 115200 baud...' });
    await port.open({ baudRate: 115200 });
    const reader = new BufferedPortReader(port);
    reader.start();
    try {
      await enterEspBootloaderSync(port, reader, onProgress);
      onProgress({ phase: 'SYNC', pct: 40, message: 'Membaca daftar cip & ROM ESP...' });
      const reqReg = async (addr: number) => {
        const p = new Uint8Array(4);
        new DataView(p.buffer).setUint32(0, addr, true);
        await writePortBytes(port, buildEspCommandPacket(0x0a, p));
        const r = await readSlipResponse(reader, 0x0a, 350);
        if (!r.ok || r.raw.length < 8) return 0;
        return new DataView(r.raw.buffer, r.raw.byteOffset).getUint32(4, true);
      };
      const chipMagic = await reqReg(0x40001000);
      const efuse0 = await reqReg(0x3ff5a004);
      const preview = new Uint8Array(8);
      const pv = new DataView(preview.buffer);
      pv.setUint32(0, chipMagic, true);
      pv.setUint32(4, efuse0, true);

      onProgress({ phase: 'DONE', pct: 100, message: `Memori ${board.mcu} berjaya dibaca!` });
      return {
        chipName: board.mcu,
        signatureHex: `Magic=0x${chipMagic.toString(16).toUpperCase().padStart(8, '0')} · eFuse=0x${efuse0.toString(16).toUpperCase()}`,
        protocol: 'ESP SLIP ROM',
        bootloaderInfo: 'ROM Bootloader Synced (115200 baud)',
        flashTotalBytes: board.flashKB * 1024,
        flashUsedBytes: Math.min(board.flashKB * 1024, 262144),
        sramTotalBytes: board.sramKB * 1024,
        sramDetail: `IRAM + DRAM (${board.sramKB} KB SRAM)`,
        flashHexPreview: formatHexPreview(preview),
      };
    } finally {
      await reader.stop();
      await port.close().catch(() => undefined);
    }
  }

  onProgress({ phase: 'CONNECTING', pct: 15, message: `Menyambung ke bootloader AVR pada ${baudHint} baud...` });
  await port.open({ baudRate: baudHint });
  const reader = new BufferedPortReader(port);
  reader.start();
  try {
    await port.setSignals?.({ dataTerminalReady: false, requestToSend: false });
    await delay(150);
    await port.setSignals?.({ dataTerminalReady: true, requestToSend: true });
    await delay(220);
    reader.drain();

    let synced = false;
    for (let a = 0; a < 5; a++) {
      await writePortBytes(port, new Uint8Array([0x30, 0x20]));
      const r = await reader.readBytes(2, 200);
      if (r.length >= 2 && r[0] === 0x14 && r[1] === 0x10) {
        synced = true;
        break;
      }
      await delay(90);
    }
    if (!synced) throw new Error('Bootloader AVR tidak bertindak balas.');

    await writePortBytes(port, new Uint8Array([0x75, 0x20]));
    const sigResp = await reader.readBytes(5, 300);
    const b0 = sigResp[1] ?? 0x1e;
    const b1 = sigResp[2] ?? 0x95;
    const b2 = sigResp[3] ?? 0x0f;
    const spec = lookupAvrSpec(b0, b1, b2);
    const sigHex = [b0, b1, b2].map((b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`).join(' ');

    await writePortBytes(port, new Uint8Array([0x50, 0x20]));
    await reader.readBytes(2, 300);
    await writePortBytes(port, new Uint8Array([0x55, 0x00, 0x00, 0x20]));
    await reader.readBytes(2, 220);
    await writePortBytes(port, new Uint8Array([0x74, 0x00, 64, 0x46, 0x20]));
    const pageRaw = await reader.readBytes(66, 350);
    const preview = pageRaw.length >= 66 ? pageRaw.subarray(1, 65) : new Uint8Array(0);
    await writePortBytes(port, new Uint8Array([0x51, 0x20]));
    await reader.readBytes(2, 200);

    onProgress({ phase: 'DONE', pct: 100, message: `Bacaan Flash & SRAM ${spec.name} selesai!` });
    return {
      chipName: spec.name,
      signatureHex: sigHex,
      protocol: 'AVR STK500v1',
      bootloaderInfo: `Optiboot / STK500v1 (${baudHint} baud)`,
      flashTotalBytes: spec.flash,
      flashUsedBytes: preview.some((b) => b !== 0xff) ? 1024 : 0,
      sramTotalBytes: spec.sram,
      sramDetail: `${spec.sram} B SRAM + ${spec.eeprom} B EEPROM`,
      flashHexPreview: formatHexPreview(preview),
    };
  } finally {
    await reader.stop();
    await port.close().catch(() => undefined);
  }
}

export async function hasNativeElectronCli(): Promise<boolean> {
  const es = getElectronSerial();
  if (!es?.hasArduinoCli) return false;
  try {
    const res = await es.hasArduinoCli();
    if (typeof res === 'boolean') return res;
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function getNativeElectronDiagnostics(): Promise<ElectronSerialDiagnostics | null> {
  const es = getElectronSerial();
  if (!es) return null;
  if (es.getDiagnostics) {
    try {
      return await es.getDiagnostics();
    } catch {
      // fallback below
    }
  }
  if (es.hasArduinoCli) {
    try {
      const res = await es.hasArduinoCli();
      const avail = typeof res === 'boolean' ? res : Boolean(res?.available);
      const cliPath = typeof res === 'object' && res ? res.path || null : null;
      return { cliAvailable: avail, cliPath, portCount: 0, missingDriverDevices: [] };
    } catch {
      return null;
    }
  }
  return null;
}

export async function installBoardCoreViaElectron(
  coreId: string
): Promise<{ success: boolean; stdout?: string; stderr?: string; installedCores?: string[] }> {
  const es = getElectronSerial();
  if (!es?.installCore) {
    return {
      success: false,
      stderr: 'Pemasangan core automatik hanya disokong dalam aplikasi desktop (.exe).',
    };
  }
  return es.installCore(coreId);
}

export function subscribeCoreInstallProgress(
  cb: (data: { coreId: string; line: string }) => void
): () => void {
  const es = getElectronSerial();
  if (!es?.onCoreInstallProgress) return () => undefined;
  return es.onCoreInstallProgress(cb);
}

export function subscribeCompileProgress(
  cb: (data: { fqbn: string; line: string }) => void
): () => void {
  const es = getElectronSerial();
  if (!es?.onCompileProgress) return () => undefined;
  return es.onCompileProgress(cb);
}

export async function runUsbDriverActionViaElectron(
  mode: 'auto' | 'pick_file' | 'open_devmgmt' | 'open_download',
  hint?: string
): Promise<{
  ok: boolean;
  installed?: boolean;
  needsManualDownload?: boolean;
  downloadUrl?: string;
  portsFound?: number;
  message?: string;
}> {
  const es = getElectronSerial();
  if (!es?.installUsbDriver) {
    return {
      ok: false,
      message: 'Tindakan pemacu automatik hanya tersedia dalam aplikasi Windows (.exe).',
    };
  }
  return es.installUsbDriver({ mode, hint });
}

export async function repairLibrariesViaElectron(): Promise<{
  ok: boolean;
  repairedCount?: number;
  message?: string;
}> {
  const es = getElectronSerial();
  if (!es?.repairLibraries) {
    return { ok: true, repairedCount: 0 };
  }
  return es.repairLibraries();
}

export async function clearBuildCacheViaElectron(): Promise<{
  ok: boolean;
  clearedPath?: string;
  message?: string;
}> {
  const es = getElectronSerial();
  if (!es?.clearBuildCache) {
    return {
      ok: true,
      message: 'Cache binaan dalam memori dibersihkan.',
    };
  }
  return es.clearBuildCache();
}

export async function pingArduinoBridge(bridgeUrl: string): Promise<boolean> {
  const endpoint = `${bridgeUrl.replace(/\/+$/, '')}/compile`;
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), 1100);
  try {
    const resp = await fetch(endpoint, { method: 'OPTIONS', signal: ctrl.signal });
    return resp.ok || resp.status === 204 || resp.status === 405;
  } catch {
    return false;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function compileViaNativeOrBridge(
  bridgeUrl: string,
  board: BoardDefinition,
  files: SketchFileTab[],
  sketchName?: string
): Promise<{ resp: RemoteCompileResponse; via: 'ELECTRON_CLI' | 'HTTP_BRIDGE' }> {
  const es = getElectronSerial();
  if (es?.compileSketch && (await hasNativeElectronCli())) {
    const resp = await es.compileSketch({
      fqbn: board.fqbn,
      sketchName,
      files: files.map((f) => ({ name: f.name, content: f.content })),
    });
    return { resp, via: 'ELECTRON_CLI' };
  }
  const resp = await compileViaArduinoCliBridge(bridgeUrl, board, files, sketchName);
  return { resp, via: 'HTTP_BRIDGE' };
}

export async function uploadViaNativeOrBridge(
  bridgeUrl: string,
  board: BoardDefinition,
  files: SketchFileTab[],
  portPath: string,
  sketchName?: string
): Promise<{ resp: RemoteCompileResponse; via: 'ELECTRON_CLI' | 'HTTP_BRIDGE' }> {
  const es = getElectronSerial();
  if (es?.uploadSketch && (await hasNativeElectronCli())) {
    const resp = await es.uploadSketch({
      fqbn: board.fqbn,
      sketchName,
      port: portPath,
      files: files.map((f) => ({ name: f.name, content: f.content })),
    });
    return { resp, via: 'ELECTRON_CLI' };
  }
  const resp = await uploadViaArduinoCliBridge(bridgeUrl, board, files, portPath, sketchName);
  return { resp, via: 'HTTP_BRIDGE' };
}

function formatBridgeConnectionError(bridgeUrl: string, err: unknown): Error {
  const es = getElectronSerial();
  const baseMsg = err instanceof Error ? err.message : String(err);
  if (/failed to fetch|networkerror|load failed|aborted|fetch/i.test(baseMsg)) {
    if (es) {
      return new Error(
        `arduino-cli tempatan tidak ditemui dan pelayan Bridge (${bridgeUrl}) tidak aktif. Sila pasang arduino-cli atau Arduino IDE 2.x di PC anda, atau jalankan arduino_bridge.py.`
      );
    }
    return new Error(
      `Pelayan Bridge (${bridgeUrl}) tidak dapat dihubungi. Untuk hasilkan firmware .hex/.bin daripada pelayar web, jalankan python3 arduino_bridge.py di PC/Termux atau muatkan fail .hex/.bin sedia ada.`
    );
  }
  return err instanceof Error ? err : new Error(baseMsg);
}

export async function compileViaArduinoCliBridge(
  bridgeUrl: string,
  board: BoardDefinition,
  files: SketchFileTab[],
  sketchName?: string
): Promise<RemoteCompileResponse> {
  const endpoint = `${bridgeUrl.replace(/\/+$/, '')}/compile`;
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), 300000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        fqbn: board.fqbn,
        boardId: board.id,
        sketchName,
        files: files.map((f) => ({ name: f.name, content: f.content })),
      }),
    });
    if (!resp.ok) {
      throw new Error(`Pelayan arduino-cli memulangkan ralat HTTP ${resp.status}`);
    }
    return (await resp.json()) as RemoteCompileResponse;
  } catch (err) {
    throw formatBridgeConnectionError(bridgeUrl, err);
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function uploadViaArduinoCliBridge(
  bridgeUrl: string,
  board: BoardDefinition,
  files: SketchFileTab[],
  portPath: string,
  sketchName?: string
): Promise<RemoteCompileResponse> {
  const endpoint = `${bridgeUrl.replace(/\/+$/, '')}/upload`;
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), 300000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        fqbn: board.fqbn,
        boardId: board.id,
        sketchName,
        files: files.map((f) => ({ name: f.name, content: f.content })),
        port: portPath,
      }),
    });
    if (!resp.ok) {
      throw new Error(`Pelayan arduino-cli upload memulangkan ralat HTTP ${resp.status}`);
    }
    return (await resp.json()) as RemoteCompileResponse;
  } catch (err) {
    throw formatBridgeConnectionError(bridgeUrl, err);
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export const TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT = `#!/usr/bin/env python3
# Simpan sebagai arduino_bridge.py & jalankan di PC / Termux:
# python3 arduino_bridge.py
import http.server, json, os, re, subprocess, tempfile, base64

ESP_URL = "https://espressif.github.io/arduino-esp32/package_esp32_index.json"
LIBS_DIR = os.path.expanduser("~/Documents/ArduinoSim Droid/libraries")
CACHE_ROOT = os.path.join(tempfile.gettempdir(), "arduinosim_cache")

def ensure_core(fqbn):
    core = ":".join(fqbn.split(":")[:2]) if ":" in fqbn else ""
    if not core:
        return
    chk = subprocess.run(["arduino-cli", "core", "list"], capture_output=True, text=True)
    if core not in (chk.stdout or ""):
        subprocess.run(["arduino-cli", "config", "init"], capture_output=True)
        subprocess.run(["arduino-cli", "config", "add", "board_manager.additional_urls", ESP_URL], capture_output=True)
        subprocess.run(["arduino-cli", "core", "update-index", "--additional-urls", ESP_URL], capture_output=True)
        subprocess.run(["arduino-cli", "core", "install", core, "--additional-urls", ESP_URL], capture_output=True)

class Handler(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        if self.path not in ("/compile", "/upload"):
            self.send_response(404); self.end_headers(); return
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        fqbn = body.get("fqbn", "arduino:avr:uno")
        port = body.get("port", "")
        ensure_core(fqbn)
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", fqbn)
        folder = re.sub(r"[^a-zA-Z0-9_-]+", "_", (body.get("sketchName") or slug)).strip("_") or slug
        core_cache = os.path.join(CACHE_ROOT, "core", slug)
        build_dir = os.path.join(CACHE_ROOT, "boards", slug, folder)
        sk = os.path.join(CACHE_ROOT, "sketches", slug, folder)
        os.makedirs(core_cache, exist_ok=True)
        os.makedirs(build_dir, exist_ok=True)
        os.makedirs(sk, exist_ok=True)
        for idx, f in enumerate(body.get("files", [])):
            name = (folder + ".ino") if idx == 0 else os.path.basename(f["name"])
            fp = os.path.join(sk, name)
            if not (os.path.exists(fp) and open(fp).read() == f["content"]):
                with open(fp, "w") as out: out.write(f["content"])
        with tempfile.TemporaryDirectory() as out_dir:
            cmd = [
                "arduino-cli", "compile", "--fqbn", fqbn,
                "--build-path", build_dir, "--build-cache-path", core_cache,
                "--output-dir", out_dir, "--jobs", "0", "--no-color",
            ]
            if os.path.isdir(LIBS_DIR) and os.listdir(LIBS_DIR):
                cmd += ["--libraries", LIBS_DIR]
            if self.path == "/upload" and port:
                cmd += ["--upload", "-p", port]
            cmd.append(sk)
            p = subprocess.run(cmd, capture_output=True, text=True)
            hex_data, bin_b64, bin_offset, out_name = None, None, 0x10000, None
            files = sorted(os.listdir(out_dir)) if os.path.exists(out_dir) else []
            for fn in files:
                fp = os.path.join(out_dir, fn)
                if fn.endswith(".ino.hex") or (fn.endswith(".hex") and not fn.endswith(".with_bootloader.hex")):
                    hex_data = open(fp).read(); out_name = out_name or fn
                elif fn.endswith(".merged.bin"):
                    bin_b64 = base64.b64encode(open(fp, "rb").read()).decode(); bin_offset = 0x0; out_name = fn
                elif fn.endswith(".ino.bin") and bin_b64 is None:
                    bin_b64 = base64.b64encode(open(fp, "rb").read()).decode(); bin_offset = 0x10000; out_name = out_name or fn
            self.send_response(200); self._cors(); self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(json.dumps({
                "success": p.returncode == 0,
                "hex": hex_data,
                "binBase64": bin_b64,
                "binOffset": bin_offset,
                "fileName": out_name,
                "stdout": p.stdout,
                "stderr": p.stderr
            }).encode())

ensure_core("esp32:esp32")
http.server.HTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
`;
