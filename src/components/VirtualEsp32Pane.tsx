import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bluetooth,
  Cpu,
  Download,
  Eye,
  FolderArchive,
  HardDrive,
  Monitor,
  Radio,
  ShieldAlert,
  Smartphone,
  Terminal,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import {
  buildVirtualEsp32Snapshot,
  ESP32_CAPABILITY_MATRIX,
  type VirtualEsp32CapabilityStatus,
} from '../sim/virtualEsp32';

const STATUS_STYLE: Record<VirtualEsp32CapabilityStatus, string> = {
  SIMULATED: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/35',
  STUB: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/35',
  UNSUPPORTED: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35',
};

export const VirtualEsp32Pane: React.FC = () => {
  const {
    state,
    selectedBoard,
    virtualEsp32Files,
    deleteVirtualEsp32File,
    clearVirtualEsp32Files,
    renderVirtualImageToDisplay,
    setShowBluetoothRemote,
    setSerialTab,
    selectBoard,
  } = useIde();

  const isMs = state.lang === 'ms';
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);

  const snapshot = useMemo(
    () =>
      buildVirtualEsp32Snapshot({
        board: selectedBoard,
        pinStates: state.pinStates,
        busTraffic: state.busTraffic,
        wireless: state.wireless,
        compileResult: state.compileResult,
        components: state.components,
        simRunning: state.simRunning,
        simTimeMs: state.simTimeMs,
        baudRate: state.baudRate,
        virtualFiles: virtualEsp32Files,
      }),
    [
      selectedBoard,
      state.pinStates,
      state.busTraffic,
      state.wireless,
      state.compileResult,
      state.components,
      state.simRunning,
      state.simTimeMs,
      state.baudRate,
      virtualEsp32Files,
    ]
  );

  const previewFile =
    virtualEsp32Files.find((f) => f.id === previewFileId) ?? virtualEsp32Files[0] ?? null;
  const hasDisplayComp = state.components.some(
    (c) => c.defId === 'tft_ili9341' || c.defId === 'oled_ssd1306' || c.defId === 'lcd1602_i2c'
  );

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
      {/* Header Banner */}
      <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-[var(--ide-accent)] shrink-0" />
          <div className="min-w-0">
            <div className="font-bold text-xs flex flex-wrap items-center gap-1.5">
              <span>Virtual ESP32 Host Subsystem</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-mono-code">
                {snapshot.chipModel} · {snapshot.cpuFreqMhz}MHz
              </span>
              {!snapshot.isEspTarget && (
                <button
                  type="button"
                  onClick={() => selectBoard('esp32')}
                  className="px-1.5 py-0.5 rounded bg-[var(--ide-accent)] text-white text-[10px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Tukar ke ESP32 DevKit' : 'Switch to ESP32 DevKit'}
                </button>
              )}
            </div>
            <div className="text-[10.5px] text-slate-500 truncate">
              {isMs
                ? 'Disambungkan terus ke enjin Simulator, Serial Monitor dan Wireless Lab (MCS-WP).'
                : 'Connected directly to the Simulator engine, Serial Monitor, and Wireless Lab (MCS-WP).'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowBluetoothRemote(true)}
            className="px-2.5 py-1 rounded-md bg-[var(--ide-accent)] hover:opacity-90 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{isMs ? 'Buka Wireless Lab (MCS-WP)' : 'Open Wireless Lab (MCS-WP)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSerialTab('MONITOR')}
            className="px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Terminal className="w-3 h-3" />
            <span>Serial ({state.baudRate})</span>
          </button>
        </div>
      </div>

      {/* Memory, Timers, Peripherals & Radios Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 font-mono-code text-[10.5px]">
        <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1">
          <div className="text-slate-500 flex items-center gap-1 font-sans font-semibold">
            <HardDrive className="w-3 h-3 text-sky-500" />
            <span>Heap / Flash / PSRAM</span>
          </div>
          <div className="font-bold">
            Free: {Math.round(snapshot.memory.freeHeapBytes / 1024)} KB /{' '}
            {Math.round(snapshot.memory.totalHeapBytes / 1024)} KB
          </div>
          <div className="text-[10px] text-slate-500">
            Flash {Math.round(snapshot.memory.flashTotalKB / 1024)}MB · PSRAM{' '}
            {snapshot.memory.psramTotalKB}KB
          </div>
        </div>

        <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1">
          <div className="text-slate-500 flex items-center gap-1 font-sans font-semibold">
            <Activity className="w-3 h-3 text-emerald-500" />
            <span>Timers & LEDC PWM</span>
          </div>
          <div className="font-bold">
            Uptime: {snapshot.uptimeMs} ms · PWM Ch: {snapshot.activePwmChannels.length}/16
          </div>
          <div className="text-[10px] text-slate-500">
            {snapshot.timers.filter((t) => t.active).length} active hardware timer(s)
          </div>
        </div>

        <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1">
          <div className="text-slate-500 flex items-center gap-1 font-sans font-semibold">
            <Radio className="w-3 h-3 text-amber-500" />
            <span>UART / I2C / SPI</span>
          </div>
          <div className="font-bold truncate">{snapshot.buses.i2cPins}</div>
          <div className="text-[10px] text-slate-500 truncate">
            I2C: {snapshot.buses.i2cFrames} · SPI: {snapshot.buses.spiFrames} · UART0: {snapshot.buses.uart0Baud}
          </div>
        </div>

        <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1">
          <div className="text-slate-500 flex items-center gap-1 font-sans font-semibold">
            <Wifi className="w-3 h-3 text-teal-500" />
            <span>Wi-Fi & Bluetooth</span>
          </div>
          <div className="font-bold truncate">
            Wi-Fi: {state.wireless.wifiConnected ? state.wireless.wifiIp : state.wireless.wifiMode}
          </div>
          <div className="text-[10px] text-slate-500 flex items-center gap-2">
            <span className="flex items-center gap-0.5">
              <Bluetooth className="w-2.5 h-2.5" /> BLE {state.wireless.bleEnabled ? 'ON' : 'OFF'}
            </span>
            <span>BT {state.wireless.btClassicConnected ? 'CONN' : 'IDLE'}</span>
          </div>
        </div>
      </div>

      {/* GPIO Matrix (live pin states + PWM + ADC) */}
      <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[11px]">
            {isMs ? 'Matriks GPIO, PWM & ADC/DAC ESP32 (Langsung)' : 'Live ESP32 GPIO, PWM & ADC/DAC Matrix'}
          </span>
          <span className="text-[10px] font-mono-code text-slate-500">3.3V CMOS</span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-1 font-mono-code text-[10px]">
          {snapshot.gpioMatrix.map((pin) => (
            <div
              key={pin.gpio}
              className={`px-1.5 py-1 rounded border ${
                pin.level === 'HIGH' || pin.pwmDuty > 0
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-200'
                  : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-500'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>IO{pin.gpio}</span>
                <span>{pin.pwmDuty > 0 ? `P${pin.pwmDuty}` : pin.level === 'HIGH' ? '1' : '0'}</span>
              </div>
              <div className="text-[9px] truncate opacity-80">
                {pin.adcChannel ?? `${pin.analogMv}mV`}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Virtual Storage (SPIFFS / LittleFS) for Wireless Lab Transfers */}
      <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold text-[11px]">
            <FolderArchive className="w-3.5 h-3.5 text-sky-500" />
            <span>
              {isMs
                ? `Storan Maya ESP32 (/spiffs — ${virtualEsp32Files.length} fail, ${Math.round(snapshot.storageUsedBytes / 1024)} KB / 1024 KB)`
                : `ESP32 Virtual Storage (/spiffs — ${virtualEsp32Files.length} file(s), ${Math.round(snapshot.storageUsedBytes / 1024)} KB / 1024 KB)`}
            </span>
          </div>
          {virtualEsp32Files.length > 0 && (
            <button
              type="button"
              onClick={clearVirtualEsp32Files}
              className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-[10.5px] font-semibold cursor-pointer"
            >
              {isMs ? 'Kosongkan Storan' : 'Format /spiffs'}
            </button>
          )}
        </div>

        {virtualEsp32Files.length === 0 ? (
          <div className="p-2.5 rounded-lg border border-dashed border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] text-slate-500 text-center">
            {isMs
              ? 'Tiada fail lagi dalam storan maya ESP32. Hantar gambar atau fail daripada modul Image/File Transfer di Wireless Lab!'
              : 'No files in ESP32 virtual storage yet. Send an image or file from Image/File Transfer in Wireless Lab!'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
            <div className="lg:col-span-7 space-y-1 max-h-36 overflow-y-auto">
              {virtualEsp32Files.map((file) => (
                <div
                  key={file.id}
                  className="px-2 py-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between gap-2 font-mono-code text-[10.5px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">{file.path}</div>
                    <div className="text-[9.5px] text-slate-500 truncate">
                      {file.mime} · {(file.sizeBytes / 1024).toFixed(1)} KB · CRC {file.checksum} · via {file.sourceTransport}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewFileId(file.id)}
                      title={isMs ? 'Pratonton fail' : 'Preview file'}
                      className="p-1 rounded border border-[var(--ide-border-subtle)] hover:border-sky-500 cursor-pointer"
                    >
                      <Eye className="w-3 h-3 text-sky-500" />
                    </button>
                    {file.mime.startsWith('image/') && file.dataUrl && (
                      <button
                        type="button"
                        onClick={() => renderVirtualImageToDisplay(file)}
                        title={
                          hasDisplayComp
                            ? isMs
                              ? 'Papar pada Virtual TFT / OLED'
                              : 'Render to Virtual TFT / OLED'
                            : isMs
                            ? 'Tambah/papar pada Virtual TFT'
                            : 'Display on Virtual TFT'
                        }
                        className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[9.5px] font-sans font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Monitor className="w-3 h-3" />
                        <span>TFT</span>
                      </button>
                    )}
                    {file.dataUrl && (
                      <a
                        href={file.dataUrl}
                        download={file.name}
                        className="p-1 rounded border border-[var(--ide-border-subtle)] hover:border-emerald-500 cursor-pointer"
                        title={isMs ? 'Muat turun' : 'Download'}
                      >
                        <Download className="w-3 h-3 text-emerald-500" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteVirtualEsp32File(file.id)}
                      className="p-1 rounded border border-[var(--ide-border-subtle)] hover:border-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3 text-rose-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {previewFile && (
              <div className="lg:col-span-5 p-2 rounded border border-[var(--ide-border-subtle)] bg-slate-950 text-slate-200 flex flex-col items-center justify-center min-h-24">
                {previewFile.mime.startsWith('image/') && previewFile.dataUrl ? (
                  <img
                    src={previewFile.dataUrl}
                    alt={previewFile.name}
                    className="max-h-28 rounded object-contain"
                  />
                ) : (
                  <pre className="w-full max-h-28 overflow-auto font-mono-code text-[10px] text-emerald-300">
                    {previewFile.textContent || `[Binary ${previewFile.sizeBytes} bytes]`}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Honest Capability & Compatibility Matrix */}
      <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
        <div className="flex items-center gap-1.5 font-bold text-[11px]">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>
            {isMs
              ? 'Matriks Ketelusan & Keserasian Virtual ESP32 (SIMULATED / STUB / UNSUPPORTED)'
              : 'Virtual ESP32 Transparency & Capability Matrix (SIMULATED / STUB / UNSUPPORTED)'}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
          {ESP32_CAPABILITY_MATRIX.map((row) => (
            <div
              key={row.subsystem}
              className="p-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-semibold text-[11px] truncate">{row.subsystem}</div>
                <div className="text-[10px] text-slate-500">
                  {isMs ? row.detailMs : row.detailEn}
                </div>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded border font-mono-code text-[9.5px] font-bold shrink-0 ${STATUS_STYLE[row.status]}`}
              >
                {row.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
