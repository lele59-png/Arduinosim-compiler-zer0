import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type {
  BtRemoteClientInfo,
  BtRemoteMode,
  BtRemoteProtocolPacket,
  BtRemoteSensorPayload,
} from '../types/models';
import {
  BtFrameStreamParser,
  createBtPacket,
  encodeBtFrame,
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
  addListener: (eventName: string, listenerFunc: (data: Record<string, unknown>) => void) => Promise<PluginListenerHandle>;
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
  getStatus: () => Promise<{
    isElectron: boolean;
    platform: string;
    running: boolean;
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
    const next = `droid_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, next);
    return next;
  } catch {
    return `droid_${Math.random().toString(36).slice(2, 8)}`;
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
    clients: BtRemoteClientInfo[];
    error?: string;
  }) => void;
  onPacketReceived?: (clientId: string, packet: BtRemoteProtocolPacket) => void;
  onPhoneSensorData?: (sensors: BtRemoteSensorPayload) => void;
}

export class BluetoothRemoteClientController {
  private callbacks: BtClientAdapterCallbacks;
  private nativeListeners: PluginListenerHandle[] = [];
  private electronUnsub: (() => void) | null = null;
  private bc: BroadcastChannel | null = null;
  private streamParsers = new Map<string, BtFrameStreamParser>();
  private clientsMap = new Map<string, BtRemoteClientInfo>();
  private seq = 1;
  private txDeviceId = createClientDeviceId();
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private lastTxTarget: { address: string; transport: 'RFCOMM' | 'BLE' } | null = null;
  private autoReconnectEnabled = true;
  private txConnected = false;
  private txTransport: 'RFCOMM' | 'BLE' = 'RFCOMM';
  private hostRunning = false;
  private pingSentTsMap = new Map<number, number>();
  public onRttUpdate?: (rttMs: number) => void;

  constructor(callbacks: BtClientAdapterCallbacks) {
    this.callbacks = callbacks;
  }

  getDeviceId(): string {
    return this.txDeviceId;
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
      clients: Array.from(this.clientsMap.values()),
    });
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
        this.callbacks.onTxConnectionChanged?.({
          connected,
          transport: String(d.transport || 'RFCOMM'),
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
        const packets = this.getParser('tx_host').pushChunk(line);
        for (const pkt of packets) {
          if (pkt.type === 'PONG') {
            const p = pkt.payload as { pingSeq?: number } | null;
            const sentAt = p?.pingSeq ? this.pingSentTsMap.get(p.pingSeq) : undefined;
            if (sentAt) {
              this.onRttUpdate?.(Math.max(1, Date.now() - sentAt));
              this.pingSentTsMap.delete(p!.pingSeq!);
            }
          }
          this.callbacks.onPacketReceived?.('tx_host', pkt);
        }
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
          if (!this.hostRunning) {
            this.clientsMap.clear();
          }
          this.emitHostClients();
        } else if (type === 'hostError') {
          this.callbacks.onHostStateChanged?.({
            running: this.hostRunning,
            clients: Array.from(this.clientsMap.values()),
            error: String(ev.error || 'Bluetooth host error'),
          });
        } else if (type === 'clientConnected') {
          const cid = String(ev.clientId || '');
          this.clientsMap.set(cid, {
            clientId: cid,
            name: String(ev.name || cid),
            address: cid,
            transport: ev.transport === 'COM_SPP' ? 'COM' : 'RFCOMM',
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
          const packets = this.getParser(cid).pushChunk(line);
          for (const pkt of packets) {
            const client = this.clientsMap.get(cid);
            if (client) {
              client.rxPackets += 1;
              client.lastHeartbeatAt = Date.now();
              if (pkt.mode) client.mode = pkt.mode;
              if (pkt.deviceId && !client.name.includes(pkt.deviceId)) {
                client.name = `${client.name} (${pkt.deviceId})`;
              }
            }
            if (pkt.type === 'PING') {
              void this.sendFromHost(
                cid,
                createBtPacket('PONG', 'windows_host', this.nextSeq(), { pingSeq: pkt.seq })
              );
            } else if (pkt.type === 'PAIR_REQ') {
              void this.sendFromHost(
                cid,
                createBtPacket('PAIR_ACK', 'windows_host', this.nextSeq(), {
                  accepted: true,
                  hostName: 'ArduinoSim Droid Windows Host',
                })
              );
            }
            this.emitHostClients();
            this.callbacks.onPacketReceived?.(cid, pkt);
          }
        }
      });

      const status = await elec.getStatus().catch(() => null);
      if (status) {
        this.hostRunning = status.running;
        for (const c of status.clients || []) {
          this.clientsMap.set(c.clientId, {
            clientId: c.clientId,
            name: c.name,
            address: c.clientId,
            transport: c.transport === 'COM_SPP' ? 'COM' : 'RFCOMM',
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
        const data = msgEv.data as { target?: 'HOST' | 'TX'; senderId?: string; frame?: string } | null;
        if (!data?.frame || !data.senderId || data.senderId === this.txDeviceId) return;
        const packets = this.getParser(data.senderId).pushChunk(data.frame);
        for (const pkt of packets) {
          if (data.target === 'HOST' && this.hostRunning) {
            if (!this.clientsMap.has(data.senderId)) {
              this.clientsMap.set(data.senderId, {
                clientId: data.senderId,
                name: `Web Remote (${data.senderId})`,
                address: 'LOCAL-BUS',
                transport: 'RFCOMM',
                mode: pkt.mode || 'FULL_LAB',
                connectedAt: Date.now(),
                lastHeartbeatAt: Date.now(),
                latencyMs: 2,
                rxPackets: 1,
                txPackets: 0,
              });
            } else {
              const cur = this.clientsMap.get(data.senderId)!;
              cur.rxPackets += 1;
              cur.lastHeartbeatAt = Date.now();
              if (pkt.mode) cur.mode = pkt.mode;
            }
            if (pkt.type === 'PING') {
              this.bc?.postMessage({
                target: 'TX',
                senderId: 'web_host',
                frame: encodeBtFrame(
                  createBtPacket('PONG', 'web_host', this.nextSeq(), { pingSeq: pkt.seq })
                ),
              });
            }
            this.emitHostClients();
            this.callbacks.onPacketReceived?.(data.senderId, pkt);
          } else if (data.target === 'TX' && this.txConnected) {
            if (pkt.type === 'PONG') {
              const p = pkt.payload as { pingSeq?: number } | null;
              const sentAt = p?.pingSeq ? this.pingSentTsMap.get(p.pingSeq) : undefined;
              if (sentAt) {
                this.onRttUpdate?.(Math.max(1, Date.now() - sentAt));
                this.pingSentTsMap.delete(p!.pingSeq!);
              }
            }
            this.callbacks.onPacketReceived?.('web_host', pkt);
          }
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
    }, 3500);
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

  async connectTx(address: string, transport: 'RFCOMM' | 'BLE' = 'RFCOMM', mode: BtRemoteMode = 'FULL_LAB'): Promise<void> {
    this.lastTxTarget = { address, transport };
    this.txTransport = transport;
    if (BluetoothRemoteNative) {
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

    // Web local loopback connection
    this.txConnected = true;
    this.callbacks.onTxConnectionChanged?.({
      connected: true,
      transport: 'RFCOMM',
      address: address || 'LOCAL-HOST',
      name: address || 'Local Simulation Host',
    });
    this.startHeartbeatLoop();
    await this.sendFromTx(
      createBtPacket('PAIR_REQ', this.txDeviceId, this.nextSeq(), { platform: 'WEB_LOOPBACK' }, mode)
    );
  }

  async disconnectTx(): Promise<void> {
    this.lastTxTarget = null;
    this.stopHeartbeatLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.txConnected = false;
    if (BluetoothRemoteNative) {
      await BluetoothRemoteNative.disconnect();
    } else {
      this.callbacks.onTxConnectionChanged?.({
        connected: false,
        transport: this.txTransport,
        address: '',
        name: '',
        reason: 'Disconnected',
      });
    }
  }

  async sendFromTx<T>(packet: BtRemoteProtocolPacket<T>): Promise<void> {
    const frame = encodeBtFrame(packet);
    if (BluetoothRemoteNative) {
      if (!this.txConnected) return;
      await BluetoothRemoteNative.sendPacket({ data: frame });
      return;
    }
    if (this.txConnected && this.bc) {
      this.bc.postMessage({ target: 'HOST', senderId: this.txDeviceId, frame });
    }
  }

  async startPhoneSensors(enableMic: boolean): Promise<boolean> {
    if (BluetoothRemoteNative) {
      const res = await BluetoothRemoteNative.startPhoneSensors({ rateHz: 18, enableMic });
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
      const res = await elec.startHost({ serviceName: 'ArduinoSim Droid Lab' });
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
    this.clientsMap.clear();
    this.emitHostClients();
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
    const frame = encodeBtFrame(packet);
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
    if (this.hostRunning && this.bc) {
      this.bc.postMessage({ target: 'TX', senderId: 'web_host', frame });
    }
  }

  async destroy(): Promise<void> {
    this.stopHeartbeatLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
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
