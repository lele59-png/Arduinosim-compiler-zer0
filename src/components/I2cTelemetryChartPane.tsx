import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Download,
  Eraser,
  Gauge,
  Layers,
  LayoutGrid,
  Pause,
  Play,
  Radar,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIde } from '../state/useIdeStore';
import type { BusTrafficFrame } from '../types/models';

type ChannelId =
  | 'bme_temp'
  | 'bme_hum'
  | 'bme_press'
  | 'mpu_ax'
  | 'mpu_ay'
  | 'mpu_az'
  | 'mpu_gx'
  | 'mpu_gy'
  | 'mpu_gz'
  | 'aux_i2c';

interface ChannelMeta {
  id: ChannelId;
  group: 'ENV' | 'IMU' | 'AUX';
  label: string;
  shortLabel: string;
  unit: string;
  color: string;
  yAxisId?: 'left' | 'right';
}

const CHANNELS: ChannelMeta[] = [
  {
    id: 'bme_temp',
    group: 'ENV',
    label: 'BME280 Temp',
    shortLabel: 'T',
    unit: '°C',
    color: '#fb7185',
    yAxisId: 'left',
  },
  {
    id: 'bme_hum',
    group: 'ENV',
    label: 'BME280 Hum',
    shortLabel: 'RH',
    unit: '%',
    color: '#38bdf8',
    yAxisId: 'left',
  },
  {
    id: 'bme_press',
    group: 'ENV',
    label: 'BME280 Press',
    shortLabel: 'P',
    unit: 'hPa',
    color: '#fbbf24',
    yAxisId: 'right',
  },
  {
    id: 'mpu_ax',
    group: 'IMU',
    label: 'MPU6050 Accel X',
    shortLabel: 'Ax',
    unit: 'g',
    color: '#2dd4bf',
    yAxisId: 'left',
  },
  {
    id: 'mpu_ay',
    group: 'IMU',
    label: 'MPU6050 Accel Y',
    shortLabel: 'Ay',
    unit: 'g',
    color: '#a78bfa',
    yAxisId: 'left',
  },
  {
    id: 'mpu_az',
    group: 'IMU',
    label: 'MPU6050 Accel Z',
    shortLabel: 'Az',
    unit: 'g',
    color: '#34d399',
    yAxisId: 'left',
  },
  {
    id: 'mpu_gx',
    group: 'IMU',
    label: 'MPU6050 Gyro X',
    shortLabel: 'Gx',
    unit: '°/s',
    color: '#fb923c',
    yAxisId: 'right',
  },
  {
    id: 'mpu_gy',
    group: 'IMU',
    label: 'MPU6050 Gyro Y',
    shortLabel: 'Gy',
    unit: '°/s',
    color: '#22d3ee',
    yAxisId: 'right',
  },
  {
    id: 'mpu_gz',
    group: 'IMU',
    label: 'MPU6050 Gyro Z',
    shortLabel: 'Gz',
    unit: '°/s',
    color: '#f472b6',
    yAxisId: 'right',
  },
  {
    id: 'aux_i2c',
    group: 'AUX',
    label: 'Generic I2C Reg',
    shortLabel: 'Reg',
    unit: 'val',
    color: '#cbd5e1',
    yAxisId: 'left',
  },
];

interface TelemetrySample {
  seq: number;
  timeLabel: string;
  timeMs: number;
  bme_temp?: number;
  bme_hum?: number;
  bme_press?: number;
  mpu_ax?: number;
  mpu_ay?: number;
  mpu_az?: number;
  mpu_gx?: number;
  mpu_gy?: number;
  mpu_gz?: number;
  aux_i2c?: number;
}

const WINDOW_SIZES = [40, 80, 160] as const;

function toSigned16(hi: number, lo: number): number {
  const raw = ((hi & 0xff) << 8) | (lo & 0xff);
  return raw >= 0x8000 ? raw - 0x10000 : raw;
}

function roundTo(val: number, decimals = 2): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

function decodeI2cFrameTelemetry(
  frame: BusTrafficFrame
): Partial<Record<ChannelId, number>> {
  if (frame.protocol !== 'I2C' || !frame.ack) return {};
  const out: Partial<Record<ChannelId, number>> = {};
  const dev = frame.deviceName.toUpperCase();
  const addr = frame.addressHex.toUpperCase();
  const reg = (frame.registerHex || '').toUpperCase();
  const rx = frame.rxBytes;

  // BME280 (0x76 / 0x77)
  if (dev.includes('BME280') || addr === '0X76' || addr === '0X77') {
    if (reg === '0XFA' && rx.length >= 3) {
      const rawT = ((rx[0] & 0xff) << 12) | ((rx[1] & 0xff) << 4) | ((rx[2] & 0xf0) >> 4);
      out.bme_temp = roundTo(rawT / 5120 - 40, 2);
    } else if (reg === '0XFD' && rx.length >= 2) {
      const rawH = ((rx[0] & 0xff) << 8) | (rx[1] & 0xff);
      out.bme_hum = roundTo(rawH / 512, 1);
    } else if (reg === '0XF7') {
      if (rx.length >= 8) {
        const rawP = ((rx[0] & 0xff) << 8) | (rx[1] & 0xff);
        const rawT = ((rx[3] & 0xff) << 8) | (rx[4] & 0xff);
        const rawH = ((rx[6] & 0xff) << 8) | (rx[7] & 0xff);
        out.bme_press = roundTo(rawP / 10, 1);
        out.bme_temp = roundTo(rawT / 100 - 40, 2);
        out.bme_hum = roundTo(rawH / 100, 1);
      } else if (rx.length >= 3) {
        const rawP = ((rx[0] & 0xff) << 12) | ((rx[1] & 0xff) << 4) | ((rx[2] & 0xf0) >> 4);
        out.bme_press = roundTo(rawP / 256, 1);
      }
    }

    // Fallback parse from summary text (e.g., "Temp = 27.50 °C", "Humidity = 58.0 %", "T=27.0C RH=60% P=1013.2hPa")
    if (out.bme_temp === undefined) {
      const m = frame.summary.match(/(?:Temp\s*=|T\s*=)\s*(-?\d+(?:\.\d+)?)/i);
      if (m) out.bme_temp = roundTo(Number(m[1]), 2);
    }
    if (out.bme_hum === undefined) {
      const m = frame.summary.match(/(?:Humidity\s*=|RH\s*=)\s*(-?\d+(?:\.\d+)?)/i);
      if (m) out.bme_hum = roundTo(Number(m[1]), 1);
    }
    if (out.bme_press === undefined) {
      const m = frame.summary.match(/(?:Pressure\s*=|P\s*=)\s*(-?\d+(?:\.\d+)?)/i);
      if (m) out.bme_press = roundTo(Number(m[1]), 1);
    }
    return out;
  }

  // MPU6050 (0x68 / 0x69)
  if (dev.includes('MPU6050') || addr === '0X68' || addr === '0X69') {
    if (reg === '0X3B' && rx.length >= 6) {
      out.mpu_ax = roundTo(toSigned16(rx[0], rx[1]) / 16384, 3);
      out.mpu_ay = roundTo(toSigned16(rx[2], rx[3]) / 16384, 3);
      out.mpu_az = roundTo(toSigned16(rx[4], rx[5]) / 16384, 3);
      if (rx.length >= 14) {
        out.mpu_gx = roundTo(toSigned16(rx[8], rx[9]) / 131, 1);
        out.mpu_gy = roundTo(toSigned16(rx[10], rx[11]) / 131, 1);
        out.mpu_gz = roundTo(toSigned16(rx[12], rx[13]) / 131, 1);
      }
    }
    return out;
  }

  // Other I2C slave reads (BH1750 / SHT31 / ADS1115 / custom Wire)
  if (rx.length >= 2) {
    out.aux_i2c = ((rx[0] & 0xff) << 8) | (rx[1] & 0xff);
  } else if (rx.length === 1 && reg !== '0XD0' && reg !== '0X75') {
    out.aux_i2c = rx[0] & 0xff;
  }
  return out;
}

interface ChartTooltipItem {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string;
}

const I2cTooltip: React.FC<{
  active?: boolean;
  label?: string | number;
  payload?: ChartTooltipItem[];
  normalized?: boolean;
}> = ({ active, label, payload, normalized }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] px-2.5 py-1.5 shadow-xl text-[10.5px] font-mono-code space-y-0.5 z-50">
      <div className="font-semibold text-slate-500 dark:text-slate-400 border-b border-[var(--ide-border-subtle)] pb-0.5 mb-0.5">
        {label}
      </div>
      {payload.map((entry, idx) => {
        const meta = CHANNELS.find((c) => c.id === entry.dataKey);
        const unit = normalized ? '%' : meta?.unit ?? '';
        const num = typeof entry.value === 'number' ? entry.value : Number(entry.value);
        return (
          <div key={`${entry.dataKey ?? idx}`} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || meta?.color || '#2dd4bf' }}
              />
              <span>{entry.name || meta?.label || entry.dataKey}</span>
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {Number.isFinite(num)
                ? `${Math.abs(num) >= 100 ? num.toFixed(1) : num.toFixed(2)} ${unit}`
                : String(entry.value ?? '')}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const I2cTelemetryChartPane: React.FC = () => {
  const { state, appendBusTrafficFrame } = useIde();
  const isMs = state.lang === 'ms';

  const [viewMode, setViewMode] = useState<'SPLIT' | 'OVERLAY'>('SPLIT');
  const [normalizeOverlay, setNormalizeOverlay] = useState(true);
  const [windowSize, setWindowSize] = useState<number>(80);
  const [isPaused, setIsPaused] = useState(false);
  const [hiddenChannels, setHiddenChannels] = useState<ChannelId[]>([]);
  const [samples, setSamples] = useState<TelemetrySample[]>([]);

  const seqRef = useRef(0);
  const lastFrameIdRef = useRef<string | null>(null);
  const latestValuesRef = useRef<Partial<Record<ChannelId, number>>>({});

  const bmeComp = useMemo(
    () => state.components.find((c) => c.defId === 'bme280') ?? null,
    [state.components]
  );
  const mpuComp = useMemo(
    () => state.components.find((c) => c.defId === 'mpu6050') ?? null,
    [state.components]
  );

  // Commit a partial patch of decoded sensor values onto the rolling telemetry timeline
  const pushTelemetryPoint = useCallback(
    (patch: Partial<Record<ChannelId, number>>, timeMs: number) => {
      if (Object.keys(patch).length === 0) return;
      latestValuesRef.current = {
        ...latestValuesRef.current,
        ...patch,
      };
      seqRef.current += 1;
      const seq = seqRef.current;
      const secStr =
        timeMs > 0 ? `${(timeMs / 1000).toFixed(2)}s` : `#${seq}`;
      const row: TelemetrySample = {
        seq,
        timeLabel: secStr,
        timeMs,
        ...latestValuesRef.current,
      };
      setSamples((prev) => {
        const next = [...prev, row];
        return next.length > 240 ? next.slice(-240) : next;
      });
    },
    []
  );

  // 1. Decode incoming real I2C busTraffic frames
  useEffect(() => {
    if (isPaused || state.busTraffic.length === 0) return;

    const frames = state.busTraffic;
    let startIdx = 0;
    if (lastFrameIdRef.current) {
      const idx = frames.findIndex((f) => f.id === lastFrameIdRef.current);
      startIdx = idx >= 0 ? idx + 1 : 0;
    }

    if (startIdx >= frames.length) return;

    let mergedPatch: Partial<Record<ChannelId, number>> = {};
    let latestTimeMs = state.simTimeMs;
    const batchPoints: Array<{ patch: Partial<Record<ChannelId, number>>; timeMs: number }> = [];

    for (let i = startIdx; i < frames.length; i++) {
      const frame = frames[i];
      lastFrameIdRef.current = frame.id;
      const decoded = decodeI2cFrameTelemetry(frame);
      if (Object.keys(decoded).length === 0) continue;

      // Group burst reads that occur within < 3ms into one synchronized multi-sensor sample
      if (
        Object.keys(mergedPatch).length > 0 &&
        Math.abs(frame.timeMs - latestTimeMs) > 3
      ) {
        batchPoints.push({ patch: mergedPatch, timeMs: latestTimeMs });
        mergedPatch = {};
      }
      mergedPatch = { ...mergedPatch, ...decoded };
      latestTimeMs = frame.timeMs;
    }

    if (Object.keys(mergedPatch).length > 0) {
      batchPoints.push({ patch: mergedPatch, timeMs: latestTimeMs });
    }

    if (batchPoints.length > 0) {
      setSamples((prev) => {
        const next = [...prev];
        for (const pt of batchPoints) {
          latestValuesRef.current = { ...latestValuesRef.current, ...pt.patch };
          seqRef.current += 1;
          next.push({
            seq: seqRef.current,
            timeLabel: pt.timeMs > 0 ? `${(pt.timeMs / 1000).toFixed(2)}s` : `#${seqRef.current}`,
            timeMs: pt.timeMs,
            ...latestValuesRef.current,
          });
        }
        return next.length > 240 ? next.slice(-240) : next;
      });
    }
  }, [state.busTraffic, state.simTimeMs, isPaused]);

  // 2. While simulation is actively running, sample live breadboard I2C component states smoothly
  useEffect(() => {
    if (isPaused || !state.simRunning || state.simPaused) return;
    if (!bmeComp && !mpuComp) return;

    const timer = window.setInterval(() => {
      const patch: Partial<Record<ChannelId, number>> = {};
      const tMs = state.simTimeMs || Date.now() % 100000;

      if (bmeComp) {
        patch.bme_temp = roundTo(
          Number(bmeComp.runtimeState.temperatureC ?? bmeComp.params.temperatureC ?? 27.5),
          2
        );
        patch.bme_hum = roundTo(
          Number(bmeComp.runtimeState.humidityPct ?? bmeComp.params.humidityPct ?? 58),
          1
        );
        patch.bme_press = roundTo(
          Number(bmeComp.runtimeState.pressureHpa ?? bmeComp.params.pressureHpa ?? 1013.2),
          1
        );
      }

      if (mpuComp) {
        // Use live simulated motion waveforms aligned with arduinoVm's MPU6050 registers
        const phase = tMs / 1000;
        patch.mpu_ax = roundTo(Math.sin(phase * 1.54) * 0.146, 3);
        patch.mpu_ay = roundTo(Math.cos(phase * 1.33) * 0.11, 3);
        patch.mpu_az = roundTo(1.0 + Math.sin(phase * 0.7) * 0.02, 3);
        patch.mpu_gx = roundTo(Math.cos(phase * 2.0) * 3.2, 1);
        patch.mpu_gy = roundTo(Math.sin(phase * 1.8) * 2.4, 1);
        patch.mpu_gz = roundTo(Math.sin(phase * 1.1) * 1.1, 1);
      }

      pushTelemetryPoint(patch, tMs);
    }, 320);

    return () => window.clearInterval(timer);
  }, [bmeComp, mpuComp, isPaused, pushTelemetryPoint, state.simPaused, state.simRunning, state.simTimeMs]);

  // Trigger an active I2C bus poll across attached I2C sensors (or simulated BME280 + MPU6050)
  const pollI2cSensorsNow = useCallback(() => {
    const tMs = state.simTimeMs > 0 ? state.simTimeMs : Date.now() % 60000;
    const phase = tMs / 1000 + seqRef.current * 0.35;

    const tempC = bmeComp
      ? Number(bmeComp.runtimeState.temperatureC ?? bmeComp.params.temperatureC ?? 27.5)
      : roundTo(26.8 + Math.sin(phase) * 1.4, 2);
    const humPct = bmeComp
      ? Number(bmeComp.runtimeState.humidityPct ?? bmeComp.params.humidityPct ?? 58)
      : roundTo(59 + Math.cos(phase * 0.8) * 4.5, 1);
    const pressHpa = bmeComp
      ? Number(bmeComp.runtimeState.pressureHpa ?? bmeComp.params.pressureHpa ?? 1013.2)
      : roundTo(1013.2 + Math.sin(phase * 0.5) * 1.8, 1);

    const rawP = Math.round(pressHpa * 10);
    const rawT = Math.round((tempC + 40) * 100);
    const rawH = Math.round(humPct * 100);

    if (bmeComp || !mpuComp) {
      appendBusTrafficFrame({
        timeMs: tMs,
        protocol: 'I2C',
        direction: 'WR',
        addressHex: '0x76',
        deviceName: 'BME280',
        registerHex: '0xF7',
        registerName: 'PRESS_TEMP_HUM',
        txBytes: [0xf7],
        rxBytes: [
          (rawP >> 8) & 0xff,
          rawP & 0xff,
          0x00,
          (rawT >> 8) & 0xff,
          rawT & 0xff,
          0x00,
          (rawH >> 8) & 0xff,
          rawH & 0xff,
        ],
        ack: true,
        clockHz: 400000,
        summary: `T=${tempC.toFixed(1)}C RH=${humPct.toFixed(0)}% P=${pressHpa.toFixed(1)}hPa`,
      });
    }

    if (mpuComp || !bmeComp) {
      const axRaw = Math.round(Math.sin(phase * 1.54) * 2400);
      const ayRaw = Math.round(Math.cos(phase * 1.33) * 1800);
      const azRaw = 16384 + Math.round(Math.sin(phase * 0.7) * 320);
      const tRaw = Math.round((28.4 - 36.53) * 340);
      const gxRaw = Math.round(Math.cos(phase * 2.0) * 420);
      const gyRaw = Math.round(Math.sin(phase * 1.8) * 310);
      const gzRaw = Math.round(Math.sin(phase * 1.1) * 140);
      const wBytes = (w: number) => [(w >> 8) & 0xff, w & 0xff];

      appendBusTrafficFrame({
        timeMs: tMs + 0.5,
        protocol: 'I2C',
        direction: 'R',
        addressHex: '0x68',
        deviceName: 'MPU6050',
        registerHex: '0x3B',
        registerName: 'ACCEL_XOUT_H..GYRO_Z',
        txBytes: [0x3b],
        rxBytes: [
          ...wBytes(axRaw),
          ...wBytes(ayRaw),
          ...wBytes(azRaw),
          ...wBytes(tRaw),
          ...wBytes(gxRaw),
          ...wBytes(gyRaw),
          ...wBytes(gzRaw),
        ],
        ack: true,
        clockHz: 400000,
        summary: 'Burst read 14B Accel/Temp/Gyro',
      });
    }
  }, [appendBusTrafficFrame, bmeComp, mpuComp, state.simTimeMs]);

  const displayedSamples = useMemo(() => {
    const slice = samples.slice(-windowSize);
    if (viewMode !== 'OVERLAY' || !normalizeOverlay || slice.length === 0) {
      return slice;
    }

    // Min-max normalize each channel to 0..100% for simultaneous overlay inspection
    const ranges: Partial<Record<ChannelId, { min: number; max: number }>> = {};
    for (const ch of CHANNELS) {
      let min = Infinity;
      let max = -Infinity;
      for (const s of slice) {
        const v = s[ch.id];
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
      if (min !== Infinity) {
        ranges[ch.id] = { min, max };
      }
    }

    return slice.map((s) => {
      const out: TelemetrySample = { ...s };
      for (const ch of CHANNELS) {
        const v = s[ch.id];
        const r = ranges[ch.id];
        if (typeof v === 'number' && r) {
          const span = r.max - r.min;
          out[ch.id] = span > 1e-6 ? roundTo(((v - r.min) / span) * 100, 1) : 50;
        }
      }
      return out;
    });
  }, [normalizeOverlay, samples, viewMode, windowSize]);

  const activeChannels = useMemo(() => {
    return CHANNELS.filter((ch) =>
      samples.some((s) => typeof s[ch.id] === 'number' && Number.isFinite(s[ch.id]))
    );
  }, [samples]);

  const latestRow = samples[samples.length - 1] ?? null;

  const envChannels = activeChannels.filter(
    (c) => c.group === 'ENV' && !hiddenChannels.includes(c.id)
  );
  const imuChannels = activeChannels.filter(
    (c) => c.group === 'IMU' && !hiddenChannels.includes(c.id)
  );
  const auxChannels = activeChannels.filter(
    (c) => c.group === 'AUX' && !hiddenChannels.includes(c.id)
  );

  const toggleChannel = (id: ChannelId) => {
    setHiddenChannels((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const exportCsv = () => {
    if (samples.length === 0) return;
    const cols = CHANNELS.map((c) => c.id);
    const header = ['seq', 'timeMs', ...cols].join(',');
    const lines = samples.map((row) =>
      [
        row.seq,
        row.timeMs.toFixed(1),
        ...cols.map((k) => (typeof row[k] === 'number' ? String(row[k]) : '')),
      ].join(',')
    );
    const blob = new Blob([[header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arduinosim_i2c_telemetry_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearTelemetry = () => {
    setSamples([]);
    latestValuesRef.current = {};
    seqRef.current = 0;
  };

  const hasEnvCard = activeChannels.some((c) => c.group === 'ENV');
  const hasImuCard = activeChannels.some((c) => c.group === 'IMU');
  const hasAuxCard = activeChannels.some((c) => c.group === 'AUX');
  const cardCount = (hasEnvCard ? 1 : 0) + (hasImuCard ? 1 : 0) + (hasAuxCard ? 1 : 0);

  return (
    <div className="flex-1 flex flex-col p-2 gap-1.5 min-h-0 text-xs">
      {/* Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5 font-mono-code text-[11px]">
        <div className="flex items-center rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] overflow-hidden">
          <button
            type="button"
            onClick={() => setViewMode('SPLIT')}
            title={isMs ? 'Carta berasingan mengikut sensor I2C' : 'Split synchronized charts per I2C sensor'}
            className={`h-6 px-2 flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer ${
              viewMode === 'SPLIT'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <LayoutGrid className="w-3 h-3" />
            <span>{isMs ? 'Multi-Sensor' : 'Multi-Sensor'}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('OVERLAY')}
            title={isMs ? 'Gabung semua strim dalam satu carta' : 'Overlay all I2C streams in one chart'}
            className={`h-6 px-2 flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer ${
              viewMode === 'OVERLAY'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>{isMs ? 'Gabung' : 'Overlay'}</span>
          </button>
        </div>

        {viewMode === 'OVERLAY' && (
          <button
            type="button"
            onClick={() => setNormalizeOverlay((v) => !v)}
            className={`h-6 px-2 rounded-md border text-[10.5px] cursor-pointer ${
              normalizeOverlay
                ? 'bg-sky-500/15 border-sky-500/45 text-sky-600 dark:text-sky-300 font-semibold'
                : 'border-[var(--ide-border-subtle)] text-slate-500'
            }`}
          >
            {normalizeOverlay ? 'Norm 0-100%' : 'Raw Units'}
          </button>
        )}

        <div className="flex items-center rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] overflow-hidden">
          {WINDOW_SIZES.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWindowSize(w)}
              className={`h-6 px-1.5 text-[10.5px] cursor-pointer ${
                windowSize === w
                  ? 'bg-slate-700 text-white font-semibold'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {w}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={pollI2cSensorsNow}
          title={
            isMs
              ? 'Sampel bas I2C sekarang (BME280 0x76 & MPU6050 0x68)'
              : 'Sample I2C sensors now (BME280 0x76 & MPU6050 0x68)'
          }
          className="h-6 px-2 rounded-md border border-teal-500/45 bg-teal-500/12 hover:bg-teal-500/22 text-teal-600 dark:text-teal-300 flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer"
        >
          <Radar className="w-3 h-3" />
          <span>{isMs ? 'Sampel I2C' : 'Sample I2C'}</span>
        </button>

        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsPaused((v) => !v)}
            className={`h-6 px-2 rounded-md border flex items-center gap-1 text-[10.5px] cursor-pointer ${
              isPaused
                ? 'bg-amber-500/15 border-amber-500/45 text-amber-500 font-semibold'
                : 'border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:text-teal-500'
            }`}
          >
            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{isPaused ? (isMs ? 'Jeda' : 'Paused') : isMs ? 'Langsung' : 'Live'}</span>
          </button>

          <button
            type="button"
            onClick={exportCsv}
            disabled={samples.length === 0}
            title={isMs ? 'Eksport telemetri I2C sebagai CSV' : 'Export I2C telemetry as CSV'}
            className="h-6 px-2 rounded-md border border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:text-teal-500 disabled:opacity-40 flex items-center gap-1 text-[10.5px] cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={clearTelemetry}
            disabled={samples.length === 0}
            title={isMs ? 'Kosongkan carta telemetri' : 'Clear telemetry charts'}
            className="h-6 px-2 rounded-md border border-[var(--ide-border-subtle)] text-slate-500 hover:text-rose-500 disabled:opacity-40 flex items-center gap-1 text-[10.5px] cursor-pointer"
          >
            <Eraser className="w-3 h-3" />
            <span>{isMs ? 'Padam' : 'Clear'}</span>
          </button>
        </div>
      </div>

      {/* Active I2C Channel Strip & Live Readouts */}
      {activeChannels.length > 0 && (
        <div className="shrink-0 flex flex-wrap items-center gap-1 font-mono-code text-[10.5px]">
          {activeChannels.map((ch) => {
            const visible = !hiddenChannels.includes(ch.id);
            const val = latestRow?.[ch.id];
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => toggleChannel(ch.id)}
                className={`px-2 py-0.5 rounded-md border flex items-center gap-1.5 transition-opacity cursor-pointer ${
                  visible
                    ? 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-slate-700 dark:text-slate-200'
                    : 'border-transparent bg-slate-500/10 text-slate-400 opacity-55 line-through'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ch.color }}
                />
                <span>{ch.label}:</span>
                <span className="font-bold">
                  {typeof val === 'number'
                    ? `${Math.abs(val) >= 100 ? val.toFixed(1) : val.toFixed(2)}${ch.unit}`
                    : '—'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Chart Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {displayedSamples.length === 0 ? (
          <div className="h-full min-h-[110px] rounded-md border border-dashed border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)] flex flex-col items-center justify-center text-center px-4 gap-2">
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-300 font-medium">
              <Gauge className="w-4 h-4 text-teal-500" />
              <span>
                {isMs
                  ? 'Tiada strim telemetri I2C dirakam lagi.'
                  : 'No I2C multi-sensor telemetry stream captured yet.'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 max-w-md">
              {isMs
                ? 'Jalankan lakaran dengan BME280 / MPU6050 / Wire, atau klik "Sampel I2C" untuk melihat strim masa nyata berbilang sensor serentak.'
                : 'Run a sketch with BME280 / MPU6050 / Wire, or click "Sample I2C" to chart live multi-sensor I2C streams simultaneously.'}
            </p>
            <button
              type="button"
              onClick={pollI2cSensorsNow}
              className="px-3 py-1 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{isMs ? 'Sampel Sensor I2C Sekarang' : 'Sample I2C Sensors Now'}</span>
            </button>
          </div>
        ) : viewMode === 'OVERLAY' ? (
          <div className="h-full min-h-[130px] rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)] p-1.5 flex flex-col">
            <div className="flex items-center justify-between px-1 pb-1 text-[10.5px] font-mono-code text-slate-400">
              <span>
                {isMs
                  ? `Strim Serentak I2C (${displayedSamples.length} sampel)`
                  : `Simultaneous I2C Streams (${displayedSamples.length} samples)`}
              </span>
              <span>
                {normalizeOverlay
                  ? isMs
                    ? 'Skala Ternormal (0–100%)'
                    : 'Normalized Scale (0–100%)'
                  : isMs
                  ? 'Nilai Unit Asal'
                  : 'Raw Sensor Units'}
              </span>
            </div>
            <div className="flex-1 min-h-[100px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={displayedSamples} margin={{ top: 6, right: 12, left: -12, bottom: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis
                    dataKey="timeLabel"
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    domain={normalizeOverlay ? [0, 100] : ['auto', 'auto']}
                  />
                  <Tooltip
                    content={<I2cTooltip normalized={normalizeOverlay} />}
                  />
                  {activeChannels
                    .filter((ch) => !hiddenChannels.includes(ch.id))
                    .map((ch) => (
                      <Line
                        key={ch.id}
                        type="monotone"
                        dataKey={ch.id}
                        name={ch.label}
                        stroke={ch.color}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                        connectNulls
                      />
                    ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div
            className={`h-full min-h-[130px] grid gap-1.5 ${
              cardCount >= 3
                ? 'grid-cols-1 lg:grid-cols-3'
                : cardCount === 2
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1'
            }`}
          >
            {hasEnvCard && (
              <div className="min-h-[125px] rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)] p-1.5 flex flex-col">
                <div className="flex items-center justify-between px-1 pb-1 font-mono-code text-[10.5px]">
                  <span className="font-bold text-rose-400">
                    BME280 Environmental (0x76)
                  </span>
                  <span className="text-slate-400">
                    {latestRow?.bme_temp !== undefined ? `${latestRow.bme_temp.toFixed(1)}°C` : '—'}{' '}
                    · {latestRow?.bme_hum !== undefined ? `${latestRow.bme_hum.toFixed(0)}%` : '—'}{' '}
                    · {latestRow?.bme_press !== undefined ? `${latestRow.bme_press.toFixed(1)}hPa` : '—'}
                  </span>
                </div>
                <div className="flex-1 min-h-[90px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={displayedSamples} margin={{ top: 4, right: 6, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                      <XAxis dataKey="timeLabel" tick={{ fontSize: 9.5, fill: '#94a3b8' }} minTickGap={26} />
                      <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#94a3b8' }} domain={['auto', 'auto']} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9.5, fill: '#fbbf24' }} domain={['auto', 'auto']} />
                      <Tooltip content={<I2cTooltip />} />
                      {envChannels.map((ch) => (
                        <Line
                          key={ch.id}
                          yAxisId={ch.yAxisId ?? 'left'}
                          type="monotone"
                          dataKey={ch.id}
                          name={ch.label}
                          stroke={ch.color}
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {hasImuCard && (
              <div className="min-h-[125px] rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)] p-1.5 flex flex-col">
                <div className="flex items-center justify-between px-1 pb-1 font-mono-code text-[10.5px]">
                  <span className="font-bold text-teal-400">
                    MPU6050 6-Axis IMU (0x68)
                  </span>
                  <span className="text-slate-400">
                    {latestRow?.mpu_ax !== undefined ? `Ax:${latestRow.mpu_ax.toFixed(2)}g` : '—'}{' '}
                    {latestRow?.mpu_ay !== undefined ? `Ay:${latestRow.mpu_ay.toFixed(2)}g` : ''}{' '}
                    {latestRow?.mpu_az !== undefined ? `Az:${latestRow.mpu_az.toFixed(2)}g` : ''}
                  </span>
                </div>
                <div className="flex-1 min-h-[90px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={displayedSamples} margin={{ top: 4, right: 6, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                      <XAxis dataKey="timeLabel" tick={{ fontSize: 9.5, fill: '#94a3b8' }} minTickGap={26} />
                      <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#94a3b8' }} domain={['auto', 'auto']} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9.5, fill: '#fb923c' }} domain={['auto', 'auto']} />
                      <Tooltip content={<I2cTooltip />} />
                      {imuChannels.map((ch) => (
                        <Line
                          key={ch.id}
                          yAxisId={ch.yAxisId ?? 'left'}
                          type="monotone"
                          dataKey={ch.id}
                          name={ch.label}
                          stroke={ch.color}
                          strokeWidth={1.8}
                          dot={false}
                          isAnimationActive={false}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {hasAuxCard && (
              <div className="min-h-[125px] rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)] p-1.5 flex flex-col">
                <div className="flex items-center justify-between px-1 pb-1 font-mono-code text-[10.5px]">
                  <span className="font-bold text-slate-300">
                    Generic I2C Register Stream
                  </span>
                  <span className="text-slate-400">
                    {latestRow?.aux_i2c !== undefined ? `${latestRow.aux_i2c}` : '—'}
                  </span>
                </div>
                <div className="flex-1 min-h-[90px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={displayedSamples} margin={{ top: 4, right: 6, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                      <XAxis dataKey="timeLabel" tick={{ fontSize: 9.5, fill: '#94a3b8' }} minTickGap={26} />
                      <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#94a3b8' }} domain={['auto', 'auto']} />
                      <Tooltip content={<I2cTooltip />} />
                      {auxChannels.map((ch) => (
                        <Line
                          key={ch.id}
                          yAxisId="left"
                          type="monotone"
                          dataKey={ch.id}
                          name={ch.label}
                          stroke={ch.color}
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
