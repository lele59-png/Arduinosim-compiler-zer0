import type {
  BtRemoteMode,
  BtRemoteProtocolPacket,
  BtRemotePacketType,
  BtRemoteTelemetrySnapshot,
} from '../types/models';

export const SPP_UUID = '00001101-0000-1000-8000-00805F9B34FB';
export const BLE_NUS_SERVICE_UUID = '6E400001-B5A3-F393-E0A9-E50E24DCCA9E';
export const BLE_NUS_RX_CHAR_UUID = '6E400002-B5A3-F393-E0A9-E50E24DCCA9E';
export const BLE_NUS_TX_CHAR_UUID = '6E400003-B5A3-F393-E0A9-E50E24DCCA9E';

export const BT_FRAME_PREFIX = '@BT1|';

export function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= (input.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if (crc & 0x8000) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function createBtPacket<T = unknown>(
  type: BtRemotePacketType,
  deviceId: string,
  seq: number,
  payload: T,
  mode?: BtRemoteMode
): BtRemoteProtocolPacket<T> {
  return {
    v: 1,
    type,
    seq,
    ts: Date.now(),
    deviceId,
    mode,
    payload,
  };
}

export function encodeBtFrame<T = unknown>(packet: BtRemoteProtocolPacket<T>): string {
  const json = JSON.stringify(packet);
  const crc = crc16Ccitt(json);
  return `${BT_FRAME_PREFIX}${crc}|${json}\n`;
}

export function decodeBtFrame(rawLine: string): {
  ok: boolean;
  packet?: BtRemoteProtocolPacket;
  error?: string;
} {
  const line = String(rawLine || '').trim();
  if (!line) return { ok: false, error: 'EMPTY' };

  if (line.startsWith(BT_FRAME_PREFIX)) {
    const rest = line.slice(BT_FRAME_PREFIX.length);
    const sepIdx = rest.indexOf('|');
    if (sepIdx !== 4) {
      return { ok: false, error: 'INVALID_FRAME_HEADER' };
    }
    const rxCrc = rest.slice(0, 4).toUpperCase();
    const jsonStr = rest.slice(5);
    const expectedCrc = crc16Ccitt(jsonStr);
    if (rxCrc !== expectedCrc) {
      return { ok: false, error: `CRC_MISMATCH:${rxCrc}!=${expectedCrc}` };
    }
    try {
      const parsed = JSON.parse(jsonStr) as BtRemoteProtocolPacket;
      if (!parsed || parsed.v !== 1 || !parsed.type) {
        return { ok: false, error: 'INVALID_SCHEMA' };
      }
      return { ok: true, packet: parsed };
    } catch {
      return { ok: false, error: 'MALFORMED_JSON' };
    }
  }

  // Raw JSON fallback if external serial adapter stripped frame header
  if (line.startsWith('{') && line.endsWith('}')) {
    try {
      const parsed = JSON.parse(line) as BtRemoteProtocolPacket;
      if (parsed && parsed.v === 1 && parsed.type) {
        return { ok: true, packet: parsed };
      }
    } catch {
      return { ok: false, error: 'MALFORMED_RAW_JSON' };
    }
  }

  return { ok: false, error: 'UNRECOGNIZED_LINE' };
}

export class BtFrameStreamParser {
  private buffer = '';
  public crcErrorCount = 0;
  public parsedCount = 0;

  pushChunk(chunk: string): BtRemoteProtocolPacket[] {
    this.buffer += String(chunk || '');
    // Bound buffer in case of line noise without newlines
    if (this.buffer.length > 65536) {
      this.buffer = this.buffer.slice(-16384);
    }
    const packets: BtRemoteProtocolPacket[] = [];
    let nlIdx = this.buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = this.buffer.slice(0, nlIdx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(nlIdx + 1);
      if (line.trim()) {
        const res = decodeBtFrame(line);
        if (res.ok && res.packet) {
          this.parsedCount++;
          packets.push(res.packet);
        } else if (res.error && res.error !== 'EMPTY') {
          this.crcErrorCount++;
        }
      }
      nlIdx = this.buffer.indexOf('\n');
    }
    return packets;
  }

  reset(): void {
    this.buffer = '';
  }
}

export function nextReconnectDelayMs(attempt: number): number {
  const clamped = Math.max(0, Math.min(attempt, 6));
  return Math.min(15000, 900 * Math.pow(1.65, clamped));
}

export function buildPairAckPayload(
  hostName: string,
  boardName: string,
  sessionToken: string
): { hostName: string; boardName: string; sessionToken: string; accepted: boolean } {
  return {
    hostName,
    boardName,
    sessionToken,
    accepted: true,
  };
}

export function buildTelemetryPacket(
  deviceId: string,
  seq: number,
  snapshot: BtRemoteTelemetrySnapshot,
  mode: BtRemoteMode
): BtRemoteProtocolPacket<BtRemoteTelemetrySnapshot> {
  return createBtPacket('HOST_TELEMETRY', deviceId, seq, snapshot, mode);
}
