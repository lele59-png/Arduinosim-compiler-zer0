import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Binary,
  BookOpen,
  Cable,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Upload,
  Usb,
  Wrench,
  X,
} from 'lucide-react';
import { describeUsbHardware, getElectronSerial, TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT } from '../hardware/webSerialAndUploader';
import { detectIncludesInCode, matchesLibraryHeader } from '../data/defaultLibraries';
import { useIde } from '../state/useIdeStore';

export const HardwareUploadDialog: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    setActiveModal,
    setShowHardwareUpload,
    setShowHexInspector,
    selectBoard,
    scanUsbPorts,
    refreshHardwareDiagnostics,
    installMissingCore,
    setupEsp32Ready,
    installUsbDriverAction,
    selectUsbPort,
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
    runVerifyCompileAndUpload,
    exportFirmwareDownload,
    detectedHardwareProfile,
    validationReport,
    lastFailureDiagnosis,
    applyDetectedHardwareProfile,
    runBuildRecoveryAndRetry,
    clearBuildCache,
    runAutoRepairLoop,
  } = useIde();

  const [boardSearch, setBoardSearch] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedGuideCmd, setCopiedGuideCmd] = useState(false);
  const [showBridgeScript, setShowBridgeScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [pendingUploadAction, setPendingUploadAction] = useState<
    null | 'normal' | 'verify_compile_upload' | 'avr_blink_test' | 'esp_probe_only'
  >(null);
  const fwInputRef = useRef<HTMLInputElement | null>(null);
  const logsContainerRef = useRef<HTMLDivElement | null>(null);

  const isMs = state.lang === 'ms';

  useEffect(() => {
    const el = logsContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [state.hardware.logs.length]);

  const filteredBoards = useMemo(() => {
    const q = boardSearch.trim().toLowerCase();
    if (!q) return state.boards;
    return state.boards.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.mcu.toLowerCase().includes(q) ||
        b.fqbn.toLowerCase().includes(q) ||
        b.family.toLowerCase().includes(q)
    );
  }, [state.boards, boardSearch]);

  const installedLibs = useMemo(
    () => state.libraries.filter((l) => l.installed),
    [state.libraries]
  );

  const sketchIncludes = useMemo(() => {
    const combinedCode = state.files.map((f) => f.content).join('\n');
    return detectIncludesInCode(combinedCode).map((header) => {
      const lib = state.libraries.find((l) => matchesLibraryHeader(l.headers, header));
      return {
        header,
        lib,
        installed: Boolean(lib?.installed),
      };
    });
  }, [state.files, state.libraries]);

  if (!state.showHardwareUpload) return null;

  const openImportLibShortcut = () => {
    setShowHardwareUpload(false);
    setActiveModal('LIBRARIES');
  };

  const hw = state.hardware;
  const isEsp = selectedBoard.family === 'esp32' || selectedBoard.id === 'esp8266';

  const requiredCore = selectedBoard.fqbn.split(':').slice(0, 2).join(':');
  const isRequiredCoreInstalled = hw.installedCores.includes(requiredCore);
  const isEsp32CoreInstalled = hw.installedCores.includes('esp32:esp32');

  const coreInstallCmd = `arduino-cli core install ${requiredCore}`;

  const cliUploadCmd = `${coreInstallCmd}\narduino-cli compile --fqbn ${selectedBoard.fqbn} --output-dir ./build .\narduino-cli upload -p ${hw.bridgePort} --fqbn ${selectedBoard.fqbn} .`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Usb className="w-5 h-5 text-sky-500 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base truncate">
                {isMs ? 'Muat Naik ke Board USB' : 'USB Board Uploader'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {isMs
                  ? '1. Pilih Board → 2. Pilih Port USB (Auto-Detect) → 3. Semak, Compile & Upload'
                  : '1. Choose Board → 2. Pick Auto-Detected USB Port → 3. Verify, Compile & Upload'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowHardwareUpload(false)}
            aria-label={t.close}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-3.5 sm:p-4 space-y-3.5 text-xs">
          {/* STEP 1: Pemilihan Board Secara Manual */}
          <section className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-teal-600 text-white text-[11px] font-bold flex items-center justify-center">
                  1
                </span>
                <span className="font-bold text-xs sm:text-sm">
                  {isMs ? 'Pilih Board Sasaran (Manual — Board Manager)' : 'Select Target Board (Manual — Board Manager)'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-teal-500/15 border border-teal-500/30 text-teal-600 dark:text-teal-300 font-mono-code text-[11px] font-semibold">
                  {selectedBoard.name} · {selectedBoard.fqbn} · {hw.uploadBaud} baud
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowHardwareUpload(false);
                    setActiveModal('BOARDS');
                  }}
                  className="px-2 py-0.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] text-[10.5px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Board Manager' : 'Board Manager'}
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={boardSearch}
                onChange={(e) => setBoardSearch(e.target.value)}
                placeholder={
                  isMs
                    ? 'Cari board (cth: Uno, Nano, Mega, ESP32, Pico)...'
                    : 'Search board (e.g. Uno, Nano, Mega, ESP32, Pico)...'
                }
                className="w-full h-8 pl-8 pr-8 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-mono-code focus:outline-none focus:border-teal-500"
              />
              {boardSearch && (
                <button
                  type="button"
                  onClick={() => setBoardSearch('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
              {filteredBoards.map((b) => {
                const active = b.id === selectedBoard.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => selectBoard(b.id)}
                    className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-600 text-white border-teal-500 shadow-xs'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500/50'
                    }`}
                  >
                    <div className="font-semibold text-[11.5px] truncate">{b.name}</div>
                    <div
                      className={`text-[10px] font-mono-code truncate ${
                        active ? 'text-teal-100' : 'text-slate-500'
                      }`}
                    >
                      {b.mcu} · {b.voltage}V · {b.fqbn}
                    </div>
                  </button>
                );
              })}
              {filteredBoards.length === 0 && (
                <div className="col-span-full py-3 text-center text-slate-500">
                  {isMs ? 'Tiada board sepadan.' : 'No matching boards.'}
                </div>
              )}
            </div>
          </section>

          {/* STEP 2: Port USB Auto-Detect */}
          <section className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[11px] font-bold flex items-center justify-center">
                  2
                </span>
                <span className="font-bold text-xs sm:text-sm">
                  {isMs ? 'Port USB (Auto-Detect)' : 'USB Port (Auto-Detect)'}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{isMs ? 'Auto-Detect Aktif' : 'Live Auto-Detect'}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={hw.isBusy}
                  onClick={() => {
                    void scanUsbPorts(true).then(() => refreshHardwareDiagnostics());
                  }}
                  className="min-h-7 py-1 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-sky-500 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3 text-sky-500 shrink-0" />
                  <span>{isMs ? 'Imbas' : 'Scan'}</span>
                </button>
                {hw.usbSupported && (
                  <button
                    type="button"
                    disabled={hw.isBusy}
                    onClick={() => void refreshUsbDevices()}
                    className="min-h-7 py-1 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3 h-3 shrink-0" />
                    <span>{isMs ? 'Sambung Port USB' : 'Grant USB Port'}</span>
                  </button>
                )}
              </div>
            </div>

            {(() => {
              const selectedUsb = hw.usbDevices.find((d) => d.id === hw.selectedUsbPortId) ?? null;
              const selectedChipset = selectedUsb
                ? describeUsbHardware(selectedUsb.vendorId, selectedUsb.productId)
                : null;
              const vid = selectedUsb?.vendorId;
              const descriptor = `${selectedUsb?.label ?? ''} ${selectedUsb?.manufacturer ?? ''}`;
              const isNativeEspUsb = vid === 0x303a || /espressif|esp32.?usb|usb.?jtag/i.test(descriptor);
              const isCp210x = vid === 0x10c4 || /cp210|silicon\s*labs/i.test(descriptor);
              const isOfficialArduinoAvr = (vid === 0x2341 || vid === 0x2a03) && !/r4|due/i.test(descriptor);
              const mismatchReason =
                selectedUsb && !isEsp && (isNativeEspUsb || isCp210x)
                  ? isMs
                    ? `Amaran Ketidakserasian: Board dipilih ialah "${selectedBoard.name}", tetapi port COM yang dipilih (${selectedUsb.portPath || selectedUsb.label}) menggunakan cipset ${selectedChipset} (lazimnya ESP32/UART). Pemilihan board kekal manual — semak Step 1 sebelum upload.`
                    : `Compatibility Warning: Selected board is "${selectedBoard.name}", while the selected COM port (${selectedUsb.portPath || selectedUsb.label}) uses chipset ${selectedChipset} (typically ESP32/UART). Board selection remains manual — double-check Step 1 before uploading.`
                  : selectedUsb && isEsp && isOfficialArduinoAvr
                  ? isMs
                    ? `Amaran Ketidakserasian: Board dipilih ialah "${selectedBoard.name}", tetapi port COM yang dipilih (${selectedUsb.portPath || selectedUsb.label}) dikesan sebagai ${selectedChipset} (lazimnya Arduino AVR). Pemilihan board kekal manual.`
                    : `Compatibility Warning: Selected board is "${selectedBoard.name}", while the selected COM port (${selectedUsb.portPath || selectedUsb.label}) looks like ${selectedChipset} (typically Arduino AVR). Board selection remains manual.`
                  : null;

              return (
                <div className="space-y-2">
                  <div className="p-2.5 rounded-lg border border-sky-500/30 bg-sky-500/8 text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="font-semibold flex flex-wrap items-center gap-1.5">
                        <Usb className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span>
                          {selectedUsb
                            ? `${isMs ? 'Port COM Dipilih:' : 'Selected COM Port:'} ${selectedUsb.portPath || selectedUsb.label}`
                            : hw.usbDevices.length > 1
                            ? isMs
                              ? `${hw.usbDevices.length} port COM ditemui — sila pilih satu port secara manual di bawah.`
                              : `${hw.usbDevices.length} COM ports found — select one manually below.`
                            : isMs
                            ? 'Tiada port COM USB dipilih'
                            : 'No USB COM port selected'}
                        </span>
                        {selectedUsb && (
                          <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                            {isMs ? 'BERSAMBUNG' : 'CONNECTED'}
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono-code">
                        {selectedUsb
                          ? `${isMs ? 'Cipset:' : 'Chipset:'} ${selectedChipset}${selectedUsb.manufacturer ? ` · ${selectedUsb.manufacturer}` : ''}`
                          : isMs
                          ? 'Pengesanan USB hanya menyenaraikan port COM & cipset. Board & muat naik dikawal manual oleh pengguna.'
                          : 'USB scan only detects COM ports & chipsets. Board choice and upload are always manual.'}
                      </div>
                    </div>
                    {detectedHardwareProfile.recommendedBaud !== hw.uploadBaud && (
                      <button
                        type="button"
                        onClick={applyDetectedHardwareProfile}
                        className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer shrink-0"
                      >
                        {isMs ? `Syor Baud (${detectedHardwareProfile.recommendedBaud})` : `Use Baud (${detectedHardwareProfile.recommendedBaud})`}
                      </button>
                    )}
                  </div>

                  {mismatchReason && (
                    <div className="p-2.5 rounded-lg border border-amber-500/50 bg-amber-500/12 text-amber-800 dark:text-amber-200 text-[11px] flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <span>{mismatchReason}</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {hw.missingDriverHints.length > 0 && (() => {
              const hintJoined = hw.missingDriverHints.join(' · ');
              const isNativeExe = Boolean(getElectronSerial()?.installUsbDriver);
              const isCh340Missing = /1a86|ch34|ch91|wch/i.test(hintJoined);
              const driverDownloadUrl = isCh340Missing
                ? 'https://www.wch-ic.com/downloads/CH341SER_ZIP.html'
                : 'https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers?tab=downloads';
              return (
                <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-[11px] space-y-2">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>
                      {isMs
                        ? 'Peranti USB ESP32/UART dikesan tanpa pemacu (driver) COM Windows!'
                        : 'ESP32/USB UART chip detected without an installed Windows COM driver!'}
                    </span>
                  </div>
                  <div className="font-mono-code text-[10.5px] opacity-90">
                    {hintJoined}
                  </div>
                  <p className="opacity-90">
                    {isMs
                      ? 'Windows sudah mengesan cip ESP32 ini secara fizikal, tetapi Code 28 bermaksud pemacu COM belum dipasang. Pasang pemacu di bawah supaya port COM muncul automatik:'
                      : 'Windows physically sees this USB chip, but Driver Code 28 means no COM driver is installed yet. Install the driver below so a COM port appears automatically:'}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {isNativeExe ? (
                      <>
                        <button
                          type="button"
                          disabled={hw.isBusy}
                          onClick={() => void installUsbDriverAction('auto', hintJoined)}
                          className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold cursor-pointer"
                        >
                          {isMs ? 'Pasang Pemacu (Auto)' : 'Auto-Install Driver'}
                        </button>
                        <button
                          type="button"
                          disabled={hw.isBusy}
                          onClick={() => void installUsbDriverAction('pick_file', hintJoined)}
                          className="px-2.5 py-1 rounded-md bg-[var(--ide-panel-surface)] border border-amber-500/40 hover:border-amber-400 font-semibold cursor-pointer"
                        >
                          {isMs ? 'Pilih Fail .ZIP / .INF / .EXE' : 'Install from .ZIP / .INF / .EXE'}
                        </button>
                        <button
                          type="button"
                          disabled={hw.isBusy}
                          onClick={() => void installUsbDriverAction('open_download', hintJoined)}
                          className="px-2.5 py-1 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-sky-500 font-semibold cursor-pointer"
                        >
                          {isMs
                            ? isCh340Missing
                              ? 'Muat Turun CH340'
                              : 'Muat Turun CP210x'
                            : isCh340Missing
                            ? 'Download CH340'
                            : 'Download CP210x'}
                        </button>
                        <button
                          type="button"
                          disabled={hw.isBusy}
                          onClick={() => void installUsbDriverAction('open_devmgmt', hintJoined)}
                          className="px-2.5 py-1 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-slate-400 font-medium cursor-pointer"
                        >
                          Device Manager
                        </button>
                      </>
                    ) : (
                      <a
                        href={driverDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>
                          {isMs
                            ? isCh340Missing
                              ? 'Muat Turun Pemacu CH340 Rasmi'
                              : 'Muat Turun Pemacu CP210x Rasmi'
                            : isCh340Missing
                            ? 'Download Official CH340 Driver'
                            : 'Download Official CP210x Driver'}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })()}

            {hw.usbDevices.length > 0 ? (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {hw.usbDevices.map((dev) => {
                  const selected = dev.id === hw.selectedUsbPortId;
                  const chipset = describeUsbHardware(dev.vendorId, dev.productId);
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      onClick={() => selectUsbPort(dev.id)}
                      className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-sky-600/15 border-sky-500 text-sky-900 dark:text-sky-100'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-sky-500/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Cable
                          className={`w-4 h-4 shrink-0 ${
                            selected ? 'text-sky-500' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="font-mono-code font-semibold text-xs truncate">
                            {dev.portPath ? `${dev.portPath} — ${dev.label}` : dev.label}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {chipset}
                            {dev.manufacturer ? ` · ${dev.manufacturer}` : ''} ·{' '}
                            {dev.source === 'ELECTRON_OS'
                              ? isMs
                                ? 'COM Tersedia (Auto-Refresh)'
                                : 'Available COM (Auto-Refresh)'
                              : 'Web Serial USB'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 flex items-center gap-1 ${
                          selected
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                        <span>{selected ? (isMs ? 'Dipilih' : 'Selected') : isMs ? 'Pilih COM' : 'Select COM'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-3 rounded-lg border border-dashed border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-center space-y-1.5">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  {hw.usbSupported
                    ? isMs
                      ? 'Menunggu sambungan USB — cucuk kabel board anda sekarang.'
                      : 'Waiting for USB — plug in your board cable now.'
                    : t.usbNotSupported}
                </div>
                <p className="text-[11px] text-slate-500">
                  {isEsp
                    ? isMs
                      ? 'Untuk ESP32/ESP8266: pastikan guna kabel USB DATA (bukan kabel cas sahaja) dan pemacu CP210x / CH9102 / CH340 dipasang di Windows, kemudian tekan "Imbas".'
                      : 'For ESP32/ESP8266: use a USB DATA cable (not charge-only) and ensure CP210x / CH9102 / CH340 driver is installed, then click "Scan".'
                    : isMs
                    ? 'Jika menggunakan pelayar Chrome/Edge dan port baharu tidak muncul secara automatik, tekan "+ Sambung Port USB" sekali untuk memberi kebenaran USB.'
                    : 'In Chrome/Edge, if a newly plugged board needs browser permission, click "+ Grant USB Port" once.'}
                </p>
              </div>
            )}
          </section>

          {/* STEP 3: Semak, Compile & Upload */}
          <section className="p-3 rounded-xl border border-teal-500/35 bg-teal-500/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center">
                  3
                </span>
                <span className="font-bold text-xs sm:text-sm">
                  {isMs ? 'Semak, Compile & Upload' : 'Verify, Compile & Upload'}
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono-code text-[10.5px]">
                {hw.verifySnapshot && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                    Semak: {hw.verifySnapshot}
                  </span>
                )}
                {(hw.compiledHex || hw.compiledBin) && (
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300">
                    Firmware: {hw.customFileName || 'Siap'}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={hw.isBusy}
                onClick={runHardwareVerifyOnly}
                className="min-h-10 py-1.5 px-3 rounded-xl bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-emerald-500 font-semibold flex items-center justify-center gap-1.5 text-center leading-tight cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{isMs ? '1. Semak' : '1. Verify'}</span>
              </button>

              <button
                type="button"
                disabled={hw.isBusy}
                onClick={() => void runHardwareCompileOnly()}
                className="min-h-10 py-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white font-semibold flex items-center justify-center gap-1.5 text-center leading-tight cursor-pointer"
              >
                <Wrench className="w-4 h-4 shrink-0" />
                <span>{isMs ? '2. Compile' : '2. Compile'}</span>
              </button>

              <button
                type="button"
                disabled={hw.isBusy}
                onClick={() => setPendingUploadAction('normal')}
                className="min-h-10 py-1.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white font-semibold flex items-center justify-center gap-1.5 text-center leading-tight cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>{isMs ? '3. Upload (Sahkan)' : '3. Upload (Confirm)'}</span>
              </button>

              <button
                type="button"
                disabled={hw.isBusy}
                onClick={() => setPendingUploadAction('verify_compile_upload')}
                className="min-h-10 py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold flex items-center justify-center gap-1.5 text-center leading-tight shadow-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>{isMs ? 'Semak + Compile + Upload' : 'Verify + Compile + Upload'}</span>
              </button>
            </div>

            {/* Compiler Engine & Core Readiness Status */}
            <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      hw.cliAvailable || hw.bridgeOnline
                        ? 'bg-emerald-500'
                        : hw.cliAvailable === false && hw.bridgeOnline === false
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                    }`}
                  />
                  <span className="truncate">
                    {hw.cliAvailable
                      ? isMs
                        ? `Enjin Compile: arduino-cli aktif${hw.cliPath ? ` (${hw.cliPath})` : ''}`
                        : `Compile Engine: arduino-cli ready${hw.cliPath ? ` (${hw.cliPath})` : ''}`
                      : hw.bridgeOnline
                      ? isMs
                        ? `Enjin Compile: Bridge aktif (${hw.bridgeUrl})`
                        : `Compile Engine: Bridge online (${hw.bridgeUrl})`
                      : isMs
                      ? 'Mod Luar Talian APK/Web aktif — Semak Kod (1) & Compile (2) menghasilkan fail .HEX/.BIN/.UF2 terus; sambungkan arduino-cli atau Bridge untuk toolchain desktop penuh.'
                      : 'Offline APK/Web compiler ready — Verify (1) & Compile (2) build .HEX/.BIN/.UF2 locally; use arduino-cli or Bridge for full desktop toolchain.'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {hw.cliAvailable && (
                    <span
                      className={`px-2 py-0.5 rounded font-mono-code text-[10.5px] font-semibold ${
                        isRequiredCoreInstalled
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                          : hw.installingCoreId === requiredCore
                          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {isRequiredCoreInstalled
                        ? isMs
                          ? `Core ${requiredCore}: Terpasang`
                          : `Core ${requiredCore}: Installed`
                        : hw.installingCoreId === requiredCore
                        ? isMs
                          ? `Core ${requiredCore}: Sedang memasang...`
                          : `Core ${requiredCore}: Installing...`
                        : isMs
                        ? `Core ${requiredCore}: Belum dipasang`
                        : `Core ${requiredCore}: Not installed`}
                    </span>
                  )}
                  {hw.cliAvailable && requiredCore !== 'esp32:esp32' && isEsp32CoreInstalled && (
                    <span className="px-2 py-0.5 rounded font-mono-code text-[10.5px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      {isMs ? 'Core esp32:esp32: Terpasang' : 'Core esp32:esp32: Installed'}
                    </span>
                  )}
                  {hw.cliAvailable && (!isRequiredCoreInstalled || hw.missingCore) && (
                    <button
                      type="button"
                      disabled={hw.isBusy || hw.installingCoreId === (hw.missingCore || requiredCore)}
                      onClick={() => void installMissingCore(hw.missingCore || requiredCore)}
                      className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-[10.5px] whitespace-nowrap cursor-pointer"
                    >
                      {hw.installingCoreId === (hw.missingCore || requiredCore)
                        ? isMs
                          ? `Memasang ${hw.missingCore || requiredCore}...`
                          : `Installing ${hw.missingCore || requiredCore}...`
                        : isMs
                        ? `Pasang Core ${hw.missingCore || requiredCore}`
                        : `Install Core ${hw.missingCore || requiredCore}`}
                    </button>
                  )}
                  {hw.cliAvailable && (!isEsp32CoreInstalled || hw.missingDriverHints.length > 0) && (
                    <button
                      type="button"
                      disabled={hw.isBusy || hw.installingCoreId === 'esp32:esp32'}
                      onClick={() => void setupEsp32Ready()}
                      className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold text-[10.5px] whitespace-nowrap cursor-pointer"
                    >
                      {hw.installingCoreId === 'esp32:esp32'
                        ? isMs
                          ? 'Sedang Memasang ESP32...'
                          : 'Installing ESP32...'
                        : isMs
                        ? 'Pasang Sedia Pemacu + ESP32'
                        : 'Pre-Install ESP32 + Driver'}
                    </button>
                  )}
                  {!hw.cliAvailable && !hw.bridgeOnline && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAdvanced(true);
                        setShowGuide(true);
                      }}
                      className="px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] hover:border-teal-500 font-semibold text-[10.5px] cursor-pointer"
                    >
                      {isMs ? 'Buka Panduan CLI' : 'Open CLI Guide'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openImportLibShortcut}
                    title={
                      isMs
                        ? 'Buka Pengurus & Import Library (.ZIP / .h / .cpp)'
                        : 'Open Library Manager & Import Library (.ZIP / .h / .cpp)'
                    }
                    className="px-2 py-0.5 rounded font-mono-code text-[10.5px] font-semibold bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/35 text-teal-600 dark:text-teal-300 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <BookOpen className="w-3 h-3 shrink-0" />
                    <span>
                      {isMs
                        ? `Lib: ${installedLibs.length} Terpasang`
                        : `Lib: ${installedLibs.length} Installed`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={openImportLibShortcut}
                    title={
                      isMs
                        ? 'Pintasan terus ke Import Library (.ZIP / .h / .cpp)'
                        : 'Shortcut to Import Library (.ZIP / .h / .cpp)'
                    }
                    className="px-2 py-0.5 rounded font-semibold text-[10.5px] bg-sky-600 hover:bg-sky-500 text-white flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3 h-3 shrink-0" />
                    <span>Import Lib</span>
                  </button>
                </div>
              </div>
              <div className="pt-1.5 border-t border-[var(--ide-border-subtle)]/70 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-[10.5px] font-semibold text-slate-500 shrink-0">
                    {isMs ? 'Lib (#include):' : 'Lib (#include):'}
                  </span>
                  {sketchIncludes.length > 0 ? (
                    sketchIncludes.map((inc) => (
                      <button
                        key={inc.header}
                        type="button"
                        onClick={openImportLibShortcut}
                        title={
                          isMs
                            ? `Tekan untuk pintasan ke Import Lib (${inc.header})`
                            : `Click for Import Lib shortcut (${inc.header})`
                        }
                        className={`px-1.5 py-0.5 rounded font-mono-code text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          inc.installed
                            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 border border-amber-500/35'
                        }`}
                      >
                        <span>{inc.header}</span>
                        <span>{inc.installed ? '✓' : '!'}</span>
                      </button>
                    ))
                  ) : (
                    <button
                      type="button"
                      onClick={openImportLibShortcut}
                      className="text-[10.5px] text-slate-500 hover:text-teal-500 underline decoration-dotted cursor-pointer text-left"
                    >
                      {isMs
                        ? `${installedLibs.length} library sedia — tekan di sini untuk Import Lib (.ZIP / .h)`
                        : `${installedLibs.length} libraries ready — click here to Import Lib (.ZIP / .h)`}
                    </button>
                  )}
                </div>
              </div>
              {hw.cliAvailable && !isRequiredCoreInstalled && (
                <p className="text-[10.5px] text-slate-500">
                  {isMs
                    ? `Nota: Jika anda terus menekan Compile atau Upload, sistem akan memasang ${requiredCore} secara automatik sebelum meneruskan.`
                    : `Note: Clicking Compile or Upload will automatically install ${requiredCore} before continuing.`}
                </p>
              )}
              <div className="pt-1.5 border-t border-[var(--ide-border-subtle)]/70 flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      validationReport.hardwareReady
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-500'
                    }`}
                  >
                    {isMs ? 'Validasi Hardware:' : 'HW Validation:'}{' '}
                    {validationReport.hardwareReady
                      ? isMs
                        ? 'Lulus'
                        : 'Ready'
                      : `${validationReport.hardwareErrorCount} ${isMs ? 'Ralat' : 'Err'}`}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      validationReport.simulatorReady
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {isMs ? 'Validasi Litar:' : 'Circuit:'}{' '}
                    {validationReport.simulatorReady
                      ? isMs
                        ? 'Sah'
                        : 'Valid'
                      : `${validationReport.simErrorCount} ${isMs ? 'Ralat' : 'Err'}`}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={hw.isBusy}
                  onClick={() => void clearBuildCache()}
                  className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] hover:border-teal-500 text-slate-500 hover:text-teal-500 font-semibold cursor-pointer"
                >
                  {isMs ? 'Bersih Cache Build' : 'Clear Build Cache'}
                </button>
              </div>
            </div>

            {lastFailureDiagnosis && (
              <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[11px] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      [{lastFailureDiagnosis.stage}] {isMs ? lastFailureDiagnosis.titleMs : lastFailureDiagnosis.titleEn}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={hw.isBusy}
                      onClick={() => void runBuildRecoveryAndRetry(lastFailureDiagnosis.stage === 'UPLOAD' ? 'upload' : 'compile')}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white font-bold cursor-pointer"
                    >
                      {isMs ? 'Build Recovery & Cuba Semula' : 'Build Recovery & Retry'}
                    </button>
                    {lastFailureDiagnosis.stage === 'COMPILE' && (
                      <button
                        type="button"
                        disabled={hw.isBusy}
                        onClick={() => void runAutoRepairLoop()}
                        className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 text-white font-semibold cursor-pointer"
                      >
                        {isMs ? 'Auto Repair Kod' : 'Auto Repair Code'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-[10.5px] opacity-95">
                  <strong>{isMs ? 'Punca:' : 'Root cause:'}</strong>{' '}
                  {isMs ? lastFailureDiagnosis.rootCauseMs : lastFailureDiagnosis.rootCauseEn}
                </div>
              </div>
            )}

            {hw.progress && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between font-mono-code text-[11px] gap-2">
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
                  <span className="shrink-0">{hw.progress.pct}%</span>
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
              <div
                ref={logsContainerRef}
                className="p-2.5 rounded-xl bg-slate-950 text-slate-200 font-mono-code text-[11px] max-h-36 overflow-auto space-y-0.5 select-text"
              >
                {hw.logs.map((line, i) => (
                  <div key={i} className="whitespace-pre">
                    {line}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Lanjutan & Panduan (Collapsed by default) */}
          <div className="border border-[var(--ide-border-subtle)] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-3 py-2.5 bg-[var(--ide-header-surface)] flex items-center justify-between font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-slate-500" />
                <span>
                  {isMs
                    ? 'Lanjutan, Fail .HEX/.BIN, Bridge & Panduan'
                    : 'Advanced, .HEX/.BIN File, Bridge & Guide'}
                </span>
              </span>
              {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showAdvanced && (
              <div className="p-3 space-y-3 bg-[var(--ide-panel-surface)] border-t border-[var(--ide-border-subtle)]">
                {/* Firmware Source & Baud */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['BRIDGE', isMs ? 'Auto (CLI / Bridge + Web Serial)' : 'Auto (CLI / Bridge + Web Serial)'],
                      ['BRIDGE_DIRECT', isMs ? 'arduino-cli Terus' : 'Direct arduino-cli'],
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
                          : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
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
                      {isMs ? 'Port Serial CLI / Bridge' : 'CLI / Bridge Serial Port'}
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
                            : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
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
                              : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                          }`}
                        >
                          0x{off.toString(16)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Extra Diagnostics & File Load/Download */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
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
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center gap-1.5 font-semibold cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>{hw.customFileName || (isMs ? 'Muat .HEX / .BIN' : 'Load .HEX / .BIN')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hw.usbSupported || hw.isBusy}
                    onClick={() => void readBoardMemoryOtg()}
                    className="px-2.5 py-1.5 rounded-lg bg-teal-600/15 text-teal-600 dark:text-teal-300 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Baca Flash & SRAM' : 'Read Flash & SRAM'}</span>
                  </button>

                  {!isEsp ? (
                    <button
                      type="button"
                      disabled={hw.isBusy}
                      onClick={() => setPendingUploadAction('avr_blink_test')}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold cursor-pointer"
                    >
                      {isMs ? 'Uji Blink AVR' : 'AVR Blink Test'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={hw.isBusy}
                      onClick={() => setPendingUploadAction('esp_probe_only')}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold cursor-pointer"
                    >
                      {isMs ? 'Uji Sync ESP' : 'ESP Sync Probe'}
                    </button>
                  )}

                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!hw.compiledHex}
                      onClick={() => exportFirmwareDownload('hex')}
                      title={
                        hw.compiledHex
                          ? isMs
                            ? 'Muat turun fail .HEX hasil compile'
                            : 'Download compiled .HEX file'
                          : isMs
                          ? 'Compile dahulu untuk hasilkan fail .HEX'
                          : 'Compile first to generate .HEX'
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 disabled:opacity-40 disabled:cursor-not-allowed font-mono-code font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Muat Turun .HEX' : 'Download .HEX'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!hw.compiledBin}
                      onClick={() => exportFirmwareDownload('bin')}
                      title={
                        hw.compiledBin
                          ? isMs
                            ? `Muat turun fail .BIN hasil compile (${hw.compiledBin.length} B)`
                            : `Download compiled .BIN file (${hw.compiledBin.length} B)`
                          : isMs
                          ? 'Compile dahulu untuk hasilkan fail .BIN'
                          : 'Compile first to generate .BIN'
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-sky-600/15 hover:bg-sky-600/25 border border-sky-500/35 text-sky-700 dark:text-sky-300 disabled:opacity-40 disabled:cursor-not-allowed font-mono-code font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Muat Turun .BIN' : 'Download .BIN'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => exportFirmwareDownload('auto')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Muat Turun Firmware' : 'Download Firmware'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowHexInspector(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-teal-600/15 hover:bg-teal-600/25 border border-teal-500/35 text-teal-600 dark:text-teal-300 font-mono-code font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Binary className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Periksa HEX' : 'Inspect HEX'}</span>
                    </button>
                  </div>
                </div>

                {hw.memoryReport && (
                  <div className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono-code text-[11px] space-y-1 overflow-x-auto select-text">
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

                {/* Collapsible Guide */}
                <div className="rounded-lg border border-teal-500/30 bg-teal-500/5 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowGuide((v) => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between font-semibold text-teal-600 dark:text-teal-300 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>
                        {isMs
                          ? `Arahan arduino-cli & Bootloader (${selectedBoard.name})`
                          : `arduino-cli & Bootloader Notes (${selectedBoard.name})`}
                      </span>
                    </span>
                    {showGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showGuide && (
                    <div className="p-2.5 space-y-2 text-[11px]">
                      <div className="p-2 rounded-lg bg-slate-950 text-emerald-300 font-mono-code text-[10.5px] space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-slate-400">
                          <span>arduino-cli ({selectedBoard.fqbn})</span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(cliUploadCmd);
                              setCopiedGuideCmd(true);
                              window.setTimeout(() => setCopiedGuideCmd(false), 1500);
                            }}
                            className="px-2 py-0.5 rounded bg-teal-600/80 hover:bg-teal-500 text-white text-[10px] font-sans font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            {copiedGuideCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedGuideCmd ? (isMs ? 'Disalin' : 'Copied') : isMs ? 'Salin' : 'Copy'}</span>
                          </button>
                        </div>
                        <pre className="overflow-x-auto whitespace-pre-wrap">{cliUploadCmd}</pre>
                      </div>
                    </div>
                  )}
                </div>

                {/* Collapsible Bridge Python Script */}
                <div className="border border-[var(--ide-border-subtle)] rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowBridgeScript((v) => !v)}
                    className="w-full px-3 py-2 bg-[var(--ide-header-surface)] flex items-center justify-between font-semibold cursor-pointer"
                  >
                    <span>arduino_bridge.py (Termux / PC Local Compiler Bridge)</span>
                    {showBridgeScript ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showBridgeScript && (
                    <div className="p-2.5 bg-slate-950 space-y-2">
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
                      <pre className="text-[10.5px] text-emerald-300 font-mono-code overflow-x-auto max-h-40">
                        {TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Explicit Pre-Upload Confirmation Modal */}
        {pendingUploadAction && (
          <div className="fixed inset-0 z-[60] bg-slate-950/80 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 sm:p-5 shadow-2xl space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Upload className="w-4 h-4 text-[var(--ide-accent)] shrink-0" />
                <span>
                  {isMs ? 'Pengesahan Muat Naik Firmware' : 'Confirm Firmware Upload'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {isMs
                  ? 'Sahkan board sasaran dan port COM sebelum menulis firmware ke perkakasan fizikal:'
                  : 'Confirm the target board and COM port before flashing firmware to physical hardware:'}
              </p>
              <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5 font-mono-code text-[11px]">
                <div>
                  <span className="text-slate-500">{isMs ? 'Board Manual:' : 'Manual Board:'}</span>{' '}
                  <strong>{selectedBoard.name}</strong> ({selectedBoard.fqbn})
                </div>
                <div>
                  <span className="text-slate-500">{isMs ? 'Port COM:' : 'COM Port:'}</span>{' '}
                  <strong>
                    {hw.usbDevices.find((d) => d.id === hw.selectedUsbPortId)?.portPath ||
                      hw.connectedPortLabel ||
                      hw.bridgePort ||
                      (isMs ? 'Belum dipilih' : 'Not selected')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">{isMs ? 'Cipset USB:' : 'USB Chipset:'}</span>{' '}
                  {(() => {
                    const dev = hw.usbDevices.find((d) => d.id === hw.selectedUsbPortId);
                    return dev ? describeUsbHardware(dev.vendorId, dev.productId) : 'N/A';
                  })()}
                </div>
                <div>
                  <span className="text-slate-500">{isMs ? 'Kelajuan:' : 'Baud Rate:'}</span>{' '}
                  {hw.uploadBaud} baud
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingUploadAction(null)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] font-semibold cursor-pointer"
                >
                  {isMs ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const act = pendingUploadAction;
                    setPendingUploadAction(null);
                    if (act === 'verify_compile_upload') {
                      void runVerifyCompileAndUpload();
                    } else {
                      void runHardwareUpload(act);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white font-bold cursor-pointer"
                >
                  {isMs ? 'Sahkan & Muat Naik' : 'Confirm & Upload'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
