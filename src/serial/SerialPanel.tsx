import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Send,
  Trash2,
  Upload,
  Usb,
} from 'lucide-react';
import type { CompileResult } from '../build/compiler';
import type { TranslationDictionary } from '../i18n';
import type { SerialOutputLine } from '../sim/engine';
import { requestUsbSerialPort, type SerialPortLike } from '../hardware/usbUploader';

interface SerialPanelProps {
  serialLines: SerialOutputLine[];
  compileResult: CompileResult | null;
  baudRate: number;
  onChangeBaudRate: (baud: number) => void;
  onSendSerial: (text: string) => void;
  onHardwareSerialLine?: (line: string) => void;
  onClearSerial: () => void;
  onJumpToLine: (line: number) => void;
  onInstallMissingLib: (header: string) => void;
  onOpenHardwareUpload?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  activeTab: 'monitor' | 'plotter' | 'compile';
  onChangeTab: (tab: 'monitor' | 'plotter' | 'compile') => void;
  t: TranslationDictionary;
}

export const SerialPanel: React.FC<SerialPanelProps> = ({
  serialLines,
  compileResult,
  baudRate,
  onChangeBaudRate,
  onSendSerial,
  onHardwareSerialLine,
  onClearSerial,
  onJumpToLine,
  onInstallMissingLib,
  onOpenHardwareUpload,
  collapsed = false,
  onToggleCollapse,
  activeTab,
  onChangeTab,
  t,
}) => {
  const [inputText, setInputText] = useState('');
  const [lineEnding, setLineEnding] = useState<'nl' | 'cr' | 'both' | 'none'>('nl');
  const [autoScroll, setAutoScroll] = useState(true);
  const [showTimestamp, setShowTimestamp] = useState(false);
  const [usbStatus, setUsbStatus] = useState<string | null>(null);
  const [usbConnected, setUsbConnected] = useState(false);

  const monitorRef = useRef<HTMLDivElement>(null);
  const hwPortRef = useRef<SerialPortLike | null>(null);
  const hwReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const hwWriterRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);

  useEffect(() => {
    if (autoScroll && monitorRef.current) {
      monitorRef.current.scrollTop = monitorRef.current.scrollHeight;
    }
  }, [serialLines, autoScroll]);

  useEffect(() => {
    return () => {
      try {
        hwReaderRef.current?.cancel();
        hwReaderRef.current?.releaseLock();
        hwWriterRef.current?.releaseLock();
        hwPortRef.current?.close();
      } catch {
        // ignore cleanup
      }
    };
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText) return;
    const suffix =
      lineEnding === 'nl' ? '\n' : lineEnding === 'cr' ? '\r' : lineEnding === 'both' ? '\r\n' : '';
    const payload = inputText + suffix;
    if (usbConnected && hwWriterRef.current) {
      try {
        await hwWriterRef.current.write(new TextEncoder().encode(payload));
      } catch {
        setUsbStatus('Ralat menghantar ke port USB OTG');
      }
    } else {
      onSendSerial(payload);
    }
    setInputText('');
  };

  const handleToggleUsbSerial = async () => {
    if (usbConnected) {
      try {
        await hwReaderRef.current?.cancel();
        hwReaderRef.current?.releaseLock();
        hwWriterRef.current?.releaseLock();
        await hwPortRef.current?.close();
      } catch {
        // ignore
      }
      hwPortRef.current = null;
      hwReaderRef.current = null;
      hwWriterRef.current = null;
      setUsbConnected(false);
      setUsbStatus(null);
      return;
    }

    try {
      const port = await requestUsbSerialPort();
      await port.open({ baudRate });
      hwPortRef.current = port;
      if (port.writable) {
        hwWriterRef.current = port.writable.getWriter();
      }
      setUsbConnected(true);
      setUsbStatus(`${t.build.usbConnected} (${baudRate} baud)`);
      onChangeTab('monitor');

      if (port.readable) {
        const reader = port.readable.getReader();
        hwReaderRef.current = reader;
        const decoder = new TextDecoder();
        let buffer = '';
        void (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                buffer += decoder.decode(value, { stream: true });
                const parts = buffer.split(/\r?\n/);
                buffer = parts.pop() || '';
                for (const line of parts) {
                  onHardwareSerialLine?.(line);
                }
              }
            }
          } catch {
            // port closed
          } finally {
            setUsbConnected(false);
          }
        })();
      }
    } catch {
      setUsbStatus(t.build.usbNotSupported);
    }
  };

  // Parse numeric values from serial lines for Serial Plotter
  const plotSeries = useMemo(() => {
    const pts: number[][] = [];
    for (const ln of serialLines.slice(-80)) {
      const nums = ln.text
        .trim()
        .split(/[\s,;\t]+/)
        .map((tok) => Number(tok))
        .filter((n) => !Number.isNaN(n) && Number.isFinite(n));
      if (nums.length > 0) pts.push(nums);
    }
    return pts;
  }, [serialLines]);

  const plotSvgPaths = useMemo(() => {
    if (plotSeries.length < 2) return [];
    const maxCols = Math.min(4, Math.max(...plotSeries.map((r) => r.length)));
    const allVals = plotSeries.flat();
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = Math.max(1, maxV - minV);
    const colors = ['#0d9488', '#3b82f6', '#f59e0b', '#ef4444'];

    const paths: { d: string; color: string; last: number }[] = [];
    for (let ch = 0; ch < maxCols; ch++) {
      let d = '';
      let lastVal = 0;
      plotSeries.forEach((row, idx) => {
        const val = row[ch] ?? row[0];
        lastVal = val;
        const x = (idx / Math.max(1, plotSeries.length - 1)) * 560;
        const y = 110 - ((val - minV) / span) * 96;
        d += `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
      });
      paths.push({ d, color: colors[ch % colors.length], last: lastVal });
    }
    return paths;
  }, [plotSeries]);

  const flashPct = compileResult
    ? Math.min(100, Math.round((compileResult.flashBytes / compileResult.flashMaxBytes) * 100))
    : 0;
  const sramPct = compileResult
    ? Math.min(100, Math.round((compileResult.sramBytes / compileResult.sramMaxBytes) * 100))
    : 0;

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      {/* Compact Segmented Header */}
      <div className="flex items-center justify-between gap-1.5 px-2 py-1 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar shrink-0">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onChangeTab('compile');
              if (collapsed && onToggleCollapse) onToggleCollapse();
            }}
            className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
              activeTab === 'compile'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Compiler {compileResult && compileResult.errors.length > 0 ? `(${compileResult.errors.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeTab('monitor');
              if (collapsed && onToggleCollapse) onToggleCollapse();
            }}
            className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
              activeTab === 'monitor'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Serial
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeTab('plotter');
              if (collapsed && onToggleCollapse) onToggleCollapse();
            }}
            className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
              activeTab === 'plotter'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Plotter
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <select
            value={baudRate}
            onChange={(e) => onChangeBaudRate(Number(e.target.value))}
            className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono"
            title={t.serial.baudRate}
          >
            {[9600, 19200, 38400, 57600, 115200].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleToggleUsbSerial}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${
              usbConnected
                ? 'bg-teal-600 border-teal-500 text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-teal-500'
            }`}
            title="Sambung Serial Monitor USB OTG sebenar"
          >
            <Usb className="w-3 h-3" />
            <span className="hidden xl:inline">{usbConnected ? 'Live USB' : 'USB Serial'}</span>
          </button>

          {onOpenHardwareUpload && (
            <button
              type="button"
              onClick={onOpenHardwareUpload}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-500 text-[11px] font-medium whitespace-nowrap"
              title={t.actions.uploadBoard}
            >
              <Upload className="w-3 h-3 text-teal-600 dark:text-teal-400" />
            </button>
          )}

          {activeTab !== 'compile' && !collapsed && (
            <button
              type="button"
              onClick={onClearSerial}
              className="p-1 rounded text-slate-500 hover:text-rose-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              title={t.actions.clear}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              title={collapsed ? 'Buka panel' : 'Kecilkan panel'}
            >
              {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {!collapsed && usbStatus && (
        <div className="px-2.5 py-1 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300 shrink-0">
          {usbStatus}
        </div>
      )}

      {/* Compile Console View */}
      {!collapsed && activeTab === 'compile' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
          {!compileResult ? (
            <div className="text-slate-500 dark:text-slate-400">{t.build.noErrors}</div>
          ) : (
            <>
              <div
                className={`flex items-center gap-2 font-medium ${
                  compileResult.success
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {compileResult.success ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {compileResult.success ? t.build.compileSuccess : t.build.compileFailed}
                </span>
              </div>

              {/* Flash & SRAM Usage */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <div className="flex justify-between font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                    <span>{t.build.flashUsage}</span>
                    <span>
                      {compileResult.flashBytes.toLocaleString()} / {compileResult.flashMaxBytes.toLocaleString()} B ({flashPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full ${flashPct > 90 ? 'bg-rose-500' : 'bg-teal-600'}`}
                      style={{ width: `${flashPct}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                    <span>{t.build.sramUsage}</span>
                    <span>
                      {compileResult.sramBytes.toLocaleString()} / {compileResult.sramMaxBytes.toLocaleString()} B ({sramPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full ${sramPct > 85 ? 'bg-amber-500' : 'bg-sky-600'}`}
                      style={{ width: `${sramPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Missing Libraries Suggestion */}
              {compileResult.missingLibraries.length > 0 && (
                <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-amber-800 dark:text-amber-300">
                    {t.build.missingLibraryHint} {compileResult.missingLibraries.join(', ')}
                  </span>
                  <div className="flex gap-1.5">
                    {compileResult.missingLibraries.map((hdr) => (
                      <button
                        key={hdr}
                        type="button"
                        onClick={() => onInstallMissingLib(hdr)}
                        className="px-2 py-1 rounded bg-amber-600 text-white text-[11px] font-medium hover:bg-amber-500"
                      >
                        {t.build.installSuggested}: {hdr}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Clickable Errors & Warnings */}
              {compileResult.errors.map((err, idx) => (
                <button
                  key={`${err.line}_${idx}`}
                  type="button"
                  onClick={() => onJumpToLine(err.line)}
                  className="w-full text-left p-2 rounded bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 font-mono text-rose-700 dark:text-rose-300 transition-colors"
                >
                  <span className="font-semibold underline">
                    {err.file}:{err.line}:{err.column}
                  </span>{' '}
                  — {err.message}
                </button>
              ))}

              {compileResult.warnings.map((w, idx) => (
                <button
                  key={`warn_${w.line}_${idx}`}
                  type="button"
                  onClick={() => onJumpToLine(w.line)}
                  className="w-full text-left p-2 rounded bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 font-mono text-amber-700 dark:text-amber-300 transition-colors"
                >
                  <span className="font-semibold">
                    {w.file}:{w.line}
                  </span>{' '}
                  — {w.message}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Serial Monitor View */}
      {!collapsed && activeTab === 'monitor' && (
        <>
          <div
            ref={monitorRef}
            className="flex-1 overflow-y-auto p-2.5 bg-slate-950 text-slate-100 font-mono text-xs space-y-0.5"
          >
            {serialLines.length === 0 ? (
              <div className="text-slate-500">{t.serial.emptyMonitor}</div>
            ) : (
              serialLines.map((ln) => (
                <div key={ln.id} className="whitespace-pre-wrap break-words leading-relaxed">
                  {showTimestamp && (
                    <span className="text-slate-500 mr-2 tabular-nums">
                      [{(ln.timestampMs / 1000).toFixed(2)}s]
                    </span>
                  )}
                  <span>{ln.text}</span>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={handleSend}
            className="flex items-center gap-1.5 p-2 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 text-xs"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={t.serial.inputPlaceholder}
              className="flex-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono outline-none focus:border-teal-500"
            />
            <select
              value={lineEnding}
              onChange={(e) => setLineEnding(e.target.value as typeof lineEnding)}
              className="px-2 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono"
            >
              <option value="nl">NL</option>
              <option value="cr">CR</option>
              <option value="both">NL+CR</option>
              <option value="none">None</option>
            </select>
            <label className="hidden sm:flex items-center gap-1 text-slate-500 cursor-pointer">
              <input
                type="checkbox"
                checked={showTimestamp}
                onChange={(e) => setShowTimestamp(e.target.checked)}
              />
              <span>ms</span>
            </label>
            <label className="hidden sm:flex items-center gap-1 text-slate-500 cursor-pointer">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
              />
              <span>Auto</span>
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white font-medium whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {t.actions.send}
            </button>
          </form>
        </>
      )}

      {/* Serial Plotter View */}
      {!collapsed && activeTab === 'plotter' && (
        <div className="flex-1 p-3 bg-slate-950 flex flex-col justify-between overflow-hidden">
          {plotSvgPaths.length === 0 ? (
            <div className="m-auto text-xs font-mono text-slate-400 text-center max-w-sm">
              {t.serial.emptyPlotter}
            </div>
          ) : (
            <>
              <svg viewBox="0 0 560 120" className="w-full h-full">
                {[25, 55, 85].map((y) => (
                  <line
                    key={y}
                    x1={0}
                    y1={y}
                    x2={560}
                    y2={y}
                    stroke="#1e293b"
                    strokeDasharray="3 3"
                  />
                ))}
                {plotSvgPaths.map((p, idx) => (
                  <path
                    key={idx}
                    d={p.d}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={2}
                  />
                ))}
              </svg>
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-300 pt-1">
                {plotSvgPaths.map((p, idx) => (
                  <span key={idx} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
                    CH{idx + 1}: {p.last}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
