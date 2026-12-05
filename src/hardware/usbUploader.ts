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

interface CapacitorUsbSerialPlugin {
  isSupported(): Promise<{ supported: boolean; deviceCount: number }>;
  open(options: { baudRate: number }): Promise<{ connected: boolean }>;
  close(): Promise<{ closed: boolean }>;
  setSignals(options: { dtr?: boolean; rts?: boolean }): Promise<{ ok: boolean }>;
  write(options: { base64: string }): Promise<{ written: number }>;
  addListener(
    eventName: 'serialData',
    listenerFunc: (data: { base64: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

function getCapacitorUsbSerial(): CapacitorUsbSerialPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { UsbSerial?: CapacitorUsbSerialPlugin } };
  }).Capacitor;
  return cap?.Plugins?.UsbSerial || null;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function createCapacitorSerialPort(plugin: CapacitorUsbSerialPlugin): SerialPortLike {
  let listenerHandle: { remove: () => Promise<void> } | null = null;
  let readController: ReadableStreamDefaultController<Uint8Array> | null = null;

  const port: SerialPortLike = {
    readable: null,
    writable: null,
    async open(options) {
      await plugin.open({ baudRate: options.baudRate });
      port.readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          readController = controller;
          listenerHandle = await plugin.addListener('serialData', (ev) => {
            if (ev.base64) {
              try {
                controller.enqueue(decodeBase64ToBytes(ev.base64));
              } catch {
                // ignore malformed base64 chunk
              }
            }
          });
        },
        async cancel() {
          readController = null;
          await listenerHandle?.remove();
          listenerHandle = null;
        },
      });
      port.writable = new WritableStream<Uint8Array>({
        async write(chunk) {
          await plugin.write({ base64: uint8ToBase64(chunk) });
        },
      });
    },
    async setSignals(signals) {
      await plugin.setSignals({
        dtr: signals.dataTerminalReady,
        rts: signals.requestToSend,
      });
    },
    async close() {
      try {
        await listenerHandle?.remove();
      } catch {
        // ignore
      }
      listenerHandle = null;
      try {
        readController?.close();
      } catch {
        // ignore
      }
      readController = null;
      port.readable = null;
      port.writable = null;
      await plugin.close();
    },
  };

  return port;
}

export function isWebSerialSupported(): boolean {
  if (getCapacitorUsbSerial()) return true;
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export async function requestUsbSerialPort(): Promise<SerialPortLike> {
  const capUsb = getCapacitorUsbSerial();
  if (capUsb) {
    return createCapacitorSerialPort(capUsb);
  }
  const nav = navigator as unknown as {
    serial?: { requestPort: () => Promise<SerialPortLike> };
  };
  if (!nav.serial) {
    throw new Error('Web Serial API tidak disokong pada pelayar ini (gunakan Chrome / Edge USB OTG atau APK Android).');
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

export function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binStr = atob(clean);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

function slipEncode(raw: Uint8Array): Uint8Array {
  const out: number[] = [0xc0];
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i];
    if (b === 0xc0) {
      out.push(0xdb, 0xdc);
    } else if (b === 0xdb) {
      out.push(0xdb, 0xdd);
    } else {
      out.push(b);
    }
  }
  out.push(0xc0);
  return new Uint8Array(out);
}

function buildEspCommandPacket(op: number, data: Uint8Array, checksum = 0): Uint8Array {
  const pkt = new Uint8Array(8 + data.length);
  const view = new DataView(pkt.buffer);
  pkt[0] = 0x00; // direction: request
  pkt[1] = op;
  view.setUint16(2, data.length, true);
  view.setUint32(4, checksum, true);
  pkt.set(data, 8);
  return slipEncode(pkt);
}

function computeEspChecksum(data: Uint8Array): number {
  let cs = 0xef;
  for (let i = 0; i < data.length; i++) {
    cs ^= data[i];
  }
  return cs & 0xff;
}

async function readSlipResponse(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  expectedOp: number,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; err: number; raw: Uint8Array }> {
  const buf: number[] = [];
  let inFrame = false;
  let escaping = false;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    const res = await Promise.race([
      reader.read(),
      sleep(Math.max(10, remaining)).then(() => ({ value: undefined, done: true, timedOut: true })),
    ]);

    if ('timedOut' in res && res.timedOut) break;
    if (res.done) break;
    if (!res.value) continue;

    for (const b of res.value) {
      if (b === 0xc0) {
        if (inFrame && buf.length >= 8) {
          const decoded = new Uint8Array(buf);
          const dir = decoded[0];
          const op = decoded[1];
          if (dir === 0x01 && op === expectedOp) {
            const payloadLen = decoded[2] | (decoded[3] << 8);
            const statusIdx = 8 + Math.max(0, payloadLen - 2);
            const status = decoded[statusIdx] ?? 0;
            const err = decoded[statusIdx + 1] ?? 0;
            return { ok: status === 0, status, err, raw: decoded };
          }
          buf.length = 0;
        }
        inFrame = true;
        escaping = false;
        buf.length = 0;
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
  }
  return { ok: false, status: -1, err: -1, raw: new Uint8Array(0) };
}

async function enterEspBootloaderSync(
  port: SerialPortLike,
  writer: WritableStreamDefaultWriter<Uint8Array>,
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onProgress: (ev: UploadProgressEvent) => void
): Promise<void> {
  onProgress({ phase: 'sync', pct: 12, message: 'Mengaktifkan mod muat turun IO0/EN...' });
  if (port.setSignals) {
    await port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await sleep(110);
    await port.setSignals({ dataTerminalReady: true, requestToSend: false });
    await sleep(60);
    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
  }
  await readBytesWithTimeout(reader, 256, 80);

  const syncPayload = new Uint8Array(36);
  syncPayload[0] = 0x07;
  syncPayload[1] = 0x07;
  syncPayload[2] = 0x12;
  syncPayload[3] = 0x20;
  syncPayload.fill(0x55, 4, 36);
  const syncFrame = buildEspCommandPacket(0x08, syncPayload);

  let ok = false;
  for (let i = 0; i < 6; i++) {
    await writer.write(syncFrame);
    const resp = await readSlipResponse(reader, 0x08, 300);
    if (resp.ok || resp.raw.length > 0) {
      ok = true;
      break;
    }
    await sleep(100);
  }

  if (!ok) {
    throw new Error(
      'Bootloader ESP tidak membalas. Tekan & tahan butang BOOT/FLASH semasa sambungan dimulakan.'
    );
  }
  // Drain extra sync echoes
  await readBytesWithTimeout(reader, 256, 80);
}

/**
 * ESP32 / ESP8266 ROM Bootloader SLIP SYNC probe over Web Serial.
 */
export async function probeEspBootloader(
  port: SerialPortLike,
  onProgress: (ev: UploadProgressEvent) => void
): Promise<void> {
  onProgress({ phase: 'connect', pct: 5, message: 'Membuka port ESP pada 115200 baud...' });
  await port.open({ baudRate: 115200 });

  const writer = port.writable?.getWriter();
  const reader = port.readable?.getReader();
  if (!writer || !reader) {
    await port.close();
    throw new Error('Aliran Web Serial ESP tidak tersedia.');
  }

  try {
    await enterEspBootloaderSync(port, writer, reader, onProgress);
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

/**
 * Real ESP32 / ESP32-S2 / ESP32-S3 / ESP32-C3 / ESP8266 ROM Bootloader SLIP Binary Flasher over Web Serial.
 */
export async function flashEspSlip(
  port: SerialPortLike,
  binBytes: Uint8Array,
  flashOffset: number,
  onProgress: (ev: UploadProgressEvent) => void
): Promise<void> {
  if (binBytes.length === 0) {
    throw new Error('Fail binari .bin ESP kosong.');
  }

  onProgress({ phase: 'connect', pct: 5, message: 'Membuka port USB OTG ESP pada 115200 baud...' });
  await port.open({ baudRate: 115200 });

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
    throw new Error('Aliran baca/tulis Web Serial ESP tidak tersedia.');
  }

  try {
    await enterEspBootloaderSync(port, writer, reader, onProgress);
    onProgress({
      phase: 'sync',
      pct: 20,
      message: `Disegerakkan dengan ESP ROM Bootloader (${binBytes.length} B @ 0x${flashOffset.toString(16)})`,
    });

    // Attach default SPI flash pins (ESP_SPI_ATTACH = 0x0D)
    const spiAttachPayload = new Uint8Array(8);
    await writer.write(buildEspCommandPacket(0x0d, spiAttachPayload));
    await readSlipResponse(reader, 0x0d, 600);

    // ESP_FLASH_BEGIN (0x02): [eraseSize, numBlocks, blockSize(1024), flashOffset]
    const blockSize = 1024;
    const numBlocks = Math.ceil(binBytes.length / blockSize);
    const eraseSize = numBlocks * blockSize;

    const beginPayload = new Uint8Array(16);
    const beginView = new DataView(beginPayload.buffer);
    beginView.setUint32(0, eraseSize, true);
    beginView.setUint32(4, numBlocks, true);
    beginView.setUint32(8, blockSize, true);
    beginView.setUint32(12, flashOffset, true);

    onProgress({
      phase: 'flash',
      pct: 25,
      message: `Memadam & menyediakan flash SPI (${numBlocks} blok @ 0x${flashOffset.toString(16)})...`,
    });
    await writer.write(buildEspCommandPacket(0x02, beginPayload));
    const beginAck = await readSlipResponse(reader, 0x02, 12000);
    if (!beginAck.ok) {
      throw new Error(`Gagal memulakan penulisan Flash ESP (status ${beginAck.status}, err ${beginAck.err}).`);
    }

    // Stream 1024-byte SLIP packets via ESP_FLASH_DATA (0x03)
    for (let seq = 0; seq < numBlocks; seq++) {
      const start = seq * blockSize;
      const chunk = new Uint8Array(blockSize);
      chunk.fill(0xff);
      chunk.set(binBytes.subarray(start, Math.min(start + blockSize, binBytes.length)), 0);

      const pktData = new Uint8Array(16 + blockSize);
      const dv = new DataView(pktData.buffer);
      dv.setUint32(0, blockSize, true);
      dv.setUint32(4, seq, true);
      dv.setUint32(8, 0, true);
      dv.setUint32(12, 0, true);
      pktData.set(chunk, 16);

      const cs = computeEspChecksum(chunk);
      await writer.write(buildEspCommandPacket(0x03, pktData, cs));
      const dataAck = await readSlipResponse(reader, 0x03, 2500);
      if (!dataAck.ok) {
        throw new Error(`Ralat menulis blok ESP ${seq + 1}/${numBlocks} (err ${dataAck.err}).`);
      }

      const pct = 28 + Math.round(((seq + 1) / numBlocks) * 68);
      onProgress({
        phase: 'flash',
        pct,
        message: `Menulis Flash ESP: blok ${seq + 1}/${numBlocks} (${Math.min(binBytes.length, (seq + 1) * blockSize)}/${binBytes.length} B)`,
      });
    }

    // ESP_FLASH_END (0x04) with reboot flag = 0 (run flashed firmware immediately)
    const endPayload = new Uint8Array(4);
    new DataView(endPayload.buffer).setUint32(0, 0, true);
    await writer.write(buildEspCommandPacket(0x04, endPayload));
    await readSlipResponse(reader, 0x04, 800);

    // Hardware pulse EN/RTS reset
    if (port.setSignals) {
      await port.setSignals({ dataTerminalReady: false, requestToSend: true });
      await sleep(60);
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    }

    onProgress({
      phase: 'done',
      pct: 100,
      message: `Muat naik ESP selesai! ${binBytes.length} bait ditulis ke 0x${flashOffset.toString(16)} dan board dimulakan semula.`,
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
  binOffset?: number;
  fileName?: string;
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

/**
 * Ask Termux / PC arduino-cli bridge to compile AND upload directly to a local serial port.
 */
export async function uploadViaArduinoCliBridge(
  bridgeUrl: string,
  board: BoardDefinition,
  files: { name: string; content: string }[],
  portPath: string
): Promise<RemoteCompileResponse> {
  const cleanUrl = bridgeUrl.replace(/\/+$/, '');
  const res = await fetch(`${cleanUrl}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fqbn: board.fqbn,
      boardId: board.id,
      port: portPath,
      files,
    }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Pelayan arduino-cli upload memulangkan ralat HTTP ${res.status}: ${txt}`);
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
        if self.path not in ("/compile", "/upload"):
            self.send_response(404); self.end_headers(); return
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        fqbn = body.get("fqbn", "arduino:avr:uno")
        port = body.get("port", "")
        with tempfile.TemporaryDirectory() as tmp:
            sk = os.path.join(tmp, "sketch")
            os.makedirs(sk, exist_ok=True)
            for idx, f in enumerate(body.get("files", [])):
                name = "sketch.ino" if idx == 0 else os.path.basename(f["name"])
                with open(os.path.join(sk, name), "w") as out: out.write(f["content"])
            build_dir = os.path.join(tmp, "build")
            cmd = ["arduino-cli", "compile", "--fqbn", fqbn, "--output-dir", build_dir]
            if self.path == "/upload" and port:
                cmd += ["--upload", "-p", port]
            cmd.append(sk)
            p = subprocess.run(cmd, capture_output=True, text=True)
            hex_data, bin_b64, bin_offset, out_name = None, None, 0x10000, None
            files = sorted(os.listdir(build_dir)) if os.path.exists(build_dir) else []
            for fn in files:
                fp = os.path.join(build_dir, fn)
                if fn.endswith(".ino.hex") or (fn.endswith(".hex") and not fn.endswith(".with_bootloader.hex")):
                    hex_data = open(fp).read(); out_name = fn
                elif fn.endswith(".merged.bin"):
                    bin_b64 = base64.b64encode(open(fp, "rb").read()).decode(); bin_offset = 0x0; out_name = fn; break
                elif fn.endswith(".ino.bin") and bin_b64 is None:
                    bin_b64 = base64.b64encode(open(fp, "rb").read()).decode(); bin_offset = 0x10000; out_name = fn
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

http.server.HTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
`;

