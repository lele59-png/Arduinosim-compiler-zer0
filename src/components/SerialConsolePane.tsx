import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Binary,
  Bluetooth,
  BookOpen,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eraser,
  EyeOff,
  Gauge,
  GripHorizontal,
  Maximize2,
  Minimize2,
  PanelBottomOpen,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  Undo2,
  Upload,
  Usb,
  Waves,
  Wifi,
  Wrench,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import type { MultiEspPeerNode, WirelessPacket } from '../types/models';
import { ProjectStatsTab } from './ProjectStatsTab';
import { SerialPlotterPane } from './SerialPlotterPane';
import { OscilloscopeAnalysisPane } from './OscilloscopeAnalysisPane';
import { BusProtocolSnifferPane } from './BusProtocolSnifferPane';
import { I2cTelemetryChartPane } from './I2cTelemetryChartPane';
import { GpioMonitorPane } from './GpioMonitorPane';
import { DebugCheckerPane } from './DebugCheckerPane';
import { VirtualEsp32Pane } from './VirtualEsp32Pane';

const BAUD_OPTIONS = [
  300,
  1200,
  2400,
  4800,
  9600,
  19200,
  38400,
  57600,
  74880,
  115200,
  230400,
  460800,
  921600,
];
const LINE_ENDINGS = [
  { label: 'NL', suffix: '\n' },
  { label: 'CR', suffix: '\r' },
  { label: 'NL+CR', suffix: '\r\n' },
  { label: 'None', suffix: '' },
];

export const SerialConsolePane: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    setSerialTab,
    toggleSerialCollapsed,
    toggleSerialHidden,
    setSerialHidden,
    setBaudRate,
    toggleUsbSerialMonitor,
    resetUsbSerialBoard,
    selectUsbPort,
    scanUsbPorts,
    setActiveModal,
    setShowHardwareUpload,
    setShowHexInspector,
    clearSerial,
    sendSerialText,
    jumpToCodeLine,
    installMissingLibByHeader,
    dependencyReport,
    registryBusy,
    installAllMissingWithDependencies,
    triggerVirtualWirelessRx,
    clearWirelessPackets,
    toggleVirtualBle,
    toggleVirtualWifi,
    injectGsmSms,
    injectLoraRx,
    injectHttpTestRequest,
    addEspPeer,
    removeEspPeer,
    toggleEspPeerOnline,
    toggleEspPeerAutoReply,
    sendFromEspPeer,
    setShowBluetoothRemote,
    smartAudit,
    validationReport,
    codeBackups,
    lastAutoRepairReport,
    buildRecoveryLogs,
    autoRepairBusy,
    runSmartAuditAndCompile,
    runAutoRepairLoop,
    applySingleSmartFix,
    restoreCodeBackup,
    runBuildRecoveryAndRetry,
    clearBuildCache,
    virtualEsp32Files,
  } = useIde();

  const [panelHeight, setPanelHeight] = useState(190);
  const [isMaximized, setIsMaximized] = useState(false);
  const [lineEndingIdx, setLineEndingIdx] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showTimestamp, setShowTimestamp] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const [inputText, setInputText] = useState('');

  // Wireless RX test injector state
  const [rxProtocol, setRxProtocol] = useState<WirelessPacket['protocol']>('MQTT');
  const [rxTopic, setRxTopic] = useState('sensors/cmd');
  const [rxPayload, setRxPayload] = useState('{"led":1}');
  const [newPeerName, setNewPeerName] = useState('ESP32_Node3');
  const [newPeerProto, setNewPeerProto] = useState<MultiEspPeerNode['protocol']>('ESPNOW');
  const [peerTxMsg, setPeerTxMsg] = useState('PING_NODE');

  const rootRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const logScrollRef = useRef<HTMLDivElement | null>(null);

  const isMs = state.lang === 'ms';

  useEffect(() => {
    if (
      autoScroll &&
      logScrollRef.current &&
      !state.serialHidden &&
      !state.serialCollapsed &&
      state.serialTab === 'MONITOR'
    ) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [state.serialLines, autoScroll, state.serialHidden, state.serialCollapsed, state.serialTab]);

  // Drag resize handle (supports touch + mouse via pointer capture)
  const startResizeDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handleEl = e.currentTarget;
    handleEl.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startH = bodyRef.current ? bodyRef.current.getBoundingClientRect().height : panelHeight;
    const parentH = rootRef.current?.parentElement?.clientHeight ?? 640;
    const maxH = Math.max(200, parentH - 96);
    const minH = 72;
    setIsMaximized(false);

    const onMove = (mv: PointerEvent) => {
      const next = Math.round(Math.min(maxH, Math.max(minH, startH - (mv.clientY - startY))));
      setPanelHeight(next);
    };
    const onUp = () => {
      if (handleEl.hasPointerCapture(e.pointerId)) {
        handleEl.releasePointerCapture(e.pointerId);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const errCount = state.compileResult?.errors.length ?? 0;
  const diagCount = state.netlist.diagnostics.length;
  const faultCount =
    state.netlist.faults.length +
    state.components.filter((c) => c.runtimeState.damaged || c.runtimeState.overheated).length;

  if (state.serialHidden) {
    return (
      <button
        type="button"
        onClick={() => setSerialHidden(false)}
        title={isMs ? 'Tunjuk panel bawah (Serial Monitor & Konsol)' : 'Show bottom console & Serial Monitor'}
        className="absolute bottom-2.5 right-3 z-30 h-8 px-3 rounded-lg bg-[var(--ide-header-surface)]/95 hover:bg-teal-600 hover:text-white border border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 shadow-lg backdrop-blur-sm transition-colors cursor-pointer"
      >
        <PanelBottomOpen className="w-3.5 h-3.5 text-teal-500" />
        <span>{isMs ? 'Konsol / Serial' : 'Show Console'}</span>
        {errCount > 0 && (
          <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white text-[10px] font-bold">
            {errCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      ref={rootRef}
      style={
        !state.serialCollapsed
          ? { height: isMaximized ? '78%' : `min(${panelHeight + 44}px, 84%)` }
          : undefined
      }
      className="w-full shrink-0 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-col min-h-0"
    >
      {/* Resize handle */}
      {!state.serialCollapsed && (
        <div
          onPointerDown={startResizeDrag}
          onDoubleClick={() => setIsMaximized((v) => !v)}
          title={
            isMs
              ? 'Seret untuk besarkan/kecilkan (Klik dua kali untuk besarkan)'
              : 'Drag to resize (Double-click to enlarge)'
          }
          className="h-2.5 w-full flex items-center justify-center bg-[var(--ide-header-surface)] hover:bg-teal-500/20 cursor-ns-resize touch-none select-none transition-colors shrink-0"
        >
          <GripHorizontal className="w-4 h-3 text-slate-400" />
        </div>
      )}

      {/* Header Tabs & Controls */}
      <div className="flex items-center gap-1 px-2 py-1 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] shrink-0">
        <div
          onWheel={(e) => {
            const el = e.currentTarget;
            if (el.scrollWidth <= el.clientWidth + 2) return;
            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (delta !== 0) {
              el.scrollLeft += delta;
            }
          }}
          className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          <button
          type="button"
          onClick={() => setSerialTab('COMPILE')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'COMPILE'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>{errCount > 0 ? `Compiler (${errCount})` : 'Compiler'}</span>
          {errCount > 0 && <span className="w-2 h-2 rounded-full bg-rose-500" />}
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('MONITOR')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'MONITOR'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>{t.serialMonitor}</span>
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('PLOTTER')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'PLOTTER'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>{t.serialPlotter}</span>
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('OSCILLOSCOPE')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'OSCILLOSCOPE'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Waves className="w-3.5 h-3.5" />
          <span>{t.oscilloscopeTitle}</span>
          {diagCount > 0 && (
            <span className="px-1 rounded bg-rose-500/20 text-rose-500 text-[10px] font-bold">
              {diagCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('BUS_SNIFFER')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'BUS_SNIFFER'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>I2C / SPI</span>
          {state.busTraffic.length > 0 && (
            <span className="px-1 rounded bg-teal-500/20 text-teal-500 text-[10px] font-bold">
              {state.busTraffic.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('I2C_TELEMETRY')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'I2C_TELEMETRY'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Gauge className="w-3.5 h-3.5" />
          <span>{isMs ? 'Telemetri I2C' : 'I2C Charts'}</span>
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('GPIO')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'GPIO'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>GPIO</span>
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('DEBUG')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'DEBUG'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Bug className="w-3.5 h-3.5" />
          <span>{isMs ? 'Debug & Litar' : 'Debug & Check'}</span>
          {faultCount > 0 && (
            <span className="px-1 rounded bg-rose-500 text-white text-[10px] font-bold">
              {faultCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('WIRELESS')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'WIRELESS'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>{t.wirelessTitle}</span>
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('VIRTUAL_ESP32')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'VIRTUAL_ESP32'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>Virtual ESP32</span>
          {virtualEsp32Files.length > 0 && (
            <span className="px-1 rounded bg-emerald-500/20 text-emerald-500 text-[10px] font-bold">
              {virtualEsp32Files.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSerialTab('STATS')}
          className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer ${
            state.serialTab === 'STATS'
              ? 'bg-teal-600/20 text-teal-600 dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>{isMs ? 'Statistik' : 'Stats'}</span>
        </button>

        <select
          value={state.baudRate}
          onChange={(e) => setBaudRate(Number(e.target.value))}
          aria-label={t.baudRate}
          className="min-h-7 py-0.5 px-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-mono-code text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
        >
          {BAUD_OPTIONS.map((b) => (
            <option key={b} value={b}>
              {b} baud
            </option>
          ))}
        </select>

        {state.hardware.usbDevices.length > 0 && (
          <select
            value={state.hardware.selectedUsbPortId ?? ''}
            onChange={(e) => {
              if (e.target.value) selectUsbPort(e.target.value);
            }}
            onFocus={() => void scanUsbPorts(true)}
            aria-label="Port USB / COM"
            title={state.hardware.connectedPortLabel || 'Port USB / COM'}
            className="min-h-7 py-0.5 max-w-[175px] min-w-0 px-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] font-mono-code text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
          >
            {state.hardware.usbDevices.map((dev) => (
              <option key={dev.id} value={dev.id}>
                {dev.portPath ? `${dev.portPath} (${dev.label.split('—')[1]?.trim() || 'USB'})` : dev.label}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => void scanUsbPorts(true)}
          title={isMs ? 'Imbas port USB / COM' : 'Scan USB / COM ports'}
          className="h-7 w-7 rounded-md flex items-center justify-center bg-slate-200/60 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:text-teal-500 shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => void toggleUsbSerialMonitor()}
          title={
            state.usbMonitorConnected
              ? isMs
                ? 'Putuskan Serial Monitor papan sebenar'
                : 'Disconnect physical board Serial Monitor'
              : isMs
              ? 'Sambung Serial Monitor ke board sebenar (COM/WebSerial)'
              : 'Connect Serial Monitor to physical board'
          }
          className={`h-7 px-2 rounded-md flex items-center gap-1.5 text-[11px] font-mono-code shrink-0 cursor-pointer ${
            state.usbMonitorConnected
              ? 'bg-emerald-500/20 text-emerald-500 border border-emerald-500/40 font-semibold'
              : 'bg-slate-200/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:text-teal-500'
          }`}
        >
          <Usb className="w-3.5 h-3.5" />
          <span>{state.usbMonitorConnected ? (isMs ? 'Board Aktif' : 'Board Live') : t.usbPort}</span>
        </button>

        {state.usbMonitorConnected && (
          <button
            type="button"
            onClick={() => void resetUsbSerialBoard()}
            title={isMs ? 'Reset papan (DTR/RTS)' : 'Reset physical board (DTR/RTS)'}
            className="h-7 px-2 rounded-md flex items-center gap-1 text-[11px] font-mono-code bg-amber-500/15 text-amber-500 border border-amber-500/30 hover:bg-amber-500/25 shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowHardwareUpload(true)}
          className="h-7 px-2 rounded-md text-[11px] font-mono-code text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 shrink-0 cursor-pointer"
        >
          {t.uploadBoard}
        </button>
        </div>

        <div className="shrink-0 flex items-center gap-0.5 pl-1 border-l border-[var(--ide-border-subtle)]">
          <button
            type="button"
            onClick={clearSerial}
            title={t.clear}
            className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (state.serialCollapsed) {
                toggleSerialCollapsed();
                setIsMaximized(true);
              } else {
                setIsMaximized((v) => !v);
              }
            }}
            title={
              isMaximized && !state.serialCollapsed
                ? isMs
                  ? 'Kecilkan semula'
                  : 'Restore size'
                : isMs
                ? 'Besarkan panel'
                : 'Enlarge panel'
            }
            className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            {isMaximized && !state.serialCollapsed ? (
              <Minimize2 className="w-3.5 h-3.5 text-teal-500" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!state.serialCollapsed && isMaximized) setIsMaximized(false);
              toggleSerialCollapsed();
            }}
            title={
              state.serialCollapsed
                ? isMs
                  ? 'Kembangkan panel'
                  : 'Expand panel'
                : isMs
                ? 'Kecilkan ke bar'
                : 'Minimize to bar'
            }
            className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            {state.serialCollapsed ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsMaximized(false);
              toggleSerialHidden();
            }}
            title={isMs ? 'Sembunyikan konsol bawah' : 'Hide bottom console'}
            className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:text-rose-500 cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {state.usbMonitorStatus && (
        <div
          className={`px-3 py-0.5 text-[11px] font-mono-code border-b border-[var(--ide-border-subtle)] shrink-0 ${
            state.usbMonitorConnected ? 'text-emerald-500' : 'text-amber-500'
          }`}
        >
          {state.usbMonitorStatus}
        </div>
      )}

      {/* Body */}
      {!state.serialCollapsed && (
        <div
          ref={bodyRef}
          className="flex-1 min-h-0 w-full bg-[var(--ide-editor-bg)] overflow-hidden flex flex-col"
        >
          {state.serialTab === 'COMPILE' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
              {!state.compileResult ? (
                <div className="h-full flex flex-col items-center justify-center gap-2.5 text-slate-500">
                  <span>{t.noErrors}</span>
                  <button
                    type="button"
                    onClick={() => setActiveModal('LIBRARIES')}
                    title={
                      isMs
                        ? 'Pintasan ke Import Library (.ZIP / .h / .cpp)'
                        : 'Shortcut to Import Library (.ZIP / .h / .cpp)'
                    }
                    className="px-2.5 py-1 rounded-md border border-teal-500/40 bg-teal-500/12 hover:bg-teal-500/22 text-teal-600 dark:text-teal-300 font-mono-code text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>
                      {isMs
                        ? `Lib: ${state.libraries.filter((l) => l.installed).length} Terpasang · Import Lib`
                        : `Lib: ${state.libraries.filter((l) => l.installed).length} Installed · Import Lib`}
                    </span>
                    <Upload className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    {state.compileResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <span className={state.compileResult.success ? 'text-emerald-500' : 'text-rose-500'}>
                      {state.compileResult.success ? t.compileSuccess : t.compileFailed}
                    </span>
                    <div className="ml-auto flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => runSmartAuditAndCompile()}
                        title={isMs ? 'Jalankan Smart Compile Audit' : 'Run Smart Compile Audit'}
                        className="px-2 py-1 rounded-md border border-indigo-500/40 bg-indigo-500/12 hover:bg-indigo-500/22 text-indigo-600 dark:text-indigo-300 font-semibold text-[10.5px] flex items-center gap-1 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Smart Audit' : 'Smart Audit'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={autoRepairBusy}
                        onClick={() => void runAutoRepairLoop()}
                        title={
                          isMs
                            ? 'Auto Repair kod & dependensi dengan backup kod asal + lindungi logik'
                            : 'Auto Repair code & dependencies with original code backup + logic protection'
                        }
                        className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-semibold text-[10.5px] flex items-center gap-1 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>
                          {autoRepairBusy
                            ? isMs
                              ? 'Membaiki...'
                              : 'Repairing...'
                            : isMs
                            ? 'Auto Repair & Verify'
                            : 'Auto Repair & Verify'}
                        </span>
                      </button>
                      {codeBackups.length > 0 && (
                        <button
                          type="button"
                          onClick={() => restoreCodeBackup()}
                          title={
                            isMs
                              ? 'Pulihkan kod asal daripada snapshot backup automatik'
                              : 'Restore original code from automatic backup snapshot'
                          }
                          className="px-2 py-1 rounded-md border border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/22 text-amber-600 dark:text-amber-300 font-semibold text-[10.5px] flex items-center gap-1 cursor-pointer"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          <span>{isMs ? `Pulih Backup (${codeBackups.length})` : `Restore Backup (${codeBackups.length})`}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void runBuildRecoveryAndRetry('compile')}
                        title={isMs ? 'Bersihkan cache binaan & bina semula' : 'Clear build cache & rebuild'}
                        className="px-2 py-1 rounded-md border border-slate-500/35 bg-slate-500/10 hover:bg-slate-500/20 text-slate-600 dark:text-slate-300 font-semibold text-[10.5px] flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Build Recovery' : 'Build Recovery'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveModal('LIBRARIES')}
                        title={
                          isMs
                            ? 'Pintasan ke Import Library (.ZIP / .h / .cpp)'
                            : 'Shortcut to Import Library (.ZIP / .h / .cpp)'
                        }
                        className="px-2 py-1 rounded-md border border-sky-500/40 bg-sky-500/12 hover:bg-sky-500/22 text-sky-600 dark:text-sky-300 font-mono-code text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>
                          {isMs
                            ? `Lib (${state.libraries.filter((l) => l.installed).length}) · Import`
                            : `Lib (${state.libraries.filter((l) => l.installed).length}) · Import`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHexInspector(true)}
                        title={
                          isMs
                            ? 'Periksa ofset memori & saiz segmen binari HEX'
                            : 'Inspect compiled binary HEX memory offsets and segment sizes'
                        }
                        className="px-2 py-1 rounded-md border border-teal-500/40 bg-teal-500/12 hover:bg-teal-500/22 text-teal-600 dark:text-teal-300 font-mono-code text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Binary className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Periksa HEX' : 'Inspect HEX'}</span>
                      </button>
                    </div>
                    <span className="font-mono-code text-[10.5px] text-slate-400">
                      {state.compileResult.language.toUpperCase()}
                    </span>
                  </div>

                  {/* Validation & Smart Audit Summary Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold border ${
                        validationReport.hardwareReady
                          ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-500'
                          : 'bg-rose-500/12 border-rose-500/35 text-rose-500'
                      }`}
                    >
                      {isMs ? 'Hardware:' : 'Hardware:'}{' '}
                      {validationReport.hardwareReady
                        ? isMs
                          ? `Sedia (${validationReport.hardwarePassCount}✓)`
                          : `Ready (${validationReport.hardwarePassCount}✓)`
                        : `${validationReport.hardwareErrorCount} ${isMs ? 'Ralat' : 'Error'}`}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold border ${
                        validationReport.simulatorReady
                          ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-500'
                          : 'bg-rose-500/12 border-rose-500/35 text-rose-500'
                      }`}
                    >
                      {isMs ? 'Simulator:' : 'Simulator:'}{' '}
                      {validationReport.simulatorReady
                        ? isMs
                          ? `Sah (${validationReport.simPassCount}✓)`
                          : `Valid (${validationReport.simPassCount}✓)`
                        : `${validationReport.simErrorCount} ${isMs ? 'Ralat' : 'Error'}`}
                    </span>
                    {smartAudit.items.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-indigo-500/12 border border-indigo-500/35 text-indigo-400 font-mono-code">
                        Smart Audit: {smartAudit.errorCount} ERR · {smartAudit.warningCount} WARN
                      </span>
                    )}
                    {lastAutoRepairReport && (
                      <span className="px-2 py-0.5 rounded bg-teal-500/12 border border-teal-500/35 text-teal-400 font-mono-code">
                        {isMs
                          ? `Auto Repair: ${lastAutoRepairReport.repairedCount} dibaiki (${lastAutoRepairReport.iterations} pusingan)`
                          : `Auto Repair: ${lastAutoRepairReport.repairedCount} fixed (${lastAutoRepairReport.iterations} pass)`}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void clearBuildCache()}
                      className="ml-auto px-1.5 py-0.5 rounded border border-[var(--ide-border-subtle)] hover:border-teal-500 text-slate-400 hover:text-teal-400 cursor-pointer"
                    >
                      {isMs ? 'Bersih Cache' : 'Clear Cache'}
                    </button>
                  </div>

                  {/* Flash & SRAM Progress */}
                  <div className="space-y-1.5">
                    {(() => {
                      const flashPct = Math.min(
                        100,
                        Math.round(
                          (state.compileResult.flashBytes /
                            Math.max(1, state.compileResult.flashMaxBytes)) *
                            100
                        )
                      );
                      const sramPct = Math.min(
                        100,
                        Math.round(
                          (state.compileResult.sramBytes /
                            Math.max(1, state.compileResult.sramMaxBytes)) *
                            100
                        )
                      );
                      return (
                        <>
                          <div>
                            <div className="flex justify-between text-[11px] text-slate-500 mb-0.5">
                              <span>{t.flashUsage}</span>
                              <span className="font-mono-code">
                                {state.compileResult.flashBytes} / {state.compileResult.flashMaxBytes} B ({flashPct}%)
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div className="h-full bg-teal-500" style={{ width: `${flashPct}%` }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] text-slate-500 mb-0.5">
                              <span>{t.sramUsage}</span>
                              <span className="font-mono-code">
                                {state.compileResult.sramBytes} / {state.compileResult.sramMaxBytes} B ({sramPct}%)
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div className="h-full bg-sky-500" style={{ width: `${sramPct}%` }} />
                            </div>
                          </div>
                        </>
                      );
                    })()}
                  </div>

                  {/* Missing Lib Pills + Recursive Dependency & Conflict Diagnostics */}
                  {(state.compileResult.missingLibraries.length > 0 ||
                    dependencyReport.missingDependencies.length > 0 ||
                    dependencyReport.architectureMismatches.length > 0 ||
                    dependencyReport.conflicts.length > 0) && (
                    <div className="space-y-1.5">
                      {state.compileResult.missingLibraries.length > 0 && (
                        <>
                          <p className="text-[11px] text-amber-500">{t.missingLibraryHint}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {state.compileResult.missingLibraries.map((hdr) => (
                              <button
                                key={hdr}
                                type="button"
                                onClick={() => installMissingLibByHeader(hdr)}
                                className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-mono-code cursor-pointer"
                              >
                                {t.installSuggested} {hdr}
                              </button>
                            ))}
                            <button
                              type="button"
                              disabled={registryBusy}
                              onClick={() => void installAllMissingWithDependencies()}
                              className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {isMs ? 'Pasang Semua + Dependensi' : 'Install All + Deps'}
                            </button>
                          </div>
                        </>
                      )}
                      {dependencyReport.missingDependencies.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 p-2 rounded-md bg-amber-500/12 border border-amber-500/30 text-amber-500 text-[11px]">
                          <span>
                            {isMs ? 'Dependensi hilang:' : 'Missing dependencies:'}{' '}
                            {dependencyReport.missingDependencies
                              .map((d) => `${d.name} (${d.requiredBy})`)
                              .join(', ')}
                          </span>
                          <button
                            type="button"
                            disabled={registryBusy}
                            onClick={() => void installAllMissingWithDependencies()}
                            className="px-2 py-0.5 rounded bg-teal-600 text-white text-[10.5px] font-semibold cursor-pointer"
                          >
                            {isMs ? 'Pasang Dependensi' : 'Install Deps'}
                          </button>
                        </div>
                      )}
                      {dependencyReport.architectureMismatches.map((mm) => (
                        <div
                          key={mm.libraryId}
                          className="p-2 rounded-md bg-rose-500/12 border border-rose-500/30 text-rose-500 text-[11px] font-mono-code"
                        >
                          {isMs
                            ? `Senibina tidak serasi: ${mm.libraryName} [${mm.supportedArchitectures.join(',')}] != ${mm.boardName} (${mm.boardArchitecture})`
                            : `Incompatible architecture: ${mm.libraryName} [${mm.supportedArchitectures.join(',')}] != ${mm.boardName} (${mm.boardArchitecture})`}
                        </div>
                      ))}
                      {dependencyReport.conflicts.map((cf, i) => (
                        <div
                          key={`${cf.kind}_${i}`}
                          className="p-2 rounded-md bg-amber-500/12 border border-amber-500/30 text-amber-500 text-[11px]"
                        >
                          {isMs ? cf.messageMs : cf.messageEn}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Errors */}
                  {state.compileResult.errors.map((err, i) => (
                    <button
                      key={`err_${i}`}
                      type="button"
                      onClick={() => jumpToCodeLine(err.line)}
                      className="w-full text-left flex items-start gap-2 p-2 rounded-md bg-rose-500/12 border border-rose-500/30 text-rose-500 font-mono-code text-[11.5px] cursor-pointer"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {err.file}:{err.line}:{err.column} — {err.message}
                      </span>
                    </button>
                  ))}

                  {/* Warnings */}
                  {state.compileResult.warnings.map((w, i) => (
                    <button
                      key={`warn_${i}`}
                      type="button"
                      onClick={() => jumpToCodeLine(w.line)}
                      className="w-full text-left flex items-start gap-2 p-2 rounded-md bg-amber-500/12 border border-amber-500/25 text-amber-500 font-mono-code text-[11.5px] cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {w.file}:{w.line} — {w.message}
                      </span>
                    </button>
                  ))}
                  {/* Smart Audit Root Causes & Guided Auto-Fix */}
                  {smartAudit.items.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-semibold text-indigo-400">
                        {isMs
                          ? `Pemeriksaan Pintar & Punca Masalah (${smartAudit.items.length})`
                          : `Smart Audit & Root Cause Diagnostics (${smartAudit.items.length})`}
                      </div>
                      {smartAudit.items.map((item) => (
                        <div
                          key={item.id}
                          className={`p-2 rounded-md border text-[11px] flex flex-wrap items-start justify-between gap-2 ${
                            item.severity === 'error'
                              ? 'bg-rose-500/10 border-rose-500/35 text-rose-400'
                              : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-mono-code font-bold flex flex-wrap items-center gap-1.5">
                              <span>[{item.category}]</span>
                              <button
                                type="button"
                                onClick={() => jumpToCodeLine(item.line)}
                                className="underline hover:text-teal-400 cursor-pointer"
                              >
                                {item.file}:{item.line}
                              </button>
                              <span>— {isMs ? item.titleMs : item.titleEn}</span>
                            </div>
                            <div className="opacity-95">{isMs ? item.messageMs : item.messageEn}</div>
                            <div className="text-[10.5px] text-slate-400">
                              {isMs ? 'Punca:' : 'Root cause:'} {isMs ? item.rootCauseMs : item.rootCauseEn}
                            </div>
                          </div>
                          {item.actionType !== 'USER_ACTION' && (
                            <div className="flex items-center gap-1 shrink-0">
                              {item.requiresLogicApproval ? (
                                <button
                                  type="button"
                                  onClick={() => void applySingleSmartFix(item, true)}
                                  className="px-2 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10.5px] font-bold cursor-pointer"
                                >
                                  {isMs ? 'Sahkan Ubah Logik' : 'Confirm Logic Change'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void applySingleSmartFix(item, false)}
                                  className="px-2 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10.5px] font-semibold cursor-pointer"
                                >
                                  {isMs
                                    ? item.actionLabelMs || 'Baiki Automatik'
                                    : item.actionLabelEn || 'Auto Fix'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {buildRecoveryLogs.length > 0 && (
                    <div className="p-2 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] space-y-1">
                      <div className="text-[10.5px] font-semibold text-slate-400">
                        {isMs ? 'Log Pemulihan & Verifikasi Binaan' : 'Build Recovery & Verification Log'}
                      </div>
                      <div className="max-h-24 overflow-y-auto space-y-0.5 font-mono-code text-[10px]">
                        {buildRecoveryLogs.slice(-8).map((entry) => (
                          <div
                            key={entry.id}
                            className={
                              entry.status === 'ERROR'
                                ? 'text-rose-400'
                                : entry.status === 'FIXED'
                                ? 'text-emerald-400'
                                : entry.status === 'WARN'
                                ? 'text-amber-400'
                                : 'text-slate-400'
                            }
                          >
                            [{entry.stage}/{entry.status}] {entry.message}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {state.serialTab === 'MONITOR' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div
                onWheel={(e) => {
                  const el = e.currentTarget;
                  if (el.scrollWidth <= el.clientWidth + 2) return;
                  const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
                  if (delta !== 0) {
                    el.scrollLeft += delta;
                  }
                }}
                className="flex items-center gap-2 px-2.5 py-1 border-b border-[var(--ide-border-subtle)] text-[11px] shrink-0 overflow-x-auto"
              >
                <span
                  className={`px-2 py-0.5 rounded font-mono-code font-semibold shrink-0 flex items-center gap-1 ${
                    state.usbMonitorConnected
                      ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/35'
                      : 'bg-slate-500/10 text-slate-500 border border-[var(--ide-border-subtle)]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      state.usbMonitorConnected ? 'bg-emerald-500' : 'bg-teal-500'
                    }`}
                  />
                  {state.usbMonitorConnected
                    ? isMs
                      ? `Board Sebenar (${state.hardware.connectedPortLabel || 'USB'})`
                      : `Physical Board (${state.hardware.connectedPortLabel || 'USB'})`
                    : isMs
                    ? 'Mod Simulator + USB Sedia'
                    : 'Simulator + USB Ready'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowTimestamp((v) => !v)}
                  className={`px-2 py-0.5 rounded border shrink-0 cursor-pointer ${
                    showTimestamp
                      ? 'bg-teal-500/15 border-teal-500 text-teal-500'
                      : 'border-[var(--ide-border-subtle)] text-slate-500'
                  }`}
                >
                  {t.timestamp}
                </button>
                <button
                  type="button"
                  onClick={() => setAutoScroll((v) => !v)}
                  className={`px-2 py-0.5 rounded border shrink-0 cursor-pointer ${
                    autoScroll
                      ? 'bg-teal-500/15 border-teal-500 text-teal-500'
                      : 'border-[var(--ide-border-subtle)] text-slate-500'
                  }`}
                >
                  {t.autoScroll}
                </button>
                <button
                  type="button"
                  onClick={() => setWrapLines((v) => !v)}
                  className={`px-2 py-0.5 rounded border shrink-0 cursor-pointer ${
                    wrapLines
                      ? 'bg-teal-500/15 border-teal-500 text-teal-500'
                      : 'border-[var(--ide-border-subtle)] text-slate-500'
                  }`}
                >
                  {wrapLines ? (isMs ? 'Balut Teks' : 'Wrap') : isMs ? 'Skrol Mendatar' : 'Scroll-X'}
                </button>
                <div className="ml-auto flex items-center gap-1 shrink-0">
                  <span className="text-slate-500">{t.lineEnding}:</span>
                  <select
                    value={lineEndingIdx}
                    onChange={(e) => setLineEndingIdx(Number(e.target.value))}
                    className="h-6 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] font-mono-code cursor-pointer"
                  >
                    {LINE_ENDINGS.map((le, idx) => (
                      <option key={le.label} value={idx}>
                        {le.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                ref={logScrollRef}
                className="flex-1 overflow-auto px-3 py-1.5 font-mono-code text-xs space-y-0.5 select-text"
              >
                {state.serialLines.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center gap-2 text-center text-slate-500 font-sans py-3">
                    <span>{t.emptyMonitor}</span>
                    {!state.usbMonitorConnected && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void toggleUsbSerialMonitor()}
                          className="px-2.5 py-1 rounded-md bg-teal-600/15 hover:bg-teal-600/25 border border-teal-500/35 text-teal-600 dark:text-teal-300 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Usb className="w-3.5 h-3.5" />
                          <span>
                            {state.hardware.usbDevices.length > 0
                              ? isMs
                                ? `Sambung ke ${state.hardware.usbDevices[0].portPath || state.hardware.usbDevices[0].label}`
                                : `Connect to ${state.hardware.usbDevices[0].portPath || state.hardware.usbDevices[0].label}`
                              : isMs
                              ? 'Sambung Board Sebenar (COM / USB)'
                              : 'Connect Physical Board (COM / USB)'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void scanUsbPorts(true)}
                          className="px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] hover:border-teal-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{isMs ? 'Imbas Port' : 'Scan Ports'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  state.serialLines.map((line) => {
                    const tsPrefix = showTimestamp
                      ? `[${new Date(line.timestampMs).toISOString().slice(11, 23)}] `
                      : '';
                    const colorCls =
                      line.source === 'rx'
                        ? 'text-sky-600 dark:text-sky-400'
                        : line.source === 'usb'
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-teal-600 dark:text-emerald-400';
                    return (
                      <div
                        key={line.id}
                        className={`${colorCls} ${
                          wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre min-w-max'
                        }`}
                      >
                        {tsPrefix}
                        {line.text}
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!inputText) return;
                  sendSerialText(inputText + LINE_ENDINGS[lineEndingIdx].suffix);
                  setInputText('');
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 bg-[var(--ide-panel-surface)] border-t border-[var(--ide-border-subtle)] shrink-0"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={t.inputPlaceholder}
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-mono-code text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                />
                <button
                  type="submit"
                  className="h-8 px-3 rounded-md bg-teal-600 hover:bg-teal-500 text-white flex items-center gap-1 text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.send}</span>
                </button>
              </form>
            </div>
          )}

          {state.serialTab === 'PLOTTER' && <SerialPlotterPane />}

          {/* ================= VIRTUAL OSCILLOSCOPE, LOGIC ANALYZER & WAVEFORM ANALYSIS ================= */}
          {state.serialTab === 'OSCILLOSCOPE' && <OscilloscopeAnalysisPane />}

          {/* ================= I2C / SPI BUS TRAFFIC PROTOCOL SNIFFER ================= */}
          {state.serialTab === 'BUS_SNIFFER' && <BusProtocolSnifferPane />}

          {/* ================= MULTI-SENSOR I2C REAL-TIME TELEMETRY CHARTS ================= */}
          {state.serialTab === 'I2C_TELEMETRY' && <I2cTelemetryChartPane />}

          {/* ================= LIVE GPIO MONITOR ================= */}
          {state.serialTab === 'GPIO' && <GpioMonitorPane />}

          {/* ================= DEBUGGER, BREAKPOINTS & CIRCUIT FAULT CHECKER ================= */}
          {state.serialTab === 'DEBUG' && <DebugCheckerPane />}

          {/* ================= VIRTUAL WI-FI, MQTT, MULTI-ESP32, GSM, LORA & BLUETOOTH ================= */}
          {state.serialTab === 'WIRELESS' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
              <div className="px-2.5 py-1.5 rounded-md bg-sky-500/12 border border-sky-500/30 text-sky-600 dark:text-sky-300 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isMs
                    ? 'SIMULASI RANGKAIAN & IOT MAYA + SISTEM REMOTE BLUETOOTH OFFLINE (Wi-Fi, MQTT, HTTP, ESP-NOW, LoRa, GSM, BT RFCOMM/BLE).'
                    : 'VIRTUAL IOT NETWORKING + OFFLINE BLUETOOTH REMOTE SYSTEM (Wi-Fi, MQTT, HTTP, ESP-NOW, LoRa, GSM, BT RFCOMM/BLE).'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowBluetoothRemote(true)}
                    className="px-2.5 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Smartphone className="w-3 h-3" />
                    <span>{isMs ? 'BT Remote APK ↔ EXE' : 'BT Remote APK ↔ EXE'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleVirtualWifi}
                    className={`px-2 py-0.5 rounded font-semibold flex items-center gap-1 cursor-pointer ${
                      state.wireless.wifiConnected
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    <Wifi className="w-3 h-3" />
                    <span>Wi-Fi: {state.wireless.wifiMode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleVirtualBle}
                    className={`px-2 py-0.5 rounded font-semibold flex items-center gap-1 cursor-pointer ${
                      state.wireless.bleEnabled
                        ? 'bg-sky-600 text-white'
                        : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    <Bluetooth className="w-3 h-3" />
                    <span>BLE: {state.wireless.bleEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-code">
                <div className="p-2 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
                  <div className="text-slate-400">Wi-Fi STA/AP</div>
                  <div className="truncate font-bold">
                    {state.wireless.wifiConnected ? `${state.wireless.wifiSsid} (${state.wireless.wifiIp})` : 'OFFLINE'}
                  </div>
                </div>
                <div className="p-2 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
                  <div className="text-slate-400">MQTT Broker</div>
                  <div className="truncate font-bold">
                    {state.wireless.mqttConnected ? state.wireless.mqttBroker : 'Disconnected'}
                  </div>
                </div>
                <div className="p-2 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
                  <div className="text-slate-400">BLE GATT</div>
                  <div className="truncate font-bold">
                    {state.wireless.bleEnabled ? state.wireless.bleDeviceName : 'Disabled'}
                  </div>
                </div>
                <div className="p-2 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
                  <div className="text-slate-400">BT Classic SPP</div>
                  <div className="truncate font-bold">
                    {state.wireless.btClassicConnected ? state.wireless.btPairedPeer : 'Idle'}
                  </div>
                </div>
              </div>

              {/* Virtual RX Packet Injector */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!rxTopic.trim() && !rxPayload.trim()) return;
                  triggerVirtualWirelessRx(rxProtocol, rxTopic.trim() || 'peer', rxPayload);
                }}
                className="flex flex-wrap items-center gap-1.5"
              >
                <select
                  value={rxProtocol}
                  onChange={(e) => setRxProtocol(e.target.value as WirelessPacket['protocol'])}
                  className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[11px]"
                >
                  <option value="MQTT">MQTT</option>
                  <option value="ESPNOW">ESP-NOW</option>
                  <option value="LORA">LoRa</option>
                  <option value="GSM">GSM SMS</option>
                  <option value="HTTP">HTTP</option>
                  <option value="WS">WS</option>
                  <option value="BLE">BLE</option>
                  <option value="BT_CLASSIC">BT Classic</option>
                </select>
                <input
                  type="text"
                  value={rxTopic}
                  onChange={(e) => setRxTopic(e.target.value)}
                  placeholder="Topic / Peer / Tel"
                  className="w-32 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[11px]"
                />
                <input
                  type="text"
                  value={rxPayload}
                  onChange={(e) => setRxPayload(e.target.value)}
                  placeholder="RX Payload..."
                  className="flex-1 min-w-[120px] h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[11px]"
                />
                <button
                  type="submit"
                  className="min-h-7 py-1 px-2.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  {isMs ? 'Hantar RX Maya' : 'Inject Virtual RX'}
                </button>
                <button
                  type="button"
                  onClick={() => injectGsmSms('+60123456789', 'STATUS')}
                  className="min-h-7 py-1 px-2 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  +SMS
                </button>
                <button
                  type="button"
                  onClick={() => injectLoraRx('NODE2:TEMP=28.4', -61)}
                  className="min-h-7 py-1 px-2 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  +LoRa
                </button>
                <button
                  type="button"
                  onClick={() => injectHttpTestRequest('GET', '/status')}
                  className="min-h-7 py-1 px-2 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  HTTP GET /
                </button>
                <button
                  type="button"
                  onClick={clearWirelessPackets}
                  className="min-h-7 py-1 px-2 rounded bg-slate-200/70 dark:bg-slate-800/70 text-[11px] whitespace-nowrap cursor-pointer"
                >
                  {t.clear}
                </button>
              </form>

              {/* Multi-ESP32 Peer Nodes Panel */}
              <div className="rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/65 p-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[11px] text-teal-500">
                    {isMs
                      ? `Nod Rakan Multi-ESP32 & LoRa (${state.multiEspPeers.filter((p) => p.online).length}/${state.multiEspPeers.length} Aktif)`
                      : `Multi-ESP32 & LoRa Peer Nodes (${state.multiEspPeers.filter((p) => p.online).length}/${state.multiEspPeers.length} Online)`}
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newPeerName}
                      onChange={(e) => setNewPeerName(e.target.value)}
                      className="w-28 h-6 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[10.5px]"
                    />
                    <select
                      value={newPeerProto}
                      onChange={(e) => setNewPeerProto(e.target.value as MultiEspPeerNode['protocol'])}
                      className="min-h-6 py-0.5 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[10.5px]"
                    >
                      <option value="ESPNOW">ESP-NOW</option>
                      <option value="MQTT">MQTT</option>
                      <option value="LORA">LoRa</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => addEspPeer(newPeerName, newPeerProto)}
                      className="min-h-6 py-0.5 px-2 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10.5px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{isMs ? 'Nod' : 'Peer'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {state.multiEspPeers.map((peer) => (
                    <div
                      key={peer.id}
                      className="p-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] flex items-center justify-between gap-1.5 font-mono-code text-[10.5px]"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate flex items-center gap-1">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              peer.online ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                          <span>{peer.name}</span>
                          <span className="text-[9.5px] px-1 rounded bg-sky-500/15 text-sky-400">
                            {peer.protocol}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-slate-400 truncate">{peer.macAddress}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleEspPeerOnline(peer.id)}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                            peer.online ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'
                          }`}
                        >
                          {peer.online ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleEspPeerAutoReply(peer.id)}
                          title={isMs ? 'Balas automatik ACK' : 'Auto-reply ACK'}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                            peer.autoReply ? 'bg-teal-500/20 text-teal-400' : 'bg-slate-700 text-slate-400'
                          }`}
                        >
                          ACK
                        </button>
                        <button
                          type="button"
                          onClick={() => sendFromEspPeer(peer.id, peerTxMsg || 'HELLO')}
                          className="px-1.5 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[9.5px] font-semibold cursor-pointer"
                        >
                          TX→MCU
                        </button>
                        <button
                          type="button"
                          onClick={() => removeEspPeer(peer.id)}
                          className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 text-[10.5px]">
                  <span className="text-slate-400">{isMs ? 'Mesej Nod:' : 'Peer TX Msg:'}</span>
                  <input
                    type="text"
                    value={peerTxMsg}
                    onChange={(e) => setPeerTxMsg(e.target.value)}
                    className="flex-1 h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[10.5px]"
                  />
                </div>
              </div>

              {/* Packet Log */}
              <div className="rounded-md border border-[var(--ide-border-subtle)] bg-slate-950 text-slate-200 font-mono-code text-[11px] max-h-28 overflow-y-auto p-2 space-y-1">
                {state.wireless.packets.length === 0 ? (
                  <div className="text-slate-500 text-center py-2">
                    {isMs
                      ? 'Belum ada paket Wi-Fi / MQTT / ESP-NOW / LoRa / GSM / BLE.'
                      : 'No virtual Wi-Fi / MQTT / ESP-NOW / LoRa / GSM / BLE packets yet.'}
                  </div>
                ) : (
                  state.wireless.packets.map((pkt) => (
                    <div key={pkt.id} className="flex items-start gap-2 break-all">
                      <span
                        className={`px-1 rounded text-[10px] font-bold shrink-0 ${
                          pkt.direction === 'TX'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : pkt.direction === 'RX'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {pkt.protocol}:{pkt.direction}
                      </span>
                      <span className="text-teal-300 shrink-0">[{pkt.topicOrPeer}]</span>
                      <span>{pkt.payload}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {state.serialTab === 'VIRTUAL_ESP32' && <VirtualEsp32Pane />}

          {state.serialTab === 'STATS' && <ProjectStatsTab />}
        </div>
      )}
    </div>
  );
};
