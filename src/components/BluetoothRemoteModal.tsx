import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bluetooth,
  BluetoothConnected,
  BluetoothSearching,
  CheckCircle2,
  Compass,
  Cpu,
  Gamepad2,
  Laptop,
  Mic,
  PlugZap,
  Power,
  RefreshCw,
  Send,
  Sliders,
  Smartphone,
  Terminal,
  Trash2,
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
} from '../types/models';
import {
  BluetoothRemoteClientController,
  getBtRuntimePlatform,
  type BtComPortInfo,
  type BtDiscoveredDevice,
} from '../hardware/bluetoothRemoteClient';
import { buildTelemetryPacket, createBtPacket } from '../hardware/bluetoothRemoteProtocol';

export const BluetoothRemoteModal: React.FC = () => {
  const {
    state,
    setShowBluetoothRemote,
    applyBtRemoteInput,
    getBtRemoteTelemetrySnapshot,
  } = useIde();

  const isMs = state.lang === 'ms';
  const open = state.showBluetoothRemote;
  const platform = useMemo(() => getBtRuntimePlatform(), []);
  const defaultRole: 'TX' | 'HOST' = platform === 'WINDOWS_ELECTRON' ? 'HOST' : 'TX';

  const [role, setRole] = useState<'TX' | 'HOST'>(defaultRole);
  const [mode, setMode] = useState<BtRemoteMode>('FULL_LAB');
  const [transport, setTransport] = useState<'RFCOMM' | 'BLE'>('RFCOMM');

  // Transmitter state (Android APK / Remote)
  const [pairedDevices, setPairedDevices] = useState<BtDiscoveredDevice[]>([]);
  const [scannedDevices, setScannedDevices] = useState<BtDiscoveredDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [txConnected, setTxConnected] = useState(false);
  const [txTargetName, setTxTargetName] = useState('');
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [btError, setBtError] = useState<string | null>(null);

  // Virtual controls
  const [switches, setSwitches] = useState<Record<string, boolean>>({ D2: false, D3: false });
  const [buttons, setButtons] = useState<Record<string, boolean>>({ D4: false, D5: false });
  const [sliders, setSliders] = useState<Record<string, number>>({ D9: 0, D10: 0 });
  const [potPct, setPotPct] = useState<number>(50);
  const [joystick, setJoystick] = useState<{ x: number; y: number; pressed: boolean }>({
    x: 50,
    y: 50,
    pressed: false,
  });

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

  // Host / Receiver state (Windows EXE)
  const [hostRunning, setHostRunning] = useState(false);
  const [hostClients, setHostClients] = useState<BtRemoteClientInfo[]>([]);
  const [comPorts, setComPorts] = useState<BtComPortInfo[]>([]);
  const [remoteTelemetry, setRemoteTelemetry] = useState<BtRemoteTelemetrySnapshot | null>(null);
  const [lastHostRxNote, setLastHostRxNote] = useState<string>('');

  const controllerRef = useRef<BluetoothRemoteClientController | null>(null);
  const latestStateRef = useRef({
    mode,
    switches,
    buttons,
    sliders,
    potPct,
    joystick,
    sensorData,
    txConnected,
    hostRunning,
    hostClients,
    role,
  });
  latestStateRef.current = {
    mode,
    switches,
    buttons,
    sliders,
    potPct,
    joystick,
    sensorData,
    txConnected,
    hostRunning,
    hostClients,
    role,
  };

  const buildCurrentInputs = useCallback((): BtRemoteInputState => {
    const cur = latestStateRef.current;
    const digitalPins: Record<string, number> = {
      '2': cur.switches.D2 ? 1 : 0,
      '3': cur.switches.D3 ? 1 : 0,
      '4': cur.buttons.D4 ? 1 : 0,
      '5': cur.buttons.D5 ? 1 : 0,
      '8': cur.joystick.pressed ? 0 : 1,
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

      // Local preview apply if user is running single-device self-test in FULL_LAB
      if (role === 'HOST' || !cur.txConnected) {
        if (role === 'TX' && !cur.txConnected) return;
      }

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
    [buildCurrentInputs, role]
  );

  // Initialize native/Electron Bluetooth adapter once modal is mounted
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
      },
      onHostStateChanged: (info) => {
        setHostRunning(info.running);
        setHostClients(info.clients);
        if (info.error) setBtError(info.error);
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
          applyBtRemoteInput(
            clientId,
            { switches: {}, buttons: {}, sliders: {} },
            sensors
          );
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
        if (cur.txConnected && (cur.mode === 'REMOTE_SENSOR' || cur.mode === 'FULL_LAB')) {
          const ctrlNow = controllerRef.current;
          if (ctrlNow) {
            void ctrlNow.sendFromTx(
              createBtPacket(
                'SENSOR_FRAME',
                ctrlNow.getDeviceId(),
                ctrlNow.nextSeq(),
                sensors,
                cur.mode
              )
            );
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
  }, [open, applyBtRemoteInput, platform]);

  // Windows EXE Host periodic telemetry broadcast to all connected Android devices
  useEffect(() => {
    if (!open || !hostRunning || hostClients.length === 0) return;
    const id = window.setInterval(() => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      const snap = getBtRemoteTelemetrySnapshot();
      void ctrl.sendFromHost(
        undefined,
        buildTelemetryPacket('windows_host', ctrl.nextSeq(), snap, latestStateRef.current.mode)
      );
    }, 350);
    return () => window.clearInterval(id);
  }, [open, hostRunning, hostClients.length, getBtRemoteTelemetrySnapshot]);

  // Browser DeviceMotion fallback when Phone Sensors enabled on Web / Capacitor WebView without native plugin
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

  const handleConnectDevice = async (addr: string, tr: 'RFCOMM' | 'BLE') => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    setBtError(null);
    setScanning(false);
    try {
      await ctrl.connectTx(addr, tr, mode);
    } catch (e) {
      setBtError(e instanceof Error ? e.message : String(e));
    }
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

  const handleTestLocalDirect = () => {
    const inputs = buildCurrentInputs();
    applyBtRemoteInput('local_test', inputs, sensorData);
  };

  const localTelemetry = getBtRemoteTelemetrySnapshot();
  const displayTelemetry = role === 'TX' && remoteTelemetry ? remoteTelemetry : localTelemetry;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400">
              <BluetoothConnected className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold leading-tight">
                {isMs
                  ? 'Sistem Bluetooth Remote Offline (APK ↔ EXE)'
                  : 'Offline Bluetooth Remote System (APK ↔ EXE)'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {isMs
                  ? 'Bluetooth Classic RFCOMM SPP (Utama) + BLE GATT · Tanpa Internet · Komunikasi 2 Hala'
                  : 'Bluetooth Classic RFCOMM SPP (Primary) + BLE GATT · Offline · Bidirectional'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Role Toggle */}
            <div className="inline-flex rounded-lg border border-[var(--ide-border-subtle)] p-0.5 bg-slate-900/40 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setRole('TX')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                  role === 'TX'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{isMs ? 'APK Transmitter' : 'Transmitter'}</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('HOST')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                  role === 'HOST'
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>{isMs ? 'Windows EXE Host' : 'Receiver Host'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowBluetoothRemote(false)}
              className="p-1.5 rounded-lg hover:bg-slate-800/60 text-slate-400 hover:text-slate-100 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Selector Strip */}
        <div className="px-4 py-2 border-b border-[var(--ide-border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-slate-900/20 text-[11px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-slate-400 mr-1">
              {isMs ? 'Mod Operasi:' : 'Operation Mode:'}
            </span>
            {(
              [
                {
                  id: 'REMOTE_CONTROL',
                  label: isMs ? 'Remote Control' : 'Remote Control',
                  icon: Gamepad2,
                },
                {
                  id: 'REMOTE_SENSOR',
                  label: isMs ? 'Remote Sensor' : 'Remote Sensor',
                  icon: Compass,
                },
                {
                  id: 'FULL_LAB',
                  label: isMs ? 'Full Remote Lab' : 'Full Remote Lab',
                  icon: Activity,
                },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    const ctrl = controllerRef.current;
                    if (ctrl && txConnected) {
                      void ctrl.sendFromTx(
                        createBtPacket('SET_MODE', ctrl.getDeviceId(), ctrl.nextSeq(), { mode: m.id }, m.id)
                      );
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 font-semibold cursor-pointer ${
                    mode === m.id
                      ? 'bg-teal-500/20 border-teal-500/50 text-teal-300'
                      : 'border-[var(--ide-border-subtle)] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono">
            {rttMs !== null && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                RTT {rttMs}ms
              </span>
            )}
            <span className="px-2 py-0.5 rounded bg-slate-800/70 text-slate-300 border border-slate-700">
              {platform === 'ANDROID_CAPACITOR'
                ? 'Android APK Native'
                : platform === 'WINDOWS_ELECTRON'
                ? 'Windows EXE WinRT'
                : 'Web Loopback'}
            </span>
          </div>
        </div>

        {btError && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center justify-between gap-2">
            <span>{btError}</span>
            <button type="button" onClick={() => setBtError(null)} className="text-[11px] underline cursor-pointer">
              OK
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {role === 'TX' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Column 1: Bluetooth Connection + Phone Sensors */}
              <div className="space-y-4">
                {/* Connection Card */}
                <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3 space-y-3 bg-slate-900/25">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bluetooth className="w-4 h-4 text-sky-400" />
                      <h3 className="text-xs font-bold">
                        {isMs ? 'Pengimbas & Sambungan Bluetooth' : 'Bluetooth Scanner & Pairing'}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTransport('RFCOMM')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          transport === 'RFCOMM'
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        RFCOMM SPP
                      </button>
                      <button
                        type="button"
                        onClick={() => setTransport('BLE')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          transport === 'BLE'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        BLE
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          txConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                        }`}
                      />
                      <span className="font-semibold">
                        {txConnected
                          ? `${isMs ? 'Disambung:' : 'Connected:'} ${txTargetName}`
                          : isMs
                          ? 'Belum bersambung'
                          : 'Disconnected'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1 text-[11px] text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoReconnect}
                          onChange={(e) => {
                            setAutoReconnect(e.target.checked);
                            controllerRef.current?.setAutoReconnect(e.target.checked);
                          }}
                        />
                        <span>{isMs ? 'Auto-Reconnect' : 'Reconnect'}</span>
                      </label>
                      {txConnected ? (
                        <button
                          type="button"
                          onClick={() => void controllerRef.current?.disconnectTx()}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {isMs ? 'Putus' : 'Disconnect'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleScan()}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <BluetoothSearching className="w-3.5 h-3.5" />
                          <span>
                            {scanning
                              ? isMs
                                ? 'Henti Imbas'
                                : 'Stop Scan'
                              : isMs
                              ? 'Imbas / Paired'
                              : 'Scan / Paired'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Paired & Scanned Device List */}
                  <div className="max-h-36 overflow-y-auto space-y-1.5">
                    {platform === 'WEB_LOOPBACK' && !txConnected && (
                      <button
                        type="button"
                        onClick={() => void handleConnectDevice('WINDOWS_EXE_LAB', 'RFCOMM')}
                        className="w-full px-2.5 py-2 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 flex items-center justify-between text-xs cursor-pointer"
                      >
                        <span className="font-semibold">
                          MicroControlSim Windows Host (Tab / BroadcastChannel Lab)
                        </span>
                        <span className="text-[10px] font-mono text-sky-400">CONNECT</span>
                      </button>
                    )}

                    {[...pairedDevices, ...scannedDevices]
                      .filter(
                        (d, idx, arr) =>
                          arr.findIndex(
                            (x) => x.address === d.address && x.transport === d.transport
                          ) === idx
                      )
                      .map((dev) => (
                        <div
                          key={`${dev.transport}_${dev.address}`}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-900/40 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{dev.name}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {dev.address} · {dev.transport} {dev.bonded ? '· Paired' : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleConnectDevice(
                                dev.address,
                                transport === 'BLE' && dev.transport === 'BLE' ? 'BLE' : 'RFCOMM'
                              )
                            }
                            className="px-2.5 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                          >
                            {isMs ? 'Sambung' : 'Pair'}
                          </button>
                        </div>
                      ))}

                    {platform === 'ANDROID_CAPACITOR' &&
                      pairedDevices.length === 0 &&
                      scannedDevices.length === 0 && (
                        <p className="text-[11px] text-slate-400 py-1">
                          {isMs
                            ? 'Tekan "Imbas / Paired" dan pastikan Windows PC anda telah paired & menjalankan Windows EXE Host.'
                            : 'Tap "Scan / Paired" and ensure your Windows PC is paired and hosting.'}
                        </p>
                      )}
                  </div>
                </div>

                {/* Phone Sensors Stream Card */}
                {(mode === 'REMOTE_SENSOR' || mode === 'FULL_LAB') && (
                  <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3 space-y-3 bg-slate-900/25">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Compass className="w-4 h-4 text-amber-400" />
                        <h3 className="text-xs font-bold">
                          {isMs
                            ? 'Sensor Telefon Real-Time (Accel, Gyro, Mic)'
                            : 'Phone Hardware Sensors'}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleSensors()}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                          sensorsStreaming
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-600 hover:bg-amber-500 text-white'
                        }`}
                      >
                        <Activity className="w-3.5 h-3.5" />
                        <span>
                          {sensorsStreaming
                            ? isMs
                              ? 'Sensor AKTIF'
                              : 'Streaming ON'
                            : isMs
                            ? 'Mula Sensor'
                            : 'Start Sensors'}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono">
                      <div className="p-2 rounded-lg bg-slate-900/50 border border-[var(--ide-border-subtle)]">
                        <div className="text-[10px] text-slate-400">ACCEL (m/s²)</div>
                        <div>X: {sensorData.accelX.toFixed(2)}</div>
                        <div>Y: {sensorData.accelY.toFixed(2)}</div>
                        <div>Z: {sensorData.accelZ.toFixed(2)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-900/50 border border-[var(--ide-border-subtle)]">
                        <div className="text-[10px] text-slate-400">GYRO (rad/s)</div>
                        <div>X: {sensorData.gyroX.toFixed(2)}</div>
                        <div>Y: {sensorData.gyroY.toFixed(2)}</div>
                        <div>Z: {sensorData.gyroZ.toFixed(2)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-900/50 border border-[var(--ide-border-subtle)] flex flex-col justify-between">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>MIC RMS</span>
                          <Mic className="w-3 h-3 text-rose-400" />
                        </div>
                        <div className="text-base font-bold text-teal-400">
                          {sensorData.micRmsPct}%
                        </div>
                        <label className="flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={enableMic}
                            onChange={(e) => setEnableMic(e.target.checked)}
                          />
                          <span>AudioRecord</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Column 2: Virtual Controls + Host Telemetry Feedback */}
              <div className="space-y-4">
                {(mode === 'REMOTE_CONTROL' || mode === 'FULL_LAB') && (
                  <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3 space-y-3 bg-slate-900/25">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Gamepad2 className="w-4 h-4 text-teal-400" />
                        <h3 className="text-xs font-bold">
                          {isMs
                            ? 'Panel Kawalan Maya (GPIO & PWM)'
                            : 'Virtual Control Surface'}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={handleTestLocalDirect}
                        className="px-2 py-0.5 rounded border border-teal-500/40 bg-teal-500/15 text-teal-300 text-[10px] font-semibold cursor-pointer"
                      >
                        {isMs ? 'Suntik Ke Sim Tempatan' : 'Inject Local Sim'}
                      </button>
                    </div>

                    {/* Switches & Pushbuttons */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                          className={`py-2 px-2 rounded-lg border text-[11px] font-bold flex flex-col items-center gap-0.5 cursor-pointer ${
                            switches[sw]
                              ? 'bg-emerald-600/25 border-emerald-500 text-emerald-300'
                              : 'bg-slate-900/40 border-[var(--ide-border-subtle)] text-slate-400'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>SW {sw}</span>
                          <span className="text-[9px]">{switches[sw] ? 'HIGH' : 'LOW'}</span>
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
                          onPointerLeave={() => {
                            if (buttons[btn]) {
                              const next = { ...buttons, [btn]: false };
                              setButtons(next);
                              latestStateRef.current.buttons = next;
                              transmitInputNow();
                            }
                          }}
                          className={`py-2 px-2 rounded-lg border text-[11px] font-bold flex flex-col items-center gap-0.5 cursor-pointer select-none ${
                            buttons[btn]
                              ? 'bg-sky-600 border-sky-400 text-white'
                              : 'bg-slate-900/40 border-[var(--ide-border-subtle)] text-slate-300'
                          }`}
                        >
                          <PlugZap className="w-3.5 h-3.5" />
                          <span>BTN {btn}</span>
                          <span className="text-[9px]">{buttons[btn] ? 'PRESSED' : 'HOLD'}</span>
                        </button>
                      ))}
                    </div>

                    {/* PWM Sliders + Potentiometer + 2D Joystick */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                      <div className="space-y-2 text-[11px]">
                        {(['D9', 'D10'] as const).map((pin) => (
                          <div key={pin} className="space-y-0.5">
                            <div className="flex justify-between font-mono">
                              <span>PWM {pin} (Motor/LED)</span>
                              <span className="text-sky-400 font-bold">{sliders[pin]} / 255</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={255}
                              value={sliders[pin]}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                const next = { ...sliders, [pin]: val };
                                setSliders(next);
                                latestStateRef.current.sliders = next;
                                transmitInputNow();
                              }}
                              className="w-full accent-sky-500 cursor-pointer"
                            />
                          </div>
                        ))}
                        <div className="space-y-0.5">
                          <div className="flex justify-between font-mono">
                            <span className="flex items-center gap-1">
                              <Sliders className="w-3 h-3" /> POT A0
                            </span>
                            <span className="text-teal-400 font-bold">{potPct}%</span>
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
                            className="w-full accent-teal-500 cursor-pointer"
                          />
                        </div>
                      </div>

                      {/* 2D Touch Joystick */}
                      <div className="flex flex-col items-center gap-1.5">
                        <div
                          onPointerMove={(e) => {
                            if (e.buttons !== 1) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            const x = Math.round(
                              Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
                            );
                            const y = Math.round(
                              Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100))
                            );
                            const next = { ...joystick, x, y };
                            setJoystick(next);
                            latestStateRef.current.joystick = next;
                            transmitInputNow();
                          }}
                          onPointerDown={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const x = Math.round(
                              Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
                            );
                            const y = Math.round(
                              Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100))
                            );
                            const next = { x, y, pressed: true };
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
                          className="relative w-28 h-28 rounded-full border-2 border-slate-600 bg-slate-900/70 touch-none cursor-crosshair select-none"
                        >
                          <div className="absolute inset-x-0 top-1/2 h-px bg-slate-700/60" />
                          <div className="absolute inset-y-0 left-1/2 w-px bg-slate-700/60" />
                          <div
                            className="absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full bg-teal-500 border-2 border-white shadow-md pointer-events-none"
                            style={{ left: `${joystick.x}%`, top: `${joystick.y}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          JOY X:{joystick.x} Y:{joystick.y}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Live Telemetry Feedback from Laptop Host */}
                <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3 space-y-2 bg-slate-900/25">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <Cpu className="w-4 h-4 text-emerald-400" />
                      {isMs ? 'Maklum Balas Simulasi Laptop' : 'Laptop Host Telemetry'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {displayTelemetry.boardId} · {displayTelemetry.totalCurrentMa}mA ·{' '}
                      {displayTelemetry.maxTempC}°C
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(displayTelemetry.gpio)
                      .slice(0, 12)
                      .map(([pin, info]) => (
                        <span
                          key={pin}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                            info.val > 0 || info.pwm > 0
                              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                              : 'bg-slate-900/50 border-slate-700 text-slate-400'
                          }`}
                        >
                          {pin}:{info.pwm > 0 ? `PWM(${info.pwm})` : info.val ? 'HIGH' : 'LOW'}
                        </span>
                      ))}
                  </div>
                  {displayTelemetry.serialTail.length > 0 && (
                    <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2 font-mono text-[10px] text-slate-300 max-h-24 overflow-y-auto">
                      {displayTelemetry.serialTail.map((ln, idx) => (
                        <div key={idx} className="truncate">
                          {ln}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* HOST / RECEIVER VIEW (Windows EXE Multi-Device Simulation Host) */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3 space-y-3 bg-slate-900/25">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wifi className="w-4 h-4 text-teal-400" />
                      <div>
                        <h3 className="text-xs font-bold">
                          {isMs
                            ? 'Hos Bluetooth Windows (Pelbagai Telefon Serentak)'
                            : 'Windows Multi-Phone Bluetooth Host'}
                        </h3>
                        <p className="text-[10px] text-slate-400">
                          WinRT RFCOMM SPP UUID 00001101 · Auto-route ke Simulation Engine
                        </p>
                      </div>
                    </div>
                    {hostRunning ? (
                      <button
                        type="button"
                        onClick={() => void controllerRef.current?.stopHost()}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                      >
                        {isMs ? 'Henti Hos' : 'Stop Host'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void controllerRef.current?.startHost()}
                        className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Aktifkan Hos RFCOMM' : 'Start RFCOMM Host'}</span>
                      </button>
                    )}
                  </div>

                  {/* COM Port SPP Fallback */}
                  {platform === 'WINDOWS_ELECTRON' && (
                    <div className="pt-2 border-t border-[var(--ide-border-subtle)] space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-300">
                          {isMs ? 'Sandaran Port COM Bluetooth (Paired):' : 'Paired Bluetooth COM Fallback:'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void controllerRef.current?.listBluetoothComPorts().then(setComPorts)
                          }
                          className="flex items-center gap-1 text-sky-400 hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{isMs ? 'Segar' : 'Refresh'}</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {comPorts.length === 0 ? (
                          <span className="text-[10px] text-slate-500">
                            {isMs
                              ? 'Tiada port COM Bluetooth dikesan.'
                              : 'No paired Bluetooth COM ports detected.'}
                          </span>
                        ) : (
                          comPorts.map((cp) => (
                            <button
                              key={cp.portPath}
                              type="button"
                              onClick={() =>
                                void controllerRef.current?.connectBluetoothComPort(cp.portPath)
                              }
                              className="px-2 py-1 rounded border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-[10px] font-mono cursor-pointer"
                            >
                              {cp.portPath} ({cp.label})
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Connected Android Clients Table */}
                <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3 space-y-2 bg-slate-900/25">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold">
                      {isMs
                        ? `Peranti Telefon Bersambung (${hostClients.length})`
                        : `Connected Android Clients (${hostClients.length})`}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        const ctrl = controllerRef.current;
                        if (ctrl) {
                          void ctrl.sendFromHost(
                            undefined,
                            buildTelemetryPacket(
                              'windows_host',
                              ctrl.nextSeq(),
                              getBtRemoteTelemetrySnapshot(),
                              mode
                            )
                          );
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>{isMs ? 'Siar Status Sekarang' : 'Broadcast Now'}</span>
                    </button>
                  </div>

                  {hostClients.length === 0 ? (
                    <div className="text-xs text-slate-400 py-4 text-center">
                      {hostRunning
                        ? isMs
                          ? 'Menunggu sambungan daripada APK Android melalui Bluetooth RFCOMM...'
                          : 'Listening for Android APK RFCOMM connections...'
                        : isMs
                        ? 'Tekan "Aktifkan Hos RFCOMM" untuk menerima sambungan telefon secara serentak.'
                        : 'Click "Start RFCOMM Host" to accept multiple phone connections.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {hostClients.map((cl) => (
                        <div
                          key={cl.clientId}
                          className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-900/50 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{cl.name}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {cl.transport} · {cl.mode} · RX {cl.rxPackets} / TX {cl.txPackets}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void controllerRef.current?.disconnectHostClient(cl.clientId)
                            }
                            className="p-1.5 rounded hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                            title="Disconnect"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Host Telemetry & Live Incoming Feed */}
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--ide-border-subtle)] p-3 space-y-2 bg-slate-900/25">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <Terminal className="w-4 h-4 text-teal-400" />
                      {isMs ? 'Paket Masuk & Status Simulasi' : 'Incoming Stream & Sim State'}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                        localTelemetry.simRunning
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {localTelemetry.simRunning ? 'SIM RUNNING' : 'SIM STOPPED'}
                    </span>
                  </div>

                  <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800 font-mono text-[11px] text-sky-300 min-h-[38px]">
                    {lastHostRxNote ||
                      (isMs
                        ? 'Tiada paket kawalan/sensor diterima lagi.'
                        : 'Waiting for remote control or sensor packets...')}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-900/50 border border-[var(--ide-border-subtle)]">
                      <div className="text-[10px] text-slate-400">ARUS</div>
                      <div className="font-mono font-bold text-amber-300">
                        {localTelemetry.totalCurrentMa} mA
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/50 border border-[var(--ide-border-subtle)]">
                      <div className="text-[10px] text-slate-400">SUHU MAX</div>
                      <div className="font-mono font-bold text-rose-300">
                        {localTelemetry.maxTempC} °C
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/50 border border-[var(--ide-border-subtle)]">
                      <div className="text-[10px] text-slate-400">RALAT LITAR</div>
                      <div className="font-mono font-bold text-teal-300">
                        {localTelemetry.faultCount}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2 font-mono text-[10px] text-slate-300 max-h-36 overflow-y-auto">
                    {localTelemetry.serialTail.length === 0 ? (
                      <span className="text-slate-500">Serial Monitor idle...</span>
                    ) : (
                      localTelemetry.serialTail.map((ln, idx) => (
                        <div key={idx} className="truncate">
                          {ln}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
