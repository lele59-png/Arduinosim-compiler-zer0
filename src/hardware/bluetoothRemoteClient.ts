import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type {
  BtRemoteClientInfo,
  BtRemoteMode,
  BtRemoteProtocolPacket,
  BtRemoteSensorPayload,
  McsWpEnvelope,
  McsWpModule,
  McsWpPacketLogEntry,
  McsWpTransport,
} from '../types/models';
import {
  BtFrameStreamParser,
  createBtPacket,
  createMcsWpEnvelope,
  encodeBtFrame,
  encodeMcsWpFrame,
  nextReconnectDelayMs,
} from './bluetoothRemoteProtocol';

export interface BtDiscoveredDevice {
  address: string;
  name: string;
  bonded: boolean;
  transport: 'RFCOMM' | 'BLE';
  rssi?: number;
}

export interface BtComPortInfo {
  portPath: string;
  label: string;
}

interface CapacitorBtRemotePlugin {
  requestBtPermissions: () => Promise<{ granted: boolean }>;
  requestMicPermission: () => Promise<{ granted: boolean }>;
  getState: () => Promise<{
    available: boolean;
    enabled: boolean;
    hasPermissions: boolean;
    connected: boolean;
    transport: string;
    address: string;
    name: string;
  }>;
  getPairedDevices: () => Promise<{ devices: BtDiscoveredDevice[] }>;
  startScan: (opts?: { includeBle?: boolean }) => Promise<{ scanning: boolean }>;
  stopScan: () => Promise<{ scanning: boolean }>;
  connect: (opts: { address: string; transport: 'RFCOMM' | 'BLE' }) => Promise<{
    connected: boolean;
    transport: string;
    address: string;
    name: string;
  }>;
  disconnect: () => Promise<{ disconnected: boolean }>;
  sendPacket: (opts: { data: string }) => Promise<{ ok: boolean }>;
  startPhoneSensors: (opts?: { rateHz?: number; enableMic?: boolean }) => Promise<{ active: boolean }>;
  stopPhoneSensors: () => Promise<{ active: boolean }>;
  addListener: (
    eventName: string,
    listenerFunc: (data: Record<string, unknown>) => void
  ) => Promise<PluginListenerHandle>;
}

interface ElectronBtRemoteBridge {
  isElectron?: boolean;
  startHost: (opts?: { serviceName?: string }) => Promise<{
    ok: boolean;
    running: boolean;
    serviceName?: string;
    error?: string;
    clients?: Array<{ clientId: string; name: string; transport: string; connectedAt: number }>;
  }>;
  stopHost: () => Promise<{ ok: boolean; running: boolean }>;
  startWifiWs?: (opts?: { port?: number }) => Promise<{
    ok: boolean;
    wifiWsRunning: boolean;
    wifiWsPort?: number;
    lanUrls?: string[];
    error?: string;
  }>;
  stopWifiWs?: () => Promise<{ ok: boolean; wifiWsRunning: boolean }>;
  getStatus: () => Promise<{
    isElectron: boolean;
    platform: string;
    running: boolean;
    wifiWsRunning?: boolean;
    wifiWsPort?: number;
    lanUrls?: string[];
    serviceName: string;
    lastError?: string;
    clients: Array<{ clientId: string; name: string; transport: string; connectedAt: number }>;
  }>;
  listBluetoothPorts: () => Promise<BtComPortInfo[]>;
  connectComPort: (payload: { port: string; baudRate?: number }) => Promise<{
    ok: boolean;
    clientId?: string;
    error?: string;
  }>;
  disconnectClient: (clientId: string) => Promise<{ ok: boolean }>;
  sendPacket: (payload: { data: string; clientId?: string }) => Promise<{ ok: boolean }>;
  injectMouse?: (payload: {
    dx?: number;
    dy?: number;
    click?: 'LEFT' | 'RIGHT';
    scroll?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onEvent: (cb: (data: Record<string, unknown>) => void) => () => void;
}

const BluetoothRemoteNative = Capacitor.isNativePlatform()
  ? registerPlugin<CapacitorBtRemotePlugin>('BluetoothRemote')
  : null;

function getElectronBt(): ElectronBtRemoteBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { electronBtRemote?: ElectronBtRemoteBridge };
  return w.electronBtRemote?.isElectron ? w.electronBtRemote : null;
}

export function getBtRuntimePlatform(): 'ANDROID_CAPACITOR' | 'WINDOWS_ELECTRON' | 'WEB_LOOPBACK' {
  if (Capacitor.isNativePlatform()) return 'ANDROID_CAPACITOR';
  if (getElectronBt()) return 'WINDOWS_ELECTRON';
  return 'WEB_LOOPBACK';
}

export function createClientDeviceId(): string {
  const key = 'arduinosim_bt_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const next = `mcs_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, next);
    return next;
  } catch {
    return `mcs_${Math.random().toString(36).slice(2, 8)}`;
  }
}

export interface BtClientAdapterCallbacks {
  onDeviceFound?: (dev: BtDiscoveredDevice) => void;
  onTxConnectionChanged?: (info: {
    connected: boolean;
    transport: string;
    address: string;
    name: string;
    reason?: string;
  }) => void;
  onHostStateChanged?: (info: {
    running: boolean;
    wifiWsRunning?: boolean;
    wifiWsPort?: number;
    lanUrls?: string[];
    clients: BtRemoteClientInfo[];
    error?: string;
  }) => void;
  onPacketReceived?: (clientId: string, packet: BtRemoteProtocolPacket) => void;
  onMcsEnvelopeReceived?: (clientId: string, envelope: McsWpEnvelope, transport: McsWpTransport) => void;
  onMcsPacketLogged?: (entry: McsWpPacketLogEntry) => void;
  onPhoneSensorData?: (sensors: BtRemoteSensorPayload) => void;
}

function mapElectronTransport(raw: unknown): BtRemoteClientInfo['transport'] {
  const t = String(raw || 'RFCOMM').toUpperCase();
  if (t === 'COM_SPP' || t === 'COM') return 'COM';
  if (t === 'WIFI_WS') return 'WIFI_WS';
  if (t === 'BLE') return 'BLE';
  if (t === 'VIRTUAL') return 'VIRTUAL';
  return 'RFCOMM';
}

export class BluetoothRemoteClientController {
  private callbacks: BtClientAdapterCallbacks;
  private nativeListeners: PluginListenerHandle[] = [];
  private electronUnsub: (() => void) | null = null;
  private bc: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private streamParsers = new Map<string, BtFrameStreamParser>();
  private clientsMap = new Map<string, BtRemoteClientInfo>();
  private seq = 1;
  private txDeviceId = createClientDeviceId();
  private sessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private lastTxTarget: { address: string; transport: 'RFCOMM' | 'BLE' | 'WIFI_WS' | 'VIRTUAL' } | null = null;
  private autoReconnectEnabled = true;
  private txConnected = false;
  private txTransport: 'RFCOMM' | 'BLE' | 'WIFI_WS' | 'VIRTUAL' = 'VIRTUAL';
  private hostRunning = false;
  private wifiWsRunning = false;
  private wifiWsPort = 8765;
  private lanUrls: string[] = [];
  private pingSentTsMap = new Map<number, number>();
  private pendingAcks = new Map<
    number,
    {
      resolve: (acked: boolean) => void;
      timer: number;
      retries: number;
      frame: string;
      logId: string;
    }
  >();
  public onRttUpdate?: (rttMs: number) => void;

  constructor(callbacks: BtClientAdapterCallbacks) {
    this.callbacks = callbacks;
  }

  getDeviceId(): string {
    return this.txDeviceId;
  }

  getSessionId(): string {
    return this.sessionId;
  }

  getCurrentTransport(): McsWpTransport {
    return this.txTransport;
  }

  private getParser(clientId: string): BtFrameStreamParser {
    let p = this.streamParsers.get(clientId);
    if (!p) {
      p = new BtFrameStreamParser();
      this.streamParsers.set(clientId, p);
    }
    return p;
  }

  private emitHostClients() {
    this.callbacks.onHostStateChanged?.({
      running: this.hostRunning,
      wifiWsRunning: this.wifiWsRunning,
      wifiWsPort: this.wifiWsPort,
      lanUrls: this.lanUrls,
      clients: Array.from(this.clientsMap.values()),
    });
  }

  private handleIncomingChunk(
    clientId: string,
    rawChunk: string,
    transport: McsWpTransport,
    directionSide: 'HOST' | 'TX'
  ): void {
    const items = this.getParser(clientId).pushChunkMixed(rawChunk);
    for (const item of items) {
      if (item.kind === 'BT1') {
        const pkt = item.packet;
        if (directionSide === 'HOST') {
          const c = this.clientsMap.get(clientId);
          if (c) {
            c.rxPackets += 1;
            c.lastHeartbeatAt = Date.now();
            if (pkt.mode) c.mode = pkt.mode;
            if (pkt.deviceId && !c.name.includes(pkt.deviceId)) {
              c.name = `${c.name} (${pkt.deviceId})`;
            }
          }
          if (pkt.type === 'PING') {
            void this.sendFromHost(
              clientId,
              createBtPacket('PONG', 'windows_host', this.nextSeq(), { pingSeq: pkt.seq })
            );
          } else if (pkt.type === 'PAIR_REQ') {
            void this.sendFromHost(
              clientId,
              createBtPacket('PAIR_ACK', 'windows_host', this.nextSeq(), {
                accepted: true,
                hostName: 'MicroControlSim Host',
              })
            );
          }
          this.emitHostClients();
        } else if (pkt.type === 'PONG') {
          const p = pkt.payload as { pingSeq?: number } | null;
          const sentAt = p?.pingSeq ? this.pingSentTsMap.get(p.pingSeq) : undefined;
          if (sentAt) {
            this.onRttUpdate?.(Math.max(1, Date.now() - sentAt));
            this.pingSentTsMap.delete(p!.pingSeq!);
          }
        }
        this.callbacks.onPacketReceived?.(clientId, pkt);
      } else {
        const env = item.envelope;
        if (env.type === 'MCS_ACK') {
          const p = env.payload as { ackSeq?: number } | null;
          const targetSeq = p?.ackSeq;
          if (typeof targetSeq === 'number' && this.pendingAcks.has(targetSeq)) {
            const pend = this.pendingAcks.get(targetSeq)!;
            window.clearTimeout(pend.timer);
            this.pendingAcks.delete(targetSeq);
            pend.resolve(true);
            this.callbacks.onMcsPacketLogged?.({
              id: `${pend.logId}_ack`,
              direction: 'RX',
              transport,
              module: env.module,
              type: 'MCS_ACK',
              seq: targetSeq,
              checksum: env.checksum,
              ackStatus: 'ACKED',
              retries: pend.retries,
              timestamp: Date.now(),
              summary: `ACK seq=${targetSeq}`,
            });
          }
          continue;
        }

        const c = this.clientsMap.get(clientId);
        if (c) {
          c.rxPackets += 1;
          c.lastHeartbeatAt = Date.now();
          this.emitHostClients();
        }

        if (env.ackRequired) {
          const ackEnv = createMcsWpEnvelope({
            sessionId: env.sessionId,
            module: env.module,
            type: 'MCS_ACK',
            sequenceNumber: this.nextSeq(),
            payload: { ackSeq: env.sequenceNumber },
            ackRequired: false,
          });
          if (directionSide === 'HOST') {
            void this.sendRawFromHost(clientId, encodeMcsWpFrame(ackEnv));
          } else {
            void this.sendRawFromTx(encodeMcsWpFrame(ackEnv));
          }
        }

        this.callbacks.onMcsPacketLogged?.({
          id: `rx_${env.sequenceNumber}_${Date.now()}`,
          direction: 'RX',
          transport,
          module: env.module,
          type: env.type,
          seq: env.sequenceNumber,
          checksum: env.checksum,
          ackStatus: env.ackRequired ? 'ACKED' : 'NONE',
          retries: 0,
          timestamp: Date.now(),
          summary: summarizeMcsPayload(env),
        });
        this.callbacks.onMcsEnvelopeReceived?.(clientId, env, transport);
      }
    }
  }

  async init(): Promise<void> {
    if (BluetoothRemoteNative) {
      const l1 = await BluetoothRemoteNative.addListener('deviceFound', (d) => {
        this.callbacks.onDeviceFound?.({
          address: String(d.address || ''),
          name: String(d.name || d.address || 'Bluetooth Device'),
          bonded: Boolean(d.bonded),
          transport: d.transport === 'BLE' ? 'BLE' : 'RFCOMM',
          rssi: typeof d.rssi === 'number' ? d.rssi : undefined,
        });
      });
      const l2 = await BluetoothRemoteNative.addListener('connectionState', (d) => {
        const connected = Boolean(d.connected);
        this.txConnected = connected;
        const tr: McsWpTransport = d.transport === 'BLE' ? 'BLE' : 'RFCOMM';
        this.callbacks.onTxConnectionChanged?.({
          connected,
          transport: tr,
          address: String(d.address || ''),
          name: String(d.name || ''),
          reason: d.reason ? String(d.reason) : undefined,
        });
        if (connected) {
          this.reconnectAttempts = 0;
          this.startHeartbeatLoop();
        } else {
          this.stopHeartbeatLoop();
          if (this.autoReconnectEnabled && this.lastTxTarget) {
            this.scheduleReconnect();
          }
        }
      });
      const l3 = await BluetoothRemoteNative.addListener('packetReceived', (d) => {
        const line = String(d.line || '');
        const tr: McsWpTransport = this.txTransport === 'BLE' ? 'BLE' : 'RFCOMM';
        this.handleIncomingChunk('tx_host', line, tr, 'TX');
      });
      const l4 = await BluetoothRemoteNative.addListener('sensorData', (d) => {
        this.callbacks.onPhoneSensorData?.({
          accelX: Number(d.ax ?? 0),
          accelY: Number(d.ay ?? 0),
          accelZ: Number(d.az ?? 9.81),
          gyroX: Number(d.gx ?? 0),
          gyroY: Number(d.gy ?? 0),
          gyroZ: Number(d.gz ?? 0),
          micRmsPct: Number(d.micPct ?? 0),
        });
      });
      this.nativeListeners.push(l1, l2, l3, l4);
    }

    const elec = getElectronBt();
    if (elec) {
      this.electronUnsub = elec.onEvent((ev) => {
        const type = String(ev.type || '');
        if (type === 'hostReady' || type === 'hostStatus') {
          this.hostRunning = Boolean(ev.running);
          if (typeof ev.wifiWsRunning === 'boolean') this.wifiWsRunning = ev.wifiWsRunning;
          if (typeof ev.wifiWsPort === 'number') this.wifiWsPort = ev.wifiWsPort;
          if (Array.isArray(ev.lanUrls)) this.lanUrls = ev.lanUrls.map(String);
          if (Array.isArray(ev.clients)) {
            this.clientsMap.clear();
            for (const c of ev.clients as Array<{
              clientId: string;
              name: string;
              transport: string;
              connectedAt?: number;
            }>) {
              this.clientsMap.set(c.clientId, {
                clientId: c.clientId,
                name: c.name,
                address: c.clientId,
                transport: mapElectronTransport(c.transport),
                mode: 'FULL_LAB',
                connectedAt: c.connectedAt || Date.now(),
                lastHeartbeatAt: Date.now(),
                latencyMs: 0,
                rxPackets: 0,
                txPackets: 0,
              });
            }
          }
          this.emitHostClients();
        } else if (type === 'hostError') {
          this.callbacks.onHostStateChanged?.({
            running: this.hostRunning,
            wifiWsRunning: this.wifiWsRunning,
            wifiWsPort: this.wifiWsPort,
            lanUrls: this.lanUrls,
            clients: Array.from(this.clientsMap.values()),
            error: String(ev.error || 'Wireless host error'),
          });
        } else if (type === 'clientConnected') {
          const cid = String(ev.clientId || '');
          this.clientsMap.set(cid, {
            clientId: cid,
            name: String(ev.name || cid),
            address: cid,
            transport: mapElectronTransport(ev.transport),
            mode: 'FULL_LAB',
            connectedAt: Date.now(),
            lastHeartbeatAt: Date.now(),
            latencyMs: 0,
            rxPackets: 0,
            txPackets: 0,
          });
          this.emitHostClients();
        } else if (type === 'clientDisconnected') {
          const cid = String(ev.clientId || '');
          this.clientsMap.delete(cid);
          this.streamParsers.delete(cid);
          this.emitHostClients();
        } else if (type === 'packet') {
          const cid = String(ev.clientId || 'unknown');
          const line = String(ev.line || '');
          const tr = mapElectronTransport(ev.transport);
          this.handleIncomingChunk(cid, line, tr, 'HOST');
        }
      });

      const status = await elec.getStatus().catch(() => null);
      if (status) {
        this.hostRunning = status.running;
        this.wifiWsRunning = Boolean(status.wifiWsRunning);
        this.wifiWsPort = status.wifiWsPort || 8765;
        this.lanUrls = Array.isArray(status.lanUrls) ? status.lanUrls : [];
        for (const c of status.clients || []) {
          this.clientsMap.set(c.clientId, {
            clientId: c.clientId,
            name: c.name,
            address: c.clientId,
            transport: mapElectronTransport(c.transport),
            mode: 'FULL_LAB',
            connectedAt: c.connectedAt || Date.now(),
            lastHeartbeatAt: Date.now(),
            latencyMs: 0,
            rxPackets: 0,
            txPackets: 0,
          });
        }
        this.emitHostClients();
      }
    }

    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel('arduinosim_bt_remote_v1');
      this.bc.onmessage = (msgEv) => {
        const data = msgEv.data as {
          target?: 'HOST' | 'TX';
          senderId?: string;
          frame?: string;
          transport?: McsWpTransport;
        } | null;
        if (!data?.frame || !data.senderId || data.senderId === this.txDeviceId) return;
        const tr: McsWpTransport = data.transport || 'VIRTUAL';
        if (data.target === 'HOST') {
          if (!this.clientsMap.has(data.senderId)) {
            this.clientsMap.set(data.senderId, {
              clientId: data.senderId,
              name: `Virtual Remote (${data.senderId})`,
              address: 'VIRTUAL-BUS',
              transport: 'VIRTUAL',
              mode: 'FULL_LAB',
              connectedAt: Date.now(),
              lastHeartbeatAt: Date.now(),
              latencyMs: 1,
              rxPackets: 0,
              txPackets: 0,
            });
          }
          this.handleIncomingChunk(data.senderId, data.frame, tr, 'HOST');
        } else if (data.target === 'TX' && this.txConnected) {
          this.handleIncomingChunk('virtual_host', data.frame, tr, 'TX');
        }
      };
    }
  }

  nextSeq(): number {
    this.seq += 1;
    return this.seq;
  }

  setAutoReconnect(enabled: boolean): void {
    this.autoReconnectEnabled = enabled;
    if (!enabled && this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private startHeartbeatLoop(): void {
    this.stopHeartbeatLoop();
    this.heartbeatTimer = window.setInterval(() => {
      if (!this.txConnected) return;
      const s = this.nextSeq();
      this.pingSentTsMap.set(s, Date.now());
      void this.sendFromTx(createBtPacket('PING', this.txDeviceId, s, { t: Date.now() }));
    }, 4500);
  }

  private stopHeartbeatLoop(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || !this.lastTxTarget) return;
    const delay = nextReconnectDelayMs(this.reconnectAttempts);
    this.reconnectAttempts += 1;
    const target = this.lastTxTarget;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.txConnected && this.autoReconnectEnabled) {
        void this.connectTx(target.address, target.transport).catch(() => {
          this.scheduleReconnect();
        });
      }
    }, delay);
  }

  async requestAndroidPermissions(): Promise<boolean> {
    if (!BluetoothRemoteNative) return true;
    const res = await BluetoothRemoteNative.requestBtPermissions();
    return Boolean(res?.granted);
  }

  async requestAndroidMicPermission(): Promise<boolean> {
    if (!BluetoothRemoteNative) return true;
    const res = await BluetoothRemoteNative.requestMicPermission();
    return Boolean(res?.granted);
  }

  async listPairedDevices(): Promise<BtDiscoveredDevice[]> {
    if (BluetoothRemoteNative) {
      const res = await BluetoothRemoteNative.getPairedDevices();
      return res?.devices || [];
    }
    return [];
  }

  async startScan(includeBle = true): Promise<boolean> {
    if (BluetoothRemoteNative) {
      const res = await BluetoothRemoteNative.startScan({ includeBle });
      return Boolean(res?.scanning);
    }
    return false;
  }

  async stopScan(): Promise<void> {
    if (BluetoothRemoteNative) {
      await BluetoothRemoteNative.stopScan();
    }
  }

  async connectTx(
    address: string,
    transport: 'RFCOMM' | 'BLE' | 'WIFI_WS' | 'VIRTUAL' = 'VIRTUAL',
    mode: BtRemoteMode = 'FULL_LAB'
  ): Promise<void> {
    await this.disconnectTx(true);
    this.lastTxTarget = { address, transport };
    this.txTransport = transport;

    if (transport === 'WIFI_WS') {
      const wsUrl = /^wss?:\/\//i.test(address) ? address : `ws://${address || '127.0.0.1:8765'}`;
      await new Promise<void>((resolve, reject) => {
        try {
          const sock = new WebSocket(wsUrl);
          const timeoutId = window.setTimeout(() => {
            try {
              sock.close();
            } catch {
              // ignore
            }
            reject(new Error(`Timeout menyambung Wi-Fi WebSocket ke ${wsUrl}`));
          }, 5000);

          sock.onopen = () => {
            window.clearTimeout(timeoutId);
            this.ws = sock;
            this.txConnected = true;
            this.reconnectAttempts = 0;
            this.callbacks.onTxConnectionChanged?.({
              connected: true,
              transport: 'WIFI_WS',
              address: wsUrl,
              name: wsUrl,
            });
            this.startHeartbeatLoop();
            void this.sendFromTx(
              createBtPacket('PAIR_REQ', this.txDeviceId, this.nextSeq(), { platform: 'WIFI_WS' }, mode)
            );
            resolve();
          };
          sock.onmessage = (ev) => {
            const txt = typeof ev.data === 'string' ? ev.data : '';
            if (txt) this.handleIncomingChunk('wifi_host', txt, 'WIFI_WS', 'TX');
          };
          sock.onerror = () => {
            window.clearTimeout(timeoutId);
            reject(new Error(`Gagal sambung Wi-Fi WebSocket ke ${wsUrl}`));
          };
          sock.onclose = () => {
            const wasConnected = this.txConnected;
            this.ws = null;
            this.txConnected = false;
            this.stopHeartbeatLoop();
            if (wasConnected) {
              this.callbacks.onTxConnectionChanged?.({
                connected: false,
                transport: 'WIFI_WS',
                address: wsUrl,
                name: wsUrl,
                reason: 'Wi-Fi WebSocket closed',
              });
              if (this.autoReconnectEnabled && this.lastTxTarget) {
                this.scheduleReconnect();
              }
            }
          };
        } catch (err) {
          reject(err);
        }
      });
      return;
    }

    if ((transport === 'RFCOMM' || transport === 'BLE') && BluetoothRemoteNative) {
      const res = await BluetoothRemoteNative.connect({ address, transport });
      this.txConnected = Boolean(res?.connected);
      if (this.txConnected) {
        this.startHeartbeatLoop();
        await this.sendFromTx(
          createBtPacket('PAIR_REQ', this.txDeviceId, this.nextSeq(), { platform: 'ANDROID_APK' }, mode)
        );
      }
      return;
    }

    // Virtual Mode (zero hardware required — loopback inside same app or across tabs)
    this.txConnected = true;
    this.hostRunning = true;
    this.callbacks.onTxConnectionChanged?.({
      connected: true,
      transport: 'VIRTUAL',
      address: address || 'VIRTUAL-ESP32-HOST',
      name: address || 'Virtual ESP32 Lab',
    });
    this.startHeartbeatLoop();
    await this.sendFromTx(
      createBtPacket('PAIR_REQ', this.txDeviceId, this.nextSeq(), { platform: 'VIRTUAL_MODE' }, mode)
    );
  }

  async disconnectTx(silent = false): Promise<void> {
    if (!silent) this.lastTxTarget = null;
    this.stopHeartbeatLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    for (const [seqKey, pend] of this.pendingAcks.entries()) {
      window.clearTimeout(pend.timer);
      pend.resolve(false);
      this.pendingAcks.delete(seqKey);
    }
    this.txConnected = false;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (BluetoothRemoteNative) {
      await BluetoothRemoteNative.disconnect().catch(() => undefined);
    }
    if (!silent) {
      this.callbacks.onTxConnectionChanged?.({
        connected: false,
        transport: this.txTransport,
        address: '',
        name: '',
        reason: 'Disconnected',
      });
    }
  }

  async sendRawFromTx(frame: string): Promise<void> {
    if (this.txTransport === 'WIFI_WS' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(frame);
      return;
    }
    if ((this.txTransport === 'RFCOMM' || this.txTransport === 'BLE') && BluetoothRemoteNative) {
      if (!this.txConnected) return;
      await BluetoothRemoteNative.sendPacket({ data: frame });
      return;
    }
    if (this.txConnected) {
      // BroadcastChannel to external tabs + immediate local Virtual ESP32 loopback
      if (this.bc) {
        this.bc.postMessage({
          target: 'HOST',
          senderId: this.txDeviceId,
          frame,
          transport: 'VIRTUAL',
        });
      }
      this.handleIncomingChunk('virtual_local', frame, 'VIRTUAL', 'HOST');
    }
  }

  async sendRawFromHost(clientId: string | undefined, frame: string): Promise<void> {
    const elec = getElectronBt();
    if (elec) {
      await elec.sendPacket({ clientId, data: frame });
      if (clientId) {
        const c = this.clientsMap.get(clientId);
        if (c) c.txPackets += 1;
      } else {
        for (const c of this.clientsMap.values()) c.txPackets += 1;
      }
      return;
    }
    if (this.bc) {
      this.bc.postMessage({ target: 'TX', senderId: 'web_host', frame, transport: 'VIRTUAL' });
    }
    this.handleIncomingChunk('virtual_host', frame, 'VIRTUAL', 'TX');
  }

  async sendFromTx<T>(packet: BtRemoteProtocolPacket<T>): Promise<void> {
    const frame = encodeBtFrame(packet);
    await this.sendRawFromTx(frame);
  }

  async sendMcsWp<T>(
    module: McsWpModule,
    type: string,
    payload: T,
    opts?: { ackRequired?: boolean; maxRetries?: number }
  ): Promise<{ ok: boolean; seq: number; retries: number; checksum: string }> {
    const seq = this.nextSeq();
    const ackRequired = Boolean(opts?.ackRequired);
    const maxRetries = opts?.maxRetries ?? (ackRequired ? 2 : 0);
    const env = createMcsWpEnvelope({
      sessionId: this.sessionId,
      module,
      type,
      sequenceNumber: seq,
      payload,
      ackRequired,
    });
    const frame = encodeMcsWpFrame(env);
    const logId = `tx_${seq}_${Date.now()}`;

    this.callbacks.onMcsPacketLogged?.({
      id: logId,
      direction: 'TX',
      transport: this.txTransport,
      module,
      type,
      seq,
      checksum: env.checksum,
      ackStatus: ackRequired ? 'PENDING' : 'NONE',
      retries: 0,
      timestamp: Date.now(),
      summary: summarizeMcsPayload(env),
    });

    if (!ackRequired) {
      await this.sendRawFromTx(frame);
      return { ok: true, seq, retries: 0, checksum: env.checksum };
    }

    let attempt = 0;
    while (attempt <= maxRetries) {
      await this.sendRawFromTx(frame);
      const acked = await new Promise<boolean>((resolve) => {
        const timer = window.setTimeout(() => {
          this.pendingAcks.delete(seq);
          resolve(false);
        }, this.txTransport === 'BLE' ? 1800 : 1200);
        this.pendingAcks.set(seq, {
          resolve,
          timer,
          retries: attempt,
          frame,
          logId,
        });
      });
      if (acked) {
        return { ok: true, seq, retries: attempt, checksum: env.checksum };
      }
      attempt += 1;
      if (attempt <= maxRetries) {
        this.callbacks.onMcsPacketLogged?.({
          id: `${logId}_r${attempt}`,
          direction: 'TX',
          transport: this.txTransport,
          module,
          type: `${type} (RETRY #${attempt})`,
          seq,
          checksum: env.checksum,
          ackStatus: 'PENDING',
          retries: attempt,
          timestamp: Date.now(),
          summary: `Retry #${attempt} seq=${seq}`,
        });
      }
    }

    return { ok: false, seq, retries: maxRetries, checksum: env.checksum };
  }

  async startPhoneSensors(enableMic: boolean): Promise<boolean> {
    if (BluetoothRemoteNative) {
      const res = await BluetoothRemoteNative.startPhoneSensors({ rateHz: 20, enableMic });
      return Boolean(res?.active);
    }
    return false;
  }

  async stopPhoneSensors(): Promise<void> {
    if (BluetoothRemoteNative) {
      await BluetoothRemoteNative.stopPhoneSensors();
    }
  }

  async startHost(): Promise<{ ok: boolean; error?: string }> {
    const elec = getElectronBt();
    if (elec) {
      const res = await elec.startHost({ serviceName: 'MicroControlSim Lab' });
      this.hostRunning = Boolean(res?.running);
      this.emitHostClients();
      return { ok: Boolean(res?.ok), error: res?.error };
    }
    this.hostRunning = true;
    this.emitHostClients();
    return { ok: true };
  }

  async stopHost(): Promise<void> {
    const elec = getElectronBt();
    if (elec) {
      await elec.stopHost();
    }
    this.hostRunning = false;
    this.emitHostClients();
  }

  async startWifiWsHost(port = 8765): Promise<{
    ok: boolean;
    wifiWsRunning: boolean;
    wifiWsPort?: number;
    lanUrls?: string[];
    error?: string;
  }> {
    const elec = getElectronBt();
    if (elec?.startWifiWs) {
      const res = await elec.startWifiWs({ port });
      this.wifiWsRunning = Boolean(res.wifiWsRunning);
      if (res.wifiWsPort) this.wifiWsPort = res.wifiWsPort;
      if (res.lanUrls) this.lanUrls = res.lanUrls;
      this.emitHostClients();
      return res;
    }
    this.wifiWsRunning = true;
    this.wifiWsPort = port;
    this.lanUrls = [`ws://127.0.0.1:${port}`];
    this.emitHostClients();
    return {
      ok: true,
      wifiWsRunning: true,
      wifiWsPort: port,
      lanUrls: this.lanUrls,
    };
  }

  async stopWifiWsHost(): Promise<void> {
    const elec = getElectronBt();
    if (elec?.stopWifiWs) {
      await elec.stopWifiWs();
    }
    this.wifiWsRunning = false;
    this.emitHostClients();
  }

  async injectHostMouse(payload: {
    dx?: number;
    dy?: number;
    click?: 'LEFT' | 'RIGHT';
    scroll?: number;
  }): Promise<{ ok: boolean; error?: string }> {
    const elec = getElectronBt();
    if (!elec?.injectMouse) return { ok: false, error: 'Virtual pointer only (non-Windows host)' };
    return elec.injectMouse(payload);
  }

  async listBluetoothComPorts(): Promise<BtComPortInfo[]> {
    const elec = getElectronBt();
    if (!elec) return [];
    return elec.listBluetoothPorts();
  }

  async connectBluetoothComPort(port: string): Promise<{ ok: boolean; error?: string }> {
    const elec = getElectronBt();
    if (!elec) return { ok: false, error: 'Not running in Windows Electron EXE' };
    return elec.connectComPort({ port, baudRate: 115200 });
  }

  async disconnectHostClient(clientId: string): Promise<void> {
    const elec = getElectronBt();
    if (elec) {
      await elec.disconnectClient(clientId);
    }
    this.clientsMap.delete(clientId);
    this.emitHostClients();
  }

  async sendFromHost<T>(clientId: string | undefined, packet: BtRemoteProtocolPacket<T>): Promise<void> {
    await this.sendRawFromHost(clientId, encodeBtFrame(packet));
  }

  async destroy(): Promise<void> {
    this.stopHeartbeatLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    for (const [, pend] of this.pendingAcks.entries()) {
      window.clearTimeout(pend.timer);
      pend.resolve(false);
    }
    this.pendingAcks.clear();
    for (const h of this.nativeListeners) {
      await h.remove().catch(() => undefined);
    }
    this.nativeListeners = [];
    this.electronUnsub?.();
    this.electronUnsub = null;
    this.bc?.close();
    this.bc = null;
  }
}

function summarizeMcsPayload(env: McsWpEnvelope): string {
  const p = (env.payload ?? {}) as Record<string, unknown>;
  switch (env.module) {
    case 'FILE_TRANSFER':
      return env.type === 'FILE_CHUNK'
        ? `chunk ${(Number(p.index ?? 0) + 1)}/${p.total ?? '?'} (${p.name ?? 'file'})`
        : `${env.type} ${String(p.name ?? '')}`;
    case 'GYRO_MOUSE':
      return env.type === 'MOUSE_DELTA'
        ? `dx=${p.dx ?? 0} dy=${p.dy ?? 0}`
        : `${env.type} ${String(p.click ?? p.scroll ?? '')}`;
    case 'MUSIC_PLAYER':
      return `${env.type} ${String(p.title ?? p.action ?? p.volume ?? '')}`;
    case 'BOT_CONTROLLER':
      return `${String(p.command ?? env.type)} ${String(p.message ?? '')}`.trim();
    case 'GAME_CONTROLLER':
      return `${env.type} ${String(p.activeButton ?? '')}`;
    case 'SERIAL_TERMINAL':
      return `${String(p.format ?? 'TEXT')}: ${String(p.data ?? '').slice(0, 48)}`;
    default:
      return env.type;
  }
}
