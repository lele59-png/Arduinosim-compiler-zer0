import React, { useMemo, useState } from 'react';
import {
  Bluetooth,
  BookOpen,
  Check,
  Copy,
  Cpu,
  Gamepad2,
  GraduationCap,
  Laptop,
  Play,
  Smartphone,
  Usb,
  X,
} from 'lucide-react';
import { getBoardPinReference, getBoardPinReferenceSummary } from '../data/pinReference';
import { useIde } from '../state/useIdeStore';

import { LearningCenterView } from './LearningCenterView';

type TeachingTab = 'LEARNING_CENTER' | 'PINS' | 'LIBRARIES' | 'WORKFLOW' | 'BT_REMOTE';

const BT_REMOTE_SAMPLE_SKETCH = `void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
  pinMode(13, OUTPUT);
  pinMode(9, OUTPUT);
}

void loop() {
  int sw = digitalRead(2);      // Dari SW D2 di telefon
  int pot = analogRead(A0);     // Dari POT A0 di telefon (0-1023)
  int pwm = map(pot, 0, 1023, 0, 255);

  digitalWrite(13, sw);         // LED menyala bila SW D2 = HIGH
  analogWrite(9, pwm);          // Kawal kelajuan motor / kecerahan LED

  Serial.print("SW=");
  Serial.print(sw);
  Serial.print(" PWM=");
  Serial.println(pwm);
  delay(80);
}`;

export const TeachingDialog: React.FC = () => {
  const {
    state,
    selectedBoard,
    examples,
    setShowTeaching,
    setShowHardwareUpload,
    setShowBluetoothRemote,
    requestLoadExample,
  } = useIde();

  const [tab, setTab] = useState<TeachingTab>('LEARNING_CENTER');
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
      <div className="w-full max-w-6xl h-[92dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-teal-500" />
            <h2 className="font-bold text-base">
              {isMs
                ? 'Pusat Pembelajaran Kod Arduino & Rujukan Kejuruteraan'
                : 'Arduino Code Learning Center & Pinout Guide'}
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
              { id: 'LEARNING_CENTER', label: isMs ? 'Pusat Pembelajaran Kod' : 'Code Learning Center', Icon: GraduationCap },
              { id: 'PINS', label: isMs ? 'Rujukan Pin Board' : 'Board Pin Reference', Icon: Cpu },
              { id: 'LIBRARIES', label: isMs ? 'Panduan Library' : 'Library Guides', Icon: BookOpen },
              { id: 'WORKFLOW', label: isMs ? 'Aliran Verify & Upload' : 'Verify & Upload Flow', Icon: Usb },
              { id: 'BT_REMOTE', label: isMs ? 'Bluetooth Remote' : 'Bluetooth Remote', Icon: Bluetooth },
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
        <div className={`flex-1 min-h-0 ${tab === 'LEARNING_CENTER' ? 'p-3 sm:p-4 overflow-hidden' : 'overflow-y-auto p-4 space-y-4'} text-xs`}>
          {tab === 'LEARNING_CENTER' && <LearningCenterView />}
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
                  3. {isMs ? 'Cara Compile & Upload ke Board Asli (USB Auto-Detect / EXE)' : 'How to Compile & Upload to a Real Board (USB Auto-Detect)'}
                </h3>
                <ol className="list-decimal pl-4 space-y-1 text-slate-500">
                  <li>
                    {isMs
                      ? `Buka Muat Naik ke Board USB dan pilih jenis board (${selectedBoard.name}) pada Langkah 1.`
                      : `Open USB Board Uploader and choose your board (${selectedBoard.name}) in Step 1.`}
                  </li>
                  <li>
                    {isMs
                      ? 'Sambungkan kabel USB data: port COM/USB board (Arduino/ESP32) akan dikesan secara automatik di Langkah 2 (atau tekan "+ Sambung Port USB" di pelayar).'
                      : 'Plug in your USB data cable: the board COM/USB port auto-detects in Step 2 (or click "+ Grant USB Port" in browser mode).'}
                  </li>
                  <li>
                    {isMs
                      ? 'Tekan "Semak + Compile + Upload" untuk semakan kod, kompil arduino-cli automatik (serta muat naik ke board melalui USB), atau guna pilihan Bridge / fail .HEX/.BIN di bahagian Lanjutan.'
                      : 'Click "Verify + Compile + Upload" for AST verification, automatic arduino-cli build, and USB flashing—or use Bridge / local .HEX/.BIN under Advanced.'}
                  </li>
                  <li>
                    {isMs
                      ? 'Tip ESP32 asli: Pastikan pemacu CP210x / CH340 dipasang di Windows; jika flash tersekat pada "Connecting...", tahan BOOT/IO0, ketik EN/RESET sekali, kemudian lepas BOOT.'
                      : 'Real ESP32 tip: Ensure CP210x / CH340 drivers are installed; if flashing stalls at "Connecting...", hold BOOT/IO0, tap EN/RESET once, then release BOOT.'}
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

          {tab === 'BT_REMOTE' && (
            <div className="space-y-3 leading-relaxed">
              {/* Intro + Direct Launcher */}
              <div className="p-3 rounded-xl border border-sky-500/35 bg-sky-500/10 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-[220px]">
                  <h3 className="font-bold text-sm text-sky-400 flex items-center gap-1.5">
                    <Bluetooth className="w-4 h-4" />
                    <span>
                      {isMs
                        ? 'Sistem Kawalan Jauh Bluetooth Luar Talian (APK ↔ Windows EXE)'
                        : 'Offline Bluetooth Remote System (Android APK ↔ Windows EXE)'}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isMs
                      ? 'Sambungkan telefon Android (Transmitter) ke laptop Windows (Hos Simulasi) melalui Bluetooth Classic RFCOMM SPP atau BLE tanpa internet, lengkap dengan komunikasi dua hala, heartbeat, dan auto-reconnect.'
                      : 'Connect your Android phone (Transmitter) to your Windows laptop (Simulation Host) offline via Bluetooth Classic RFCOMM SPP or BLE with two-way telemetry, heartbeat, and auto-reconnect.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowTeaching(false);
                    setShowBluetoothRemote(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  <span>
                    {isMs ? 'Buka Bluetooth Remote' : 'Open Bluetooth Remote'}
                  </span>
                </button>
              </div>

              {/* Pairing & Connection Steps */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                  <h4 className="font-bold text-xs text-teal-400 flex items-center gap-1.5">
                    <Laptop className="w-3.5 h-3.5" />
                    <span>
                      1. {isMs ? 'Persediaan & Hos Laptop (Windows EXE)' : 'Setup & Laptop Host (Windows EXE)'}
                    </span>
                  </h4>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-400">
                    <li>
                      {isMs
                        ? 'Pair telefon Android dengan PC melalui Settings Windows → Bluetooth & devices.'
                        : 'Pair your Android phone with the PC via Windows Settings → Bluetooth & devices.'}
                    </li>
                    <li>
                      {isMs
                        ? 'Buka Menu Lagi (⋮) → Bluetooth Remote (APK ↔ EXE) dan pilih tab Windows EXE Host.'
                        : 'Open More Menu (⋮) → Bluetooth Remote (APK ↔ EXE) and switch to Windows EXE Host.'}
                    </li>
                    <li>
                      {isMs
                        ? 'Tekan Aktifkan Hos RFCOMM (menyokong berbilang telefon serentak), kemudian tekan Run pada simulasi litar.'
                        : 'Click Start RFCOMM Host (supports multiple phones simultaneously), then click Run on your circuit simulation.'}
                    </li>
                    <li>
                      {isMs
                        ? 'Jika PC menyekat WinRT RFCOMM, guna Sandaran Port COM Bluetooth (Paired) → Segar → pilih COMx telefon.'
                        : 'If Windows blocks WinRT RFCOMM, use Paired Bluetooth COM Fallback → Refresh → select your phone COM port.'}
                    </li>
                  </ol>
                </div>

                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                  <h4 className="font-bold text-xs text-sky-400 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>
                      2. {isMs ? 'Transmitter Telefon (Android APK)' : 'Phone Transmitter (Android APK)'}
                    </span>
                  </h4>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-400">
                    <li>
                      {isMs
                        ? 'Buka Bluetooth Remote (APK ↔ EXE) di telefon → pilih tab APK Transmitter.'
                        : 'Open Bluetooth Remote (APK ↔ EXE) on your phone → select APK Transmitter.'}
                    </li>
                    <li>
                      {isMs
                        ? 'Pilih RFCOMM SPP (utama, paling stabil) atau BLE, dan benarkan kebenaran Bluetooth / Lokasi / Mikrofon.'
                        : 'Choose RFCOMM SPP (primary, most reliable) or BLE, and allow Bluetooth / Location / Microphone permissions.'}
                    </li>
                    <li>
                      {isMs
                        ? 'Tekan Imbas / Paired, pilih nama PC Windows anda, lalu tekan Sambung.'
                        : 'Tap Scan / Paired, pick your Windows PC from the list, and tap Pair / Connect.'}
                    </li>
                    <li>
                      {isMs
                        ? 'Aktifkan Auto-Reconnect untuk menyambung semula automatik jika isyarat terputus seketika.'
                        : 'Enable Auto-Reconnect so the phone recovers automatically after brief signal drops.'}
                    </li>
                  </ol>
                </div>
              </div>

              {/* 3 Operation Modes */}
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                <h4 className="font-bold text-xs text-amber-400 flex items-center gap-1.5">
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span>3. {isMs ? 'Tiga Mod Operasi' : 'Three Operation Modes'}</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-900/30">
                    <div className="font-bold text-teal-300">Remote Control</div>
                    <p className="text-slate-400 mt-0.5">
                      {isMs
                        ? 'Hantar suis, pushbutton, slider PWM, potensiometer & joystick 2D ke litar laptop.'
                        : 'Send virtual switches, buttons, PWM sliders, potentiometer & 2D joystick to the simulation.'}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-900/30">
                    <div className="font-bold text-amber-300">Remote Sensor</div>
                    <p className="text-slate-400 mt-0.5">
                      {isMs
                        ? 'Tekan Mula Sensor untuk menstrim Accelerometer, Gyroscope & Mikrofon (tandakan AudioRecord).'
                        : 'Tap Start Sensors to stream real phone Accelerometer, Gyroscope & Microphone RMS (check AudioRecord).'}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-900/30">
                    <div className="font-bold text-sky-300">Full Remote Lab</div>
                    <p className="text-slate-400 mt-0.5">
                      {isMs
                        ? 'Gabungan penuh kawalan maya + sensor telefon + maklum balas GPIO, suhu & Serial dua hala.'
                        : 'Combines virtual controls, live phone sensors, and bidirectional GPIO, thermal & Serial telemetry.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Pin & Component Mapping Table */}
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                <h4 className="font-bold text-xs text-emerald-400">
                  4. {isMs ? 'Pemetaan Kawalan Telefon → Pin & Komponen Maya' : 'Phone Control → Virtual Pin & Component Mapping'}
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[var(--ide-border-subtle)] text-slate-400">
                        <th className="py-1.5 pr-3 font-semibold">{isMs ? 'Kawalan Telefon' : 'Phone Control'}</th>
                        <th className="py-1.5 pr-3 font-semibold">{isMs ? 'Pin / Komponen' : 'Pin / Component'}</th>
                        <th className="py-1.5 font-semibold">{isMs ? 'Kesan Simulasi' : 'Simulation Effect'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ide-border-subtle)] font-mono-code">
                      <tr>
                        <td className="py-1.5 pr-3 text-sky-300">SW D2 / SW D3</td>
                        <td className="py-1.5 pr-3">Pin 2, 3 + Toggle Switch</td>
                        <td className="py-1.5 font-sans text-slate-400">digitalRead(2/3) HIGH/LOW</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 text-sky-300">BTN D4 / BTN D5</td>
                        <td className="py-1.5 pr-3">Pin 4, 5 + Pushbutton</td>
                        <td className="py-1.5 font-sans text-slate-400">
                          {isMs ? 'Aktif semasa butang ditahan' : 'HIGH while button is held'}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 text-sky-300">PWM D9 / D10</td>
                        <td className="py-1.5 pr-3">Pin 9, 10 (0–255)</td>
                        <td className="py-1.5 font-sans text-slate-400">
                          {isMs ? 'Nilai analog & kawalan motor/PWM' : 'Analog value & motor/PWM speed'}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 text-sky-300">POT A0</td>
                        <td className="py-1.5 pr-3">A0 (0–1023) + Potentiometer</td>
                        <td className="py-1.5 font-sans text-slate-400">analogRead(A0) & knobPct</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 text-sky-300">Joystick 2D</td>
                        <td className="py-1.5 pr-3">A1 (X), A2 (Y), Pin 8 (SW)</td>
                        <td className="py-1.5 font-sans text-slate-400">
                          {isMs ? 'Memacu Joystick KY-023 maya' : 'Drives virtual KY-023 Joystick'}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 text-amber-300">Accel &amp; Gyro</td>
                        <td className="py-1.5 pr-3">MPU6050 (I2C)</td>
                        <td className="py-1.5 font-sans text-slate-400">
                          {isMs ? 'Paksi X/Y/Z sebenar ke kod MPU6050' : 'Real phone X/Y/Z streamed to MPU6050'}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 text-amber-300">Mic RMS</td>
                        <td className="py-1.5 pr-3">Sound Sensor (mic_sound)</td>
                        <td className="py-1.5 font-sans text-slate-400">
                          {isMs ? 'Tahap bunyi 0–100% ke sensor bunyi' : 'Audio level 0–100% to Sound Sensor'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Sample Sketch */}
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-xs text-teal-400">
                    5. {isMs ? 'Contoh Lakaran Ujian Pantas' : 'Quick Test Arduino Sketch'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => copySnippet('bt_remote_sample', BT_REMOTE_SAMPLE_SKETCH)}
                    className="px-2 py-1 rounded bg-slate-200/70 dark:bg-slate-800/70 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === 'bt_remote_sample' ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === 'bt_remote_sample' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono-code text-[11px] overflow-x-auto">
                  {BT_REMOTE_SAMPLE_SKETCH}
                </pre>
              </div>

              {/* Feedback & Troubleshooting */}
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
                <h4 className="font-bold text-xs text-rose-400">
                  6. {isMs ? 'Maklum Balas Dua Hala & Tips Penyelesaian Masalah' : 'Two-Way Telemetry & Troubleshooting Tips'}
                </h4>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-400">
                  <li>
                    {isMs
                      ? 'Telefon memaparkan status pin GPIO (HIGH/LOW/PWM), arus keseluruhan (mA), suhu maksimum (°C), barisan akhir Serial Monitor, serta ping RTT (ms).'
                      : 'The phone receives live GPIO states (HIGH/LOW/PWM), total current (mA), max temperature (°C), Serial Monitor tail, and heartbeat RTT (ms).'}
                  </li>
                  <li>
                    {isMs
                      ? 'Ujian 1 peranti: Tekan butang Suntik Ke Sim Tempatan pada tetingkap transmitter untuk menguji kawalan terus pada peranti yang sama.'
                      : 'Single-device test: Tap Inject Local Sim on the transmitter panel to test virtual inputs locally without a second device.'}
                  </li>
                  <li>
                    {isMs
                      ? 'Tiada perubahan pada litar? Pastikan simulasi Windows EXE sedang berjalan (Run) dan pilih mod Full Remote Lab.'
                      : 'No response in circuit? Confirm the Windows EXE simulation is running (Run) and mode is set to Full Remote Lab.'}
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
