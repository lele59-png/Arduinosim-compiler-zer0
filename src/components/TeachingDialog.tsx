import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Cpu,
  GraduationCap,
  Play,
  Usb,
  X,
} from 'lucide-react';
import { getBoardPinReference, getBoardPinReferenceSummary } from '../data/pinReference';
import { useIde } from '../state/useIdeStore';

type TeachingTab = 'PINS' | 'LIBRARIES' | 'WORKFLOW';

export const TeachingDialog: React.FC = () => {
  const {
    state,
    selectedBoard,
    examples,
    setShowTeaching,
    setShowHardwareUpload,
    requestLoadExample,
  } = useIde();

  const [tab, setTab] = useState<TeachingTab>('PINS');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pinFilter, setPinFilter] = useState<'ALL' | 'DIGITAL' | 'PWM' | 'ANALOG' | 'POWER'>('ALL');

  const isMs = state.lang === 'ms';

  const summary = useMemo(() => getBoardPinReferenceSummary(selectedBoard), [selectedBoard]);

  const pinEntries = useMemo(() => {
    const allNames = Array.from(
      new Set([
        '5V',
        '3.3V',
        'VIN',
        'GND',
        ...selectedBoard.digitalPins,
        ...selectedBoard.analogPins,
      ])
    );
    return allNames.map((pin) => getBoardPinReference(selectedBoard, pin));
  }, [selectedBoard]);

  const filteredPins = useMemo(() => {
    if (pinFilter === 'ALL') return pinEntries;
    if (pinFilter === 'POWER') return pinEntries.filter((p) => p.section === 'power');
    if (pinFilter === 'ANALOG') return pinEntries.filter((p) => p.section === 'analog' || p.functions.some((f) => f.startsWith('ADC')));
    if (pinFilter === 'PWM') return pinEntries.filter((p) => p.functions.includes('~PWM'));
    return pinEntries.filter((p) => p.functions.includes('GPIO'));
  }, [pinEntries, pinFilter]);

  if (!state.showTeaching) return null;

  const copySnippet = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[90dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-teal-500" />
            <h2 className="font-bold text-base">
              {isMs ? 'Panduan & Rujukan Kejuruteraan' : 'Learning & Pinout Guide'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowTeaching(false)}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="shrink-0 px-4 py-2 border-b border-[var(--ide-border-subtle)] flex gap-2 overflow-x-auto no-scrollbar text-xs">
          {(
            [
              { id: 'PINS', label: isMs ? 'Rujukan Pin Board' : 'Board Pin Reference', Icon: Cpu },
              { id: 'LIBRARIES', label: isMs ? 'Panduan Library' : 'Library Guides', Icon: BookOpen },
              { id: 'WORKFLOW', label: isMs ? 'Aliran Verify & Upload' : 'Verify & Upload Flow', Icon: Usb },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-semibold shrink-0 cursor-pointer ${
                tab === id
                  ? 'bg-teal-600 text-white'
                  : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {tab === 'PINS' && (
            <>
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5 font-mono-code">
                <div className="font-bold text-sm text-teal-600 dark:text-teal-400">
                  {selectedBoard.name} ({selectedBoard.mcu})
                </div>
                <div>Digital: {summary.digitalList}</div>
                <div>PWM: {summary.outputPwmList}</div>
                <div>Analog: {summary.analogInputList} · {summary.adcResolutionLabel}</div>
                {summary.dacList !== '—' && <div>DAC: {summary.dacList}</div>}
                <div>I2C: {summary.i2cLabel}</div>
                <div>SPI: {summary.spiLabel}</div>
                <div>UART: {summary.uartLabel}</div>
                <div>Power: {summary.powerLabel} · LED_BUILTIN: {summary.ledBuiltinLabel}</div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['ALL', 'DIGITAL', 'PWM', 'ANALOG', 'POWER'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPinFilter(f)}
                    className={`px-2.5 py-1 rounded-md font-mono-code cursor-pointer ${
                      pinFilter === f
                        ? 'bg-teal-600 text-white'
                        : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredPins.map((p) => (
                  <div
                    key={p.pinName}
                    className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold font-mono-code text-teal-600 dark:text-teal-400">
                        {p.pinName} ({p.refCode})
                      </span>
                      <span className="text-[10px] font-mono-code text-slate-400">
                        {p.functions.join(' · ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {isMs ? p.noteMs : p.noteEn}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'LIBRARIES' && (
            <div className="space-y-3">
              {state.libraries
                .filter((l) => l.sampleSnippet)
                .map((lib) => (
                  <div
                    key={lib.id}
                    className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{lib.name}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copySnippet(lib.id, lib.sampleSnippet || '')}
                          className="px-2 py-1 rounded bg-slate-200/70 dark:bg-slate-800/70 flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === lib.id ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === lib.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-slate-500">{isMs ? lib.descriptionMs : lib.descriptionEn}</p>
                    <pre className="p-2 rounded-lg bg-slate-950 text-emerald-300 font-mono-code text-[11px] overflow-x-auto">
                      {lib.sampleSnippet}
                    </pre>
                  </div>
                ))}

              <div className="pt-2 space-y-2">
                <div className="font-bold text-xs uppercase tracking-wider text-slate-500">
                  {isMs ? 'Contoh Interaktif Berkaitan' : 'Related Interactive Examples'}
                </div>
                <div className="flex flex-wrap gap-2">
                  {examples.slice(0, 6).map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => {
                        requestLoadExample(ex);
                        setShowTeaching(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-teal-600/15 hover:bg-teal-600/25 text-teal-600 dark:text-teal-300 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{isMs ? ex.titleMs : ex.titleEn}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'WORKFLOW' && (
            <div className="space-y-3 leading-relaxed">
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
                <h3 className="font-bold text-sm text-teal-500">
                  1. {isMs ? 'Semak & Auto-Litar' : 'Verify & Auto-Circuit'}
                </h3>
                <p className="text-slate-500">
                  {isMs
                    ? 'Tekan butang Semak untuk menyusun kod C++ Arduino ke AST dan memeriksa ralat pin/library. Aktifkan Auto-Litar ON supaya komponen breadboard dijana automatik mengikut pin dalam kod.'
                    : 'Click Verify to parse your Arduino C++ sketch into an AST and check pin/library diagnostics. Keep Auto-Circuit ON to automatically wire breadboard parts matching pins in your code.'}
                </p>
              </div>

              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
                <h3 className="font-bold text-sm text-sky-500">
                  2. {isMs ? 'Simulasi 2D & 3D + Serial Plotter' : '2D & 3D Simulation + Serial Plotter'}
                </h3>
                <p className="text-slate-500">
                  {isMs
                    ? 'Ketik mana-mana dua pin untuk menyambung wayar, atau seret komponen untuk snap pada lubang breadboard. Status NC menandakan pin tidak disambung; apabila disambung anda akan melihat Nod Net, voltan, serta aliran isyarat.'
                    : 'Click any two pins to route a jumper wire, or drag parts to snap onto breadboard holes. NC marks unconnected pins; connected pins display their Net ID, voltage, and live animated signal pulses.'}
                </p>
              </div>

              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                <h3 className="font-bold text-sm text-emerald-500">
                  3. {isMs ? 'Cara Compile & Upload ke Board Asli (Arduino IDE / Web Serial)' : 'How to Compile & Upload to a Real Board'}
                </h3>
                <ol className="list-decimal pl-4 space-y-1 text-slate-500">
                  <li>
                    {isMs
                      ? `Semak kod dahulu dengan butang Semak, dan sahkan board (${selectedBoard.name}) serta sambungan wayar pada panel kod.`
                      : `Verify your sketch first and confirm the detected board (${selectedBoard.name}) and pin wiring shown below the code editor.`}
                  </li>
                  <li>
                    {isMs
                      ? 'Pilihan A (Bridge + Web Serial terus dalam app): Jalankan skrip arduino_bridge.py di PC/Termux, klik "Kompil Penuh (Bridge)", pilih port USB board anda, dan klik "Muat Naik ke Board".'
                      : 'Option A (In-app Bridge + Web Serial): Run arduino_bridge.py on PC/Termux, click "Compile Full (Bridge)", select your USB port, and click "Flash to Board".'}
                  </li>
                  <li>
                    {isMs
                      ? 'Pilihan B (Fail .HEX/.BIN dari Arduino IDE): Di Arduino IDE pilih Sketch → Export Compiled Binary, kemudian muat fail .hex/.bin itu dalam dialog Muat Naik Perkakasan.'
                      : 'Option B (Local .HEX/.BIN): In Arduino IDE choose Sketch → Export Compiled Binary, then load that .hex/.bin inside the Hardware Uploader dialog.'}
                  </li>
                  <li>
                    {isMs
                      ? 'Tip ESP32 asli: Jika proses flash tersekat pada "Connecting...", tekan dan tahan butang BOOT/IO0, tekan butang EN/RESET sekali, kemudian lepas BOOT.'
                      : 'Real ESP32 tip: If flashing stalls at "Connecting...", hold the BOOT/IO0 button, tap EN/RESET once, then release BOOT.'}
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => {
                    setShowTeaching(false);
                    setShowHardwareUpload(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                >
                  <Usb className="w-3.5 h-3.5" />
                  <span>
                    {isMs ? 'Buka Panduan & Muat Naik Board Asli' : 'Open Real Board Uploader & Guide'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
