import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Eraser,
  EyeOff,
  GripHorizontal,
  Maximize2,
  Minimize2,
  PanelBottomOpen,
  Radio,
  Send,
  Terminal,
  Usb,
  Waves,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  analyzeSymbolAndSyntaxDiagnostics,
  type UnifiedDiagnosticItem,
} from '../compiler/arduinoCompiler';
import { useIde } from '../state/useIdeStore';
import type { WirelessPacket } from '../types/models';
import { SerialPlotterPane } from './SerialPlotterPane';

const BAUD_OPTIONS = [9600, 19200, 38400, 57600, 115200];
const LINE_ENDINGS = [
  { label: 'NL', suffix: '\n' },
  { label: 'CR', suffix: '\r' },
  { label: 'NL+CR', suffix: '\r\n' },
  { label: 'None', suffix: '' },
];
const PLOTTER_COLORS = ['#2dd4bf', '#fbbf24', '#38bdf8', '#fb7185', '#a78bfa', '#34d399'];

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
    setShowHardwareUpload,
    clearSerial,
    sendSerialText,
    selectFileTab,
    jumpToCodeLine,
    installMissingLibByHeader,
    triggerVirtualWirelessRx,
    clearWirelessPackets,
    toggleVirtualBle,
    toggleVirtualWifi,
  } = useIde();

  const [panelHeight, setPanelHeight] = useState(190);
  const [isMaximized, setIsMaximized] = useState(false);
  const [lineEndingIdx, setLineEndingIdx] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showTimestamp, setShowTimestamp] = useState(false);
  const [showMonitorDiagnostics, setShowMonitorDiagnostics] = useState(true);
  const [inputText, setInputText] = useState('');

  // Wireless RX test injector state
  const [rxProtocol, setRxProtocol] = useState<WirelessPacket['protocol']>('MQTT');
  const [rxTopic, setRxTopic] = useState('sensors/cmd');
  const [rxPayload, setRxPayload] = useState('{"led":1}');

  const rootRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const logScrollRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logicCanvasRef = useRef<HTMLCanvasElement | null>(null);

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

  // Active oscilloscope channels derived purely from real VM/netlist samples
  const scopePins = useMemo(() => {
    const set = new Set<string>();
    for (const s of state.oscilloscopeSamples.slice(-40)) {
      for (const k of Object.keys(s.voltages)) {
        set.add(k);
      }
    }
    for (const k of Object.keys(state.pinStates)) {
      set.add(k);
    }
    return Array.from(set).slice(0, 6);
  }, [state.oscilloscopeSamples, state.pinStates]);

  // Draw Simulation-Driven Virtual Oscilloscope & Logic Analyzer
  useEffect(() => {
    if (state.serialHidden || state.serialCollapsed || state.serialTab !== 'OSCILLOSCOPE') return;
    const samples = state.oscilloscopeSamples;
    const maxV = Math.max(3.3, selectedBoard.voltage);

    // 1. Oscilloscope Analog/PWM Waveform Canvas
    const scopeCanvas = scopeCanvasRef.current;
    if (scopeCanvas && samples.length > 0 && scopePins.length > 0) {
      const rect = scopeCanvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const dpr = window.devicePixelRatio || 1;
        scopeCanvas.width = Math.round(rect.width * dpr);
        scopeCanvas.height = Math.round(rect.height * dpr);
        const ctx = scopeCanvas.getContext('2d');
        if (ctx) {
          ctx.scale(dpr, dpr);
          const w = rect.width;
          const h = rect.height;
          ctx.clearRect(0, 0, w, h);

          // Graticule grid
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          for (let g = 1; g <= 3; g++) {
            const gy = (h * g) / 4;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(w, gy);
            ctx.stroke();
          }
          for (let xDiv = 1; xDiv <= 7; xDiv++) {
            const gx = (w * xDiv) / 8;
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
            ctx.stroke();
          }

          ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
          ctx.font = '10px monospace';
          ctx.fillText(`${maxV.toFixed(1)}V`, 4, 11);
          ctx.fillText('0.0V', 4, h - 4);

          const stepX = samples.length > 1 ? w / (samples.length - 1) : w;
          scopePins.forEach((pin, idx) => {
            ctx.strokeStyle = PLOTTER_COLORS[idx % PLOTTER_COLORS.length];
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            samples.forEach((s, si) => {
              const v = s.voltages[pin] ?? 0;
              const clamped = Math.max(0, Math.min(maxV, v));
              const x = si * stepX;
              const y = h - 6 - (clamped / maxV) * (h - 14);
              if (si === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.stroke();
          });
        }
      }
    }

    // 2. Digital Logic Analyzer Lanes
    const logicCanvas = logicCanvasRef.current;
    if (logicCanvas && samples.length > 0 && scopePins.length > 0) {
      const rect = logicCanvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const dpr = window.devicePixelRatio || 1;
        logicCanvas.width = Math.round(rect.width * dpr);
        logicCanvas.height = Math.round(rect.height * dpr);
        const ctx = logicCanvas.getContext('2d');
        if (ctx) {
          ctx.scale(dpr, dpr);
          const w = rect.width;
          const h = rect.height;
          ctx.clearRect(0, 0, w, h);

          const lanes = scopePins.slice(0, 4);
          const laneH = h / Math.max(1, lanes.length);
          const threshold = maxV * 0.45;
          const labelOffset = 40;
          const graphW = Math.max(20, w - labelOffset - 6);
          const stepX = samples.length > 1 ? graphW / (samples.length - 1) : graphW;

          lanes.forEach((pin, li) => {
            const topY = li * laneH;
            const highY = topY + 5;
            const lowY = topY + laneH - 5;

            ctx.fillStyle = PLOTTER_COLORS[li % PLOTTER_COLORS.length];
            ctx.font = 'bold 10px monospace';
            ctx.fillText(`D:${pin}`, 4, topY + laneH * 0.62);

            ctx.strokeStyle = 'rgba(148,163,184,0.12)';
            ctx.beginPath();
            ctx.moveTo(0, topY + laneH);
            ctx.lineTo(w, topY + laneH);
            ctx.stroke();

            ctx.strokeStyle = PLOTTER_COLORS[li % PLOTTER_COLORS.length];
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            let prevHigh = (samples[0].voltages[pin] ?? 0) >= threshold;
            ctx.moveTo(labelOffset, prevHigh ? highY : lowY);
            samples.forEach((s, si) => {
              const isHigh = (s.voltages[pin] ?? 0) >= threshold;
              const x = labelOffset + si * stepX;
              if (isHigh !== prevHigh) {
                ctx.lineTo(x, prevHigh ? highY : lowY);
                ctx.lineTo(x, isHigh ? highY : lowY);
                prevHigh = isHigh;
              } else {
                ctx.lineTo(x, isHigh ? highY : lowY);
              }
            });
            ctx.stroke();
          });
        }
      }
    }
  }, [state.oscilloscopeSamples, state.serialHidden, state.serialCollapsed, state.serialTab, scopePins, selectedBoard.voltage, panelHeight, isMaximized]);

  // Live Pin & Component Multimeter Summary
  const totalCurrentMa = useMemo(
    () => state.components.reduce((acc, c) => acc + (c.runtimeState.currentMa || 0), 0),
    [state.components]
  );

  const deferredFiles = useDeferredValue(state.files);
  const liveDiagnostics = useMemo(
    () =>
      analyzeSymbolAndSyntaxDiagnostics(
        deferredFiles,
        selectedBoard,
        state.libraries,
        state.lang
      ),
    [deferredFiles, selectedBoard, state.libraries, state.lang]
  );

  const unifiedMonitorIssues = useMemo<UnifiedDiagnosticItem[]>(() => {
    const merged: UnifiedDiagnosticItem[] = [...liveDiagnostics.items];
    const seen = new Set(merged.map((m) => `${m.file}:${m.line}:${m.message}`));
    const seenFileMsg = new Set(merged.map((m) => `${m.file}:${m.message}`));

    // Include explicit compile errors if any (e.g. if user ran verify on another state)
    if (state.compileResult) {
      for (const err of state.compileResult.errors) {
        const key = `${err.file}:${err.line}:${err.message}`;
        const fileMsgKey = `${err.file}:${err.message}`;
        if (!seen.has(key) && !seenFileMsg.has(fileMsgKey)) {
          seen.add(key);
          seenFileMsg.add(fileMsgKey);
          merged.push({
            id: `state_err_${key}`,
            category: 'SYNTAX',
            severity: 'error',
            file: err.file,
            line: err.line,
            column: err.column,
            title: isMs ? 'Ralat Kompilasi' : 'Compile Error',
            message: err.message,
          });
        }
      }
    }

    // Include arduino-cli / hardware upload errors in the unified Serial Monitor hub
    if (state.hardware.progress?.phase === 'ERROR' && state.hardware.progress.message) {
      const hwMsg = state.hardware.progress.message;
      const lineMatch = hwMsg.match(/:(\d+):(?:\d+:)?\s*error:/i);
      const parsedLine = lineMatch ? parseInt(lineMatch[1], 10) : 1;
      merged.push({
        id: `hw_cli_err_${parsedLine}`,
        category: 'OTHER',
        severity: 'error',
        file: state.files[0]?.name ?? 'sketch.ino',
        line: parsedLine,
        column: 1,
        title: isMs ? 'Ralat arduino-cli / Muat Naik USB' : 'arduino-cli / USB Upload Error',
        message: hwMsg,
        exampleFix: isMs
          ? 'Semak log teknikal atau cadangan di atas untuk pembetulan ESP32/USB.'
          : 'Check technical details or suggestion above to resolve ESP32/USB error.',
      });
    }

    // Include critical circuit/netlist diagnostics
    for (const d of state.netlist.diagnostics) {
      if (d.severity === 'error') {
        merged.push({
          id: `netlist_${d.code}`,
          category: 'OTHER',
          severity: 'error',
          file: state.files[0]?.name ?? 'sketch.ino',
          line: 1,
          column: 1,
          title: isMs ? `Ralat Litar [${d.code}]` : `Circuit Error [${d.code}]`,
          message: isMs ? d.messageMs : d.messageEn,
          exampleFix: isMs
            ? 'Semak sambungan wayar, pin kuasa/GND, atau konflik pin pada litar.'
            : 'Check wire connections, power/GND rails, or pin conflicts.',
        });
      }
    }

    return merged;
  }, [liveDiagnostics.items, state.compileResult, state.hardware.progress, state.netlist.diagnostics, state.files, isMs]);

  const issueCounts = useMemo(() => {
    let symbol = 0;
    let syntax = 0;
    let other = 0;
    let errorTotal = 0;
    for (const item of unifiedMonitorIssues) {
      if (item.category === 'SYMBOL') symbol += 1;
      else if (item.category === 'SYNTAX') syntax += 1;
      else other += 1;
      if (item.severity === 'error') errorTotal += 1;
    }
    return { symbol, syntax, other, errorTotal, total: unifiedMonitorIssues.length };
  }, [unifiedMonitorIssues]);

  const errCount = Math.max(state.compileResult?.errors.length ?? 0, issueCounts.errorTotal);
  const diagCount = state.netlist.diagnostics.length;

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
        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
          {issueCounts.total > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                issueCounts.errorTotal > 0
                  ? 'bg-rose-500 text-white'
                  : 'bg-amber-500 text-slate-950'
              }`}
            >
              {issueCounts.total}
            </span>
          )}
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

        <select
          value={state.baudRate}
          onChange={(e) => setBaudRate(Number(e.target.value))}
          aria-label={t.baudRate}
          className="h-7 px-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-mono-code text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
        >
          {BAUD_OPTIONS.map((b) => (
            <option key={b} value={b}>
              {b} baud
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => void toggleUsbSerialMonitor()}
          className={`h-7 px-2 rounded-md flex items-center gap-1 text-[11px] font-mono-code shrink-0 cursor-pointer ${
            state.usbMonitorConnected
              ? 'bg-emerald-500/20 text-emerald-500 font-semibold'
              : 'bg-slate-200/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Usb className="w-3.5 h-3.5" />
          <span>{t.usbPort}</span>
        </button>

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
                <div className="h-full flex items-center justify-center text-slate-500">
                  {t.noErrors}
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 font-semibold">
                    {state.compileResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <span className={state.compileResult.success ? 'text-emerald-500' : 'text-rose-500'}>
                      {state.compileResult.success ? t.compileSuccess : t.compileFailed}
                    </span>
                    <span className="ml-auto font-mono-code text-[10.5px] text-slate-400">
                      {state.compileResult.language.toUpperCase()}
                    </span>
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

                  {/* Missing Lib Pills */}
                  {state.compileResult.missingLibraries.length > 0 && (
                    <div className="space-y-1">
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
                      </div>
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
                </>
              )}
            </div>
          )}

          {state.serialTab === 'MONITOR' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center gap-2 px-2.5 py-1 border-b border-[var(--ide-border-subtle)] text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => setShowTimestamp((v) => !v)}
                  className={`px-2 py-0.5 rounded border cursor-pointer ${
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
                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                    autoScroll
                      ? 'bg-teal-500/15 border-teal-500 text-teal-500'
                      : 'border-[var(--ide-border-subtle)] text-slate-500'
                  }`}
                >
                  {t.autoScroll}
                </button>
                <div className="ml-auto flex items-center gap-1">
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

              {/* Compact Build Cache Hit/Miss Ratio Visualization */}
              {state.hardware.buildCacheStats && (() => {
                const cs = state.hardware.buildCacheStats;
                const missPct = Math.max(0, 100 - cs.hitRatePct);
                const durationLabel =
                  cs.durationMs >= 1000
                    ? `${(cs.durationMs / 1000).toFixed(cs.durationMs >= 10000 ? 1 : 2)}s`
                    : `${cs.durationMs}ms`;
                const modeLabel =
                  cs.mode === 'FULL_HIT'
                    ? isMs
                      ? 'Cache Penuh'
                      : 'Full Hit'
                    : cs.mode === 'INCREMENTAL'
                    ? isMs
                      ? 'Inkremental'
                      : 'Incremental'
                    : isMs
                    ? 'Sejuk (Cold)'
                    : 'Cold Build';
                const modeTone =
                  cs.mode === 'FULL_HIT'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : cs.mode === 'INCREMENTAL'
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-amber-600 dark:text-amber-400';

                return (
                  <div
                    title={
                      isMs
                        ? `Status Cache Binaan (${cs.fqbn}): ${cs.cachedFiles} fail dikekalkan, ${cs.changedFiles} fail diubah${cs.coreCached ? ', teras ESP32/board dicache' : ''}. Nisbah sesi: ${cs.sessionHits} hit / ${cs.sessionMisses} miss (${cs.sessionHitRatePct}%).`
                        : `Build Cache (${cs.fqbn}): ${cs.cachedFiles} cached, ${cs.changedFiles} modified${cs.coreCached ? ', core cached' : ''}. Session: ${cs.sessionHits} hit / ${cs.sessionMisses} miss (${cs.sessionHitRatePct}%).`
                    }
                    className="shrink-0 px-2.5 py-1 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/65 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] font-mono-code"
                  >
                    <div className={`flex items-center gap-1 font-semibold shrink-0 ${modeTone}`}>
                      {cs.mode === 'FULL_HIT' ? (
                        <Zap className="w-3 h-3 shrink-0" />
                      ) : (
                        <Database className="w-3 h-3 shrink-0" />
                      )}
                      <span>{isMs ? 'Cache Build:' : 'Build Cache:'}</span>
                      <span>{modeLabel}</span>
                      <span className="px-1 py-0.2 rounded bg-slate-500/15 text-slate-600 dark:text-slate-300 text-[9.5px]">
                        {cs.source}
                      </span>
                    </div>

                    {/* Visual Hit vs Miss Stacked Bar */}
                    <div className="flex items-center gap-1.5 flex-1 min-w-[110px] max-w-[220px]">
                      <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex border border-slate-500/15">
                        {cs.hitRatePct > 0 && (
                          <div
                            className="h-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${cs.hitRatePct}%` }}
                          />
                        )}
                        {missPct > 0 && (
                          <div
                            className="h-full bg-amber-500/80 transition-all duration-300"
                            style={{ width: `${missPct}%` }}
                          />
                        )}
                      </div>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        {cs.hitRatePct}%
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 tabular-nums shrink-0 ml-auto">
                      <span>
                        <strong className="text-emerald-600 dark:text-emerald-400">Hit {cs.hits}</strong>
                        <span className="mx-1 text-slate-400">/</span>
                        <strong className="text-amber-600 dark:text-amber-400">Miss {cs.misses}</strong>
                      </span>
                      <span className="text-slate-400">·</span>
                      <span title={isMs ? 'Nisbah Hit/Miss sepanjang sesi' : 'Cumulative session Hit/Miss ratio'}>
                        {isMs ? 'Sesi' : 'Session'}: <strong>{cs.sessionHitRatePct}%</strong>
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-500/15 text-slate-700 dark:text-slate-200 font-semibold">
                        {durationLabel}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Unified Error & Symbol Diagnostics Hub inside Serial Monitor */}
              {unifiedMonitorIssues.length > 0 && (
                <div className="shrink-0 border-b border-[var(--ide-border-subtle)] bg-rose-500/8 dark:bg-rose-950/25">
                  <div className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowMonitorDiagnostics((v) => !v)}
                      className="flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-300 cursor-pointer"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                      <span>
                        {isMs
                          ? `Pusat Kesalahan Kod (${issueCounts.total}):`
                          : `Code & Error Diagnostics (${issueCounts.total}):`}
                      </span>
                      {issueCounts.symbol > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono-code text-[10px]">
                          {isMs ? 'Simbol' : 'Symbol'}: {issueCounts.symbol}
                        </span>
                      )}
                      {issueCounts.syntax > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-600 dark:text-rose-300 font-mono-code text-[10px]">
                          {isMs ? 'Sintaks' : 'Syntax'}: {issueCounts.syntax}
                        </span>
                      )}
                      {issueCounts.other > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-600 dark:text-sky-300 font-mono-code text-[10px]">
                          {isMs ? 'Lain-lain' : 'Other'}: {issueCounts.other}
                        </span>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5">
                      {liveDiagnostics.compileResult.missingLibraries.map((hdr) => (
                        <button
                          key={hdr}
                          type="button"
                          onClick={() => installMissingLibByHeader(hdr)}
                          className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10px] font-mono-code cursor-pointer"
                        >
                          {t.installSuggested} {hdr}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setShowMonitorDiagnostics((v) => !v)}
                        className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer flex items-center gap-1"
                      >
                        {showMonitorDiagnostics ? (
                          <>
                            <ChevronUp className="w-3 h-3" />
                            <span>{isMs ? 'Kecilkan' : 'Collapse'}</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3 h-3" />
                            <span>{isMs ? 'Lihat Butiran' : 'Show Details'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {showMonitorDiagnostics && (
                    <div className="px-2.5 pb-2 max-h-36 overflow-y-auto space-y-1.5">
                      {unifiedMonitorIssues.map((issue) => {
                        const isErr = issue.severity === 'error';
                        const catLabel =
                          issue.category === 'SYMBOL'
                            ? isMs
                              ? 'Simbol'
                              : 'Symbol'
                            : issue.category === 'SYNTAX'
                            ? isMs
                              ? 'Sintaks'
                              : 'Syntax'
                            : isMs
                            ? 'Lain-lain'
                            : 'Other';
                        return (
                          <button
                            key={issue.id}
                            type="button"
                            onClick={() => {
                              const tabIdx = state.files.findIndex((f) => f.name === issue.file);
                              if (tabIdx >= 0) selectFileTab(tabIdx);
                              jumpToCodeLine(Math.max(1, issue.line));
                            }}
                            className={`w-full text-left p-2 rounded-md border flex flex-col gap-1 transition-colors cursor-pointer ${
                              isErr
                                ? 'bg-rose-500/10 hover:bg-rose-500/15 border-rose-500/30 text-rose-700 dark:text-rose-200'
                                : 'bg-amber-500/10 hover:bg-amber-500/15 border-amber-500/30 text-amber-800 dark:text-amber-200'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span
                                className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase ${
                                  issue.category === 'SYMBOL'
                                    ? 'bg-amber-500/25 text-amber-700 dark:text-amber-300'
                                    : issue.category === 'SYNTAX'
                                    ? 'bg-rose-500/25 text-rose-700 dark:text-rose-300'
                                    : 'bg-sky-500/25 text-sky-700 dark:text-sky-300'
                                }`}
                              >
                                {catLabel}
                              </span>
                              <span className="font-bold">{issue.title}</span>
                              <span className="ml-auto font-mono-code text-[10px] px-1.5 py-0.2 rounded bg-slate-900/15 dark:bg-slate-950/60">
                                {issue.file}:{issue.line}
                              </span>
                            </div>
                            <div className="text-[11px] leading-snug whitespace-pre-wrap">
                              {issue.message}
                            </div>
                            {issue.exampleFix && (
                              <div className="text-[10.5px] font-mono-code px-2 py-1 rounded bg-slate-950/80 text-emerald-300">
                                <span className="text-slate-400 mr-1.5">
                                  {isMs ? 'Contoh:' : 'Example:'}
                                </span>
                                {issue.exampleFix}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div ref={logScrollRef} className="flex-1 overflow-y-auto px-3 py-1.5 font-mono-code text-xs space-y-0.5">
                {state.serialLines.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-slate-500 font-sans">
                    {t.emptyMonitor}
                  </div>
                ) : (
                  state.serialLines.map((line) => {
                    const tsPrefix = showTimestamp
                      ? `[${new Date(line.timestampMs).toISOString().slice(11, 23)}] `
                      : '';
                    const isDiag = line.source === 'diagnostic';
                    const isDiagOk = isDiag && /\[(SEMAK KOD OK|CODE CHECK OK)\]/i.test(line.text);
                    const colorClass = isDiag
                      ? isDiagOk
                        ? 'text-emerald-500 dark:text-emerald-400 font-semibold'
                        : 'text-rose-500 dark:text-rose-400 bg-rose-500/8 px-1.5 py-0.5 rounded'
                      : 'text-emerald-500 dark:text-emerald-400';
                    return (
                      <div key={line.id} className={`${colorClass} break-words`}>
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

          {/* ================= VIRTUAL OSCILLOSCOPE, LOGIC ANALYZER & METER ================= */}
          {state.serialTab === 'OSCILLOSCOPE' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
              {/* Live Voltage & Current Meter Bar */}
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-code">
                <span className="px-2 py-1 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
                  Vbus: <strong className="text-teal-500">{selectedBoard.voltage.toFixed(1)}V</strong>
                </span>
                <span className="px-2 py-1 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
                  Iload: <strong className="text-sky-500">{totalCurrentMa.toFixed(1)}mA</strong>
                </span>
                <span className="px-2 py-1 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
                  P: <strong className="text-amber-500">{(selectedBoard.voltage * totalCurrentMa).toFixed(1)}mW</strong>
                </span>
                {scopePins.map((pin, idx) => {
                  const st = state.pinStates[pin];
                  const latestV =
                    state.oscilloscopeSamples[state.oscilloscopeSamples.length - 1]?.voltages[pin];
                  return (
                    <span
                      key={pin}
                      className="px-2 py-1 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] flex items-center gap-1.5"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: PLOTTER_COLORS[idx % PLOTTER_COLORS.length] }}
                      />
                      <span>Pin {pin}:</span>
                      <strong>
                        {latestV !== undefined ? `${latestV.toFixed(2)}V` : st?.digitalOut ? `${selectedBoard.voltage}V` : '0.00V'}
                      </strong>
                      {st && st.pwmDuty > 0 && st.pwmDuty < 1 && (
                        <span className="text-amber-500">({Math.round(st.pwmDuty * 100)}% PWM)</span>
                      )}
                    </span>
                  );
                })}
              </div>

              {/* Circuit Diagnostics */}
              {state.netlist.diagnostics.length > 0 ? (
                <div className="space-y-1">
                  {state.netlist.diagnostics.map((d, idx) => (
                    <div
                      key={`${d.code}_${idx}`}
                      className={`px-2.5 py-1.5 rounded-md flex items-center gap-2 font-mono-code text-[11px] ${
                        d.severity === 'error'
                          ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                          : 'bg-amber-500/12 text-amber-500 border border-amber-500/30'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        [{d.code}] {isMs ? d.messageMs : d.messageEn}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-500 text-[11px] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {isMs
                      ? 'Diagnostik litar sihat — tiada litar pintas atau konflik pin.'
                      : 'Circuit diagnostics healthy — zero short circuits or pin conflicts.'}
                  </span>
                </div>
              )}

              {/* Oscilloscope + Logic Analyzer Canvases */}
              {state.oscilloscopeSamples.length === 0 || scopePins.length === 0 ? (
                <div className="py-6 text-center text-slate-500">
                  {isMs
                    ? 'Jalankan simulasi untuk merakam gelombang Osiloskop & Penganalisis Logik daripada pin aktif.'
                    : 'Run the simulation to capture real-time Oscilloscope & Logic Analyzer waveforms from active pins.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-mono-code text-slate-400">
                      {isMs ? 'Osiloskop Voltan / PWM Sebenar' : 'Voltage / PWM Oscilloscope'}
                    </div>
                    <canvas
                      ref={scopeCanvasRef}
                      className="w-full h-28 rounded-md bg-[var(--ide-canvas-bench)] border border-[var(--ide-border-subtle)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-mono-code text-slate-400">
                      {isMs ? 'Penganalisis Logik Digital (HIGH/LOW)' : 'Digital Logic Analyzer (HIGH/LOW)'}
                    </div>
                    <canvas
                      ref={logicCanvasRef}
                      className="w-full h-28 rounded-md bg-[var(--ide-canvas-bench)] border border-[var(--ide-border-subtle)]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= VIRTUAL WI-FI, MQTT & BLUETOOTH SIMULATOR ================= */}
          {state.serialTab === 'WIRELESS' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
              <div className="px-2.5 py-1.5 rounded-md bg-sky-500/12 border border-sky-500/30 text-sky-600 dark:text-sky-300 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isMs
                    ? 'SIMULASI PROTOKOL MAYA SAHAJA (Bukan pemancar radio RF fizikal): Wi-Fi STA/AP, HTTP, MQTT, Bluetooth Classic & BLE.'
                    : 'VIRTUAL PROTOCOL SIMULATION ONLY (Not physical RF radio hardware): Wi-Fi STA/AP, HTTP, MQTT, Bluetooth Classic & BLE.'}
                </span>
                <div className="flex items-center gap-1.5">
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
                  <option value="HTTP">HTTP</option>
                  <option value="WS">WS</option>
                  <option value="BLE">BLE</option>
                  <option value="BT_CLASSIC">BT Classic</option>
                </select>
                <input
                  type="text"
                  value={rxTopic}
                  onChange={(e) => setRxTopic(e.target.value)}
                  placeholder="Topic / Peer"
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
                  className="h-7 px-2.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Hantar RX Maya' : 'Inject Virtual RX'}
                </button>
                <button
                  type="button"
                  onClick={clearWirelessPackets}
                  className="h-7 px-2 rounded bg-slate-200/70 dark:bg-slate-800/70 text-[11px] cursor-pointer"
                >
                  {t.clear}
                </button>
              </form>

              {/* Packet Log */}
              <div className="rounded-md border border-[var(--ide-border-subtle)] bg-slate-950 text-slate-200 font-mono-code text-[11px] max-h-28 overflow-y-auto p-2 space-y-1">
                {state.wireless.packets.length === 0 ? (
                  <div className="text-slate-500 text-center py-2">
                    {isMs
                      ? 'Belum ada paket Wi-Fi / MQTT / BLE. Gunakan WiFi.begin(), PubSubClient, atau BluetoothSerial dalam kod.'
                      : 'No virtual Wi-Fi / MQTT / BLE packets yet. Call WiFi.begin(), PubSubClient, or BluetoothSerial in sketch.'}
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
        </div>
      )}
    </div>
  );
};
