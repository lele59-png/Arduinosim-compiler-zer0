import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bluetooth,
  BluetoothConnected,
  BluetoothSearching,
  Bot,
  CheckCircle2,
  Compass,
  Copy,
  Cpu,
  FileImage,
  Gamepad2,
  HardDrive,
  Laptop,
  Mic,
  Monitor,
  MousePointer2,
  Music,
  Pause,
  Play,
  PlugZap,
  Power,
  RefreshCw,
  Send,
  SkipBack,
  SkipForward,
  Sliders,
  Smartphone,
  Terminal,
  Trash2,
  Upload,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import type {
  BtRemoteClientInfo,
  BtRemoteInputState,
  BtRemoteMode,
  BtRemoteSensorPayload,
  BtRemoteTelemetrySnapshot,
  McsWpPacketLogEntry,
  McsWpTransport,
  VirtualEsp32StorageFile,
} from '../types/models';
import {
  BluetoothRemoteClientController,
  getBtRuntimePlatform,
  type BtComPortInfo,
  type BtDiscoveredDevice,
} from '../hardware/bluetoothRemoteClient';
import {
  BOT_ALLOWED_COMMANDS,
  buildTelemetryPacket,
  createBtPacket,
  mcsChecksum,
  validateBotCommand,
} from '../hardware/bluetoothRemoteProtocol';

type WirelessLabModuleTab =
  | 'CONNECTION'
  | 'FILE_TRANSFER'
  | 'GYRO_MOUSE'
  | 'MUSIC_PLAYER'
  | 'BOT_CONTROLLER'
  | 'GAME_CONTROLLER'
  | 'SERIAL_TERMINAL';

interface IncomingFileAssembly {
  transferId: string;
  name: string;
  mime: string;
  totalChunks: number;
  sizeBytes: number;
  expectedChecksum: string;
  transport: McsWpTransport;
  chunks: Map<number, string>;
}

interface MusicTrackEntry {
  id: string;
  title: string;
  dataUrl: string;
  mime: string;
  source: 'LOCAL_FILE' | 'SYNTH_TONE';
}

interface TerminalEntry {
  id: string;
  ts: number;
  dir: 'TX' | 'RX' | 'SYS';
  text: string;
  hex: string;
}

function toHexString(text: string): string {
  return Array.from(new TextEncoder().encode(text))
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

function fromHexString(hex: string): string | null {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (!clean || clean.length % 2 !== 0) return null;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

function createSynthToneWavDataUrl(freqHz: number, durationSec = 2.0): string {
  const sampleRate = 16000;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalSamples * 2, true);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t * 20) * Math.min(1, (durationSec - t) * 12);
    const val = Math.sin(2 * Math.PI * freqHz * t) * 0.35 * env;
    view.setInt16(44 + i * 2, Math.round(val * 32767), true);
  }
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export const BluetoothRemoteModal: React.FC = () => {
  const {
    state,
    setShowBluetoothRemote,
    applyBtRemoteInput,
    getBtRemoteTelemetrySnapshot,
    virtualEsp32Files,
    saveVirtualEsp32File,
    renderVirtualImageToDisplay,
    setSerialTab,
  } = useIde();

  const isMs = state.lang === 'ms';
  const open = state.showBluetoothRemote;
  const platform = useMemo(() => getBtRuntimePlatform(), []);
  const defaultRole: 'TX' | 'HOST' = platform === 'WINDOWS_ELECTRON' ? 'HOST' : 'TX';

  const [role, setRole] = useState<'TX' | 'HOST'>(defaultRole);
  const [activeTab, setActiveTab] = useState<WirelessLabModuleTab>('CONNECTION');
  const [mode, setMode] = useState<BtRemoteMode>('FULL_LAB');
  const [transport, setTransport] = useState<'VIRTUAL' | 'WIFI_WS' | 'RFCOMM' | 'BLE'>('VIRTUAL');

  // Connection state
  const [wsUrlInput, setWsUrlInput] = useState('ws://127.0.0.1:8765');
  const [wsHostPort, setWsHostPort] = useState(8765);
  const [wifiWsRunning, setWifiWsRunning] = useState(false);
  const [wifiLanUrls, setWifiLanUrls] = useState<string[]>([]);
  const [pairedDevices, setPairedDevices] = useState<BtDiscoveredDevice[]>([]);
  const [scannedDevices, setScannedDevices] = useState<BtDiscoveredDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [txConnected, setTxConnected] = useState(false);
  const [txTargetName, setTxTargetName] = useState('');
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [btError, setBtError] = useState<string | null>(null);

  // Host / Virtual ESP32 state
  const [hostRunning, setHostRunning] = useState(false);
  const [hostClients, setHostClients] = useState<BtRemoteClientInfo[]>([]);
  const [comPorts, setComPorts] = useState<BtComPortInfo[]>([]);
  const [remoteTelemetry, setRemoteTelemetry] = useState<BtRemoteTelemetrySnapshot | null>(null);
  const [lastHostRxNote, setLastHostRxNote] = useState<string>('');

  // Phone sensors
  const [sensorsStreaming, setSensorsStreaming] = useState(false);
  const [enableMic, setEnableMic] = useState(false);
  const [sensorData, setSensorData] = useState<BtRemoteSensorPayload>({
    accelX: 0,
    accelY: 0,
    accelZ: 9.81,
    gyroX: 0,
    gyroY: 0,
    gyroZ: 0,
    micRmsPct: 0,
  });

  // Module 1: File Transfer state
  const [selectedTransferFile, setSelectedTransferFile] = useState<{
    name: string;
    mime: string;
    sizeBytes: number;
    dataUrl: string;
  } | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferProgressPct, setTransferProgressPct] = useState(0);
  const [transferStats, setTransferStats] = useState<{
    checksum: string;
    retries: number;
    chunksSent: number;
    totalChunks: number;
    status: string;
  } | null>(null);
  const incomingAssembliesRef = useRef<Map<string, IncomingFileAssembly>>(new Map());
  const incomingAudioChunksRef = useRef<Map<string, { title: string; mime: string; total: number; chunks: Map<number, string> }>>(new Map());

  // Module 2: Gyro Mouse state
  const [gyroMouseEnabled, setGyroMouseEnabled] = useState(false);
  const [gyroSensitivity, setGyroSensitivity] = useState(1.6);
  const [gyroSmoothing, setGyroSmoothing] = useState(0.45);
  const [gyroDeadzone, setGyroDeadzone] = useState(0.08);
  const [winHostMouseActive, setWinHostMouseActive] = useState(false);
  const [virtualCursor, setVirtualCursor] = useState<{ x: number; y: number; lastClick: string }>({
    x: 50,
    y: 50,
    lastClick: '-',
  });
  const smoothedDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const trackpadPrevRef = useRef<{ x: number; y: number } | null>(null);

  // Module 3: Music Player state
  const [playlist, setPlaylist] = useState<MusicTrackEntry[]>(() => [
    {
      id: 'tone_440',
      title: 'Test Audio 440Hz (A4 Sine)',
      mime: 'audio/wav',
      dataUrl: createSynthToneWavDataUrl(440, 2.5),
      source: 'SYNTH_TONE',
    },
    {
      id: 'tone_587',
      title: 'Test Audio 587Hz (D5 Sine)',
      mime: 'audio/wav',
      dataUrl: createSynthToneWavDataUrl(587.33, 2.5),
      source: 'SYNTH_TONE',
    },
  ]);
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicVolume, setMusicVolume] = useState(75);
  const [hostAudioSrc, setHostAudioSrc] = useState<{ title: string; dataUrl: string } | null>(null);
  const hostAudioRef = useRef<HTMLAudioElement | null>(null);

  // Module 4: Bot Controller state
  const [botRunning, setBotRunning] = useState(false);
  const [botMessageInput, setBotMessageInput] = useState('');
  const [botCustomCmdInput, setBotCustomCmdInput] = useState('');
  const [botLogs, setBotLogs] = useState<string[]>([]);

  // Module 5: Game Controller & GPIO state
  const [switches, setSwitches] = useState<Record<string, boolean>>({ D2: false, D3: false });
  const [buttons, setButtons] = useState<Record<string, boolean>>({ D4: false, D5: false });
  const [sliders, setSliders] = useState<Record<string, number>>({ D9: 0, D10: 0 });
  const [potPct, setPotPct] = useState<number>(50);
  const [joystick, setJoystick] = useState<{ x: number; y: number; pressed: boolean }>({
    x: 50,
    y: 50,
    pressed: false,
  });
  const [gamepadButtons, setGamepadButtons] = useState<Record<string, boolean>>({
    UP: false,
    DOWN: false,
    LEFT: false,
    RIGHT: false,
    A: false,
    B: false,
    X: false,
    Y: false,
    L1: false,
    R1: false,
  });

  // Module 6: Serial Terminal & MCS-WP Packet Log state
  const [termFormat, setTermFormat] = useState<'TEXT' | 'HEX'>('TEXT');
  const [termInput, setTermInput] = useState('');
  const [termEntries, setTermEntries] = useState<TerminalEntry[]>([]);
  const [packetLogs, setPacketLogs] = useState<McsWpPacketLogEntry[]>([]);

  const controllerRef = useRef<BluetoothRemoteClientController | null>(null);
  const latestStateRef = useRef({
    mode,
    switches,
    buttons,
    sliders,
    potPct,
    joystick,
    gamepadButtons,
    sensorData,
    txConnected,
    hostRunning,
    hostClients,
    role,
    gyroMouseEnabled,
    gyroSensitivity,
    gyroSmoothing,
    gyroDeadzone,
    winHostMouseActive,
    musicVolume,
    botRunning,
  });
  latestStateRef.current = {
    mode,
    switches,
    buttons,
    sliders,
    potPct,
    joystick,
    gamepadButtons,
    sensorData,
    txConnected,
    hostRunning,
    hostClients,
    role,
    gyroMouseEnabled,
    gyroSensitivity,
    gyroSmoothing,
    gyroDeadzone,
    winHostMouseActive,
    musicVolume,
    botRunning,
  };

  const appendTerminalEntry = useCallback((dir: 'TX' | 'RX' | 'SYS', raw: string) => {
    setTermEntries((prev) => [
      ...prev.slice(-149),
      {
        id: `term_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ts: Date.now(),
        dir,
        text: raw,
        hex: toHexString(raw),
      },
    ]);
  }, []);

  const buildCurrentInputs = useCallback((): BtRemoteInputState => {
    const cur = latestStateRef.current;
    const digitalPins: Record<string, number> = {
      '2': cur.switches.D2 ? 1 : 0,
      '3': cur.switches.D3 ? 1 : 0,
      '4': cur.buttons.D4 || cur.gamepadButtons.A ? 1 : 0,
      '5': cur.buttons.D5 || cur.gamepadButtons.B ? 1 : 0,
      '6': cur.gamepadButtons.X ? 1 : 0,
      '7': cur.gamepadButtons.Y ? 1 : 0,
      '8': cur.joystick.pressed ? 0 : 1,
      '11': cur.gamepadButtons.L1 ? 1 : 0,
      '12': cur.gamepadButtons.R1 ? 1 : 0,
    };
    const analogPins: Record<string, number> = {
      '9': cur.sliders.D9 ?? 0,
      '10': cur.sliders.D10 ?? 0,
      A0: Math.round((cur.potPct / 100) * 1023),
      A1: Math.round((cur.joystick.x / 100) * 1023),
      A2: Math.round((cur.joystick.y / 100) * 1023),
    };
    return {
      switches: cur.switches,
      buttons: cur.buttons,
      sliders: cur.sliders,
      potPct: cur.potPct,
      joystick: cur.joystick,
      digitalPins,
      analogPins,
    };
  }, []);

  const transmitInputNow = useCallback(
    (overrideSensors?: BtRemoteSensorPayload) => {
      const ctrl = controllerRef.current;
      const cur = latestStateRef.current;
      const inputs = buildCurrentInputs();
      const sData = overrideSensors ?? cur.sensorData;
      if (ctrl && cur.txConnected) {
        if (cur.mode === 'REMOTE_CONTROL' || cur.mode === 'FULL_LAB') {
          void ctrl.sendFromTx(
            createBtPacket('INPUT_STATE', ctrl.getDeviceId(), ctrl.nextSeq(), inputs, cur.mode)
          );
        }
        if (cur.mode === 'REMOTE_SENSOR' || cur.mode === 'FULL_LAB') {
          void ctrl.sendFromTx(
            createBtPacket('SENSOR_FRAME', ctrl.getDeviceId(), ctrl.nextSeq(), sData, cur.mode)
          );
        }
      }
    },
    [buildCurrentInputs]
  );

  // Sync audio element volume when host plays audio
  useEffect(() => {
    if (hostAudioRef.current) {
      hostAudioRef.current.volume = Math.max(0, Math.min(1, musicVolume / 100));
    }
  }, [musicVolume]);

  // Initialize controller
  useEffect(() => {
    if (!open) return;
    const ctrl = new BluetoothRemoteClientController({
      onDeviceFound: (dev) => {
        setScannedDevices((prev) => {
          const exists = prev.some((x) => x.address === dev.address && x.transport === dev.transport);
          if (exists) {
            return prev.map((x) =>
              x.address === dev.address && x.transport === dev.transport ? { ...x, ...dev } : x
            );
          }
          return [...prev, dev];
        });
      },
      onTxConnectionChanged: (info) => {
        setTxConnected(info.connected);
        setTxTargetName(info.name || info.address || '');
        if (info.reason && !info.connected) {
          setBtError(info.reason);
        } else {
          setBtError(null);
        }
        appendTerminalEntry(
          'SYS',
          info.connected ? `Connected via ${info.transport} (${info.name || info.address})` : `Disconnected (${info.reason || 'OK'})`
        );
      },
      onHostStateChanged: (info) => {
        setHostRunning(info.running);
        if (typeof info.wifiWsRunning === 'boolean') setWifiWsRunning(info.wifiWsRunning);
        if (typeof info.wifiWsPort === 'number') setWsHostPort(info.wifiWsPort);
        if (Array.isArray(info.lanUrls)) setWifiLanUrls(info.lanUrls);
        setHostClients(info.clients);
        if (info.error) setBtError(info.error);
      },
      onMcsPacketLogged: (entry) => {
        setPacketLogs((prev) => [...prev.slice(-149), entry]);
      },
      onMcsEnvelopeReceived: (clientId, env, rxTransport) => {
        const p = (env.payload ?? {}) as Record<string, unknown>;
        switch (env.module) {
          case 'FILE_TRANSFER': {
            if (env.type === 'FILE_START') {
              const transferId = String(p.transferId || '');
              incomingAssembliesRef.current.set(transferId, {
                transferId,
                name: String(p.name || 'received.bin'),
                mime: String(p.mime || 'application/octet-stream'),
                totalChunks: Number(p.totalChunks || 1),
                sizeBytes: Number(p.sizeBytes || 0),
                expectedChecksum: String(p.checksum || ''),
                transport: rxTransport,
                chunks: new Map(),
              });
              setLastHostRxNote(`FILE_START: ${String(p.name)} (${Math.round(Number(p.sizeBytes || 0) / 1024)} KB)`);
            } else if (env.type === 'FILE_CHUNK') {
              const transferId = String(p.transferId || '');
              const asm = incomingAssembliesRef.current.get(transferId);
              if (asm) {
                asm.chunks.set(Number(p.index || 0), String(p.data || ''));
              }
            } else if (env.type === 'FILE_END') {
              const transferId = String(p.transferId || '');
              const asm = incomingAssembliesRef.current.get(transferId);
              if (asm) {
                let combined = '';
                for (let i = 0; i < asm.totalChunks; i++) {
                  combined += asm.chunks.get(i) ?? '';
                }
                const calcCrc = mcsChecksum(combined);
                const crcOk = !asm.expectedChecksum || calcCrc === asm.expectedChecksum;
                const saved = saveVirtualEsp32File({
                  name: asm.name,
                  mime: asm.mime,
                  sizeBytes: asm.sizeBytes || combined.length,
                  checksum: calcCrc,
                  dataUrl: combined.startsWith('data:') ? combined : undefined,
                  textContent: combined.startsWith('data:') ? undefined : combined,
                  sourceTransport: asm.transport,
                });
                incomingAssembliesRef.current.delete(transferId);
                setLastHostRxNote(
                  `SAVED ${saved.path} · CRC ${calcCrc} (${crcOk ? 'VERIFIED' : 'MISMATCH'})`
                );
                appendTerminalEntry('RX', `[FILE SAVED] ${saved.path} (${saved.sizeBytes}B, CRC=${calcCrc})`);
              }
            }
            break;
          }
          case 'GYRO_MOUSE': {
            const dx = Math.trunc(Number(p.dx || 0));
            const dy = Math.trunc(Number(p.dy || 0));
            const click = p.click === 'LEFT' || p.click === 'RIGHT' ? p.click : undefined;
            const scroll = Number(p.scroll || 0);
            setVirtualCursor((prev) => ({
              x: Math.max(2, Math.min(98, prev.x + dx * 0.45)),
              y: Math.max(2, Math.min(98, prev.y + dy * 0.45)),
              lastClick: click || (scroll ? `SCROLL ${scroll > 0 ? 'UP' : 'DN'}` : prev.lastClick),
            }));
            setLastHostRxNote(`GYRO_MOUSE: dx=${dx}, dy=${dy}${click ? `, click=${click}` : ''}${scroll ? `, scroll=${scroll}` : ''}`);
            if (latestStateRef.current.winHostMouseActive && platform === 'WINDOWS_ELECTRON') {
              void ctrl.injectHostMouse({ dx, dy, click, scroll });
            }
            break;
          }
          case 'MUSIC_PLAYER': {
            if (env.type === 'AUDIO_CHUNK') {
              const tid = String(p.trackId || 'track');
              let entry = incomingAudioChunksRef.current.get(tid);
              if (!entry) {
                entry = {
                  title: String(p.title || 'Streamed Track'),
                  mime: String(p.mime || 'audio/mpeg'),
                  total: Number(p.total || 1),
                  chunks: new Map(),
                };
                incomingAudioChunksRef.current.set(tid, entry);
              }
              entry.chunks.set(Number(p.index || 0), String(p.data || ''));
              if (entry.chunks.size >= entry.total) {
                let fullUrl = '';
                for (let i = 0; i < entry.total; i++) fullUrl += entry.chunks.get(i) ?? '';
                incomingAudioChunksRef.current.delete(tid);
                setHostAudioSrc({ title: entry.title, dataUrl: fullUrl });
                window.setTimeout(() => {
                  void hostAudioRef.current?.play().catch(() => undefined);
                }, 40);
                setLastHostRxNote(`MUSIC STREAM READY: ${entry.title}`);
              }
            } else if (env.type === 'MUSIC_CONTROL') {
              const action = String(p.action || '').toUpperCase();
              if (typeof p.volume === 'number') setMusicVolume(p.volume);
              if (action === 'PLAY') {
                setMusicPlaying(true);
                void hostAudioRef.current?.play().catch(() => undefined);
              } else if (action === 'PAUSE') {
                setMusicPlaying(false);
                hostAudioRef.current?.pause();
              } else if (action === 'VOLUME' && hostAudioRef.current && typeof p.volume === 'number') {
                hostAudioRef.current.volume = Math.max(0, Math.min(1, p.volume / 100));
              }
              setLastHostRxNote(`MUSIC_CONTROL: ${action}${typeof p.volume === 'number' ? ` VOL=${p.volume}%` : ''}`);
            }
            break;
          }
          case 'BOT_CONTROLLER': {
            const cmd = String(p.command || '');
            const msg = String(p.message || '');
            const check = validateBotCommand(cmd, msg);
            if (!check.ok) {
              setBotLogs((prev) => [...prev.slice(-49), `[BLOCKED] ${check.reason}`]);
              break;
            }
            if (check.command === 'START') {
              setBotRunning(true);
              applyBtRemoteInput(clientId, { switches: { D2: true }, buttons: {}, sliders: {}, digitalPins: { '2': 1 } }, null);
            } else if (check.command === 'STOP') {
              setBotRunning(false);
              applyBtRemoteInput(clientId, { switches: { D2: false }, buttons: {}, sliders: {}, digitalPins: { '2': 0 } }, null);
            } else if (check.command === 'LED_ON') {
              applyBtRemoteInput(clientId, { switches: { D3: true }, buttons: {}, sliders: {}, digitalPins: { '3': 1 } }, null);
            } else if (check.command === 'LED_OFF') {
              applyBtRemoteInput(clientId, { switches: { D3: false }, buttons: {}, sliders: {}, digitalPins: { '3': 0 } }, null);
            } else if (check.command === 'RESET_COUNTERS') {
              setPacketLogs([]);
            }
            const logMsg = `[BOT:${check.command}] ${check.safeMessage || 'OK'}`;
            setBotLogs((prev) => [...prev.slice(-49), logMsg]);
            setLastHostRxNote(logMsg);
            appendTerminalEntry('RX', logMsg);
            break;
          }
          case 'GAME_CONTROLLER': {
            const inputs = (p.inputs ?? {}) as BtRemoteInputState;
            applyBtRemoteInput(clientId, inputs, null);
            setLastHostRxNote(`GAMEPAD: ${String(p.activeButton || 'AXIS')} (${clientId})`);
            break;
          }
          case 'SERIAL_TERMINAL': {
            const txt = String(p.data || '');
            appendTerminalEntry('RX', txt);
            setLastHostRxNote(`SERIAL RX: ${txt.slice(0, 60)}`);
            break;
          }
          default:
            break;
        }
      },
      onPacketReceived: (clientId, pkt) => {
        if (pkt.type === 'INPUT_STATE') {
          const payload = pkt.payload as BtRemoteInputState;
          applyBtRemoteInput(clientId, payload, null);
          setLastHostRxNote(
            `${pkt.deviceId}: SW[${payload.switches?.D2 ? '1' : '0'},${payload.switches?.D3 ? '1' : '0'}] PWM9=${payload.sliders?.D9 ?? 0} POT=${payload.potPct ?? 0}%`
          );
        } else if (pkt.type === 'SENSOR_FRAME') {
          const sensors = pkt.payload as BtRemoteSensorPayload;
          applyBtRemoteInput(clientId, { switches: {}, buttons: {}, sliders: {} }, sensors);
          setLastHostRxNote(
            `${pkt.deviceId}: ACC(${sensors.accelX.toFixed(1)},${sensors.accelY.toFixed(1)},${sensors.accelZ.toFixed(1)}) MIC=${sensors.micRmsPct}%`
          );
        } else if (pkt.type === 'HOST_TELEMETRY') {
          setRemoteTelemetry(pkt.payload as BtRemoteTelemetrySnapshot);
        }
      },
      onPhoneSensorData: (sensors) => {
        setSensorData(sensors);
        const cur = latestStateRef.current;
        const ctrlNow = controllerRef.current;
        if (!ctrlNow || !cur.txConnected) return;
        if (cur.mode === 'REMOTE_SENSOR' || cur.mode === 'FULL_LAB') {
          void ctrlNow.sendFromTx(
            createBtPacket('SENSOR_FRAME', ctrlNow.getDeviceId(), ctrlNow.nextSeq(), sensors, cur.mode)
          );
        }
        if (cur.gyroMouseEnabled) {
          const rawDx = Math.abs(sensors.gyroY) > cur.gyroDeadzone ? sensors.gyroY * cur.gyroSensitivity * 8 : 0;
          const rawDy = Math.abs(sensors.gyroX) > cur.gyroDeadzone ? sensors.gyroX * cur.gyroSensitivity * 8 : 0;
          const alpha = cur.gyroSmoothing;
          const sx = smoothedDeltaRef.current.dx * alpha + rawDx * (1 - alpha);
          const sy = smoothedDeltaRef.current.dy * alpha + rawDy * (1 - alpha);
          smoothedDeltaRef.current = { dx: sx, dy: sy };
          const dx = Math.round(sx);
          const dy = Math.round(sy);
          if (dx !== 0 || dy !== 0) {
            void ctrlNow.sendMcsWp('GYRO_MOUSE', 'MOUSE_DELTA', { dx, dy });
          }
        }
      },
    });
    ctrl.onRttUpdate = (ms) => setRttMs(ms);
    controllerRef.current = ctrl;

    void ctrl.init().then(async () => {
      if (platform === 'ANDROID_CAPACITOR') {
        const granted = await ctrl.requestAndroidPermissions();
        if (granted) {
          const paired = await ctrl.listPairedDevices().catch(() => []);
          setPairedDevices(paired);
        }
      } else if (platform === 'WINDOWS_ELECTRON') {
        const ports = await ctrl.listBluetoothComPorts().catch(() => []);
        setComPorts(ports);
      }
    });

    return () => {
      void ctrl.destroy();
      controllerRef.current = null;
    };
  }, [open, applyBtRemoteInput, platform, saveVirtualEsp32File, appendTerminalEntry]);

  // Host periodic telemetry broadcast
  useEffect(() => {
    if (!open || (!hostRunning && !wifiWsRunning && hostClients.length === 0)) return;
    const id = window.setInterval(() => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      const snap = getBtRemoteTelemetrySnapshot();
      void ctrl.sendFromHost(
        undefined,
        buildTelemetryPacket('windows_host', ctrl.nextSeq(), snap, latestStateRef.current.mode)
      );
    }, 500);
    return () => window.clearInterval(id);
  }, [open, hostRunning, wifiWsRunning, hostClients.length, getBtRemoteTelemetrySnapshot]);

  // Browser DeviceMotion fallback when sensors active outside native Capacitor
  useEffect(() => {
    if (!sensorsStreaming || platform === 'ANDROID_CAPACITOR') return;
    const onMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity;
      const rot = e.rotationRate;
      const next: BtRemoteSensorPayload = {
        accelX: Number((acc?.x ?? 0).toFixed(2)),
        accelY: Number((acc?.y ?? 0).toFixed(2)),
        accelZ: Number((acc?.z ?? 9.81).toFixed(2)),
        gyroX: Number((rot?.beta ?? 0).toFixed(2)),
        gyroY: Number((rot?.gamma ?? 0).toFixed(2)),
        gyroZ: Number((rot?.alpha ?? 0).toFixed(2)),
        micRmsPct: latestStateRef.current.sensorData.micRmsPct,
      };
      setSensorData(next);
      transmitInputNow(next);
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [sensorsStreaming, platform, transmitInputNow]);

  if (!open) return null;

  const ensureConnectedForSend = async (): Promise<BluetoothRemoteClientController | null> => {
    const ctrl = controllerRef.current;
    if (!ctrl) return null;
    if (!txConnected) {
      // If using Virtual Mode or quick test, connect virtual loopback automatically
      if (transport === 'VIRTUAL') {
        await ctrl.connectTx('VIRTUAL-ESP32-HOST', 'VIRTUAL', mode);
      } else {
        setBtError(
          isMs
            ? 'Sila sambung ke Host dahulu atau pilih Virtual Mode untuk ujian tanpa perkakasan.'
            : 'Please connect to a Host first or select Virtual Mode.'
        );
        return null;
      }
    }
    return ctrl;
  };

  const handleToggleScan = async () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    setBtError(null);
    if (scanning) {
      await ctrl.stopScan();
      setScanning(false);
    } else {
      const ok = await ctrl.requestAndroidPermissions();
      if (!ok) {
        setBtError(isMs ? 'Kebenaran Bluetooth diperlukan.' : 'Bluetooth permission required.');
        return;
      }
      const paired = await ctrl.listPairedDevices().catch(() => []);
      setPairedDevices(paired);
      setScannedDevices([]);
      const started = await ctrl.startScan(true).catch((e) => {
        setBtError(e instanceof Error ? e.message : String(e));
        return false;
      });
      setScanning(started);
    }
  };

  const handleConnect = async (addr: string, tr: 'VIRTUAL' | 'WIFI_WS' | 'RFCOMM' | 'BLE') => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    setBtError(null);
    setScanning(false);
    setTransport(tr);
    try {
      await ctrl.connectTx(addr, tr, mode);
    } catch (e) {
      setBtError(e instanceof Error ? e.message : String(e));
    }
  };

  const handlePickTransferFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setSelectedTransferFile({
        name: file.name,
        mime: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataUrl,
      });
      setTransferStats(null);
      setTransferProgressPct(0);
    };
    reader.readAsDataURL(file);
  };

  const handleSendChunkedFile = async () => {
    if (!selectedTransferFile || transferBusy) return;
    const ctrl = await ensureConnectedForSend();
    if (!ctrl) return;
    setBtError(null);
    setTransferBusy(true);
    setTransferProgressPct(0);

    try {
      const payloadStr = selectedTransferFile.dataUrl;
      const checksum = mcsChecksum(payloadStr);
      const isLarge = selectedTransferFile.sizeBytes > 32 * 1024;
      if (transport === 'BLE' && isLarge) {
        setBtError(
          isMs
            ? 'Amaran: Fail besar (>32KB) melalui BLE sangat perlahan; disarankan guna Wi-Fi WebSocket.'
            : 'Warning: Large files (>32KB) over BLE are slow; Wi-Fi WebSocket is recommended.'
        );
      }

      const chunkSize =
        transport === 'BLE'
          ? 160
          : transport === 'RFCOMM'
          ? 2048
          : 16384;
      const totalChunks = Math.max(1, Math.ceil(payloadStr.length / chunkSize));
      const transferId = `ft_${Date.now().toString(36)}`;
      let totalRetries = 0;

      const startRes = await ctrl.sendMcsWp(
        'FILE_TRANSFER',
        'FILE_START',
        {
          transferId,
          name: selectedTransferFile.name,
          mime: selectedTransferFile.mime,
          sizeBytes: selectedTransferFile.sizeBytes,
          totalChunks,
          checksum,
        },
        { ackRequired: true }
      );
      totalRetries += startRes.retries;

      for (let idx = 0; idx < totalChunks; idx++) {
        const slice = payloadStr.slice(idx * chunkSize, (idx + 1) * chunkSize);
        const chunkRes = await ctrl.sendMcsWp(
          'FILE_TRANSFER',
          'FILE_CHUNK',
          {
            transferId,
            name: selectedTransferFile.name,
            index: idx,
            total: totalChunks,
            data: slice,
          },
          { ackRequired: transport !== 'BLE' || idx % 4 === 0 }
        );
        totalRetries += chunkRes.retries;
        const pct = Math.round(((idx + 1) / totalChunks) * 100);
        setTransferProgressPct(pct);
        setTransferStats({
          checksum,
          retries: totalRetries,
          chunksSent: idx + 1,
          totalChunks,
          status: pct < 100 ? 'SENDING' : 'FINALIZING',
        });
        if (transport === 'BLE') {
          await new Promise((r) => setTimeout(r, 25));
        }
      }

      const endRes = await ctrl.sendMcsWp(
        'FILE_TRANSFER',
        'FILE_END',
        { transferId, name: selectedTransferFile.name, checksum },
        { ackRequired: true }
      );
      totalRetries += endRes.retries;

      setTransferStats({
        checksum,
        retries: totalRetries,
        chunksSent: totalChunks,
        totalChunks,
        status: endRes.ok ? 'VERIFIED_SAVED' : 'COMPLETED_NO_ACK',
      });
    } catch (err) {
      setBtError(err instanceof Error ? err.message : String(err));
    } finally {
      setTransferBusy(false);
    }
  };

  const handleSendMouseDelta = async (dx: number, dy: number, click?: 'LEFT' | 'RIGHT', scroll?: number) => {
    const ctrl = await ensureConnectedForSend();
    if (!ctrl) return;
    await ctrl.sendMcsWp('GYRO_MOUSE', click ? 'MOUSE_CLICK' : scroll ? 'MOUSE_SCROLL' : 'MOUSE_DELTA', {
      dx,
      dy,
      click,
      scroll,
    });
  };

  const handlePickAudioFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach((f) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (dataUrl) {
          setPlaylist((prev) => [
            ...prev,
            {
              id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              title: f.name,
              mime: f.type || 'audio/mpeg',
              dataUrl,
              source: 'LOCAL_FILE',
            },
          ]);
        }
      };
      reader.readAsDataURL(f);
    });
  };

  const handleStreamAndPlayTrack = async (track: MusicTrackEntry) => {
    const ctrl = await ensureConnectedForSend();
    if (!ctrl) return;
    const chunkSize = transport === 'BLE' ? 256 : 16384;
    const total = Math.max(1, Math.ceil(track.dataUrl.length / chunkSize));
    const trackId = track.id;
    for (let i = 0; i < total; i++) {
      await ctrl.sendMcsWp('MUSIC_PLAYER', 'AUDIO_CHUNK', {
        trackId,
        title: track.title,
        mime: track.mime,
        index: i,
        total,
        data: track.dataUrl.slice(i * chunkSize, (i + 1) * chunkSize),
      });
    }
    setMusicPlaying(true);
    await ctrl.sendMcsWp('MUSIC_PLAYER', 'MUSIC_CONTROL', {
      action: 'PLAY',
      title: track.title,
      volume: musicVolume,
    });
  };

  const handleMusicControl = async (action: 'PLAY' | 'PAUSE' | 'NEXT' | 'PREV' | 'VOLUME', nextVol?: number) => {
    const ctrl = await ensureConnectedForSend();
    if (!ctrl) return;
    if (action === 'NEXT' && playlist.length > 0) {
      const nextIdx = (currentTrackIdx + 1) % playlist.length;
      setCurrentTrackIdx(nextIdx);
      await handleStreamAndPlayTrack(playlist[nextIdx]);
      return;
    }
    if (action === 'PREV' && playlist.length > 0) {
      const prevIdx = (currentTrackIdx - 1 + playlist.length) % playlist.length;
      setCurrentTrackIdx(prevIdx);
      await handleStreamAndPlayTrack(playlist[prevIdx]);
      return;
    }
    if (action === 'PLAY') {
      if (!hostAudioSrc && playlist[currentTrackIdx]) {
        await handleStreamAndPlayTrack(playlist[currentTrackIdx]);
        return;
      }
      setMusicPlaying(true);
    }
    if (action === 'PAUSE') setMusicPlaying(false);
    await ctrl.sendMcsWp('MUSIC_PLAYER', 'MUSIC_CONTROL', {
      action,
      volume: nextVol ?? musicVolume,
    });
  };

  const handleSendBotCommand = async (rawCmd: string, rawMsg?: string) => {
    const check = validateBotCommand(rawCmd, rawMsg);
    if (!check.ok) {
      setBtError(check.reason);
      setBotLogs((prev) => [...prev.slice(-49), `[REJECTED] ${check.reason}`]);
      return;
    }
    const ctrl = await ensureConnectedForSend();
    if (!ctrl) return;
    setBtError(null);
    await ctrl.sendMcsWp(
      'BOT_CONTROLLER',
      'BOT_CMD',
      { command: check.command, message: check.safeMessage },
      { ackRequired: true }
    );
  };

  const handleSendTerminal = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = termInput.trim();
    if (!raw) return;
    const ctrl = await ensureConnectedForSend();
    if (!ctrl) return;
    let outgoingText = raw;
    if (termFormat === 'HEX') {
      const decoded = fromHexString(raw);
      if (decoded === null) {
        setBtError(isMs ? 'Format HEX tidak sah (cth: 48 45 4C 4C 4F).' : 'Invalid HEX bytes (e.g. 48 45 4C 4C 4F).');
        return;
      }
      outgoingText = decoded;
    }
    setBtError(null);
    appendTerminalEntry('TX', outgoingText);
    await ctrl.sendMcsWp(
      'SERIAL_TERMINAL',
      'SERIAL_DATA',
      { format: termFormat, data: outgoingText },
      { ackRequired: true }
    );
    setTermInput('');
  };

  const handleToggleSensors = async () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (sensorsStreaming) {
      await ctrl.stopPhoneSensors();
      setSensorsStreaming(false);
    } else {
      if (enableMic && platform === 'ANDROID_CAPACITOR') {
        await ctrl.requestAndroidMicPermission();
      }
      await ctrl.startPhoneSensors(enableMic);
      setSensorsStreaming(true);
    }
  };

  const localTelemetry = getBtRemoteTelemetrySnapshot();
  const displayTelemetry = role === 'TX' && remoteTelemetry ? remoteTelemetry : localTelemetry;
  const activeTrack = playlist[currentTrackIdx] ?? playlist[0];

  const moduleTabs: Array<{ id: WirelessLabModuleTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'CONNECTION', label: isMs ? 'Sambungan & Host' : 'Connection & Host', icon: Wifi },
    { id: 'FILE_TRANSFER', label: isMs ? 'Fail / Imej' : 'Image / File', icon: FileImage },
    { id: 'GYRO_MOUSE', label: 'Gyro Mouse', icon: MousePointer2 },
    { id: 'MUSIC_PLAYER', label: isMs ? 'Muzik' : 'Music Player', icon: Music },
    { id: 'BOT_CONTROLLER', label: 'Bot Control', icon: Bot },
    { id: 'GAME_CONTROLLER', label: 'Gamepad / GPIO', icon: Gamepad2 },
    { id: 'SERIAL_TERMINAL', label: isMs ? 'Terminal & Log' : 'Terminal & MCS-WP', icon: Terminal },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-5xl max-h-[93vh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[var(--ide-fg)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--ide-accent)]/20 border border-[var(--ide-accent)]/40 flex items-center justify-center text-[var(--ide-accent)]">
              <BluetoothConnected className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold leading-tight">
                {isMs
                  ? 'Bluetooth & Wi-Fi Wireless Lab (MCS-WP v1.0)'
                  : 'Bluetooth & Wi-Fi Wireless Lab (MCS-WP v1.0)'}
              </h2>
              <p className="text-[11px] opacity-75">
                {isMs
                  ? 'Android APK Transmitter ↔ Windows Virtual ESP32 Host · BLE, RFCOMM, Wi-Fi WebSocket & Virtual Mode'
                  : 'Android APK Transmitter ↔ Windows Virtual ESP32 Host · BLE, RFCOMM, Wi-Fi WebSocket & Virtual Mode'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Role Toggle */}
            <div className="inline-flex rounded-lg border border-[var(--ide-border-subtle)] p-0.5 bg-[var(--ide-panel-surface)] text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setRole('TX')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                  role === 'TX' ? 'bg-[var(--ide-accent)] text-white' : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{isMs ? 'Transmitter (APK)' : 'Transmitter'}</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('HOST')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                  role === 'HOST' ? 'bg-[var(--ide-accent)] text-white' : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>{isMs ? 'Virtual ESP32 Host' : 'Host Receiver'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowBluetoothRemote(false)}
              className="p-1.5 rounded-lg hover:bg-black/15 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Status & Transport Strip */}
        <div className="px-4 py-2 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold opacity-75">Transport:</span>
            {(['VIRTUAL', 'WIFI_WS', 'RFCOMM', 'BLE'] as const).map((tr) => (
              <button
                key={tr}
                type="button"
                onClick={() => setTransport(tr)}
                className={`px-2 py-0.5 rounded border font-semibold cursor-pointer ${
                  transport === tr
                    ? 'bg-[var(--ide-accent)] text-white border-[var(--ide-accent)]'
                    : 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] opacity-80 hover:opacity-100'
                }`}
              >
                {tr === 'VIRTUAL'
                  ? 'Virtual Mode'
                  : tr === 'WIFI_WS'
                  ? 'Wi-Fi WS'
                  : tr === 'RFCOMM'
                  ? 'BT Classic'
                  : 'BLE GATT'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 font-mono-code text-[10.5px]">
            <span
              className={`px-2 py-0.5 rounded border font-bold ${
                txConnected
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300'
              }`}
            >
              {txConnected ? `TX:${transport} (${txTargetName})` : 'TX IDLE'}
            </span>
            {(hostRunning || wifiWsRunning) && (
              <span className="px-2 py-0.5 rounded border bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300 font-bold">
                HOST {wifiWsRunning ? `WS:${wsHostPort}` : ''} {hostRunning ? 'RFCOMM' : ''} ({hostClients.length})
              </span>
            )}
            {rttMs !== null && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                RTT {rttMs}ms
              </span>
            )}
          </div>
        </div>

        {/* 6-Module Navigation Tabs */}
        <div className="px-3 py-1.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center gap-1 overflow-x-auto shrink-0">
          {moduleTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[var(--ide-accent)] text-white'
                    : 'hover:bg-black/10 dark:hover:bg-white/10 opacity-80 hover:opacity-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {btError && (
          <div className="mx-4 mt-2.5 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-500 text-xs flex items-center justify-between gap-2">
            <span>{btError}</span>
            <button type="button" onClick={() => setBtError(null)} className="text-[11px] underline cursor-pointer">
              OK
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {activeTab === 'CONNECTION' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Transmitter Connect Card */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <Bluetooth className="w-4 h-4 text-[var(--ide-accent)]" />
                    <span>{isMs ? 'Sambungan Transmitter (APK / Klien)' : 'Transmitter Connection'}</span>
                  </div>
                  <label className="flex items-center gap-1 text-[11px] opacity-80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoReconnect}
                      onChange={(e) => {
                        setAutoReconnect(e.target.checked);
                        controllerRef.current?.setAutoReconnect(e.target.checked);
                      }}
                    />
                    <span>Reconnect</span>
                  </label>
                </div>

                {/* Virtual Mode (Zero Hardware) */}
                <div className="p-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-emerald-600 dark:text-emerald-300">
                      {isMs ? 'Virtual Mode (Tanpa ESP32 Fizikal)' : 'Virtual Mode (No Physical ESP32 Needed)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleConnect('VIRTUAL-ESP32-HOST', 'VIRTUAL')}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {txConnected && transport === 'VIRTUAL'
                        ? isMs
                          ? 'Aktif'
                          : 'Active'
                        : isMs
                        ? 'Sambung Virtual Mode'
                        : 'Connect Virtual Mode'}
                    </button>
                  </div>
                  <p className="text-[10.5px] opacity-80">
                    {isMs
                      ? 'Menguji semua 6 modul MCS-WP terus bersama Virtual ESP32 Host dan Simulator 2D/3D pada peranti ini.'
                      : 'Tests all 6 MCS-WP modules directly with the Virtual ESP32 Host and 2D/3D Simulator on this device.'}
                  </p>
                </div>

                {/* Wi-Fi WebSocket URL Connect */}
                <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-sky-500" />
                    <span>{isMs ? 'Sambungan Wi-Fi WebSocket (Untuk Fail Besar & Audio)' : 'Wi-Fi WebSocket Connect'}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={wsUrlInput}
                      onChange={(e) => setWsUrlInput(e.target.value)}
                      placeholder="ws://192.168.x.x:8765"
                      className="flex-1 h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] font-mono-code text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleConnect(wsUrlInput.trim(), 'WIFI_WS')}
                      className="px-3 h-8 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                    >
                      {isMs ? 'Sambung WS' : 'Connect WS'}
                    </button>
                  </div>
                </div>

                {/* Bluetooth Scan & Paired Devices */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">
                      {isMs ? 'Peranti Bluetooth (RFCOMM / BLE)' : 'Bluetooth Devices (RFCOMM / BLE)'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {txConnected && (
                        <button
                          type="button"
                          onClick={() => void controllerRef.current?.disconnectTx()}
                          className="px-2 py-1 rounded bg-rose-600 text-white text-[10.5px] font-bold cursor-pointer"
                        >
                          {isMs ? 'Putus' : 'Disconnect'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleToggleScan()}
                        className="px-2.5 py-1 rounded bg-[var(--ide-accent)] text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <BluetoothSearching className="w-3.5 h-3.5" />
                        <span>{scanning ? (isMs ? 'Henti' : 'Stop') : isMs ? 'Imbas BT' : 'Scan BT'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {[...pairedDevices, ...scannedDevices].length === 0 ? (
                      <div className="text-[11px] opacity-70 py-1">
                        {platform === 'ANDROID_CAPACITOR'
                          ? isMs
                            ? 'Tekan "Imbas BT" untuk senarai peranti Bluetooth paired / BLE.'
                            : 'Tap "Scan BT" to list paired Bluetooth / BLE devices.'
                          : isMs
                          ? 'Imbas BT Classic/BLE aktif pada Android APK. Untuk ujian di PC/Web, guna Virtual Mode atau Wi-Fi WS.'
                          : 'Bluetooth hardware scan runs on Android APK. On PC/Web use Virtual Mode or Wi-Fi WS.'}
                      </div>
                    ) : (
                      [...pairedDevices, ...scannedDevices].map((dev) => (
                        <div
                          key={`${dev.transport}_${dev.address}`}
                          className="p-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{dev.name}</div>
                            <div className="font-mono-code text-[10px] opacity-70">
                              {dev.address} · {dev.transport}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleConnect(
                                dev.address,
                                transport === 'BLE' && dev.transport === 'BLE' ? 'BLE' : 'RFCOMM'
                              )
                            }
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            {isMs ? 'Sambung' : 'Pair'}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Windows EXE Virtual ESP32 Host Card */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <Laptop className="w-4 h-4 text-emerald-500" />
                    <span>{isMs ? 'Hos Virtual ESP32 (Windows EXE & Host)' : 'Virtual ESP32 Host (Windows & Local)'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {wifiWsRunning ? (
                      <button
                        type="button"
                        onClick={() => void controllerRef.current?.stopWifiWsHost()}
                        className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {isMs ? 'Henti Wi-Fi WS' : 'Stop Wi-Fi WS'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void controllerRef.current?.startWifiWsHost(wsHostPort)}
                        className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {isMs ? 'Aktifkan Wi-Fi WS' : 'Start Wi-Fi WS'}
                      </button>
                    )}
                    {hostRunning ? (
                      <button
                        type="button"
                        onClick={() => void controllerRef.current?.stopHost()}
                        className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {isMs ? 'Henti BT' : 'Stop BT'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void controllerRef.current?.startHost()}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {isMs ? 'Aktifkan BT' : 'Start BT'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Wi-Fi WebSocket LAN URLs */}
                <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {isMs ? 'Alamat WebSocket LAN untuk APK Android:' : 'LAN WebSocket URL for Android APK:'}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="opacity-70">Port:</span>
                      <input
                        type="number"
                        value={wsHostPort}
                        onChange={(e) => setWsHostPort(Number(e.target.value) || 8765)}
                        className="w-16 h-6 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] font-mono-code text-[11px]"
                      />
                    </div>
                  </div>
                  {wifiLanUrls.length === 0 ? (
                    <div className="text-[10.5px] opacity-70">
                      {isMs
                        ? 'Tekan "Aktifkan Wi-Fi WS" untuk membuka pelayan WebSocket sebenar pada rangkaian Wi-Fi.'
                        : 'Click "Start Wi-Fi WS" to open a LAN WebSocket server for the Android APK.'}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {wifiLanUrls.map((url) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => {
                            setWsUrlInput(url);
                            void navigator.clipboard?.writeText(url).catch(() => undefined);
                          }}
                          className="px-2 py-0.5 rounded border border-sky-500/40 bg-sky-500/10 font-mono-code text-[10.5px] flex items-center gap-1 cursor-pointer"
                        >
                          <span>{url}</span>
                          <Copy className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* COM Port fallback on Windows */}
                {platform === 'WINDOWS_ELECTRON' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold">COM BT:</span>
                    <button
                      type="button"
                      onClick={() => void controllerRef.current?.listBluetoothComPorts().then(setComPorts)}
                      className="text-sky-500 hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{isMs ? 'Segar' : 'Refresh'}</span>
                    </button>
                    {comPorts.map((cp) => (
                      <button
                        key={cp.portPath}
                        type="button"
                        onClick={() => void controllerRef.current?.connectBluetoothComPort(cp.portPath)}
                        className="px-2 py-0.5 rounded border border-sky-500/40 font-mono-code text-[10px] cursor-pointer"
                      >
                        {cp.portPath}
                      </button>
                    ))}
                  </div>
                )}

                {/* Connected Clients List */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold">
                    {isMs ? `Klien Bersambung (${hostClients.length})` : `Connected Clients (${hostClients.length})`}
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {hostClients.length === 0 ? (
                      <div className="text-[11px] opacity-70">
                        {isMs ? 'Belum ada klien disambungkan ke Host.' : 'No remote clients connected yet.'}
                      </div>
                    ) : (
                      hostClients.map((cl) => (
                        <div
                          key={cl.clientId}
                          className="p-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{cl.name}</div>
                            <div className="font-mono-code text-[10px] opacity-70">
                              {cl.transport} · RX {cl.rxPackets} / TX {cl.txPackets}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void controllerRef.current?.disconnectHostClient(cl.clientId)}
                            className="p-1 text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Live Host Rx Note */}
                <div className="p-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[10.5px] truncate">
                  {lastHostRxNote || (isMs ? 'Menunggu paket MCS-WP...' : 'Waiting for MCS-WP packets...')}
                </div>
              </div>
            </div>
          )}

          {/* MODULE 1: IMAGE / FILE TRANSFER */}
          {activeTab === 'FILE_TRANSFER' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-[var(--ide-accent)]" />
                    <span>{isMs ? '1. Penghantar Imej & Fail (Chunk + CRC + Retry)' : '1. Image / File Transfer (Chunked + CRC)'}</span>
                  </h3>
                  <span className="px-2 py-0.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] font-mono-code text-[10px]">
                    {transport}
                  </span>
                </div>

                <div className="p-2 rounded border border-amber-500/35 bg-amber-500/10 text-[10.5px]">
                  {isMs
                    ? 'Polisi Pengangkutan: Guna BLE untuk fail kecil (<32 KB). Guna Wi-Fi WebSocket atau Virtual Mode untuk gambar/fail besar.'
                    : 'Transport Rule: Use BLE for small files (<32 KB). Use Wi-Fi WebSocket or Virtual Mode for larger images/files.'}
                </div>

                <label className="block p-3 rounded-lg border border-dashed border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-center cursor-pointer hover:border-[var(--ide-accent)]">
                  <input type="file" onChange={handlePickTransferFile} className="hidden" />
                  <span className="text-xs font-semibold">
                    {selectedTransferFile
                      ? `${selectedTransferFile.name} (${(selectedTransferFile.sizeBytes / 1024).toFixed(1)} KB)`
                      : isMs
                      ? 'Klik untuk pilih gambar (PNG/JPG) atau sebarang fail...'
                      : 'Click to choose an image (PNG/JPG) or file...'}
                  </span>
                </label>

                {selectedTransferFile?.mime.startsWith('image/') && (
                  <div className="p-2 rounded border border-[var(--ide-border-subtle)] bg-black/80 flex justify-center">
                    <img src={selectedTransferFile.dataUrl} alt={selectedTransferFile.name} className="max-h-32 object-contain rounded" />
                  </div>
                )}

                <button
                  type="button"
                  disabled={!selectedTransferFile || transferBusy}
                  onClick={() => void handleSendChunkedFile()}
                  className="w-full py-2 rounded-lg bg-[var(--ide-accent)] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {transferBusy
                      ? `${isMs ? 'Menghantar...' : 'Sending...'} ${transferProgressPct}%`
                      : isMs
                      ? 'Hantar ke Storan Virtual ESP32'
                      : 'Send to Virtual ESP32 Storage'}
                  </span>
                </button>

                {transferStats && (
                  <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-black/20 overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${transferProgressPct}%` }} />
                    </div>
                    <div className="text-[10.5px] font-mono-code flex flex-wrap justify-between gap-2">
                      <span>Chunks: {transferStats.chunksSent}/{transferStats.totalChunks}</span>
                      <span>Retries: {transferStats.retries}</span>
                      <span>CRC: {transferStats.checksum}</span>
                      <span className="font-bold text-emerald-500">{transferStats.status}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Received Files in Virtual ESP32 Storage */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <HardDrive className="w-4 h-4 text-emerald-500" />
                    <span>{isMs ? 'Storan Virtual ESP32 (/spiffs)' : 'Virtual ESP32 Storage (/spiffs)'}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSerialTab('VIRTUAL_ESP32');
                      setShowBluetoothRemote(false);
                    }}
                    className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10.5px] font-semibold cursor-pointer"
                  >
                    {isMs ? 'Buka Panel Virtual ESP32' : 'Open Virtual ESP32'}
                  </button>
                </div>

                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {virtualEsp32Files.length === 0 ? (
                    <div className="text-xs opacity-70 py-6 text-center">
                      {isMs ? 'Tiada fail diterima lagi.' : 'No received files yet.'}
                    </div>
                  ) : (
                    virtualEsp32Files.map((f: VirtualEsp32StorageFile) => (
                      <div
                        key={f.id}
                        className="p-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-bold font-mono-code truncate">{f.path}</div>
                          <div className="text-[10px] opacity-70 font-mono-code">
                            {(f.sizeBytes / 1024).toFixed(1)} KB · CRC {f.checksum} · {f.sourceTransport}
                          </div>
                        </div>
                        {f.mime.startsWith('image/') && f.dataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              void renderVirtualImageToDisplay(f);
                              setShowBluetoothRemote(false);
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Monitor className="w-3 h-3" />
                            <span>{isMs ? 'Papar di Virtual TFT' : 'Render TFT'}</span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MODULE 2: GYRO MOUSE */}
          {activeTab === 'GYRO_MOUSE' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-[var(--ide-accent)]" />
                    <span>{isMs ? '2. Gyro Mouse Transmitter & Trackpad' : '2. Gyro Mouse Transmitter & Trackpad'}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !gyroMouseEnabled;
                      setGyroMouseEnabled(next);
                      if (next && !sensorsStreaming) void handleToggleSensors();
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                      gyroMouseEnabled ? 'bg-emerald-600 text-white' : 'bg-[var(--ide-accent)] text-white'
                    }`}
                  >
                    {gyroMouseEnabled ? 'Gyro Stream ON' : isMs ? 'Aktif Gyro Sensor' : 'Enable Gyro Stream'}
                  </button>
                </div>

                {/* Sensitivity, Smoothing & Deadzone sliders */}
                <div className="space-y-2 text-[11px]">
                  <div>
                    <div className="flex justify-between font-mono-code">
                      <span>{isMs ? 'Sensitiviti' : 'Sensitivity'}</span>
                      <span>{gyroSensitivity.toFixed(1)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={4.0}
                      step={0.1}
                      value={gyroSensitivity}
                      onChange={(e) => setGyroSensitivity(Number(e.target.value))}
                      className="w-full cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between font-mono-code">
                      <span>{isMs ? 'Penapis Licin (Smoothing)' : 'Smoothing'}</span>
                      <span>{gyroSmoothing.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.85}
                      step={0.05}
                      value={gyroSmoothing}
                      onChange={(e) => setGyroSmoothing(Number(e.target.value))}
                      className="w-full cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between font-mono-code">
                      <span>Deadzone</span>
                      <span>{gyroDeadzone.toFixed(2)} rad/s</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.5}
                      step={0.02}
                      value={gyroDeadzone}
                      onChange={(e) => setGyroDeadzone(Number(e.target.value))}
                      className="w-full cursor-pointer"
                    />
                  </div>
                </div>

                {/* Interactive Trackpad surface */}
                <div
                  onPointerDown={(e) => {
                    trackpadPrevRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onPointerMove={(e) => {
                    if (e.buttons !== 1 || !trackpadPrevRef.current) return;
                    const dx = Math.round((e.clientX - trackpadPrevRef.current.x) * gyroSensitivity);
                    const dy = Math.round((e.clientY - trackpadPrevRef.current.y) * gyroSensitivity);
                    trackpadPrevRef.current = { x: e.clientX, y: e.clientY };
                    if (dx !== 0 || dy !== 0) {
                      void handleSendMouseDelta(dx, dy);
                    }
                  }}
                  onPointerUp={() => {
                    trackpadPrevRef.current = null;
                  }}
                  className="h-32 rounded-lg border-2 border-dashed border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-center text-xs opacity-80 select-none touch-none cursor-crosshair"
                >
                  {isMs
                    ? 'Seret jari / tetikus di sini (Trackpad) atau gerakkan telefon (Gyro)'
                    : 'Drag here (Trackpad) or tilt phone (Gyro)'}
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => void handleSendMouseDelta(0, 0, 'LEFT')}
                    className="py-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] cursor-pointer"
                  >
                    Left Click
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendMouseDelta(0, 0, 'RIGHT')}
                    className="py-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] cursor-pointer"
                  >
                    Right Click
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendMouseDelta(0, 0, undefined, 120)}
                    className="py-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] cursor-pointer"
                  >
                    Scroll Up
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendMouseDelta(0, 0, undefined, -120)}
                    className="py-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] cursor-pointer"
                  >
                    Scroll Dn
                  </button>
                </div>
              </div>

              {/* Host Mouse Receiver Preview & Win32 Cursor Control */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold">
                    {isMs ? 'Pratonton Cursor Host Windows' : 'Windows Host Cursor Preview'}
                  </h3>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={winHostMouseActive}
                      onChange={(e) => setWinHostMouseActive(e.target.checked)}
                    />
                    <span>
                      {platform === 'WINDOWS_ELECTRON'
                        ? isMs
                          ? 'Kawal Cursor Windows Sebenar'
                          : 'Drive Real Windows Cursor'
                        : isMs
                        ? 'Kawal Cursor (EXE Sahaja)'
                        : 'OS Cursor (Windows EXE Only)'}
                    </span>
                  </label>
                </div>

                <div className="relative h-48 rounded-lg border border-[var(--ide-border-subtle)] bg-black/85 overflow-hidden">
                  <div
                    className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full bg-[var(--ide-accent)] border-2 border-white shadow-lg transition-all duration-75"
                    style={{ left: `${virtualCursor.x}%`, top: `${virtualCursor.y}%` }}
                  />
                  <div className="absolute bottom-2 left-2 right-2 flex justify-between text-[10px] font-mono-code text-white/75">
                    <span>POS: ({virtualCursor.x.toFixed(0)}%, {virtualCursor.y.toFixed(0)}%)</span>
                    <span>ACTION: {virtualCursor.lastClick}</span>
                  </div>
                </div>

                <div className="text-[11px] font-mono-code opacity-80">
                  GYRO RAW: X={sensorData.gyroX.toFixed(2)} Y={sensorData.gyroY.toFixed(2)} Z={sensorData.gyroZ.toFixed(2)}
                </div>
              </div>
            </div>
          )}

          {/* MODULE 3: MUSIC PLAYER */}
          {activeTab === 'MUSIC_PLAYER' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <Music className="w-4 h-4 text-[var(--ide-accent)]" />
                    <span>{isMs ? '3. Pemain & Penstriman Muzik (Wi-Fi Diutamakan)' : '3. Music Player & Streamer (Wi-Fi Preferred)'}</span>
                  </h3>
                  <label className="px-2.5 py-1 rounded bg-[var(--ide-accent)] text-white text-[10.5px] font-bold cursor-pointer">
                    <span>{isMs ? '+ Tambah Audio' : '+ Add Audio'}</span>
                    <input type="file" accept="audio/*" multiple onChange={handlePickAudioFiles} className="hidden" />
                  </label>
                </div>

                <div className="p-2 rounded border border-sky-500/35 bg-sky-500/10 text-[10.5px]">
                  {isMs
                    ? 'Penstriman audio MCS-WP mengutamakan Wi-Fi WebSocket / Virtual Mode. Profil audio A2DP/AVRCP hanya digunakan jika Bluetooth Classic OS disokong.'
                    : 'Audio streaming prioritizes Wi-Fi WebSocket / Virtual Mode; A2DP/AVRCP is used only when OS Bluetooth Classic audio is supported.'}
                </div>

                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {playlist.map((trk, idx) => (
                    <button
                      key={trk.id}
                      type="button"
                      onClick={() => {
                        setCurrentTrackIdx(idx);
                        void handleStreamAndPlayTrack(trk);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded border text-[11px] flex items-center justify-between cursor-pointer ${
                        idx === currentTrackIdx
                          ? 'bg-[var(--ide-accent)]/15 border-[var(--ide-accent)] font-bold'
                          : 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]'
                      }`}
                    >
                      <span className="truncate">{trk.title}</span>
                      <span className="text-[10px] font-mono-code opacity-70">{trk.source}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleMusicControl('PREV')}
                    className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] cursor-pointer"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMusicControl(musicPlaying ? 'PAUSE' : 'PLAY')}
                    className="px-4 py-2 rounded-lg bg-[var(--ide-accent)] text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    {musicPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{musicPlaying ? 'Pause' : 'Play / Stream'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMusicControl('NEXT')}
                    className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between font-mono-code">
                    <span className="flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5" /> Volume
                    </span>
                    <span>{musicVolume}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={musicVolume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setMusicVolume(v);
                      void handleMusicControl('VOLUME', v);
                    }}
                    className="w-full cursor-pointer"
                  />
                </div>
              </div>

              {/* Host Audio Output */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <h3 className="text-xs font-bold">
                  {isMs ? 'Penerima Audio Windows Host' : 'Windows Host Audio Output'}
                </h3>
                <div className="p-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                  <div className="text-xs font-semibold truncate">
                    {hostAudioSrc?.title || activeTrack?.title || 'Ready'}
                  </div>
                  <audio
                    ref={hostAudioRef}
                    controls
                    src={hostAudioSrc?.dataUrl || activeTrack?.dataUrl}
                    className="w-full"
                    onPlay={() => setMusicPlaying(true)}
                    onPause={() => setMusicPlaying(false)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* MODULE 4: BOT CONTROLLER */}
          {activeTab === 'BOT_CONTROLLER' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <Bot className="w-4 h-4 text-[var(--ide-accent)]" />
                    <span>{isMs ? '4. Bot Controller (Senarai Dibenarkan Sahaja)' : '4. Bot Controller (Strict Allowlist)'}</span>
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      botRunning
                        ? 'bg-emerald-500/20 text-emerald-500'
                        : 'bg-slate-500/20 opacity-75'
                    }`}
                  >
                    {botRunning ? 'BOT ACTIVE' : 'BOT STOPPED'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => void handleSendBotCommand('START')}
                    className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  >
                    Start Bot
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendBotCommand('STOP')}
                    className="py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                  >
                    Stop Bot
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendBotCommand('STATUS')}
                    className="py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                  >
                    Status
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(['PING', 'LED_ON', 'LED_OFF', 'RESET_COUNTERS'] as const).map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => void handleSendBotCommand(cmd)}
                      className="px-2.5 py-1 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[11px] font-semibold cursor-pointer hover:border-[var(--ide-accent)]"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!botMessageInput.trim()) return;
                    void handleSendBotCommand('SEND_MSG', botMessageInput);
                    setBotMessageInput('');
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={botMessageInput}
                    onChange={(e) => setBotMessageInput(e.target.value)}
                    placeholder={isMs ? 'Hantar mesej selamat ke Bot...' : 'Send safe message to Bot...'}
                    className="flex-1 h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 h-8 rounded bg-[var(--ide-accent)] text-white text-xs font-bold cursor-pointer"
                  >
                    {isMs ? 'Hantar' : 'Send'}
                  </button>
                </form>

                {/* Allowlist validator test box */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!botCustomCmdInput.trim()) return;
                    void handleSendBotCommand(botCustomCmdInput);
                  }}
                  className="flex gap-1.5 pt-1 border-t border-[var(--ide-border-subtle)]"
                >
                  <input
                    type="text"
                    value={botCustomCmdInput}
                    onChange={(e) => setBotCustomCmdInput(e.target.value)}
                    placeholder={`Allowlist: ${BOT_ALLOWED_COMMANDS.join(', ')}`}
                    className="flex-1 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[11px]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 h-7 rounded border border-[var(--ide-border-subtle)] text-[11px] font-semibold cursor-pointer"
                  >
                    {isMs ? 'Uji Arahan' : 'Run Cmd'}
                  </button>
                </form>
              </div>

              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-2 bg-[var(--ide-header-surface)]/45">
                <h3 className="text-xs font-bold">{isMs ? 'Log & Keselamatan Bot' : 'Bot Event & Guard Log'}</h3>
                <div className="h-52 overflow-y-auto rounded border border-[var(--ide-border-subtle)] bg-black/85 text-emerald-300 font-mono-code text-[11px] p-2 space-y-1">
                  {botLogs.length === 0 ? (
                    <div className="opacity-60">Bot standby...</div>
                  ) : (
                    botLogs.map((ln, idx) => (
                      <div key={idx} className={ln.startsWith('[REJECTED]') || ln.startsWith('[BLOCKED]') ? 'text-rose-400' : ''}>
                        {ln}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MODULE 5: GAME CONTROLLER & GPIO */}
          {activeTab === 'GAME_CONTROLLER' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-3 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <Gamepad2 className="w-4 h-4 text-[var(--ide-accent)]" />
                    <span>{isMs ? '5. Game Controller & Pemetaan GPIO' : '5. Game Controller & GPIO Mapping'}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => applyBtRemoteInput('local_test', buildCurrentInputs(), sensorData)}
                    className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10.5px] font-bold cursor-pointer"
                  >
                    {isMs ? 'Suntik Ke Sim' : 'Inject Local Sim'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  {/* D-Pad */}
                  <div className="grid grid-cols-3 gap-1 w-28">
                    <div />
                    <button
                      type="button"
                      onPointerDown={() => {
                        setGamepadButtons((p) => ({ ...p, UP: true }));
                        void controllerRef.current?.sendMcsWp('GAME_CONTROLLER', 'GAME_INPUT', { activeButton: 'UP', inputs: buildCurrentInputs() });
                      }}
                      onPointerUp={() => setGamepadButtons((p) => ({ ...p, UP: false }))}
                      className={`h-8 rounded border flex items-center justify-center cursor-pointer ${
                        gamepadButtons.UP ? 'bg-[var(--ide-accent)] text-white' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <div />
                    <button
                      type="button"
                      onPointerDown={() => {
                        setGamepadButtons((p) => ({ ...p, LEFT: true }));
                        void controllerRef.current?.sendMcsWp('GAME_CONTROLLER', 'GAME_INPUT', { activeButton: 'LEFT', inputs: buildCurrentInputs() });
                      }}
                      onPointerUp={() => setGamepadButtons((p) => ({ ...p, LEFT: false }))}
                      className={`h-8 rounded border flex items-center justify-center cursor-pointer ${
                        gamepadButtons.LEFT ? 'bg-[var(--ide-accent)] text-white' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="h-8 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]" />
                    <button
                      type="button"
                      onPointerDown={() => {
                        setGamepadButtons((p) => ({ ...p, RIGHT: true }));
                        void controllerRef.current?.sendMcsWp('GAME_CONTROLLER', 'GAME_INPUT', { activeButton: 'RIGHT', inputs: buildCurrentInputs() });
                      }}
                      onPointerUp={() => setGamepadButtons((p) => ({ ...p, RIGHT: false }))}
                      className={`h-8 rounded border flex items-center justify-center cursor-pointer ${
                        gamepadButtons.RIGHT ? 'bg-[var(--ide-accent)] text-white' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <div />
                    <button
                      type="button"
                      onPointerDown={() => {
                        setGamepadButtons((p) => ({ ...p, DOWN: true }));
                        void controllerRef.current?.sendMcsWp('GAME_CONTROLLER', 'GAME_INPUT', { activeButton: 'DOWN', inputs: buildCurrentInputs() });
                      }}
                      onPointerUp={() => setGamepadButtons((p) => ({ ...p, DOWN: false }))}
                      className={`h-8 rounded border flex items-center justify-center cursor-pointer ${
                        gamepadButtons.DOWN ? 'bg-[var(--ide-accent)] text-white' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <div />
                  </div>

                  {/* Analog 2D Joystick */}
                  <div className="flex flex-col items-center gap-1">
                    <div
                      onPointerMove={(e) => {
                        if (e.buttons !== 1) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const x = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                        const y = Math.round(Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)));
                        const next = { ...joystick, x, y };
                        setJoystick(next);
                        latestStateRef.current.joystick = next;
                        transmitInputNow();
                      }}
                      onPointerUp={() => {
                        const next = { x: 50, y: 50, pressed: false };
                        setJoystick(next);
                        latestStateRef.current.joystick = next;
                        transmitInputNow();
                      }}
                      className="relative w-24 h-24 rounded-full border-2 border-[var(--ide-border-subtle)] bg-black/75 touch-none cursor-crosshair select-none"
                    >
                      <div
                        className="absolute w-6 h-6 -ml-3 -mt-3 rounded-full bg-[var(--ide-accent)] border-2 border-white pointer-events-none"
                        style={{ left: `${joystick.x}%`, top: `${joystick.y}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono-code">A1:{joystick.x} A2:{joystick.y}</span>
                  </div>

                  {/* A/B/X/Y + Triggers */}
                  <div className="space-y-1.5">
                    <div className="flex gap-1.5 justify-center">
                      {(['L1', 'R1'] as const).map((trig) => (
                        <button
                          key={trig}
                          type="button"
                          onPointerDown={() => {
                            const next = { ...gamepadButtons, [trig]: true };
                            setGamepadButtons(next);
                            latestStateRef.current.gamepadButtons = next;
                            transmitInputNow();
                          }}
                          onPointerUp={() => {
                            const next = { ...gamepadButtons, [trig]: false };
                            setGamepadButtons(next);
                            latestStateRef.current.gamepadButtons = next;
                            transmitInputNow();
                          }}
                          className={`px-3 py-1 rounded border text-[10px] font-bold cursor-pointer ${
                            gamepadButtons[trig] ? 'bg-[var(--ide-accent)] text-white' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                          }`}
                        >
                          {trig}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['A', 'B', 'X', 'Y'] as const).map((btn) => (
                        <button
                          key={btn}
                          type="button"
                          onPointerDown={() => {
                            const next = { ...gamepadButtons, [btn]: true };
                            setGamepadButtons(next);
                            latestStateRef.current.gamepadButtons = next;
                            transmitInputNow();
                          }}
                          onPointerUp={() => {
                            const next = { ...gamepadButtons, [btn]: false };
                            setGamepadButtons(next);
                            latestStateRef.current.gamepadButtons = next;
                            transmitInputNow();
                          }}
                          className={`w-10 h-10 rounded-full border font-bold text-xs cursor-pointer ${
                            gamepadButtons[btn] ? 'bg-[var(--ide-accent)] text-white' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                          }`}
                        >
                          {btn}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Classic GPIO Switches, Buttons, PWM & Potentiometer */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-[var(--ide-border-subtle)]">
                  {(['D2', 'D3'] as const).map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() => {
                        const next = { ...switches, [sw]: !switches[sw] };
                        setSwitches(next);
                        latestStateRef.current.switches = next;
                        transmitInputNow();
                      }}
                      className={`py-1.5 rounded border text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                        switches[sw] ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      <span>SW {sw}</span>
                    </button>
                  ))}
                  {(['D4', 'D5'] as const).map((btn) => (
                    <button
                      key={btn}
                      type="button"
                      onPointerDown={() => {
                        const next = { ...buttons, [btn]: true };
                        setButtons(next);
                        latestStateRef.current.buttons = next;
                        transmitInputNow();
                      }}
                      onPointerUp={() => {
                        const next = { ...buttons, [btn]: false };
                        setButtons(next);
                        latestStateRef.current.buttons = next;
                        transmitInputNow();
                      }}
                      className={`py-1.5 rounded border text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                        buttons[btn] ? 'bg-sky-600 text-white border-sky-500' : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      <PlugZap className="w-3 h-3" />
                      <span>BTN {btn}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10.5px] font-mono-code">
                  {(['D9', 'D10'] as const).map((pin) => (
                    <div key={pin}>
                      <div className="flex justify-between">
                        <span>PWM {pin}</span>
                        <span>{sliders[pin]}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={255}
                        value={sliders[pin]}
                        onChange={(e) => {
                          const next = { ...sliders, [pin]: Number(e.target.value) };
                          setSliders(next);
                          latestStateRef.current.sliders = next;
                          transmitInputNow();
                        }}
                        className="w-full cursor-pointer"
                      />
                    </div>
                  ))}
                  <div>
                    <div className="flex justify-between">
                      <span className="flex items-center gap-1"><Sliders className="w-3 h-3" /> POT A0</span>
                      <span>{potPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={potPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPotPct(val);
                        latestStateRef.current.potPct = val;
                        transmitInputNow();
                      }}
                      className="w-full cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Live GPIO Feedback from Simulator */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-2.5 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-emerald-500" />
                    <span>{isMs ? 'Maklum Balas GPIO & Telemetri Simulator' : 'Simulator GPIO & Telemetry Feedback'}</span>
                  </span>
                  <span className="font-mono-code text-[10.5px] opacity-75">
                    {displayTelemetry.boardId} · {displayTelemetry.totalCurrentMa}mA
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {Object.entries(displayTelemetry.gpio)
                    .slice(0, 14)
                    .map(([pin, info]) => (
                      <span
                        key={pin}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code border ${
                          info.val > 0 || info.pwm > 0
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                            : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] opacity-75'
                        }`}
                      >
                        {pin}:{info.pwm > 0 ? `PWM(${info.pwm})` : info.val ? 'HIGH' : 'LOW'}
                      </span>
                    ))}
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] font-semibold flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-amber-500" />
                    Phone Sensors ({sensorsStreaming ? 'ON' : 'OFF'})
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-[10.5px] cursor-pointer">
                      <input type="checkbox" checked={enableMic} onChange={(e) => setEnableMic(e.target.checked)} />
                      <Mic className="w-3 h-3" /> Mic
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleToggleSensors()}
                      className="px-2 py-1 rounded bg-[var(--ide-accent)] text-white text-[10.5px] font-bold cursor-pointer"
                    >
                      {sensorsStreaming ? 'Stop Sensors' : 'Start Sensors'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MODULE 6: SERIAL TERMINAL & MCS-WP PACKET LOG */}
          {activeTab === 'SERIAL_TERMINAL' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-2.5 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <Terminal className="w-4 h-4 text-[var(--ide-accent)]" />
                    <span>{isMs ? '6. Serial Terminal Dua Hala (Text / HEX)' : '6. Bidirectional Serial Terminal (Text / HEX)'}</span>
                  </h3>
                  <div className="flex items-center gap-1">
                    {(['TEXT', 'HEX'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setTermFormat(fmt)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          termFormat === fmt ? 'bg-[var(--ide-accent)] text-white' : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setTermEntries([])}
                      className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] text-[10px] cursor-pointer"
                    >
                      {isMs ? 'Kosong' : 'Clear'}
                    </button>
                  </div>
                </div>

                <div className="h-48 overflow-y-auto rounded border border-[var(--ide-border-subtle)] bg-black/90 text-slate-200 font-mono-code text-[11px] p-2 space-y-1">
                  {termEntries.length === 0 ? (
                    <div className="text-slate-500 text-center py-4">Terminal standby...</div>
                  ) : (
                    termEntries.map((ent) => (
                      <div key={ent.id} className="break-all">
                        <span className="text-slate-500">[{new Date(ent.ts).toLocaleTimeString()}]</span>{' '}
                        <span className={ent.dir === 'TX' ? 'text-emerald-400 font-bold' : ent.dir === 'RX' ? 'text-sky-400 font-bold' : 'text-amber-400 font-bold'}>
                          {ent.dir}:
                        </span>{' '}
                        <span>{termFormat === 'HEX' ? ent.hex : ent.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendTerminal} className="flex gap-1.5">
                  <input
                    type="text"
                    value={termInput}
                    onChange={(e) => setTermInput(e.target.value)}
                    placeholder={termFormat === 'HEX' ? '48 45 4C 4C 4F' : isMs ? 'Taip arahan/data...' : 'Type message/data...'}
                    className="flex-1 h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                  />
                  <button type="submit" className="px-3 h-8 rounded bg-[var(--ide-accent)] text-white text-xs font-bold cursor-pointer">
                    {isMs ? 'Hantar' : 'Send'}
                  </button>
                </form>
              </div>

              {/* MCS-WP Packet Inspector */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3.5 space-y-2.5 bg-[var(--ide-header-surface)]/45">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>{isMs ? 'Log Paket MCS-WP (CRC, ACK & Retry)' : 'MCS-WP Packet Log (CRC, ACK & Retry)'}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPacketLogs([])}
                    className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] text-[10px] cursor-pointer"
                  >
                    {isMs ? 'Bersih Log' : 'Clear Logs'}
                  </button>
                </div>

                <div className="h-56 overflow-y-auto rounded border border-[var(--ide-border-subtle)] bg-black/90 text-slate-200 font-mono-code text-[10px] p-2 space-y-1">
                  {packetLogs.length === 0 ? (
                    <div className="text-slate-500 text-center py-6">
                      {isMs ? 'Belum ada trafik MCS-WP direkodkan.' : 'No MCS-WP packets logged yet.'}
                    </div>
                  ) : (
                    packetLogs
                      .slice()
                      .reverse()
                      .map((pkt) => (
                        <div key={pkt.id} className="border-b border-slate-800/70 pb-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={pkt.direction === 'TX' ? 'text-emerald-400 font-bold' : 'text-sky-400 font-bold'}>
                              {pkt.direction}
                            </span>
                            <span className="text-slate-400">#{pkt.seq}</span>
                            <span className="px-1 rounded bg-slate-800 text-amber-300">{pkt.transport}</span>
                            <span className="text-indigo-300">{pkt.module}:{pkt.type}</span>
                            <span className="ml-auto text-slate-400">
                              CRC:{pkt.checksum} · {pkt.ackStatus}
                              {pkt.retries > 0 ? ` · R:${pkt.retries}` : ''}
                            </span>
                          </div>
                          <div className="text-slate-300 truncate">{pkt.summary}</div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
