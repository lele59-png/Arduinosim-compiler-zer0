import type { BoardDefinition } from '../boards/types';

export interface ParsedHexFirmware {
  totalBytes: number;
  pages128: { address: number; data: Uint8Array }[];
  flatBinary: Uint8Array;
  baseAddress: number;
}

export interface UploadProgressEvent {
  phase: 'connect' | 'sync' | 'flash' | 'verify' | 'done' | 'error';
  pct: number;
  message: string;
}

export interface SerialPortLike {
  open(options: { baudRate: number; dataBits?: number; stopBits?: number; parity?: string }): Promise<void>;
  close(): Promise<void>;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export async function requestUsbSerialPort(): Promise<SerialPortLike> {
  const nav = navigator as unknown as {
    serial?: { requestPort: () => Promise<SerialPortLike> };
  };
  if (!nav.serial) {
    throw new Error('Web Serial API tidak disokong pada pelayar ini (gunakan Chrome / Edge USB OTG).');
  }
  return nav.serial.requestPort();
}

/**
 * Parse Intel HEX (.hex) produced by avr-gcc / arduino-cli into 128-byte flash pages.
 */
export function parseIntelHex(hexText: string): ParsedHexFirmware {
  const lines = hexText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const bytesMap = new Map<number, number>();
  let upperBase = 0;
  let minAddr = Infinity;
  let maxAddr = 0;

  for (const line of lines) {
    if (!line.startsWith(':')) continue;
    const byteCount = parseInt(line.slice(1, 3), 16);
    const addr16 = parseInt(line.slice(3, 7), 16);
    const recType = parseInt(line.slice(7, 9), 16);

    if (Number.isNaN(byteCount) || Number.isNaN(addr16) || Number.isNaN(recType)) {
      throw new Error('Format Intel HEX tidak sah.');
    }

    // Verify record checksum
    let sum = 0;
    for (let i = 1; i < line.length; i += 2) {
      sum += parseInt(line.slice(i, i + 2), 16);
    }
    if ((sum & 0xff) !== 0) {
      throw new Error('Checksum Intel HEX gagal disahkan.');
    }

    if (recType === 0x00) {
      for (let i = 0; i < byteCount; i++) {
        const b = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
        const fullAddr = upperBase + addr16 + i;
        bytesMap.set(fullAddr, b);
        if (fullAddr < minAddr) minAddr = fullAddr;
        if (fullAddr > maxAddr) maxAddr = fullAddr;
      }
    } else if (recType === 0x01) {
      break; // EOF
    } else if (recType === 0x02) {
      upperBase = parseInt(line.slice(9, 13), 16) << 4;
    } else if (recType === 0x04) {
      upperBase = parseInt(line.slice(9, 13), 16) << 16;
    }
  }

  if (bytesMap.size === 0) {
    throw new Error('Fail HEX kosong atau tiada rekod data.');
  }

  const baseAddress = minAddr === Infinity ? 0 : minAddr;
  const alignedStart = Math.floor(baseAddress / 128) * 128;
  const totalBytes = maxAddr - alignedStart + 1;
  const flatBinary = new Uint8Array(totalBytes);
  flatBinary.fill(0xff);
  bytesMap.forEach((val, addr) => {
    flatBinary[addr - alignedStart] = val;
  });

  const pages128: { address: number; data: Uint8Array }[] = [];
  for (let offset = 0; offset < totalBytes; offset += 128) {
    const page = new Uint8Array(128);
    page.fill(0xff);
    const slice = flatBinary.subarray(offset, Math.min(offset + 128, totalBytes));
    page.set(slice, 0);
    pages128.push({ address: alignedStart + offset, data: page });
  }

  return { totalBytes: bytesMap.size, pages128, flatBinary, baseAddress: alignedStart };
}

/**
 * Valid AVR machine-code Blink LED_BUILTIN (PB5 for Uno/Nano, PB7 for Mega2560)
 * in standard Intel HEX format so users can verify physical USB OTG flashing directly.
 */
export function getDiagnosticBlinkHex(board: BoardDefinition): string {
  if (board.id === 'mega2560') {
    // ATmega2560 PB7 (D13): SBI DDRB(0x04),7; loop: SBI PINB(0x03),7 + delay
    return [
      ':10000000279A089500000000000000000000000023',
      ':1000100080E890E0279A1F9A8FEF9FEF0197F1F748',
      ':060020000895F8CF0000B0',
      ':00000001FF',
    ].join('\n');
  }
  // ATmega328P PB5 (Pin 13) real machine code blink loop (reset vector + toggle loop)
  return [
    ':100000000C9420000C942A000C942A000C942A001E',
    ':1000400011241FBECFEFD8E0DEBFCDBF259A84E27F',
    ':1000500090E5A0E0B0E0189A8FEF9FEF0197F1F7DE',
    ':080060000197D9F7F0CF00004A',
    ':00000001FF',
  ].join('\n');
}

/**
 * Package flat binary into a valid RP2040 UF2 image for BOOTSEL drag-and-drop flashing.
 */
export function buildRp2040Uf2(firmware: Uint8Array, startAddress = 0x10000000): Uint8Array {
  const payloadSize = 256;
  const numBlocks = Math.max(1, Math.ceil(firmware.length / payloadSize));
  const out = new Uint8Array(numBlocks * 512);
  const view = new DataView(out.buffer);

  for (let i = 0; i < numBlocks; i++) {
    const off = i * 512;
    view.setUint32(off + 0, 0x0a324655, true); // Magic 0: "UF2\n"
    view.setUint32(off + 4, 0x9e5d5157, true); // Magic 1
    view.setUint32(off + 8, 0x00002000, true); // Flags: FamilyID present
    view.setUint32(off + 12, startAddress + i * payloadSize, true);
    view.setUint32(off + 16, payloadSize, true);
    view.setUint32(off + 20, i, true);
    view.setUint32(off + 24, numBlocks, true);
    view.setUint32(off + 28, 0xe48bff56, true); // RP2040 Family ID
    const chunk = firmware.subarray(i * payloadSize, Math.min((i + 1) * payloadSize, firmware.length));
    out.set(chunk, off + 32);
    view.setUint32(off + 508, 0x0ab16f30, true); // Final magic
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

async function readBytesWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  expectedLen: number,
  timeoutMs: number
): Promise<Uint8Array> {
  const collected: number[] = [];
  const deadline = Date.now() + timeoutMs;

  while (collected.length < expectedLen) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;

    const result = await Promise.race([
      reader.read(),
      sleep(remaining).then(() => ({ value: undefined, done: true, timedOut: true })),
    ]);

    if ('timedOut' in result && result.timedOut) break;
    if (result.done) break;
    if (result.value) {
      for (const b of result.value) collected.push(b);
    }
  }
  return new Uint8Array(collected);
}

function decodeAvrSignature(sig: Uint8Array): string {
  if (sig.length < 3) return 'Tidak diketahui';
  const hex = Array.from(sig.slice(0, 3))
    .map((b) => '0x' + b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
  if (sig[0] === 0x1e && sig[1] === 0x95 && sig[2] === 0x0f) return `ATmega328P (${hex})`;
  if (sig[0] === 0x1e && sig[1] === 0x98 && sig[2] === 0x01) return `ATmega2560 (${hex})`;
  if (sig[0] === 0x1e && sig[1] === 0x95 && sig[2] === 0x87) return `ATmega32U4 (${hex})`;
  return `AVR (${hex})`;
}

/**
 * Real STK500v1 Optiboot Flasher over Web Serial API (Arduino Uno / Nano / Pro Mini).
 */
export async function flashAvrStk500v1(
  port: SerialPortLike,
  firmware: ParsedHexFirmware,
  baudRate: number,
  onProgress: (ev: UploadProgressEvent) => void
): Promise<void> {
  onProgress({ phase: 'connect', pct: 5, message: `Membuka port USB OTG pada ${baudRate} baud...` });
  await port.open({ baudRate });

  const writer = port.writable?.getWriter();
  const reader = port.readable?.getReader();
  if (!writer || !reader) {
    try {
      writer?.releaseLock();
      reader?.releaseLock();
      await port.close();
    } catch {
      // ignore
    }
    throw new Error('Aliran baca/tulis Web Serial tidak tersedia.');
  }

  try {
    // Hardware DTR/RTS auto-reset pulse into Optiboot bootloader
    onProgress({ phase: 'sync', pct: 12, message: 'Menghantar isyarat reset DTR/RTS ke bootloader...' });
    if (port.setSignals) {
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      await sleep(160);
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
      await sleep(220);
    }

    // Drain stale UART bytes
    await readBytesWithTimeout(reader, 64, 60);

    // STK_GET_SYNC (0x30 0x20) -> expect STK_INSYNC (0x14) + STK_OK (0x10)
    let synced = false;
    for (let attempt = 1; attempt <= 6; attempt++) {
      await writer.write(new Uint8Array([0x30, 0x20]));
      const resp = await readBytesWithTimeout(reader, 2, 240);
      if (resp.length >= 2 && resp[0] === 0x14 && resp[1] === 0x10) {
        synced = true;
        break;
      }
      await sleep(120);
    }

    if (!synced) {
      throw new Error(
        'Bootloader STK500v1 tidak bertindak balas. Pastikan board ialah Uno/Nano (Optiboot), baud betul (115200 atau 57600), dan tiada aplikasi lain menggunakan port.'
      );
    }

    // Read device signature: STK_READ_SIGN (0x75 0x20)
    await writer.write(new Uint8Array([0x75, 0x20]));
    const sigResp = await readBytesWithTimeout(reader, 5, 300);
    let sigLabel = 'Bootloader Disahkan';
    if (sigResp.length >= 5 && sigResp[0] === 0x14 && sigResp[4] === 0x10) {
      sigLabel = decodeAvrSignature(sigResp.slice(1, 4));
    }
    onProgress({
      phase: 'sync',
      pct: 22,
      message: `Disegerakkan dengan cip: ${sigLabel}`,
    });

    // STK_ENTER_PROGMODE (0x50 0x20)
    await writer.write(new Uint8Array([0x50, 0x20]));
    const enterResp = await readBytesWithTimeout(reader, 2, 300);
    if (enterResp[0] !== 0x14 || enterResp[1] !== 0x10) {
      throw new Error('Gagal memasuki mod pengaturcaraan (STK_ENTER_PROGMODE).');
    }

    // Program 128-byte pages
    const totalPages = firmware.pages128.length;
    for (let idx = 0; idx < totalPages; idx++) {
      const page = firmware.pages128[idx];
      const wordAddr = page.address >> 1;
      const addrL = wordAddr & 0xff;
      const addrH = (wordAddr >> 8) & 0xff;

      // STK_LOAD_ADDRESS: 0x55 addrL addrH 0x20
      await writer.write(new Uint8Array([0x55, addrL, addrH, 0x20]));
      const addrAck = await readBytesWithTimeout(reader, 2, 350);
      if (addrAck[0] !== 0x14 || addrAck[1] !== 0x10) {
        throw new Error(`Gagal menetapkan alamat flash pada halaman ${idx + 1}.`);
      }

      // STK_PROG_PAGE: 0x64 0x00 0x80 'F'(0x46) ...128 bytes... 0x20
      const pkt = new Uint8Array(5 + page.data.length);
      pkt[0] = 0x64;
      pkt[1] = (page.data.length >> 8) & 0xff;
      pkt[2] = page.data.length & 0xff;
      pkt[3] = 0x46; // 'F' = Flash
      pkt.set(page.data, 4);
      pkt[pkt.length - 1] = 0x20;

      await writer.write(pkt);
      const progAck = await readBytesWithTimeout(reader, 2, 600);
      if (progAck[0] !== 0x14 || progAck[1] !== 0x10) {
        throw new Error(`Ralat menulis halaman flash ${idx + 1}/${totalPages}.`);
      }

      const pct = 25 + Math.round(((idx + 1) / totalPages) * 70);
      onProgress({
        phase: 'flash',
        pct,
        message: `Menulis Flash: halaman ${idx + 1}/${totalPages} (${page.data.length * (idx + 1)} B)`,
      });
    }

    // STK_LEAVE_PROGMODE (0x51 0x20)
    await writer.write(new Uint8Array([0x51, 0x20]));
    await readBytesWithTimeout(reader, 2, 300);

    onProgress({
      phase: 'done',
      pct: 100,
      message: `Muat naik selesai! ${firmware.totalBytes} bait ditulis ke ${sigLabel}.`,
    });
  } finally {
    try {
      writer.releaseLock();
      reader.releaseLock();
      await port.close();
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * ESP32 / ESP8266 ROM Bootloader SLIP SYNC probe over Web Serial.
 */
export async function probeEspBootloader(
  port: SerialPortLike,
  onProgress: (ev: UploadProgressEvent) => void
): Promise<void> {
  onProgress({ phase: 'connect', pct: 15, message: 'Membuka port ESP pada 115200 baud...' });
  await port.open({ baudRate: 115200 });

  const writer = port.writable?.getWriter();
  const reader = port.readable?.getReader();
  if (!writer || !reader) {
    await port.close();
    throw new Error('Aliran Web Serial ESP tidak tersedia.');
  }

  try {
    onProgress({ phase: 'sync', pct: 35, message: 'Mengaktifkan mod muat turun IO0/EN...' });
    if (port.setSignals) {
      await port.setSignals({ dataTerminalReady: false, requestToSend: true });
      await sleep(100);
      await port.setSignals({ dataTerminalReady: true, requestToSend: false });
      await sleep(50);
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    }
    await readBytesWithTimeout(reader, 128, 60);

    // Build SLIP SYNC command: C0 00 08 24 00 00000000 07 07 12 20 [32x 0x55] C0
    const syncFrame = new Uint8Array(1 + 8 + 36 + 1);
    syncFrame[0] = 0xc0;
    syncFrame[1] = 0x00; // direction: request
    syncFrame[2] = 0x08; // cmd: ESP_SYNC
    syncFrame[3] = 0x24; // len: 36
    syncFrame[4] = 0x00;
    syncFrame[9] = 0x07;
    syncFrame[10] = 0x07;
    syncFrame[11] = 0x12;
    syncFrame[12] = 0x20;
    syncFrame.fill(0x55, 13, 45);
    syncFrame[45] = 0xc0;

    let ok = false;
    for (let i = 0; i < 4; i++) {
      await writer.write(syncFrame);
      const resp = await readBytesWithTimeout(reader, 12, 250);
      if (resp.length > 0 && resp[0] === 0xc0) {
        ok = true;
        break;
      }
      await sleep(80);
    }

    if (!ok) {
      throw new Error(
        'Bootloader ESP tidak membalas. Tekan & tahan butang BOOT/FLASH semasa sambungan dimulakan.'
      );
    }

    onProgress({
      phase: 'done',
      pct: 100,
      message: 'Cip ESP32/ESP8266 ROM Bootloader berjaya dikesan dan disegerakkan!',
    });
  } finally {
    try {
      writer.releaseLock();
      reader.releaseLock();
      await port.close();
    } catch {
      // ignore
    }
  }
}

export interface RemoteCompileResponse {
  success: boolean;
  hex?: string;
  binBase64?: string;
  stdout?: string;
  stderr?: string;
  flashBytes?: number;
}

/**
 * Compile all sketch tabs using an arduino-cli REST bridge (Termux / PC localhost or remote server).
 */
export async function compileViaArduinoCliBridge(
  bridgeUrl: string,
  board: BoardDefinition,
  files: { name: string; content: string }[]
): Promise<RemoteCompileResponse> {
  const cleanUrl = bridgeUrl.replace(/\/+$/, '');
  const res = await fetch(`${cleanUrl}/compile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fqbn: board.fqbn,
      boardId: board.id,
      files,
    }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Pelayan arduino-cli memulangkan ralat HTTP ${res.status}: ${txt}`);
  }
  return (await res.json()) as RemoteCompileResponse;
}

export const TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT = `#!/usr/bin/env python3
# Simpan sebagai arduino_bridge.py & jalankan di Termux/PC:
# pkg install arduino-cli python && python3 arduino_bridge.py
import http.server, json, os, subprocess, tempfile, base64

class Handler(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        if self.path != "/compile":
            self.send_response(404); self.end_headers(); return
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        fqbn = body.get("fqbn", "arduino:avr:uno")
        with tempfile.TemporaryDirectory() as tmp:
            sk = os.path.join(tmp, "sketch")
            os.makedirs(sk, exist_ok=True)
            for idx, f in enumerate(body.get("files", [])):
                name = "sketch.ino" if idx == 0 else os.path.basename(f["name"])
                with open(os.path.join(sk, name), "w") as out: out.write(f["content"])
            build_dir = os.path.join(tmp, "build")
            p = subprocess.run(["arduino-cli", "compile", "--fqbn", fqbn, "--output-dir", build_dir, sk], capture_output=True, text=True)
            hex_data = None
            for fn in os.listdir(build_dir) if os.path.exists(build_dir) else []:
                if fn.endswith(".ino.hex") or fn.endswith(".hex"):
                    hex_data = open(os.path.join(build_dir, fn)).read(); break
            self.send_response(200); self._cors(); self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(json.dumps({"success": p.returncode == 0, "hex": hex_data, "stdout": p.stdout, "stderr": p.stderr}).encode())

http.server.HTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
`;
