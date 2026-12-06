import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eraser,
  GripHorizontal,
  Send,
  Terminal,
  Usb,
  Wrench,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';

const BAUD_OPTIONS = [9600, 19200, 38400, 57600, 115200];
const LINE_ENDINGS = [
  { label: 'NL', suffix: '\n' },
  { label: 'CR', suffix: '\r' },
  { label: 'NL+CR', suffix: '\r\n' },
  { label: 'None', suffix: '' },
];
const PLOTTER_COLORS = ['#2dd4bf', '#fbbf24', '#38bdf8', '#fb7185'];

export const SerialConsolePane: React.FC = () => {
  const {
    state,
    t,
    setSerialTab,
    toggleSerialCollapsed,
    setBaudRate,
    toggleUsbSerialMonitor,
    setShowHardwareUpload,
    clearSerial,
    sendSerialText,
    jumpToCodeLine,
    installMissingLibByHeader,
  } = useIde();

  const [panelHeight, setPanelHeight] = useState(210);
  const [lineEndingIdx, setLineEndingIdx] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showTimestamp, setShowTimestamp] = useState(false);
  const [inputText, setInputText] = useState('');

  const logScrollRef = useRef<HTMLDivElement | null>(null);
  const plotterCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (autoScroll && logScrollRef.current && !state.serialCollapsed && state.serialTab === 'MONITOR') {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [state.serialLines, autoScroll, state.serialCollapsed, state.serialTab]);

  // Drag resize handle
  const startResizeDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = panelHeight;
    const onMove = (mv: PointerEvent) => {
      const next = Math.min(440, Math.max(120, startH - (mv.clientY - startY)));
      setPanelHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Parsed samples for Serial Plotter
  const parsedSamples = useMemo(() => {
    const out: number[][] = [];
    for (const line of state.serialLines.slice(-80)) {
      const matches = line.text.match(/-?\d+(?:\.\d+)?/g);
      if (!matches) continue;
      const nums = matches.slice(0, 4).map(Number).filter((n) => !Number.isNaN(n));
      if (nums.length > 0) out.push(nums);
    }
    return out;
  }, [state.serialLines]);

  // Draw Plotter canvas
  useEffect(() => {
    const canvas = plotterCanvasRef.current;
    if (!canvas || state.serialCollapsed || state.serialTab !== 'PLOTTER' || parsedSamples.length === 0) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const w = rect.width;
    const h = rect.height;

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = (h * g) / 4;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const flat = parsedSamples.flat();
    const minVal = Math.min(...flat);
    const maxVal = Math.max(...flat) <= minVal ? minVal + 1 : Math.max(...flat);
    const span = Math.max(0.001, maxVal - minVal);
    const channels = Math.min(4, Math.max(1, ...parsedSamples.map((r) => r.length)));
    const stepX = parsedSamples.length > 1 ? w / (parsedSamples.length - 1) : w;

    for (let ch = 0; ch < channels; ch++) {
      ctx.strokeStyle = PLOTTER_COLORS[ch % PLOTTER_COLORS.length];
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let started = false;
      parsedSamples.forEach((row, idx) => {
        const v = row[ch];
        if (v === undefined) return;
        const x = idx * stepX;
        const y = h - 8 - ((v - minVal) / span) * (h - 16);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      if (started) ctx.stroke();
    }
  }, [parsedSamples, state.serialCollapsed, state.serialTab, panelHeight]);

  const errCount = state.compileResult?.errors.length ?? 0;

  return (
    <div className="w-full shrink-0 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-col">
      {/* Resize handle */}
      {!state.serialCollapsed && (
        <div
          onPointerDown={startResizeDrag}
          title="Drag to resize console"
          className="h-2 w-full flex items-center justify-center bg-[var(--ide-header-surface)] hover:bg-teal-500/20 cursor-ns-resize transition-colors"
        >
          <GripHorizontal className="w-4 h-3 text-slate-400" />
        </div>
      )}

      {/* Header Tabs & Controls */}
      <div className="flex items-center gap-1.5 px-2 py-1 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] overflow-x-auto no-scrollbar">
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

        <div className="ml-auto flex items-center gap-0.5 shrink-0">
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
            onClick={toggleSerialCollapsed}
            title={state.serialCollapsed ? 'Expand' : 'Collapse'}
            className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            {state.serialCollapsed ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {state.usbMonitorStatus && (
        <div
          className={`px-3 py-0.5 text-[11px] font-mono-code border-b border-[var(--ide-border-subtle)] ${
            state.usbMonitorConnected ? 'text-emerald-500' : 'text-amber-500'
          }`}
        >
          {state.usbMonitorStatus}
        </div>
      )}

      {/* Body */}
      {!state.serialCollapsed && (
        <div style={{ height: `${panelHeight}px` }} className="w-full bg-[var(--ide-editor-bg)] overflow-hidden flex flex-col">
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
                    return (
                      <div key={line.id} className="text-emerald-500 dark:text-emerald-400 break-words">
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

          {state.serialTab === 'PLOTTER' && (
            <div className="flex-1 flex flex-col p-2 gap-1.5 min-h-0">
              {parsedSamples.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  {t.emptyPlotter}
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3 overflow-x-auto no-scrollbar text-[11px] font-mono-code shrink-0">
                    {Array.from({
                      length: Math.min(4, Math.max(1, ...parsedSamples.map((r) => r.length))),
                    }).map((_, ch) => {
                      const latest = parsedSamples[parsedSamples.length - 1]?.[ch];
                      return (
                        <span key={ch} className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: PLOTTER_COLORS[ch % PLOTTER_COLORS.length] }}
                          />
                          <span>
                            CH{ch + 1}: {latest !== undefined ? latest.toFixed(2) : '—'}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                  <canvas
                    ref={plotterCanvasRef}
                    className="flex-1 w-full rounded-md bg-[var(--ide-canvas-bench)] border border-[var(--ide-border-subtle)]"
                  />
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
