import type {
  BtRemoteMode,
  BtRemoteProtocolPacket,
  BtRemotePacketType,
  BtRemoteTelemetrySnapshot,
  McsWpEnvelope,
  McsWpModule,
} from '../types/models';

export const SPP_UUID = '00001101-0000-1000-8000-00805F9B34FB';
export const BLE_NUS_SERVICE_UUID = '6E400001-B5A3-F393-E0A9-E50E24DCCA9E';
export const BLE_NUS_RX_CHAR_UUID = '6E400002-B5A3-F393-E0A9-E50E24DCCA9E';
export const BLE_NUS_TX_CHAR_UUID = '6E400003-B5A3-F393-E0A9-E50E24DCCA9E';

export const BT_FRAME_PREFIX = '@BT1|';
export const MCS_WP_PREFIX = '@MCS1|';
export const MCS_WP_VERSION = '1.0' as const;

export const BOT_ALLOWED_COMMANDS = [
  'START',
  'STOP',
  'STATUS',
  'PING',
  'LED_ON',
  'LED_OFF',
  'RESET_COUNTERS',
  'SEND_MSG',
] as const;

export type AllowedBotCommand = (typeof BOT_ALLOWED_COMMANDS)[number];

export function validateBotCommand(
  command: string,
  message?: string
): { ok: true; command: AllowedBotCommand; safeMessage: string } | { ok: false; reason: string } {
  const upper = String(command || '').trim().toUpperCase();
  if (!(BOT_ALLOWED_COMMANDS as readonly string[]).includes(upper)) {
    return {
      ok: false,
      reason: `Arahan "${upper}" ditolak: hanya arahan Bot dibenarkan (${BOT_ALLOWED_COMMANDS.join(', ')}).`,
    };
  }
  const safeMessage = String(message || '')
    .replace(/[\r\n\0`$|;&<>]/g, ' ')
    .trim()
    .slice(0, 120);
  return { ok: true, command: upper as AllowedBotCommand, safeMessage };
}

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

export function mcsChecksum(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0');
}

export function computeMcsEnvelopeChecksum<T = unknown>(
  env: Omit<McsWpEnvelope<T>, 'checksum'>
): string {
  const payloadStr = JSON.stringify(env.payload ?? null);
  return mcsChecksum(
    `${env.version}|${env.sessionId}|${env.module}|${env.type}|${env.sequenceNumber}|${env.timestamp}|${payloadStr}`
  );
}

export function createMcsWpEnvelope<T = unknown>(params: {
  sessionId: string;
  module: McsWpModule;
  type: string;
  sequenceNumber: number;
  payload: T;
  ackRequired?: boolean;
}): McsWpEnvelope<T> {
  const base: Omit<McsWpEnvelope<T>, 'checksum'> = {
    version: MCS_WP_VERSION,
    protocol: 'MCS-WP',
    sessionId: params.sessionId,
    module: params.module,
    type: params.type,
    sequenceNumber: params.sequenceNumber,
    timestamp: Date.now(),
    payload: params.payload,
    ackRequired: params.ackRequired ?? false,
  };
  return {
    ...base,
    checksum: computeMcsEnvelopeChecksum(base),
  };
}

export function encodeMcsWpFrame<T = unknown>(envelope: McsWpEnvelope<T>): string {
  return `${MCS_WP_PREFIX}${JSON.stringify(envelope)}\n`;
}

export function decodeMcsWpFrame(rawLine: string): {
  ok: boolean;
  envelope?: McsWpEnvelope;
  error?: string;
} {
  const line = String(rawLine || '').trim();
  if (!line.startsWith(MCS_WP_PREFIX)) {
    return { ok: false, error: 'NOT_MCS_WP' };
  }
  const jsonStr = line.slice(MCS_WP_PREFIX.length);
  try {
    const parsed = JSON.parse(jsonStr) as McsWpEnvelope;
    if (
      !parsed ||
      parsed.protocol !== 'MCS-WP' ||
      parsed.version !== MCS_WP_VERSION ||
      !parsed.module ||
      !parsed.type ||
      typeof parsed.sequenceNumber !== 'number'
    ) {
      return { ok: false, error: 'INVALID_MCS_SCHEMA' };
    }
    const expected = computeMcsEnvelopeChecksum({
      version: parsed.version,
      protocol: parsed.protocol,
      sessionId: parsed.sessionId,
      module: parsed.module,
      type: parsed.type,
      sequenceNumber: parsed.sequenceNumber,
      timestamp: parsed.timestamp,
      payload: parsed.payload,
      ackRequired: parsed.ackRequired,
    });
    if (String(parsed.checksum || '').toUpperCase() !== expected) {
      return { ok: false, error: `CHECKSUM_MISMATCH:${parsed.checksum}!=${expected}` };
    }
    return { ok: true, envelope: parsed };
  } catch {
    return { ok: false, error: 'MALFORMED_MCS_JSON' };
  }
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

export type ParsedTransportItem =
  | { kind: 'BT1'; packet: BtRemoteProtocolPacket }
  | { kind: 'MCS1'; envelope: McsWpEnvelope };

export class BtFrameStreamParser {
  private buffer = '';
  public crcErrorCount = 0;
  public parsedCount = 0;

  pushChunkMixed(chunk: string): ParsedTransportItem[] {
    this.buffer += String(chunk || '');
    // Large Wi-Fi WebSocket chunks may reach ~1MB when streaming media
    if (this.buffer.length > 2_097_152) {
      this.buffer = this.buffer.slice(-524_288);
    }
    const items: ParsedTransportItem[] = [];
    let nlIdx = this.buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = this.buffer.slice(0, nlIdx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(nlIdx + 1);
      const trimmed = line.trim();
      if (trimmed) {
        if (trimmed.startsWith(MCS_WP_PREFIX)) {
          const mcsRes = decodeMcsWpFrame(trimmed);
          if (mcsRes.ok && mcsRes.envelope) {
            this.parsedCount++;
            items.push({ kind: 'MCS1', envelope: mcsRes.envelope });
          } else {
            this.crcErrorCount++;
          }
        } else {
          const res = decodeBtFrame(trimmed);
          if (res.ok && res.packet) {
            this.parsedCount++;
            items.push({ kind: 'BT1', packet: res.packet });
          } else if (res.error && res.error !== 'EMPTY') {
            this.crcErrorCount++;
          }
        }
      }
      nlIdx = this.buffer.indexOf('\n');
    }
    return items;
  }

  pushChunk(chunk: string): BtRemoteProtocolPacket[] {
    return this.pushChunkMixed(chunk)
      .filter((x): x is { kind: 'BT1'; packet: BtRemoteProtocolPacket } => x.kind === 'BT1')
      .map((x) => x.packet);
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
