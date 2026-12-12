import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { resolveComponentLabels } from '../sim/componentLabels';
import { getComponentSimCapability } from '../sim/autoComponentFactory';
import { useIde } from '../state/useIdeStore';
import type { ComponentParams } from '../types/models';
import { drawComponentPreview } from './componentArtworkCanvas';

interface ComponentPropertiesModalProps {
  componentId: string;
  onClose: () => void;
  onDeleted?: () => void;
}

const LED_COLOR_PRESETS: Array<{ labelEn: string; labelMs: string; hex: string; vf: number }> = [
  { labelEn: 'Red', labelMs: 'Merah', hex: '#ef4444', vf: 2.0 },
  { labelEn: 'Green', labelMs: 'Hijau', hex: '#22c55e', vf: 2.1 },
  { labelEn: 'Blue', labelMs: 'Biru', hex: '#3b82f6', vf: 3.0 },
  { labelEn: 'Yellow', labelMs: 'Kuning', hex: '#eab308', vf: 2.1 },
  { labelEn: 'Orange', labelMs: 'Oren', hex: '#f97316', vf: 2.0 },
  { labelEn: 'White', labelMs: 'Putih', hex: '#f8fafc', vf: 3.1 },
  { labelEn: 'Cyan', labelMs: 'Sian', hex: '#06b6d4', vf: 3.0 },
  { labelEn: 'Purple', labelMs: 'Ungu', hex: '#a855f7', vf: 3.2 },
];

const RESISTOR_PRESETS = [100, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000, 1000000];

const EIA_BAND_COLORS = [
  { hex: '#111827', name: 'Black' },
  { hex: '#78350f', name: 'Brown' },
  { hex: '#dc2626', name: 'Red' },
  { hex: '#f97316', name: 'Orange' },
  { hex: '#facc15', name: 'Yellow' },
  { hex: '#16a34a', name: 'Green' },
  { hex: '#2563eb', name: 'Blue' },
  { hex: '#9333ea', name: 'Violet' },
  { hex: '#64748b', name: 'Grey' },
  { hex: '#f8fafc', name: 'White' },
];

function computeEiaBands(ohms: number) {
  const safe = Math.max(1, Math.round(ohms));
  const str = String(safe);
  const d1 = Math.min(9, Math.max(0, Number(str[0] || 2)));
  const d2 = Math.min(9, Math.max(0, Number(str[1] || 0)));
  const mult = Math.max(0, Math.min(7, str.length - 2));
  return [
    EIA_BAND_COLORS[d1],
    EIA_BAND_COLORS[d2],
    EIA_BAND_COLORS[mult],
    { hex: '#eab308', name: 'Gold (±5%)' },
  ];
}

function formatOhms(ohms: number): string {
  if (ohms >= 1_000_000) {
    const v = ohms / 1_000_000;
    return `${Number.isInteger(v) ? v : v.toFixed(2)} MΩ`;
  }
  if (ohms >= 1000) {
    const v = ohms / 1000;
    return `${Number.isInteger(v) ? v : v.toFixed(2)} kΩ`;
  }
  return `${ohms} Ω`;
}

function splitOhmsUnit(ohms: number): { value: number; unit: 1 | 1000 | 1000000 } {
  if (ohms >= 1_000_000) {
    return { value: Number((ohms / 1_000_000).toFixed(3)), unit: 1000000 };
  }
  if (ohms >= 1000) {
    return { value: Number((ohms / 1000).toFixed(3)), unit: 1000 };
  }
  return { value: ohms, unit: 1 };
}

const KNOWN_HANDLED_KEYS: Record<string, string[]> = {
  led: ['color', 'forwardVoltage'],
  custom_led: ['color', 'forwardVoltage'],
  led_rgb: ['commonCathode', 'commonAnode'],
  neopixel: ['color'],
  neopixel_strip: ['stripCount', 'color'],
  led_matrix_8x8: ['color'],
  tm1637_4digit: ['color'],
  laser_ky008: ['color'],
  resistor: ['resistanceOhm'],
  inductor: ['inductanceUh'],
  potentiometer: ['maxOhm', 'knobPct'],
  capacitor: ['capacitanceUf', 'voltageRating', 'polarized'],
  diode: ['forwardVoltage'],
  diode_zener: ['forwardVoltage', 'zenerVoltage'],
  transistor: ['gainHfe'],
  transistor_pnp: ['gainHfe'],
  mosfet: ['vgsThreshold'],
  voltage_reg_7805: ['outputVoltage'],
  ic_74hc595: [],
  sd_card_module: [],
  pushbutton: ['activeLow'],
  toggleswitch: ['toggled'],
  dip_switch_4: ['dipMask'],
  tilt_switch: ['toggled'],
  joystick_ky023: ['joyX', 'joyY'],
  rotary_encoder: ['rotaryPosition'],
  buzzer: ['active', 'defaultFreqHz', 'freqHz'],
  servo: ['minAngle', 'maxAngle'],
  dc_motor: ['maxRpm'],
  stepper: ['stepsPerRev'],
  relay: ['activeHigh'],
  ultrasonic: ['maxDistanceCm', 'noiseCm', 'distanceCm'],
  ldr: ['lightPct'],
  dht11: ['temperatureC', 'humidityPct'],
  dht22: ['temperatureC', 'humidityPct'],
  ds18b20: ['temperatureC'],
  bme280: ['address', 'temperatureC', 'humidityPct', 'pressureHpa'],
  bh1750: ['address', 'lux'],
  rtc_ds3231: ['address', 'rtcYear', 'rtcMonth', 'rtcDay', 'rtcHour', 'rtcMinute', 'rtcSecond'],
  gps_neo6m: ['baudRate', 'latitude', 'longitude', 'speedKmh', 'satellites'],
  soil_moisture: ['moisturePct'],
  water_level: ['waterLevelPct'],
  gas_mq2: ['gasPpm'],
  ir_obstacle: ['obstacleDetected', 'activeLow'],
  flame_sensor: ['flameDetected'],
  hall_sensor: ['magneticDetected'],
  lcd_i2c: ['address', 'cols', 'rows'],
  lcd_parallel: ['cols', 'rows'],
  oled_ssd1306: ['address', 'widthPx', 'heightPx'],
  tft_ili9341: ['widthPx', 'heightPx'],
  mpu6050: ['address'],
  seven_seg: ['commonCathode', 'commonAnode'],
  rfid_rc522: ['uid'],
  ir_receiver: ['protocol'],
  battery: ['voltage'],
  power_supply: ['railVoltage'],
  bluetooth_hc05: ['baudRate'],
  wifi_esp01: ['baudRate'],
  gsm_sim800l: ['baudRate', 'gsmOperator', 'gsmSignalRssi'],
  lora_sx1278: ['loraFreqMhz', 'loraRssi'],
  battery_lipo: ['voltage', 'capacityMah', 'batteryPct', 'internalResistanceOhm'],
  pir: ['motionDetected'],
  touch_ttp223: ['activeHigh'],
  mic_sound: ['soundLevelPct', 'soundThresholdPct'],
};

export const ComponentPropertiesModal: React.FC<ComponentPropertiesModalProps> = ({
  componentId,
  onClose,
  onDeleted,
}) => {
  const {
    state,
    updateComponentParams,
    updateComponentLabel,
    updateComponentRuntime,
    transformComponent,
    rotateComponent,
    snapComponentToHole,
    removeComponent,
    repairComponent,
    injectGsmSms,
    injectLoraRx,
  } = useIde();

  const comp = useMemo(
    () => state.components.find((c) => c.instanceId === componentId) ?? null,
    [componentId, state.components]
  );
  const def = useMemo(
    () => (comp ? state.definitions.find((d) => d.id === comp.defId) ?? null : null),
    [comp, state.definitions]
  );

  const isMs = state.lang === 'ms';
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState(0);

  const currentOhms = Number(
    comp?.params.resistanceOhm ?? def?.params.resistanceOhm ?? 220
  );
  const initialSplit = splitOhmsUnit(currentOhms);
  const [resValueStr, setResValueStr] = useState(String(initialSplit.value));
  const [resUnit, setResUnit] = useState<1 | 1000 | 1000000>(initialSplit.unit);

  const resolvedLabel = useMemo(() => {
    if (!comp) return '';
    return resolveComponentLabels(state.components, state.definitions).get(comp.instanceId) ?? '';
  }, [comp, state.components, state.definitions]);
  const [labelDraft, setLabelDraft] = useState(resolvedLabel);

  useEffect(() => {
    setLabelDraft(resolvedLabel);
  }, [componentId, resolvedLabel]);

  useEffect(() => {
    const sp = splitOhmsUnit(currentOhms);
    setResValueStr(String(sp.value));
    setResUnit(sp.unit);
  }, [componentId, currentOhms]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !comp || !def) return;
    const width = 72;
    const height = 56;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawComponentPreview(
      ctx,
      def,
      width,
      height,
      () => setImgTick((n) => n + 1),
      comp.params
    );
  }, [comp, def, imgTick]);

  if (!comp || !def) return null;

  const mergedParams: ComponentParams = { ...def.params, ...comp.params };
  const model = def.model;

  const commitResistance = (rawVal: string, unit: 1 | 1000 | 1000000) => {
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num <= 0) return;
    const ohms = Math.max(1, Math.min(100_000_000, Math.round(num * unit)));
    updateComponentParams(comp.instanceId, { resistanceOhm: ohms });
  };

  const resetDefaults = () => {
    updateComponentParams(comp.instanceId, { ...def.params });
    transformComponent(comp.instanceId, { rotation: 0, scale: 1, snapIfAligned: true });
  };

  const ledColor = String(mergedParams.color ?? '#ef4444');
  const forwardVoltage = Number(mergedParams.forwardVoltage ?? (model === 'diode' ? 0.7 : 2.0));
  const eiaBands = computeEiaBands(currentOhms);
  const rotationNorm = Math.round(((comp.rotation ?? 0) % 360 + 360) % 360);
  const scalePct = Math.round((comp.scale ?? 1) * 100);

  const handledKeys = new Set(KNOWN_HANDLED_KEYS[model] ?? []);
  const extraParamEntries = Object.entries(mergedParams).filter(
    ([k, v]) => !handledKeys.has(k) && v !== undefined && v !== null && typeof v !== 'object'
  );
  const simCapabilityInfo = getComponentSimCapability(def);
  const simCapability = simCapabilityInfo.capability;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isMs ? 'Sifat Komponen' : 'Component Properties'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88vh] rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        {/* Header with Live Component Preview */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-[72px] h-[56px] rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] flex items-center justify-center shrink-0">
              <canvas
                ref={previewCanvasRef}
                style={{ width: 72, height: 56 }}
                className="block"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                {resolvedLabel && (
                  <span className="px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-500/35 text-teal-600 dark:text-teal-300 font-mono-code font-bold text-[11px] shrink-0">
                    {resolvedLabel}
                  </span>
                )}
                <h2 className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {isMs ? def.nameMs : def.name}
                </h2>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono-code text-[10.5px] text-slate-500 dark:text-slate-400">
                <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 uppercase">
                  {def.category}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded font-semibold uppercase ${
                    simCapability === 'SIMULATED'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : simCapability === 'VISUAL_ONLY'
                      ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {simCapability === 'SIMULATED'
                    ? isMs
                      ? 'DISIMULASI'
                      : 'SIMULATED'
                    : simCapability === 'VISUAL_ONLY'
                    ? isMs
                      ? 'VISUAL SAHAJA'
                      : 'VISUAL ONLY'
                    : isMs
                    ? 'PERKAKASAN SEBENAR'
                    : 'HARDWARE ONLY'}
                </span>
                {def.isAutoGenerated && (
                  <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 font-semibold">
                    AUTO
                  </span>
                )}
                <span>
                  {comp.runtimeState.voltageDrop.toFixed(2)}V · {comp.runtimeState.currentMa.toFixed(1)} mA
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={resetDefaults}
              title={isMs ? 'Set semula nilai asal' : 'Reset to defaults'}
              className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">{isMs ? 'Asal' : 'Reset'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isMs ? 'Tutup' : 'Close'}
              className="w-7 h-7 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800/60 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Properties Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {(simCapability !== 'SIMULATED' || def.isAutoGenerated) && (
            <div
              className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                simCapability === 'HARDWARE_ONLY'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-200'
                  : simCapability === 'VISUAL_ONLY'
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-200'
                  : 'border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-200'
              }`}
            >
              {isMs
                ? def.capabilityNoteMs || simCapabilityInfo.noteMs
                : def.capabilityNoteEn || simCapabilityInfo.noteEn}
            </div>
          )}

          {/* Component Designator Label */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Tag className="w-3.5 h-3.5 text-teal-500" />
              <span>{isMs ? 'Label Komponen' : 'Component Label'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={18}
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                onBlur={() => updateComponentLabel(comp.instanceId, labelDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    updateComponentLabel(comp.instanceId, labelDraft);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                placeholder={resolvedLabel || 'U1'}
                className="w-28 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
              />
              <button
                type="button"
                onClick={() => updateComponentLabel(comp.instanceId, '')}
                title={isMs ? 'Jana label automatik' : 'Auto-assign next label'}
                className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 text-[11px] font-medium cursor-pointer"
              >
                Auto
              </button>
            </div>
          </div>

          {/* LED & Custom LED */}
          {(model === 'led' || model === 'custom_led') && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Warna LED & Voltan Hadapan' : 'LED Color & Forward Voltage'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {LED_COLOR_PRESETS.map((preset) => {
                  const active = ledColor.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() =>
                        updateComponentParams(comp.instanceId, {
                          color: preset.hex,
                          forwardVoltage: preset.vf,
                        })
                      }
                      className={`px-2 py-1.5 rounded-md border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                        active
                          ? 'border-teal-500 bg-teal-500/15 text-teal-600 dark:text-teal-300 font-semibold'
                          : 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-slate-400'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-slate-500/40"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span className="truncate">{isMs ? preset.labelMs : preset.labelEn}</span>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">
                    {isMs ? 'Warna Tersuai' : 'Custom Color'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-code text-[11px] text-slate-500">{ledColor}</span>
                    <input
                      type="color"
                      value={ledColor}
                      onChange={(e) =>
                        updateComponentParams(comp.instanceId, { color: e.target.value })
                      }
                      className="w-8 h-7 rounded border border-[var(--ide-border-subtle)] bg-transparent cursor-pointer"
                    />
                  </div>
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">
                    {isMs ? 'Voltan Hadapan (Vf)' : 'Forward Voltage (Vf)'}
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0.5}
                      max={5}
                      step={0.1}
                      value={forwardVoltage}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) {
                          updateComponentParams(comp.instanceId, {
                            forwardVoltage: Math.max(0.5, Math.min(5, v)),
                          });
                        }
                      }}
                      className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                    />
                    <span className="text-slate-500">V</span>
                  </div>
                </label>
              </div>
            </div>
          )}

          {/* RGB LED */}
          {model === 'led_rgb' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Konfigurasi Pin Sepunya RGB LED' : 'RGB LED Pin Configuration'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  {
                    cathode: true,
                    labelEn: 'Common Cathode (−)',
                    labelMs: 'Katod Sepunya (−)',
                  },
                  {
                    cathode: false,
                    labelEn: 'Common Anode (+)',
                    labelMs: 'Anod Sepunya (+)',
                  },
                ].map((opt) => {
                  const active = (mergedParams.commonCathode !== false) === opt.cathode;
                  return (
                    <button
                      key={String(opt.cathode)}
                      type="button"
                      onClick={() =>
                        updateComponentParams(comp.instanceId, { commonCathode: opt.cathode })
                      }
                      className={`py-2 px-3 rounded-md border font-semibold text-center leading-tight cursor-pointer ${
                        active
                          ? 'bg-teal-600 border-teal-500 text-white'
                          : 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500'
                      }`}
                    >
                      {isMs ? opt.labelMs : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* NeoPixel */}
          {model === 'neopixel' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Warna Lalai NeoPixel' : 'NeoPixel Accent Color'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {LED_COLOR_PRESETS.map((preset) => {
                  const active = ledColor.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => updateComponentParams(comp.instanceId, { color: preset.hex })}
                      style={{ backgroundColor: preset.hex }}
                      title={isMs ? preset.labelMs : preset.labelEn}
                      className={`w-6 h-6 rounded-full border border-slate-500/40 cursor-pointer ${
                        active ? 'ring-2 ring-teal-400 scale-110' : 'opacity-85 hover:opacity-100'
                      }`}
                    />
                  );
                })}
                <input
                  type="color"
                  value={ledColor}
                  onChange={(e) =>
                    updateComponentParams(comp.instanceId, { color: e.target.value })
                  }
                  className="w-8 h-7 rounded border border-[var(--ide-border-subtle)] bg-transparent cursor-pointer ml-auto"
                />
              </div>
            </div>
          )}

          {/* Resistor */}
          {model === 'resistor' && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Nilai Rintangan' : 'Resistance Value'}
                </span>
                <span className="font-mono-code font-bold text-teal-600 dark:text-teal-400">
                  {formatOhms(currentOhms)}
                </span>
              </div>

              {/* Live 4-Band EIA Color Code Strip */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                <div className="flex items-center gap-2">
                  <div className="w-24 h-6 rounded bg-[#e7cfa0] border border-amber-900/50 flex items-center justify-between px-2.5">
                    <div className="flex items-center gap-1.5">
                      {eiaBands.slice(0, 3).map((b, i) => (
                        <span
                          key={i}
                          className="w-2 h-5 rounded-[1px]"
                          style={{ backgroundColor: b.hex }}
                          title={b.name}
                        />
                      ))}
                    </div>
                    <span
                      className="w-1.5 h-5 rounded-[1px]"
                      style={{ backgroundColor: eiaBands[3].hex }}
                      title={eiaBands[3].name}
                    />
                  </div>
                </div>
                <span className="font-mono-code text-[10.5px] text-slate-500 truncate">
                  {eiaBands.map((b) => b.name.split(' ')[0]).join(' · ')}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {RESISTOR_PRESETS.map((ohm) => (
                  <button
                    key={ohm}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { resistanceOhm: ohm })}
                    className={`px-2 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      currentOhms === ohm
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500'
                    }`}
                  >
                    {formatOhms(ohm).replace(' ', '')}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={resValueStr}
                  onChange={(e) => {
                    setResValueStr(e.target.value);
                    commitResistance(e.target.value, resUnit);
                  }}
                  className="flex-1 h-8 px-2.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                />
                <select
                  value={resUnit}
                  onChange={(e) => {
                    const nextUnit = Number(e.target.value) as 1 | 1000 | 1000000;
                    setResUnit(nextUnit);
                    commitResistance(resValueStr, nextUnit);
                  }}
                  className="h-8 px-2.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs cursor-pointer"
                >
                  <option value={1}>Ω</option>
                  <option value={1000}>kΩ</option>
                  <option value={1000000}>MΩ</option>
                </select>
              </div>
            </div>
          )}

          {/* Potentiometer */}
          {model === 'potentiometer' && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Tetapan Potensiometer' : 'Potentiometer Settings'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[1000, 5000, 10000, 50000, 100000].map((ohm) => (
                  <button
                    key={ohm}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { maxOhm: ohm })}
                    className={`px-2 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.maxOhm ?? 10000) === ohm
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500'
                    }`}
                  >
                    {ohm >= 1000 ? `${ohm / 1000}kΩ` : `${ohm}Ω`}
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-300">
                  {isMs ? 'Rintangan Maksimum (Ω)' : 'Max Resistance (Ω)'}
                </span>
                <input
                  type="number"
                  min={100}
                  max={1000000}
                  step={100}
                  value={Number(mergedParams.maxOhm ?? 10000)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) {
                      updateComponentParams(comp.instanceId, { maxOhm: Math.round(v) });
                    }
                  }}
                  className="w-28 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>{isMs ? 'Kedudukan Tombol' : 'Wiper Position'}</span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.knobPct)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comp.runtimeState.knobPct}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      knobPct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-teal-500"
                />
              </label>
            </div>
          )}

          {/* Capacitor */}
          {model === 'capacitor' && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Sifat Kapasitor' : 'Capacitor Specifications'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[0.1, 1, 10, 47, 100, 470, 1000].map((uf) => (
                  <button
                    key={uf}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { capacitanceUf: uf })}
                    className={`px-2 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.capacitanceUf ?? 100) === uf
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500'
                    }`}
                  >
                    {uf < 1 ? `${Math.round(uf * 1000)}nF` : `${uf}µF`}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">
                    {isMs ? 'Kapasitans (µF)' : 'Capacitance (µF)'}
                  </span>
                  <input
                    type="number"
                    min={0.001}
                    step="any"
                    value={Number(mergedParams.capacitanceUf ?? 100)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        updateComponentParams(comp.instanceId, { capacitanceUf: v });
                      }
                    }}
                    className="w-24 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">
                    {isMs ? 'Kadaran Voltan (V)' : 'Voltage Rating (V)'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={Number(mergedParams.voltageRating ?? 25)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 1) {
                        updateComponentParams(comp.instanceId, { voltageRating: Math.round(v) });
                      }
                    }}
                    className="w-24 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { pol: true, labelEn: 'Polarized (Electrolytic)', labelMs: 'Berkutub (Elektrolit)' },
                  { pol: false, labelEn: 'Non-Polarized (Ceramic)', labelMs: 'Tidak Berkutub (Seramik)' },
                ].map((opt) => {
                  const active = Boolean(mergedParams.polarized) === opt.pol;
                  return (
                    <button
                      key={String(opt.pol)}
                      type="button"
                      onClick={() => updateComponentParams(comp.instanceId, { polarized: opt.pol })}
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-medium text-center leading-tight cursor-pointer ${
                        active
                          ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {isMs ? opt.labelMs : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Diode & Zener Diode */}
          {(model === 'diode' || model === 'diode_zener') && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {model === 'diode_zener'
                  ? isMs
                    ? 'Voltan Zener & Hadapan'
                    : 'Zener Breakdown & Forward Voltage'
                  : isMs
                  ? 'Voltan Hadapan Diod'
                  : 'Diode Forward Voltage'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { vf: 0.3, label: '0.3V Schottky' },
                  { vf: 0.7, label: '0.7V Silicon (1N4007)' },
                ].map((opt) => (
                  <button
                    key={opt.vf}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { forwardVoltage: opt.vf })}
                    className={`px-2.5 py-1 rounded border font-mono-code text-[11px] cursor-pointer ${
                      Math.abs(forwardVoltage - opt.vf) < 0.05
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <input
                  type="number"
                  min={0.1}
                  max={3}
                  step={0.05}
                  value={forwardVoltage}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0) {
                      updateComponentParams(comp.instanceId, { forwardVoltage: v });
                    }
                  }}
                  className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right ml-auto"
                />
                <span className="text-slate-500">V</span>
              </div>
              {model === 'diode_zener' && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-slate-500">Vz:</span>
                  {[3.3, 4.7, 5.1, 12.0].map((vz) => (
                    <button
                      key={vz}
                      type="button"
                      onClick={() => updateComponentParams(comp.instanceId, { zenerVoltage: vz })}
                      className={`px-2 py-1 rounded border font-mono-code text-[11px] cursor-pointer ${
                        Math.abs(Number(mergedParams.zenerVoltage ?? 5.1) - vz) < 0.05
                          ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {vz}V
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Inductor */}
          {model === 'inductor' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Nilai Induktans (µH)' : 'Inductance (µH)'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[10, 47, 100, 470, 1000].map((uh) => (
                  <button
                    key={uh}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { inductanceUh: uh })}
                    className={`px-2 py-1 rounded border font-mono-code text-[11px] cursor-pointer ${
                      Number(mergedParams.inductanceUh ?? 100) === uh
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {uh}µH
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={Number(mergedParams.inductanceUh ?? 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) {
                      updateComponentParams(comp.instanceId, { inductanceUh: v });
                    }
                  }}
                  className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right ml-auto"
                />
              </div>
            </div>
          )}

          {/* Transistor NPN / PNP */}
          {(model === 'transistor' || model === 'transistor_pnp') && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Gandaan Arus (hFE)' : 'DC Current Gain (hFE)'}
                </span>
                <input
                  type="number"
                  min={10}
                  max={1000}
                  step={10}
                  value={Number(mergedParams.gainHfe ?? 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) {
                      updateComponentParams(comp.instanceId, { gainHfe: Math.round(v) });
                    }
                  }}
                  className="w-24 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                />
              </label>
            </div>
          )}

          {/* MOSFET */}
          {model === 'mosfet' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Ambang Pintu (Vgs)' : 'Gate Threshold (Vgs)'}
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0.5}
                    max={6}
                    step={0.1}
                    value={Number(mergedParams.vgsThreshold ?? 1.8)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        updateComponentParams(comp.instanceId, { vgsThreshold: v });
                      }
                    }}
                    className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                  <span className="text-slate-500">V</span>
                </div>
              </label>
            </div>
          )}

          {/* Pushbutton & Touch Sensor */}
          {(model === 'pushbutton' || model === 'touch_ttp223') && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Kekutuban Isyarat' : 'Trigger Polarity'}
              </div>
              {model === 'pushbutton' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { val: true, labelEn: 'Active Low (Pull-Up)', labelMs: 'Aktif Rendah (Pull-Up)' },
                    { val: false, labelEn: 'Active High (Pull-Down)', labelMs: 'Aktif Tinggi (Pull-Down)' },
                  ].map((opt) => {
                    const active = (mergedParams.activeLow !== false) === opt.val;
                    return (
                      <button
                        key={String(opt.val)}
                        type="button"
                        onClick={() => updateComponentParams(comp.instanceId, { activeLow: opt.val })}
                        className={`py-1.5 px-2 rounded-md border text-[11px] font-medium text-center leading-tight cursor-pointer ${
                          active
                            ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                            : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {isMs ? opt.labelMs : opt.labelEn}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { val: true, labelEn: 'Active High', labelMs: 'Aktif Tinggi' },
                    { val: false, labelEn: 'Active Low', labelMs: 'Aktif Rendah' },
                  ].map((opt) => {
                    const active = (mergedParams.activeHigh !== false) === opt.val;
                    return (
                      <button
                        key={String(opt.val)}
                        type="button"
                        onClick={() => updateComponentParams(comp.instanceId, { activeHigh: opt.val })}
                        className={`py-1.5 px-2 rounded-md border text-[11px] font-medium text-center leading-tight cursor-pointer ${
                          active
                            ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                            : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {isMs ? opt.labelMs : opt.labelEn}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Toggle Switch & Tilt Switch */}
          {(model === 'toggleswitch' || model === 'tilt_switch') && (
            <div className="flex items-center justify-between rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {model === 'tilt_switch'
                  ? isMs
                    ? 'Keadaan Condong'
                    : 'Tilt State'
                  : isMs
                  ? 'Keadaan Suis'
                  : 'Switch Position'}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateComponentRuntime(comp.instanceId, (rt) => ({
                    ...rt,
                    toggled: !rt.toggled,
                  }))
                }
                className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                  comp.runtimeState.toggled
                    ? 'bg-teal-600 text-white'
                    : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                }`}
              >
                {model === 'tilt_switch'
                  ? comp.runtimeState.toggled
                    ? isMs
                      ? 'TERCONDONG'
                      : 'TILTED'
                    : isMs
                    ? 'TEGAK'
                    : 'UPRIGHT'
                  : comp.runtimeState.toggled
                  ? 'ON (R)'
                  : 'OFF (L)'}
              </button>
            </div>
          )}

          {/* 4-Way DIP Switch */}
          {model === 'dip_switch_4' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Saluran Suis DIP (1–4)' : 'DIP Switch Channels (1–4)'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[0, 1, 2, 3].map((idx) => {
                  const dips = comp.runtimeState.dipStates ?? [false, false, false, false];
                  const active = Boolean(dips[idx]);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        updateComponentRuntime(comp.instanceId, (rt) => {
                          const next = [...(rt.dipStates ?? [false, false, false, false])];
                          next[idx] = !next[idx];
                          return { ...rt, dipStates: next };
                        })
                      }
                      className={`py-2 rounded-md border font-mono-code font-bold cursor-pointer ${
                        active
                          ? 'bg-teal-600 border-teal-500 text-white'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      SW{idx + 1}: {active ? 'ON' : 'OFF'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Joystick KY-023 */}
          {model === 'joystick_ky023' && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Kawalan Joystick XY' : 'Joystick XY Controls'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      joyX: 50,
                      joyY: 50,
                    }))
                  }
                  className="px-2 py-0.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] cursor-pointer"
                >
                  {isMs ? 'Tengah' : 'Center'}
                </button>
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>VRX (X)</span>
                  <span className="font-mono-code font-semibold">{Math.round(comp.runtimeState.joyX ?? 50)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(comp.runtimeState.joyX ?? 50)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      joyX: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-teal-500"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>VRY (Y)</span>
                  <span className="font-mono-code font-semibold">{Math.round(comp.runtimeState.joyY ?? 50)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(comp.runtimeState.joyY ?? 50)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      joyY: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  updateComponentRuntime(comp.instanceId, (rt) => ({
                    ...rt,
                    pressed: !rt.pressed,
                  }))
                }
                className={`w-full py-1.5 rounded-md font-semibold cursor-pointer ${
                  comp.runtimeState.pressed
                    ? 'bg-teal-600 text-white'
                    : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                }`}
              >
                SW: {comp.runtimeState.pressed ? 'PRESSED' : 'RELEASED'}
              </button>
            </div>
          )}

          {/* Rotary Encoder KY-040 */}
          {model === 'rotary_encoder' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Putaran Pengekod' : 'Encoder Position'}
                </span>
                <span className="font-mono-code font-bold text-teal-500">
                  {comp.runtimeState.rotaryPos ?? 0}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => {
                      const next = (rt.rotaryPos ?? 0) - 1;
                      const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
                      const [pa, pb] = phases[((next % 4) + 4) % 4];
                      return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
                    })
                  }
                  className="flex-1 py-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] font-semibold cursor-pointer"
                >
                  ↺ CCW (-1)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => {
                      const next = (rt.rotaryPos ?? 0) + 1;
                      const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
                      const [pa, pb] = phases[((next % 4) + 4) % 4];
                      return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
                    })
                  }
                  className="flex-1 py-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] font-semibold cursor-pointer"
                >
                  CW (+1) ↻
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      pressed: !rt.pressed,
                    }))
                  }
                  className={`px-3 py-1.5 rounded font-semibold cursor-pointer ${
                    comp.runtimeState.pressed
                      ? 'bg-teal-600 text-white'
                      : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                  }`}
                >
                  SW
                </button>
              </div>
            </div>
          )}

          {/* Buzzer */}
          {model === 'buzzer' && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Mod & Frekuensi Buzzer' : 'Buzzer Type & Frequency'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { activeVal: true, labelEn: 'Active (Self-Tone)', labelMs: 'Aktif (Nada Terbina)' },
                  { activeVal: false, labelEn: 'Passive (PWM / tone)', labelMs: 'Pasif (PWM / tone)' },
                ].map((opt) => {
                  const isActive = Boolean(mergedParams.active) === opt.activeVal;
                  return (
                    <button
                      key={String(opt.activeVal)}
                      type="button"
                      onClick={() => updateComponentParams(comp.instanceId, { active: opt.activeVal })}
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-medium text-center leading-tight cursor-pointer ${
                        isActive
                          ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {isMs ? opt.labelMs : opt.labelEn}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[440, 1000, 2000, 2400, 4000].map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { defaultFreqHz: hz })}
                    className={`px-2 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.defaultFreqHz ?? 2000) === hz
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {hz} Hz
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-300">
                  {isMs ? 'Frekuensi Lalai (Hz)' : 'Default Frequency (Hz)'}
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={50}
                    max={15000}
                    step={50}
                    value={Number(mergedParams.defaultFreqHz ?? 2000)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 50) {
                        updateComponentParams(comp.instanceId, { defaultFreqHz: Math.round(v) });
                      }
                    }}
                    className="w-24 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                  <span className="text-slate-500">Hz</span>
                </div>
              </label>
            </div>
          )}

          {/* Servo */}
          {model === 'servo' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Had Sudut Servo' : 'Servo Angle Range'}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">Min (°)</span>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={Number(mergedParams.minAngle ?? 0)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) {
                        updateComponentParams(comp.instanceId, { minAngle: Math.max(0, v) });
                      }
                    }}
                    className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">Max (°)</span>
                  <input
                    type="number"
                    min={15}
                    max={360}
                    value={Number(mergedParams.maxAngle ?? 180)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) {
                        updateComponentParams(comp.instanceId, { maxAngle: Math.min(360, v) });
                      }
                    }}
                    className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                </label>
              </div>
            </div>
          )}

          {/* DC Motor */}
          {model === 'dc_motor' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Kelajuan Maksimum Motor DC' : 'DC Motor Max Speed'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[120, 240, 500, 1000].map((rpm) => (
                  <button
                    key={rpm}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { maxRpm: rpm })}
                    className={`px-2 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.maxRpm ?? 240) === rpm
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {rpm} RPM
                  </button>
                ))}
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={Number(mergedParams.maxRpm ?? 240)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 10) {
                      updateComponentParams(comp.instanceId, { maxRpm: Math.round(v) });
                    }
                  }}
                  className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right ml-auto"
                />
              </div>
            </div>
          )}

          {/* Stepper */}
          {model === 'stepper' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Langkah Per Pusingan' : 'Steps per Revolution'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[200, 512, 2048, 4096].map((steps) => (
                  <button
                    key={steps}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { stepsPerRev: steps })}
                    className={`px-2 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.stepsPerRev ?? 2048) === steps
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {steps}
                  </button>
                ))}
                <input
                  type="number"
                  min={4}
                  max={20000}
                  value={Number(mergedParams.stepsPerRev ?? 2048)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 4) {
                      updateComponentParams(comp.instanceId, { stepsPerRev: Math.round(v) });
                    }
                  }}
                  className="w-24 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right ml-auto"
                />
              </div>
            </div>
          )}

          {/* Relay */}
          {model === 'relay' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Mod Picu Relay' : 'Relay Trigger Mode'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { val: true, labelEn: 'Active High (HIGH = ON)', labelMs: 'Aktif Tinggi (HIGH = ON)' },
                  { val: false, labelEn: 'Active Low (LOW = ON)', labelMs: 'Aktif Rendah (LOW = ON)' },
                ].map((opt) => {
                  const active = (mergedParams.activeHigh !== false) === opt.val;
                  return (
                    <button
                      key={String(opt.val)}
                      type="button"
                      onClick={() => updateComponentParams(comp.instanceId, { activeHigh: opt.val })}
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer ${
                        active
                          ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {isMs ? opt.labelMs : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ultrasonic Sensor */}
          {model === 'ultrasonic' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Penentukuran Sensor Ultrasonik' : 'Ultrasonic Calibration'}
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>{isMs ? 'Jarak Simulasi' : 'Simulated Distance'}</span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.distanceCm)} cm
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={Number(mergedParams.maxDistanceCm ?? 400)}
                  value={comp.runtimeState.distanceCm}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      distanceCm: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">Max (cm)</span>
                  <input
                    type="number"
                    min={50}
                    max={600}
                    value={Number(mergedParams.maxDistanceCm ?? 400)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 10) {
                        updateComponentParams(comp.instanceId, { maxDistanceCm: Math.round(v) });
                      }
                    }}
                    className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">
                    {isMs ? 'Hingar (cm)' : 'Noise (cm)'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step={0.1}
                    value={Number(mergedParams.noiseCm ?? 0.3)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0) {
                        updateComponentParams(comp.instanceId, { noiseCm: v });
                      }
                    }}
                    className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                  />
                </label>
              </div>
            </div>
          )}

          {/* LDR */}
          {model === 'ldr' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {isMs ? 'Keamatan Cahaya Simulasi' : 'Simulated Light Level'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.lightPct)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comp.runtimeState.lightPct}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      lightPct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </label>
            </div>
          )}

          {/* Environmental Sensors (DHT11 / DHT22 / BME280 / Soil Moisture) */}
          {(model === 'dht11' || model === 'dht22' || model === 'bme280') && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Bacaan Persekitaran Simulasi' : 'Simulated Environment Readings'}
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>{isMs ? 'Suhu (°C)' : 'Temperature (°C)'}</span>
                  <span className="font-mono-code font-semibold">
                    {comp.runtimeState.temperatureC.toFixed(1)}°C
                  </span>
                </div>
                <input
                  type="range"
                  min={-10}
                  max={60}
                  step={0.5}
                  value={comp.runtimeState.temperatureC}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      temperatureC: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-rose-500"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>{isMs ? 'Kelembapan (%)' : 'Humidity (%)'}</span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.humidityPct)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={99}
                  value={comp.runtimeState.humidityPct}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      humidityPct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </label>
              {model === 'bme280' && (
                <label className="block space-y-1">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>{isMs ? 'Tekanan (hPa)' : 'Pressure (hPa)'}</span>
                    <span className="font-mono-code font-semibold">
                      {Math.round(comp.runtimeState.pressureHpa ?? 1013)} hPa
                    </span>
                  </div>
                  <input
                    type="range"
                    min={850}
                    max={1100}
                    value={Math.round(comp.runtimeState.pressureHpa ?? 1013)}
                    onChange={(e) =>
                      updateComponentRuntime(comp.instanceId, (rt) => ({
                        ...rt,
                        pressureHpa: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-purple-500"
                  />
                </label>
              )}
            </div>
          )}

          {model === 'soil_moisture' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {isMs ? 'Kelembapan Tanah' : 'Soil Moisture'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.moisturePct ?? 55)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(comp.runtimeState.moisturePct ?? 55)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      moisturePct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-emerald-500"
                />
              </label>
            </div>
          )}

          {model === 'mic_sound' && (
            <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Sensor Mikrofon / Bunyi (KY-037)' : 'Microphone Sound Sensor (KY-037)'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-mono-code text-[10px] font-semibold ${
                    (comp.runtimeState.soundLevelPct ?? 25) >=
                    (comp.runtimeState.soundThresholdPct ?? 55)
                      ? 'bg-emerald-500/20 text-emerald-500'
                      : 'bg-slate-500/15 text-slate-500'
                  }`}
                >
                  DO:{' '}
                  {(comp.runtimeState.soundLevelPct ?? 25) >=
                  (comp.runtimeState.soundThresholdPct ?? 55)
                    ? 'HIGH'
                    : 'LOW'}
                </span>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-700 dark:text-slate-300">
                    {isMs ? 'Paras Bunyi Semasa (AO)' : 'Live Sound Level (AO)'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.soundLevelPct ?? 25)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(comp.runtimeState.soundLevelPct ?? 25)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      soundLevelPct: val,
                    }));
                    updateComponentParams(comp.instanceId, { soundLevelPct: val });
                  }}
                  className="w-full accent-rose-500"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-700 dark:text-slate-300">
                    {isMs ? 'Ambang Potensiometer DO' : 'DO Trigger Threshold'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.soundThresholdPct ?? 55)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={95}
                  value={Math.round(comp.runtimeState.soundThresholdPct ?? 55)}
                  onChange={(e) => {
                    const thr = Number(e.target.value);
                    updateComponentParams(comp.instanceId, { soundThresholdPct: thr });
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      soundThresholdPct: thr,
                    }));
                  }}
                  className="w-full accent-amber-500"
                />
              </label>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {[
                  { label: isMs ? 'Tenang (20%)' : 'Quiet (20%)', val: 20 },
                  { label: isMs ? 'Bercakap (50%)' : 'Voice (50%)', val: 50 },
                  { label: isMs ? 'Tepuk (90%)' : 'Clap (90%)', val: 90 },
                ].map((preset) => (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => {
                      updateComponentRuntime(comp.instanceId, (rt) => ({
                        ...rt,
                        soundLevelPct: preset.val,
                      }));
                      updateComponentParams(comp.instanceId, { soundLevelPct: preset.val });
                    }}
                    className="px-2 py-1 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-rose-500 text-[11px] font-semibold cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* DS18B20 Temperature */}
          {model === 'ds18b20' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {isMs ? 'Suhu Simulasi (°C)' : 'Simulated Temperature (°C)'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {comp.runtimeState.temperatureC.toFixed(1)}°C
                  </span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={85}
                  step={0.5}
                  value={comp.runtimeState.temperatureC}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      temperatureC: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-rose-500"
                />
              </label>
            </div>
          )}

          {/* Gas MQ-2 */}
          {model === 'gas_mq2' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {isMs ? 'Kepekatan Gas / Asap (PPM)' : 'Gas / Smoke Concentration (PPM)'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.gasPpm ?? 180)} ppm
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={1000}
                  step={10}
                  value={Math.round(comp.runtimeState.gasPpm ?? 180)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      gasPpm: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-orange-500"
                />
              </label>
            </div>
          )}

          {/* Water Level */}
          {model === 'water_level' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {isMs ? 'Paras Air / Hujan (%)' : 'Water / Rain Level (%)'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.waterLevelPct ?? 0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(comp.runtimeState.waterLevelPct ?? 0)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      waterLevelPct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </label>
            </div>
          )}

          {/* BH1750 Lux Sensor */}
          {model === 'bh1750' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {isMs ? 'Keamatan Cahaya (Lux)' : 'Ambient Light (Lux)'}
                  </span>
                  <span className="font-mono-code font-semibold">
                    {Math.round(comp.runtimeState.lux ?? 450)} lx
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2500}
                  step={10}
                  value={Math.round(comp.runtimeState.lux ?? 450)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      lux: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </label>
            </div>
          )}

          {/* Obstacle / Flame / Hall Detection Toggles */}
          {(model === 'ir_obstacle' || model === 'flame_sensor' || model === 'hall_sensor') && (
            <div className="flex items-center justify-between rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {model === 'ir_obstacle'
                  ? isMs
                    ? 'Halangan Dikesan'
                    : 'Obstacle Detected'
                  : model === 'flame_sensor'
                  ? isMs
                    ? 'Nyalaan Api Dikesan'
                    : 'Flame Detected'
                  : isMs
                  ? 'Medan Magnet Dikesan'
                  : 'Magnet Detected'}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateComponentRuntime(comp.instanceId, (rt) => ({
                    ...rt,
                    ...(model === 'ir_obstacle'
                      ? { obstacleDetected: !rt.obstacleDetected }
                      : model === 'flame_sensor'
                      ? { flameDetected: !rt.flameDetected }
                      : { magneticDetected: !rt.magneticDetected }),
                  }))
                }
                className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                  (model === 'ir_obstacle'
                    ? comp.runtimeState.obstacleDetected
                    : model === 'flame_sensor'
                    ? comp.runtimeState.flameDetected
                    : comp.runtimeState.magneticDetected)
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                }`}
              >
                {(model === 'ir_obstacle'
                  ? comp.runtimeState.obstacleDetected
                  : model === 'flame_sensor'
                  ? comp.runtimeState.flameDetected
                  : comp.runtimeState.magneticDetected)
                  ? 'TRIGGERED'
                  : 'IDLE'}
              </button>
            </div>
          )}

          {/* I2C Address for I2C devices */}
          {(model === 'lcd_i2c' ||
            model === 'oled_ssd1306' ||
            model === 'bme280' ||
            model === 'mpu6050' ||
            model === 'bh1750' ||
            model === 'rtc_ds3231') && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Alamat Bas I2C' : 'I2C Bus Address'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(model === 'lcd_i2c'
                  ? ['0x27', '0x3F']
                  : model === 'oled_ssd1306'
                  ? ['0x3C', '0x3D']
                  : model === 'bme280'
                  ? ['0x76', '0x77']
                  : model === 'bh1750'
                  ? ['0x23', '0x5C']
                  : model === 'rtc_ds3231'
                  ? ['0x68']
                  : ['0x68', '0x69']
                ).map((addr) => (
                  <button
                    key={addr}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { address: addr })}
                    className={`px-2.5 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      String(mergedParams.address ?? '').toLowerCase() === addr.toLowerCase()
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {addr}
                  </button>
                ))}
                <input
                  type="text"
                  value={String(mergedParams.address ?? '0x27')}
                  onChange={(e) => updateComponentParams(comp.instanceId, { address: e.target.value })}
                  className="w-24 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs ml-auto"
                />
              </div>
            </div>
          )}

          {/* 7-Segment Polarity */}
          {model === 'seven_seg' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Jenis 7-Segmen' : '7-Segment Common Pin'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { cathode: true, labelEn: 'Common Cathode (−)', labelMs: 'Katod Sepunya (−)' },
                  { cathode: false, labelEn: 'Common Anode (+)', labelMs: 'Anod Sepunya (+)' },
                ].map((opt) => {
                  const active = (mergedParams.commonCathode !== false) === opt.cathode;
                  return (
                    <button
                      key={String(opt.cathode)}
                      type="button"
                      onClick={() =>
                        updateComponentParams(comp.instanceId, { commonCathode: opt.cathode })
                      }
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold text-center leading-tight cursor-pointer ${
                        active
                          ? 'bg-teal-600 border-teal-500 text-white'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {isMs ? opt.labelMs : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* RFID RC522 */}
          {model === 'rfid_rc522' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'UID Kad RFID' : 'RFID Tag UID'}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={String(mergedParams.uid ?? comp.runtimeState.rfidUid ?? 'A3 B4 19 0F')}
                  onChange={(e) =>
                    updateComponentParams(comp.instanceId, { uid: e.target.value.toUpperCase() })
                  }
                  className="flex-1 h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const randHex = Array.from({ length: 4 }, () =>
                      Math.floor(Math.random() * 256)
                        .toString(16)
                        .padStart(2, '0')
                        .toUpperCase()
                    ).join(' ');
                    updateComponentParams(comp.instanceId, { uid: randHex });
                  }}
                  className="h-8 px-2.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-teal-500" />
                  <span>{isMs ? 'Rawak' : 'Random'}</span>
                </button>
              </div>
            </div>
          )}

          {/* IR Receiver */}
          {model === 'ir_receiver' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Protokol IR' : 'IR Protocol'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['NEC', 'SONY', 'RC5', 'RC6'].map((proto) => (
                  <button
                    key={proto}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { protocol: proto })}
                    className={`px-3 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      String(mergedParams.protocol ?? 'NEC') === proto
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {proto}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live Electrical & Thermal Telemetry */}
          <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Telemetri Elektrik & Haba' : 'Electrical & Thermal Health'}
              </span>
              {(comp.runtimeState.damaged || comp.runtimeState.overheated) && (
                <button
                  type="button"
                  onClick={() => repairComponent(comp.instanceId)}
                  className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Baiki / Sejukkan' : 'Repair / Cool Down'}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono-code text-[10.5px]">
              <div className="p-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                <div className="text-slate-400">Vdrop</div>
                <div className="font-bold">{comp.runtimeState.voltageDrop.toFixed(2)}V</div>
              </div>
              <div className="p-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                <div className="text-slate-400">Current</div>
                <div className="font-bold">{comp.runtimeState.currentMa.toFixed(1)}mA</div>
              </div>
              <div className="p-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                <div className="text-slate-400">Power</div>
                <div className="font-bold">{(comp.runtimeState.powerMw ?? 0).toFixed(0)}mW</div>
              </div>
              <div
                className={`p-1.5 rounded border ${
                  comp.runtimeState.damaged
                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-400'
                    : comp.runtimeState.overheated
                    ? 'bg-orange-500/15 border-orange-500/50 text-orange-400'
                    : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                }`}
              >
                <div className="text-slate-400">Temp</div>
                <div className="font-bold">
                  {(comp.runtimeState.temperatureC ?? 25).toFixed(1)}°C
                </div>
              </div>
            </div>
            {comp.runtimeState.damaged && (
              <div className="px-2 py-1 rounded bg-rose-500/15 border border-rose-500/40 text-rose-400 text-[11px] font-semibold">
                {isMs
                  ? 'Komponen terbakar/rosak akibat voltan atau arus berlebihan!'
                  : 'Component damaged/burnt due to overvoltage or overcurrent!'}
              </div>
            )}
          </div>

          {/* Battery & Li-Po Pack */}
          {(model === 'battery' || model === 'battery_lipo') && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Voltan & Cas Bateri' : 'Battery Voltage & Charge'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateComponentParams(comp.instanceId, { batteryPct: 100 });
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, batteryPct: 100 }));
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Cas Penuh 100%' : 'Recharge 100%'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(model === 'battery_lipo' ? [3.7, 7.4, 11.1] : [1.5, 3.0, 3.7, 5.0, 9.0, 12.0]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { voltage: v })}
                    className={`px-2 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.voltage ?? 9.0) === v
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {v}V
                  </button>
                ))}
                <input
                  type="number"
                  min={0.5}
                  max={24}
                  step={0.1}
                  value={Number(mergedParams.voltage ?? 9.0)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0.5) {
                      updateComponentParams(comp.instanceId, { voltage: Math.min(24, v) });
                    }
                  }}
                  className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right ml-auto"
                />
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>{isMs ? 'Aras Cas Baki (%)' : 'Remaining Charge (%)'}</span>
                  <span className="font-mono-code font-bold text-teal-400">
                    {Math.round(Number(comp.runtimeState.batteryPct ?? mergedParams.batteryPct ?? 100))}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(Number(comp.runtimeState.batteryPct ?? mergedParams.batteryPct ?? 100))}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    updateComponentParams(comp.instanceId, { batteryPct: pct });
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, batteryPct: pct }));
                  }}
                  className="w-full accent-teal-500"
                />
              </label>
            </div>
          )}

          {/* GSM SIM800L */}
          {model === 'gsm_sim800l' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  GSM SIM800L Cellular
                </span>
                <button
                  type="button"
                  onClick={() => injectGsmSms('+60123456789', 'LED ON')}
                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Simulasi SMS Masuk' : 'Simulate Incoming SMS'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10.5px] text-slate-500">{isMs ? 'Pengendali' : 'Operator'}</span>
                  <input
                    type="text"
                    value={String(mergedParams.gsmOperator ?? 'Maxis 4G')}
                    onChange={(e) => updateComponentParams(comp.instanceId, { gsmOperator: e.target.value })}
                    className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10.5px] text-slate-500">CSQ RSSI (0–31)</span>
                  <input
                    type="number"
                    min={0}
                    max={31}
                    value={Number(mergedParams.gsmSignalRssi ?? 24)}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isFinite(n)) {
                        updateComponentParams(comp.instanceId, { gsmSignalRssi: Math.max(0, Math.min(31, n)) });
                      }
                    }}
                    className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                  />
                </label>
              </div>
            </div>
          )}

          {/* LoRa SX1278 */}
          {model === 'lora_sx1278' && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  LoRa SX1278 RF Link
                </span>
                <button
                  type="button"
                  onClick={() => injectLoraRx('PEER_PING:27.5C', -62)}
                  className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Hantar Paket LoRa' : 'Inject LoRa RX'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[433, 868, 915].map((mhz) => (
                  <button
                    key={mhz}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { loraFreqMhz: mhz })}
                    className={`px-2.5 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.loraFreqMhz ?? 433) === mhz
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {mhz} MHz
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Power Supply */}
          {model === 'power_supply' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Voltan Rel Utama' : 'Primary Rail Voltage'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[3.3, 5.0].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { railVoltage: v })}
                    className={`py-1.5 px-3 rounded-md border font-mono-code font-semibold cursor-pointer ${
                      Number(mergedParams.railVoltage ?? 5.0) === v
                        ? 'bg-teal-600 border-teal-500 text-white'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {v.toFixed(1)}V
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* UART Comms (HC-05 / ESP-01 / GPS NEO-6M) */}
          {(model === 'bluetooth_hc05' || model === 'wifi_esp01' || model === 'gps_neo6m') && (
            <div className="space-y-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Kadar Baud UART' : 'UART Baud Rate'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[9600, 38400, 57600, 115200].map((baud) => (
                  <button
                    key={baud}
                    type="button"
                    onClick={() => updateComponentParams(comp.instanceId, { baudRate: baud })}
                    className={`px-2.5 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                      Number(mergedParams.baudRate ?? 9600) === baud
                        ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {baud}
                  </button>
                ))}
              </div>
              {model === 'gps_neo6m' && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="space-y-0.5">
                    <span className="text-[10.5px] text-slate-500">Lat</span>
                    <input
                      type="number"
                      step={0.001}
                      value={Number(mergedParams.latitude ?? 3.139)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) updateComponentParams(comp.instanceId, { latitude: v });
                      }}
                      className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10.5px] text-slate-500">Lng</span>
                    <input
                      type="number"
                      step={0.001}
                      value={Number(mergedParams.longitude ?? 101.6869)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) updateComponentParams(comp.instanceId, { longitude: v });
                      }}
                      className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10.5px] text-slate-500">Sats</span>
                    <input
                      type="number"
                      min={0}
                      max={24}
                      value={Number(mergedParams.satellites ?? 7)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) updateComponentParams(comp.instanceId, { satellites: Math.round(v) });
                      }}
                      className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* LM7805 Voltage Regulator */}
          {model === 'voltage_reg_7805' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Voltan Keluaran Tetap' : 'Regulated Output Voltage'}
                </span>
                <span className="font-mono-code font-bold text-teal-500">
                  {Number(mergedParams.outputVoltage ?? 5.0).toFixed(1)}V
                </span>
              </div>
            </div>
          )}

          {/* 74HC595 Shift Register Live Bits */}
          {model === 'ic_74hc595' && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {isMs ? 'Keadaan Bit Keluaran (Q0–Q7)' : 'Output Latch State (Q0–Q7)'}
                </span>
                <span className="font-mono-code text-xs text-teal-500">
                  0x{(comp.runtimeState.shiftRegByte ?? 0).toString(16).padStart(2, '0').toUpperCase()}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1">
                {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
                  const on = ((comp.runtimeState.shiftRegByte ?? 0) & (1 << bit)) !== 0;
                  return (
                    <div
                      key={bit}
                      className={`py-1 rounded text-center font-mono-code text-[10px] font-bold ${
                        on ? 'bg-teal-600 text-white' : 'bg-[var(--ide-panel-surface)] text-slate-500'
                      }`}
                    >
                      Q{bit}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Generic Fallback for Custom Plugin or Unmapped Parameters */}
          {extraParamEntries.length > 0 && (
            <div className="space-y-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Parameter Tambahan' : 'Additional Parameters'}
              </div>
              <div className="space-y-2">
                {extraParamEntries.map(([key, val]) => (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <span className="font-mono-code text-[11px] text-slate-500">{key}</span>
                    {typeof val === 'boolean' ? (
                      <button
                        type="button"
                        onClick={() => updateComponentParams(comp.instanceId, { [key]: !val })}
                        className={`px-2.5 py-0.5 rounded font-mono-code text-[11px] font-semibold cursor-pointer ${
                          val
                            ? 'bg-teal-600 text-white'
                            : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {val ? 'true' : 'false'}
                      </button>
                    ) : typeof val === 'number' ? (
                      <input
                        type="number"
                        value={val}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isFinite(n)) {
                            updateComponentParams(comp.instanceId, { [key]: n });
                          }
                        }}
                        className="w-24 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-right"
                      />
                    ) : (
                      <input
                        type="text"
                        value={String(val)}
                        onChange={(e) =>
                          updateComponentParams(comp.instanceId, { [key]: e.target.value })
                        }
                        className="w-36 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Orientation, Scale & Pinout */}
          <div className="space-y-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {isMs ? 'Orientasi & Saiz' : 'Orientation & Scale'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => rotateComponent(comp.instanceId)}
                  title={isMs ? 'Putar komponen +90°' : 'Rotate component +90°'}
                  className="px-2.5 py-1 rounded border border-teal-500/50 bg-teal-600/15 hover:bg-teal-600 hover:text-white text-teal-700 dark:text-teal-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>{isMs ? 'Putar 90°' : 'Rotate 90°'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => snapComponentToHole(comp.instanceId)}
                  className="px-2 py-1 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Crosshair className="w-3 h-3 text-teal-500" />
                  <span>{isMs ? 'Snap ke Breadboard' : 'Snap to Breadboard'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[0, 90, 180, 270].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() =>
                    transformComponent(comp.instanceId, { rotation: deg, snapIfAligned: true })
                  }
                  className={`px-2.5 py-1 rounded font-mono-code text-[11px] border cursor-pointer ${
                    rotationNorm === deg
                      ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                      : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>{isMs ? 'Skala Paparan' : 'Visual Scale'}</span>
                <span className="font-mono-code font-semibold">{scalePct}%</span>
              </div>
              <input
                type="range"
                min={55}
                max={220}
                step={5}
                value={scalePct}
                onChange={(e) =>
                  transformComponent(comp.instanceId, { scale: Number(e.target.value) / 100 })
                }
                className="w-full accent-teal-500"
              />
            </label>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {def.pins.map((p) => {
                const info = state.netlist.getRefInfo(`${comp.instanceId}:${p.name}`);
                return (
                  <span
                    key={p.name}
                    className={`px-2 py-0.5 rounded font-mono-code text-[10.5px] border ${
                      info.shortCircuit
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                        : info.connected
                        ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-500/10 border-slate-500/25 text-slate-500'
                    }`}
                  >
                    {p.name}:{' '}
                    {info.connected
                      ? info.voltage !== null
                        ? `${info.voltage.toFixed(1)}V`
                        : info.netId
                      : 'NC'}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
          <button
            type="button"
            onClick={() => {
              removeComponent(comp.instanceId);
              onDeleted?.();
              onClose();
            }}
            className="h-8 px-3 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isMs ? 'Buang Komponen' : 'Delete Component'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-md bg-teal-600 hover:bg-teal-500 text-white font-semibold cursor-pointer"
          >
            {isMs ? 'Selesai' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
