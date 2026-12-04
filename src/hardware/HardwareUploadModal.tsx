import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Terminal,
  Upload,
  Usb,
  X,
} from 'lucide-react';
import type { BoardDefinition } from '../boards/types';
import type { CompileResult } from '../build/compiler';
import type { LanguageCode } from '../i18n';
import type { SketchFileTab } from '../storage/examples';
import {
  TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT,
  buildRp2040Uf2,
  compileViaArduinoCliBridge,
  flashAvrStk500v1,
  getDiagnosticBlinkHex,
  isWebSerialSupported,
  parseIntelHex,
  probeEspBootloader,
  requestUsbSerialPort,
  type UploadProgressEvent,
} from './usbUploader';

interface HardwareUploadModalProps {
  open: boolean;
  onClose: () => void;
  board: BoardDefinition;
  files: SketchFileTab[];
  sketchName: string;
  onVerifyLocal: () => CompileResult;
  lang: LanguageCode;
}

export const HardwareUploadModal: React.FC<HardwareUploadModalProps> = ({
  open,
  onClose,
  board,
  files,
  sketchName,
  onVerifyLocal,
  lang,
}) => {
  const [bridgeUrl, setBridgeUrl] = useState('http://127.0.0.1:8765');
  const [uploadBaud, setUploadBaud] = useState<number>(board.id === 'nano' ? 115200 : 115200);
  const [hexSource, setHexSource] = useState<'bridge' | 'file' | 'diagnostic'>('bridge');
  const [compiledHex, setCompiledHex] = useState<string | null>(null);
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState<UploadProgressEvent | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showTermuxGuide, setShowTermuxGuide] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  if (!open) return null;

  const isAvrStk500 = board.id === 'uno' || board.id === 'nano' || board.id === 'mega2560';
  const isEsp = board.id === 'esp32' || board.id === 'esp8266';
  const isPico = board.id === 'pico';
  const webSerialOk = isWebSerialSupported();

  const appendLog = (msg: string) => {
    setLogs((prev) => [...prev.slice(-30), `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const handleLoadHexFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      const parsed = parseIntelHex(text);
      setCompiledHex(text);
      setCustomFileName(file.name);
      setHexSource('file');
      appendLog(`Fail ${file.name} dimuatkan (${parsed.totalBytes} bait, ${parsed.pages128.length} halaman).`);
      setProgress({
        phase: 'verify',
        pct: 100,
        message: `${file.name} sedia untuk dimuat naik (${parsed.totalBytes} B).`,
      });
    } catch (err) {
      appendLog(err instanceof Error ? err.message : 'Fail HEX tidak sah.');
    }
    e.target.value = '';
  };

  const handleCompileAndUpload = async (flashDiagnosticOnly = false) => {
    setIsBusy(true);
    setLogs([]);
    try {
      // Step 1: Local syntax & board pin verification
      const localRes = onVerifyLocal();
      if (!localRes.success) {
        const firstErr = localRes.errors[0];
        const msg = firstErr
          ? `Ralat baris ${firstErr.line}: ${firstErr.message}`
          : 'Kompilasi kod gagal.';
        appendLog(msg);
        setProgress({ phase: 'error', pct: 0, message: msg });
        return;
      }
      appendLog(
        `Semakan sintaks & board (${board.fqbn}) lulus — anggaran ${localRes.flashBytes} B Flash.`
      );

      let targetHex = compiledHex;

      if (flashDiagnosticOnly) {
        targetHex = getDiagnosticBlinkHex(board);
        appendLog('Menggunakan firmware diagnostik Blink AVR (.hex) terbina dalam.');
      } else if (hexSource === 'bridge') {
        setProgress({
          phase: 'connect',
          pct: 15,
          message: `Menghubungi arduino-cli di ${bridgeUrl}...`,
        });
        appendLog(`Menghantar ${files.length} fail ke arduino-cli (${board.fqbn})...`);
        const remote = await compileViaArduinoCliBridge(bridgeUrl, board, files);
        if (!remote.success || !remote.hex) {
          throw new Error(remote.stderr || remote.stdout || 'Kompilasi arduino-cli gagal.');
        }
        targetHex = remote.hex;
        setCompiledHex(remote.hex);
        appendLog('arduino-cli berjaya menghasilkan fail .hex binari sebenar.');
      }

      if (isEsp) {
        if (!webSerialOk) {
          throw new Error('Web Serial tidak disokong pada pelayar ini (guna Chrome/Edge USB OTG).');
        }
        const port = await requestUsbSerialPort();
        await probeEspBootloader(port, (ev) => {
          setProgress(ev);
          appendLog(ev.message);
        });
        return;
      }

      if (isPico) {
        const parsed = parseIntelHex(targetHex || getDiagnosticBlinkHex(board));
        const uf2 = buildRp2040Uf2(parsed.flatBinary);
        const blob = new Blob([uf2.buffer as ArrayBuffer], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sketchName.replace(/\s+/g, '_')}_rp2040.uf2`;
        a.click();
        URL.revokeObjectURL(url);
        setProgress({
          phase: 'done',
          pct: 100,
          message: 'Fail .uf2 dimuat turun. Pegang BOOTSEL & salin ke pemacu RPI-RP2.',
        });
        appendLog('Fail RP2040 .uf2 dijana untuk salinan BOOTSEL USB OTG.');
        return;
      }

      if (!targetHex) {
        throw new Error('Tiada fail .hex dipilih. Muat fail .hex atau jalankan jambatan arduino-cli.');
      }

      if (!webSerialOk) {
        throw new Error('Web Serial API tidak disokong pelayar ini (perlukan Chrome Android OTG atau Desktop Chrome/Edge).');
      }

      const parsed = parseIntelHex(targetHex);
      const port = await requestUsbSerialPort();
      await flashAvrStk500v1(port, parsed, uploadBaud, (ev) => {
        setProgress(ev);
        if (ev.phase !== 'flash' || ev.pct % 20 === 0 || ev.pct === 100) {
          appendLog(ev.message);
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`RALAT: ${msg}`);
      setProgress({ phase: 'error', pct: 0, message: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadBlinkHex = () => {
    const hex = compiledHex || getDiagnosticBlinkHex(board);
    const blob = new Blob([hex], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sketchName.replace(/\s+/g, '_')}_${board.id}.hex`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedMsg(label);
    setTimeout(() => setCopiedMsg(null), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92dvh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5 min-w-0">
            <Usb className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {lang === 'ms'
                  ? 'Kompil & Muat Naik ke Board Asli (USB OTG)'
                  : 'Compile & Upload to Real Board (USB OTG)'}
              </h2>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {board.name} · FQBN: {board.fqbn} · {board.voltage}V
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {!webSerialOk && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Web Serial API memerlukan Chrome/Edge (Desktop atau Android dengan kabel USB OTG). Anda masih boleh menjana fail .hex/.uf2 atau menggunakan Termux.
              </span>
            </div>
          )}

          {/* Source Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-teal-500" />
                <span>1. Sumber Kompilasi Binari (.HEX / .BIN)</span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={hexSource === 'bridge'}
                    onChange={() => setHexSource('bridge')}
                    className="accent-teal-600"
                  />
                  <span>Jambatan arduino-cli (Termux / PC REST)</span>
                </label>
                {hexSource === 'bridge' && (
                  <input
                    type="text"
                    value={bridgeUrl}
                    onChange={(e) => setBridgeUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8765"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                  />
                )}

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={hexSource === 'file'}
                    onChange={() => setHexSource('file')}
                    className="accent-teal-600"
                  />
                  <span>Pilih Fail .HEX sedia ada {customFileName ? `(${customFileName})` : ''}</span>
                </label>

                <label className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer font-medium">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Muat Fail .HEX daripada Peranti</span>
                  <input type="file" accept=".hex,.ihex" onChange={handleLoadHexFile} className="hidden" />
                </label>
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-teal-500" />
                <span>2. Tetapan Port & Protokol Board</span>
              </div>

              {isAvrStk500 && (
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">Baud Bootloader (STK500v1):</span>
                  <select
                    value={uploadBaud}
                    onChange={(e) => setUploadBaud(Number(e.target.value))}
                    className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono"
                  >
                    <option value={115200}>115200 (Uno / Nano Baru)</option>
                    <option value={57600}>57600 (Nano Lama)</option>
                  </select>
                </label>
              )}

              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {isAvrStk500 &&
                  'Menggunakan reset DTR/RTS automatik + STK500v1 terus melalui kabel USB OTG untuk menulis halaman flash 128-bait.'}
                {isEsp &&
                  'Menggunakan protokol SLIP ESP32/ESP8266 untuk mengesan dan menyegerakkan bootloader melalui USB OTG.'}
                {isPico &&
                  'Menjana imej .UF2 piawai RP2040 untuk disalin terus ke pemacu RPI-RP2 (mod BOOTSEL).'}
                {!isAvrStk500 && !isEsp && !isPico &&
                  'Gunakan jambatan arduino-cli Termux/PC atau muat turun fail sketch untuk flash STM32DFU/ST-Link.'}
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleCompileAndUpload(false)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-semibold whitespace-nowrap"
                >
                  <Usb className="w-3.5 h-3.5" />
                  <span>{isBusy ? 'Memproses...' : 'Kompil & Upload USB'}</span>
                </button>

                {isAvrStk500 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleCompileAndUpload(true)}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-white font-medium whitespace-nowrap"
                    title="Uji sambungan USB OTG & cip dengan menulis kod Blink AVR sebenar ke Pin 13"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-teal-400" />
                    <span>Uji Flash Blink (.HEX)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadBlinkHex}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium"
                  title="Muat turun fail .hex"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Live Progress Bar */}
          {progress && (
            <div
              className={`p-3 rounded-lg border space-y-1.5 ${
                progress.phase === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                  : progress.phase === 'done'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-teal-500/10 border-teal-500/30 text-teal-700 dark:text-teal-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-medium">
                <span className="flex items-center gap-1.5">
                  {progress.phase === 'done' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : progress.phase === 'error' ? (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <Usb className="w-4 h-4 shrink-0" />
                  )}
                  <span>{progress.message}</span>
                </span>
                <span className="font-mono tabular-nums">{progress.pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    progress.phase === 'error' ? 'bg-rose-500' : 'bg-teal-500'
                  }`}
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
            </div>
          )}

          {/* Console Log */}
          {logs.length > 0 && (
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 max-h-32 overflow-y-auto space-y-0.5">
              {logs.map((l, idx) => (
                <div key={idx}>{l}</div>
              ))}
            </div>
          )}

          {/* Termux / arduino-cli Bridge Guide */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTermuxGuide((s) => !s)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 flex items-center justify-between text-left font-semibold text-slate-700 dark:text-slate-300"
            >
              <span>Panduan Kompilasi Penuh C++ melalui Termux / arduino-cli (GPLv3)</span>
              <span className="text-teal-600 dark:text-teal-400">
                {showTermuxGuide ? 'Sembunyi' : 'Papar'}
              </span>
            </button>
            {showTermuxGuide && (
              <div className="p-3 space-y-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Pelayar web tidak menyertakan pengkompil AVR/ESP terbina dalam secara natif. Jalankan jambatan ringkas ini dalam Termux (Android) atau PC anda supaya butang Kompil &amp; Upload di atas boleh mengkompil sebarang kod C++ penuh ke .hex dan terus flash melalui USB OTG:
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT, 'Skrip arduino_bridge.py disalin!')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 text-white text-[11px]"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Salin arduino_bridge.py</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        `arduino-cli compile --fqbn ${board.fqbn} --upload -p /dev/ttyUSB0`,
                        'Arahan CLI disalin!'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-[11px]"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Salin Arahan arduino-cli</span>
                  </button>
                  {copiedMsg && (
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium self-center">
                      {copiedMsg}
                    </span>
                  )}
                </div>
                <pre className="p-2.5 rounded bg-slate-950 text-teal-300 font-mono text-[10px] overflow-x-auto max-h-40 border border-slate-800">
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
