import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Download,
  FileCode2,
  RefreshCw,
  Upload,
  Usb,
  Wrench,
  X,
} from 'lucide-react';
import { TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT } from '../hardware/webSerialAndUploader';
import { useIde } from '../state/useIdeStore';

export const HardwareUploadDialog: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    setShowHardwareUpload,
    selectBoard,
    refreshUsbDevices,
    setBridgeUrl,
    setBridgePort,
    setUploadBaud,
    setEspFlashOffset,
    setFirmwareSource,
    readBoardMemoryOtg,
    runHardwareVerifyOnly,
    loadFirmwareFromFile,
    runHardwareCompileOnly,
    runHardwareUpload,
    exportFirmwareDownload,
  } = useIde();

  const [showBridgeScript, setShowBridgeScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const fwInputRef = useRef<HTMLInputElement | null>(null);

  if (!state.showHardwareUpload) return null;

  const hw = state.hardware;
  const isEsp = selectedBoard.family === 'esp32' || selectedBoard.id === 'esp8266';
  const isMs = state.lang === 'ms';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Usb className="w-5 h-5 text-sky-500" />
            <h2 className="font-bold text-base">
              {isMs ? 'Muat Naik Perkakasan Sebenar (USB / Web Serial)' : 'Real Board Uploader (USB / Web Serial)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowHardwareUpload(false)}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Board Selector Chips */}
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
              {t.boardSelected}: {selectedBoard.name} ({selectedBoard.fqbn})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {state.boards.slice(0, 6).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => selectBoard(b.id)}
                  className={`px-2.5 py-1 rounded-lg font-mono-code cursor-pointer ${
                    b.id === selectedBoard.id
                      ? 'bg-teal-600 text-white font-semibold'
                      : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                  }`}
                >
                  {b.name}
                </button>
              ))}
            </div>
          </div>

          {/* Web Serial Connection & Flash/SRAM Readout */}
          <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-xs">
                  {hw.connectedPortLabel
                    ? `${isMs ? 'Port Aktif' : 'Active Port'}: ${hw.connectedPortLabel}`
                    : hw.usbSupported
                    ? isMs
                      ? 'Tiada port USB dipilih lagi'
                      : 'No USB port selected yet'
                    : t.usbNotSupported}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!hw.usbSupported || hw.isBusy}
                  onClick={() => void refreshUsbDevices()}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Pilih Port USB' : 'Select USB Port'}</span>
                </button>
                <button
                  type="button"
                  disabled={!hw.usbSupported || hw.isBusy}
                  onClick={() => void readBoardMemoryOtg()}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Baca Flash & SRAM' : 'Read Flash & SRAM'}</span>
                </button>
              </div>
            </div>

            {hw.memoryReport && (
              <div className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono-code text-[11px] space-y-1">
                <div>
                  Chip: {hw.memoryReport.chipName} · {hw.memoryReport.signatureHex}
                </div>
                <div>
                  {hw.memoryReport.protocol} · {hw.memoryReport.bootloaderInfo}
                </div>
                <div>
                  Flash: {hw.memoryReport.flashUsedBytes} / {hw.memoryReport.flashTotalBytes} B ·{' '}
                  {hw.memoryReport.sramDetail}
                </div>
                <pre className="text-[10px] text-slate-300 overflow-x-auto pt-1">
                  {hw.memoryReport.flashHexPreview}
                </pre>
              </div>
            )}
          </div>

          {/* Firmware Source & Bridge Configuration */}
          <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-3">
            <div className="font-bold">
              {isMs ? 'Sumber Firmware & Konfigurasi Muat Naik' : 'Firmware Source & Upload Settings'}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['BRIDGE', isMs ? 'Bridge Kompil + Web Serial' : 'Bridge Compile + Web Serial'],
                  ['BRIDGE_DIRECT', isMs ? 'Bridge arduino-cli Terus' : 'Direct arduino-cli Bridge'],
                  ['FILE', isMs ? 'Fail Tempatan (.hex / .bin)' : 'Local File (.hex / .bin)'],
                ] as const
              ).map(([src, lbl]) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setFirmwareSource(src)}
                  className={`px-2.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                    hw.firmwareSource === src
                      ? 'bg-teal-600 text-white font-semibold'
                      : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">Bridge URL</span>
                <input
                  type="text"
                  value={hw.bridgeUrl}
                  onChange={(e) => setBridgeUrl(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">
                  {isMs ? 'Port Pelayan Bridge' : 'Bridge Serial Port'}
                </span>
                <input
                  type="text"
                  value={hw.bridgePort}
                  onChange={(e) => setBridgePort(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1">
                <span className="text-slate-500">Baud:</span>
                {[57600, 115200, 460800].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setUploadBaud(b)}
                    className={`px-2 py-0.5 rounded font-mono-code cursor-pointer ${
                      hw.uploadBaud === b
                        ? 'bg-teal-600 text-white'
                        : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>

              {isEsp && (
                <div className="flex items-center gap-1">
                  <span className="text-slate-500">Offset:</span>
                  {[0x0, 0x1000, 0x10000].map((off) => (
                    <button
                      key={off}
                      type="button"
                      onClick={() => setEspFlashOffset(off)}
                      className={`px-2 py-0.5 rounded font-mono-code cursor-pointer ${
                        hw.espFlashOffset === off
                          ? 'bg-sky-600 text-white'
                          : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      0x{off.toString(16)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fwInputRef}
                type="file"
                accept=".hex,.bin"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadFirmwareFromFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fwInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center gap-1.5 font-semibold cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>{hw.customFileName || (isMs ? 'Muat Fail .HEX / .BIN' : 'Load .HEX / .BIN File')}</span>
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={hw.isBusy}
              onClick={runHardwareVerifyOnly}
              className="px-3 py-2 rounded-lg bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <span>Verify Kod</span>
            </button>

            <button
              type="button"
              disabled={hw.isBusy}
              onClick={() => void runHardwareCompileOnly()}
              className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Wrench className="w-4 h-4" />
              <span>{isMs ? 'Kompil Penuh (Bridge)' : 'Compile Full (Bridge)'}</span>
            </button>

            <button
              type="button"
              disabled={hw.isBusy}
              onClick={() => void runHardwareUpload('normal')}
              className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{isMs ? 'Muat Naik ke Board' : 'Flash to Board'}</span>
            </button>

            {!isEsp ? (
              <button
                type="button"
                disabled={hw.isBusy}
                onClick={() => void runHardwareUpload('avr_blink_test')}
                className="px-3 py-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold cursor-pointer"
              >
                {isMs ? 'Uji Blink AVR' : 'AVR Blink Test'}
              </button>
            ) : (
              <button
                type="button"
                disabled={hw.isBusy}
                onClick={() => void runHardwareUpload('esp_probe_only')}
                className="px-3 py-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold cursor-pointer"
              >
                {isMs ? 'Uji Sync ESP' : 'ESP Sync Probe'}
              </button>
            )}

            <button
              type="button"
              onClick={exportFirmwareDownload}
              className="ml-auto px-3 py-2 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isMs ? 'Muat Turun Firmware' : 'Download Firmware'}</span>
            </button>
          </div>

          {/* Progress Bar + Live Log Console */}
          {hw.progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono-code text-[11px]">
                <span
                  className={
                    hw.progress.phase === 'ERROR'
                      ? 'text-rose-500 font-bold'
                      : hw.progress.phase === 'DONE'
                      ? 'text-emerald-500 font-bold'
                      : 'text-sky-500 font-semibold'
                  }
                >
                  [{hw.progress.phase}] {hw.progress.message}
                </span>
                <span>{hw.progress.pct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    hw.progress.phase === 'ERROR'
                      ? 'bg-rose-500'
                      : hw.progress.phase === 'DONE'
                      ? 'bg-emerald-500'
                      : 'bg-teal-500'
                  }`}
                  style={{ width: `${hw.progress.pct}%` }}
                />
              </div>
            </div>
          )}

          {hw.logs.length > 0 && (
            <div className="p-2.5 rounded-xl bg-slate-950 text-slate-200 font-mono-code text-[11px] max-h-36 overflow-y-auto space-y-0.5">
              {hw.logs.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          )}

          {/* Collapsible Bridge Python Script */}
          <div className="border border-[var(--ide-border-subtle)] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowBridgeScript((v) => !v)}
              className="w-full px-3 py-2 bg-[var(--ide-header-surface)] flex items-center justify-between font-semibold cursor-pointer"
            >
              <span>arduino_bridge.py (Termux / PC Local Compiler Bridge)</span>
              {showBridgeScript ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showBridgeScript && (
              <div className="p-3 bg-slate-950 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT);
                    setCopiedScript(true);
                    window.setTimeout(() => setCopiedScript(false), 1500);
                  }}
                  className="px-2.5 py-1 rounded bg-teal-600 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedScript ? 'Copied!' : 'Copy Script'}</span>
                </button>
                <pre className="text-[10.5px] text-emerald-300 font-mono-code overflow-x-auto max-h-48">
                  {TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
