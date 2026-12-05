import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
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
  base64ToUint8Array,
  buildRp2040Uf2,
  compileViaArduinoCliBridge,
  flashAvrStk500v1,
  flashEspSlip,
  getDiagnosticBlinkHex,
  isWebSerialSupported,
  parseIntelHex,
  probeEspBootloader,
  requestUsbSerialPort,
  uploadViaArduinoCliBridge,
  type UploadProgressEvent,
} from './usbUploader';

interface HardwareUploadModalProps {
  open: boolean;
  onClose: () => void;
  board: BoardDefinition;
  boards: BoardDefinition[];
  onSelectBoard: (boardId: string) => void;
  files: SketchFileTab[];
  sketchName: string;
  onVerifyLocal: () => CompileResult;
  lang: LanguageCode;
}

export const HardwareUploadModal: React.FC<HardwareUploadModalProps> = ({
  open,
  onClose,
  board,
  boards,
  onSelectBoard,
  files,
  sketchName,
  onVerifyLocal,
  lang,
}) => {
  const [bridgeUrl, setBridgeUrl] = useState('http://127.0.0.1:8765');
  const [bridgePort, setBridgePort] = useState('/dev/ttyUSB0');
  const [uploadBaud, setUploadBaud] = useState<number>(board.id === 'nano' ? 115200 : 115200);
  const [espFlashOffset, setEspFlashOffset] = useState<number>(0x10000);
  const [firmwareSource, setFirmwareSource] = useState<'bridge' | 'bridge_direct' | 'file'>('bridge');
  const [compiledHex, setCompiledHex] = useState<string | null>(null);
  const [compiledBin, setCompiledBin] = useState<Uint8Array | null>(null);
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [verifySnapshot, setVerifySnapshot] = useState<CompileResult | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState<UploadProgressEvent | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showTermuxGuide, setShowTermuxGuide] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  useEffect(() => {
    setVerifySnapshot(null);
    setCompiledHex(null);
    setCompiledBin(null);
    setCustomFileName(null);
    setProgress(null);
  }, [board.id]);

  if (!open) return null;

  const isAvrStk500 = board.fqbn.startsWith('arduino:avr:');
  const isEsp = board.family === 'esp32' || board.id === 'esp8266';
  const isPico = board.fqbn.startsWith('rp2040:');
  const webSerialOk = isWebSerialSupported();

  const appendLog = (msg: string) => {
    setLogs((prev) => [...prev.slice(-30), `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const handleRunVerifyOnly = () => {
    const res = onVerifyLocal();
    setVerifySnapshot(res);
    if (res.success) {
      const msg =
        lang === 'ms'
          ? `Verify berjaya untuk ${board.name}: ${res.flashBytes}/${res.flashMaxBytes} B Flash · ${res.sramBytes} B SRAM (${res.warnings.length} amaran).`
          : `Verify passed for ${board.name}: ${res.flashBytes}/${res.flashMaxBytes} B Flash · ${res.sramBytes} B SRAM (${res.warnings.length} warnings).`;
      appendLog(msg);
      setProgress({ phase: 'verify', pct: 100, message: msg });
    } else {
      const firstErr = res.errors[0];
      const msg = firstErr
        ? `Ralat baris ${firstErr.line}: ${firstErr.message}`
        : 'Verify kod gagal.';
      appendLog(msg);
      setProgress({ phase: 'error', pct: 0, message: msg });
    }
  };

  const handleLoadFirmwareFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.bin')) {
        const buf = new Uint8Array(await file.arrayBuffer());
        setCompiledBin(buf);
        setCompiledHex(null);
        setCustomFileName(file.name);
        setFirmwareSource('file');
        if (lower.includes('merged')) {
          setEspFlashOffset(0x0);
        }
        appendLog(`Fail binari ${file.name} dimuatkan (${buf.length} bait).`);
        setProgress({
          phase: 'verify',
          pct: 100,
          message: `${file.name} (.bin) sedia untuk flash (${buf.length} B).`,
        });
      } else {
        const text = await file.text();
        const parsed = parseIntelHex(text);
        setCompiledHex(text);
        setCompiledBin(parsed.flatBinary);
        setCustomFileName(file.name);
        setFirmwareSource('file');
        appendLog(`Fail ${file.name} dimuatkan (${parsed.totalBytes} bait, ${parsed.pages128.length} halaman).`);
        setProgress({
          phase: 'verify',
          pct: 100,
          message: `${file.name} sedia untuk dimuat naik (${parsed.totalBytes} B).`,
        });
      }
    } catch (err) {
      appendLog(err instanceof Error ? err.message : 'Fail firmware tidak sah.');
    }
    e.target.value = '';
  };

  const handleCompileOnly = async () => {
    setIsBusy(true);
    setLogs([]);
    try {
      const localRes = onVerifyLocal();
      setVerifySnapshot(localRes);
      if (!localRes.success) {
        const firstErr = localRes.errors[0];
        const msg = firstErr ? `Ralat baris ${firstErr.line}: ${firstErr.message}` : 'Verify gagal.';
        appendLog(msg);
        setProgress({ phase: 'error', pct: 0, message: msg });
        return;
      }
      setProgress({
        phase: 'connect',
        pct: 25,
        message: `Mengkompil kod penuh ${board.name} (${board.fqbn}) melalui arduino-cli...`,
      });
      const remote = await compileViaArduinoCliBridge(bridgeUrl, board, files);
      if (!remote.success) {
        throw new Error(remote.stderr || remote.stdout || 'Kompilasi arduino-cli gagal.');
      }
      if (remote.binBase64) {
        const binBytes = base64ToUint8Array(remote.binBase64);
        setCompiledBin(binBytes);
        setCompiledHex(null);
        if (typeof remote.binOffset === 'number') setEspFlashOffset(remote.binOffset);
        appendLog(`Binari .bin berjaya dikompil (${binBytes.length} B · ${remote.fileName || 'sketch.ino.bin'}).`);
      } else if (remote.hex) {
        setCompiledHex(remote.hex);
        const parsed = parseIntelHex(remote.hex);
        setCompiledBin(parsed.flatBinary);
        appendLog(`Binari .hex berjaya dikompil (${parsed.totalBytes} B · ${remote.fileName || 'sketch.ino.hex'}).`);
      } else {
        throw new Error('arduino-cli selesai tetapi tiada fail .hex atau .bin ditemui.');
      }
      setFirmwareSource('bridge');
      setProgress({
        phase: 'done',
        pct: 100,
        message: `Kompilasi penuh ${board.name} berjaya! Sedia untuk muat naik USB.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`RALAT: ${msg}`);
      setProgress({ phase: 'error', pct: 0, message: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleCompileAndUpload = async (mode: 'normal' | 'avr_blink_test' | 'esp_probe_only' = 'normal') => {
    setIsBusy(true);
    setLogs([]);
    try {
      // Step 1: Verify local C++ syntax & board pin rules
      const localRes = onVerifyLocal();
      setVerifySnapshot(localRes);
      if (!localRes.success && mode === 'normal') {
        const firstErr = localRes.errors[0];
        const msg = firstErr
          ? `Ralat baris ${firstErr.line}: ${firstErr.message}`
          : 'Kompilasi kod gagal.';
        appendLog(msg);
        setProgress({ phase: 'error', pct: 0, message: msg });
        return;
      }
      appendLog(
        `Verify board ${board.name} (${board.fqbn}) lulus — anggaran ${localRes.flashBytes} B Flash.`
      );

      // Direct Termux/PC arduino-cli --upload path
      if (mode === 'normal' && firmwareSource === 'bridge_direct') {
        setProgress({
          phase: 'flash',
          pct: 40,
          message: `Menjalankan arduino-cli compile --upload -p ${bridgePort} (${board.fqbn})...`,
        });
        const remote = await uploadViaArduinoCliBridge(bridgeUrl, board, files, bridgePort);
        if (!remote.success) {
          throw new Error(remote.stderr || remote.stdout || 'Muat naik arduino-cli gagal.');
        }
        appendLog(remote.stdout || 'arduino-cli upload selesai.');
        setProgress({
          phase: 'done',
          pct: 100,
          message: `Muat naik terus arduino-cli ke ${board.name} (${bridgePort}) selesai!`,
        });
        return;
      }

      if (mode === 'esp_probe_only') {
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

      let targetHex = compiledHex;
      let targetBin = compiledBin;
      let targetOffset = espFlashOffset;

      if (mode === 'avr_blink_test') {
        targetHex = getDiagnosticBlinkHex(board);
        appendLog('Menggunakan firmware diagnostik Blink AVR (.hex) terbina dalam.');
      } else if (firmwareSource === 'bridge') {
        setProgress({
          phase: 'connect',
          pct: 15,
          message: `Menghubungi arduino-cli di ${bridgeUrl} (${board.fqbn})...`,
        });
        appendLog(`Menghantar ${files.length} fail ke arduino-cli (${board.fqbn})...`);
        const remote = await compileViaArduinoCliBridge(bridgeUrl, board, files);
        if (!remote.success) {
          throw new Error(remote.stderr || remote.stdout || 'Kompilasi arduino-cli gagal.');
        }
        if (remote.binBase64) {
          targetBin = base64ToUint8Array(remote.binBase64);
          setCompiledBin(targetBin);
          if (typeof remote.binOffset === 'number') {
            targetOffset = remote.binOffset;
            setEspFlashOffset(remote.binOffset);
          }
          appendLog(`arduino-cli menghasilkan ${remote.fileName || 'firmware.bin'} (${targetBin.length} B).`);
        }
        if (remote.hex) {
          targetHex = remote.hex;
          setCompiledHex(remote.hex);
          appendLog(`arduino-cli menghasilkan ${remote.fileName || 'firmware.hex'}.`);
        }
        if (!targetHex && !targetBin) {
          throw new Error('arduino-cli selesai tetapi tiada output .hex atau .bin dihasilkan.');
        }
      }

      // Route 1: ESP32 / ESP8266 ROM SLIP Binary Flash
      if (isEsp) {
        if (!targetBin) {
          throw new Error(
            'Tiada fail .bin ESP32 dipilih. Muat fail .bin daripada peranti atau jalankan jambatan arduino-cli.'
          );
        }
        if (!webSerialOk) {
          throw new Error('Web Serial tidak disokong pada pelayar ini (guna Chrome/Edge USB OTG).');
        }
        const port = await requestUsbSerialPort();
        await flashEspSlip(port, targetBin, targetOffset, (ev) => {
          setProgress(ev);
          if (ev.phase !== 'flash' || ev.pct % 10 === 0 || ev.pct === 100) {
            appendLog(ev.message);
          }
        });
        return;
      }

      // Route 2: RP2040 Pico / Pico W UF2 Export
      if (isPico) {
        const flat =
          targetBin ||
          parseIntelHex(targetHex || getDiagnosticBlinkHex(board)).flatBinary;
        const uf2 = buildRp2040Uf2(flat);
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

      // Route 3: Arduino AVR (Uno / Nano / Mega / Pro Mini) STK500v1
      if (!targetHex) {
        throw new Error('Tiada fail .hex dipilih. Muat fail .hex atau jalankan jambatan arduino-cli.');
      }

      if (!webSerialOk) {
        throw new Error(
          'Web Serial API tidak disokong pelayar ini (perlukan Chrome Android OTG atau Desktop Chrome/Edge).'
        );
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

  const handleDownloadFirmware = () => {
    if (isEsp && compiledBin) {
      const blob = new Blob([compiledBin.buffer as ArrayBuffer], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sketchName.replace(/\s+/g, '_')}_${board.id}.bin`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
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
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-1 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[96dvh] sm:max-h-[92dvh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg sm:rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Target Board Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5 min-w-0">
            <Usb className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {lang === 'ms'
                  ? 'Verify, Kompil & Muat Naik ke Board Asli'
                  : 'Verify, Compile & Upload to Real Board'}
              </h2>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {board.name} · FQBN: {board.fqbn} · {board.voltage}V
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={board.id}
              onChange={(e) => onSelectBoard(e.target.value)}
              className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono max-w-[180px]"
            >
              <optgroup label="Arduino">
                {boards
                  .filter((b) => b.family === 'arduino')
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="ESP32">
                {boards
                  .filter((b) => b.family === 'esp32')
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label={lang === 'ms' ? 'Lain-lain' : 'Other'}>
                {boards
                  .filter((b) => b.family === 'other')
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </optgroup>
            </select>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {!webSerialOk && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Web Serial API memerlukan Chrome/Edge (Desktop atau Android dengan kabel USB OTG). Anda masih boleh menggunakan mod Muat Naik Terus Termux (`arduino-cli --upload`) atau muat turun `.hex`/`.uf2`.
              </span>
            </div>
          )}

          {/* Step 0: Local Board-Specific Verify */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                1. Verify Sintaks & Keserasian Pin ({board.name})
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {verifySnapshot
                  ? verifySnapshot.success
                    ? `LULUS · Flash ${verifySnapshot.flashBytes}/${verifySnapshot.flashMaxBytes} B · SRAM ${verifySnapshot.sramBytes} B · ${verifySnapshot.warnings.length} amaran`
                    : `GAGAL · ${verifySnapshot.errors[0]?.message || 'Semak ralat sintaks.'}`
                  : `Menyemak sintaks C++, #include, serta pin Digital/PWM/ADC/DAC untuk ${board.mcu}.`}
              </div>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleRunVerifyOnly}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Verify Kod</span>
            </button>
          </div>

          {/* Source & Protocol Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-teal-500" />
                <span>2. Sumber Kompilasi ({isEsp ? '.BIN' : '.HEX / .BIN'})</span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={firmwareSource === 'bridge'}
                    onChange={() => setFirmwareSource('bridge')}
                    className="accent-teal-600"
                  />
                  <span>Kompil arduino-cli → Flash USB OTG Web Serial</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={firmwareSource === 'bridge_direct'}
                    onChange={() => setFirmwareSource('bridge_direct')}
                    className="accent-teal-600"
                  />
                  <span>arduino-cli Kompil &amp; Upload Terus (Termux / PC)</span>
                </label>

                {(firmwareSource === 'bridge' || firmwareSource === 'bridge_direct') && (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={bridgeUrl}
                      onChange={(e) => setBridgeUrl(e.target.value)}
                      placeholder="http://127.0.0.1:8765"
                      className="flex-1 px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                    />
                    {firmwareSource === 'bridge_direct' && (
                      <input
                        type="text"
                        value={bridgePort}
                        onChange={(e) => setBridgePort(e.target.value)}
                        placeholder="/dev/ttyUSB0"
                        className="w-28 px-2 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                      />
                    )}
                  </div>
                )}

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={firmwareSource === 'file'}
                    onChange={() => setFirmwareSource('file')}
                    className="accent-teal-600"
                  />
                  <span>
                    Pilih Fail Firmware Tempatan {customFileName ? `(${customFileName})` : ''}
                  </span>
                </label>

                <div className="flex flex-wrap gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Muat .HEX / .BIN</span>
                    <input
                      type="file"
                      accept=".hex,.ihex,.bin,.uf2"
                      onChange={handleLoadFirmwareFile}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleCompileOnly}
                    className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-medium"
                  >
                    Kompil Sahaja
                  </button>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-teal-500" />
                <span>3. Tetapan &amp; Muat Naik ({board.name})</span>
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

              {isEsp && (
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">Alamat Flash ESP (.BIN):</span>
                  <select
                    value={espFlashOffset}
                    onChange={(e) => setEspFlashOffset(Number(e.target.value))}
                    className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono"
                  >
                    <option value={0x10000}>0x10000 (App .ino.bin)</option>
                    <option value={0x0}>0x00000 (Merged .bin)</option>
                  </select>
                </label>
              )}

              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {isAvrStk500 &&
                  'Menggunakan reset DTR/RTS automatik + STK500v1 terus melalui kabel USB OTG untuk menulis halaman flash 128-bait.'}
                {isEsp &&
                  'Menggunakan protokol SLIP ESP ROM Bootloader untuk memadam dan menulis binari .bin terus ke Flash SPI melalui USB OTG (tekan BOOT jika klon tiada auto-reset).'}
                {isPico &&
                  'Menjana imej .UF2 piawai RP2040 untuk disalin terus ke pemacu RPI-RP2 (mod BOOTSEL).'}
                {!isAvrStk500 && !isEsp && !isPico &&
                  'Gunakan jambatan arduino-cli Termux/PC (Kompil & Upload Terus) untuk board ARM/STM32/Teensy ini.'}
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleCompileAndUpload('normal')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-semibold whitespace-nowrap"
                >
                  <Usb className="w-3.5 h-3.5" />
                  <span>{isBusy ? 'Memproses...' : 'Kompil & Upload USB'}</span>
                </button>

                {isAvrStk500 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleCompileAndUpload('avr_blink_test')}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-white font-medium whitespace-nowrap"
                    title="Uji sambungan USB OTG & cip dengan menulis kod Blink AVR sebenar ke Pin 13"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-teal-400" />
                    <span>Uji Blink (.HEX)</span>
                  </button>
                )}

                {isEsp && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleCompileAndUpload('esp_probe_only')}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-white font-medium whitespace-nowrap"
                    title="Uji pengesanan Bootloader ROM ESP32 melalui USB OTG"
                  >
                    <Cpu className="w-3.5 h-3.5 text-sky-400" />
                    <span>Uji Sync ESP</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadFirmware}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium"
                  title={isEsp ? 'Muat turun fail .bin' : 'Muat turun fail .hex'}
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
              <span>Panduan Kompilasi Penuh C++ (Arduino &amp; ESP32) melalui Termux / arduino-cli</span>
              <span className="text-teal-600 dark:text-teal-400">
                {showTermuxGuide ? 'Sembunyi' : 'Papar'}
              </span>
            </button>
            {showTermuxGuide && (
              <div className="p-3 space-y-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Jalankan skrip Python ringan ini dalam Termux (Android) atau PC anda supaya aplikasi boleh mengkompil sebarang kod C++ Arduino (.hex) dan ESP32 (.bin) menggunakan <code className="font-mono">arduino-cli</code>:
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
                        `arduino-cli compile --fqbn ${board.fqbn} --upload -p ${bridgePort}`,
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
