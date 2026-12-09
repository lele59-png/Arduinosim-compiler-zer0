import React, { useMemo, useState } from 'react';
import { Cpu, Pause, Play, Plus, RotateCcw, Waves } from 'lucide-react';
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

interface PaletteColor {
  hex: string;
  dotClass: string;
}

const SERIES_COLORS: PaletteColor[] = [
  { hex: '#2dd4bf', dotClass: 'bg-teal-400' },
  { hex: '#fbbf24', dotClass: 'bg-amber-400' },
  { hex: '#38bdf8', dotClass: 'bg-sky-400' },
  { hex: '#fb7185', dotClass: 'bg-rose-400' },
  { hex: '#a78bfa', dotClass: 'bg-violet-400' },
  { hex: '#34d399', dotClass: 'bg-emerald-400' },
  { hex: '#fb923c', dotClass: 'bg-orange-400' },
  { hex: '#22d3ee', dotClass: 'bg-cyan-400' },
];

const WINDOW_OPTIONS = [40, 80, 150] as const;

export function parseSerialLineTelemetry(text: string): Record<string, number> {
  const trimmed = text.trim();
  if (!trimmed) return {};

  // 1. JSON telemetry payload e.g. {"temp": 24.5, "hum": 60}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === 'number' && Number.isFinite(v)) {
            out[k] = v;
          }
        }
        if (Object.keys(out).length > 0) return out;
      }
    } catch {
      // fall through to regex parser
    }
  }

  // 2. Named Arduino Serial Plotter pairs e.g. "Suhu: 26.5 C | Kelembapan: 65 %" or "A0=512,B=1023"
  const labeled: Record<string, number> = {};
  const pairRegex = /([A-Za-z_][A-Za-z0-9_ ]{0,18}?)\s*[:=]\s*(-?\d+(?:\.\d+)?)/g;
  let match: RegExpExecArray | null = pairRegex.exec(trimmed);
  while (match !== null) {
    const label = match[1].replace(/\s+/g, ' ').trim();
    const val = Number(match[2]);
    if (label && Number.isFinite(val)) {
      labeled[label] = val;
    }
    match = pairRegex.exec(trimmed);
  }
  if (Object.keys(labeled).length > 0) {
    return labeled;
  }

  // 3. Unlabeled CSV / TSV / whitespace numbers -> CH1, CH2, ...
  const rawNums = trimmed.match(/-?\d+(?:\.\d+)?/g);
  if (!rawNums || rawNums.length === 0) return {};
  const positional: Record<string, number> = {};
  rawNums.slice(0, 6).forEach((tok, idx) => {
    const n = Number(tok);
    if (Number.isFinite(n)) {
      positional[`CH${idx + 1}`] = n;
    }
  });
  return positional;
}

interface TrackedSeriesMeta {
  id: string;
  dataKey: string;
  label: string;
  kind: 'var' | 'pin';
  color: PaletteColor;
  latestValue: number | null;
}

type PlotRow = Record<string, number | string>;

interface PlotterTooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
}

const PlotterTooltip: React.FC<{
  active?: boolean;
  label?: string | number;
  payload?: PlotterTooltipEntry[];
}> = ({ active, label, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] px-2.5 py-1.5 shadow-lg text-[11px] font-mono-code space-y-0.5">
      <div className="font-semibold text-slate-500 dark:text-slate-400">{label}</div>
      {payload.map((entry, idx) => (
        <div key={`${entry.name ?? idx}`} className="flex items-center justify-between gap-3">
          <span className="text-slate-700 dark:text-slate-200">{entry.name}</span>
          <span className="font-bold text-teal-600 dark:text-teal-300">
            {typeof entry.value === 'number'
              ? Number.isInteger(entry.value)
                ? entry.value
                : entry.value.toFixed(2)
              : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
};

export const SerialPlotterPane: React.FC = () => {
  const { state, selectedBoard, t, setSerialTab } = useIde();
  const isMs = state.lang === 'ms';

  const [windowSize, setWindowSize] = useState<number>(80);
  const [isPaused, setIsPaused] = useState(false);
  const [pausedSnapshot, setPausedSnapshot] = useState<{
    rows: PlotRow[];
    series: TrackedSeriesMeta[];
  } | null>(null);
  const [disabledVarNames, setDisabledVarNames] = useState<string[]>([]);
  const [trackedPins, setTrackedPins] = useState<string[]>([]);

  // All board pins available for selection
  const allBoardPins = useMemo(() => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    const pushPin = (p: string) => {
      if (!p || seen.has(p)) return;
      seen.add(p);
      ordered.push(p);
    };
    pushPin(selectedBoard.ledBuiltin);
    selectedBoard.analogPins.forEach(pushPin);
    selectedBoard.digitalPins.forEach(pushPin);
    Object.keys(state.pinStates).forEach(pushPin);
    return ordered;
  }, [selectedBoard, state.pinStates]);

  // Active pins detected in runtime simulation
  const activeSimPins = useMemo(() => {
    const set = new Set<string>();
    for (const s of state.oscilloscopeSamples.slice(-24)) {
      for (const k of Object.keys(s.voltages)) set.add(k);
    }
    for (const k of Object.keys(state.pinStates)) set.add(k);
    return Array.from(set);
  }, [state.oscilloscopeSamples, state.pinStates]);

  // Parse incoming serial lines
  const parsedSerialEntries = useMemo(() => {
    const entries: Array<{
      timestampMs: number;
      values: Record<string, number>;
    }> = [];
    const varNamesOrdered: string[] = [];
    const seenVars = new Set<string>();

    for (const line of state.serialLines.slice(-windowSize)) {
      const parsed = parseSerialLineTelemetry(line.text);
      const keys = Object.keys(parsed);
      if (keys.length === 0) continue;
      for (const k of keys) {
        if (!seenVars.has(k)) {
          seenVars.add(k);
          varNamesOrdered.push(k);
        }
      }
      entries.push({ timestampMs: line.timestampMs, values: parsed });
    }

    return { entries, varNamesOrdered };
  }, [state.serialLines, windowSize]);

  // Build available series metadata (Serial variables + selected/active pins)
  const { allVarSeries, allPinSeries, liveRows } = useMemo(() => {
    const latestVarValues: Record<string, number> = {};
    for (const entry of parsedSerialEntries.entries) {
      Object.assign(latestVarValues, entry.values);
    }

    const latestSample = state.oscilloscopeSamples[state.oscilloscopeSamples.length - 1];
    const latestPinVoltages: Record<string, number> = {
      ...(latestSample?.voltages ?? {}),
    };
    for (const [p, st] of Object.entries(state.pinStates)) {
      if (latestPinVoltages[p] === undefined) {
        latestPinVoltages[p] = st.analogOutVoltage ?? (st.digitalOut ? selectedBoard.voltage : 0);
      }
    }

    const varSeriesList: TrackedSeriesMeta[] = parsedSerialEntries.varNamesOrdered.map(
      (varName, idx) => ({
        id: `var:${varName}`,
        dataKey: `ser_${idx}`,
        label: varName,
        kind: 'var',
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        latestValue: latestVarValues[varName] ?? null,
      })
    );

    const candidatePins = Array.from(new Set([...trackedPins, ...activeSimPins])).slice(0, 8);
    const pinSeriesList: TrackedSeriesMeta[] = candidatePins.map((pinName, idx) => ({
      id: `pin:${pinName}`,
      dataKey: `pin_${pinName.replace(/[^A-Za-z0-9_]/g, '_')}`,
      label: `Pin ${pinName}`,
      kind: 'pin',
      color: SERIES_COLORS[(idx + varSeriesList.length) % SERIES_COLORS.length],
      latestValue: latestPinVoltages[pinName] ?? null,
    }));

    const enabledVars = varSeriesList.filter((s) => !disabledVarNames.includes(s.label));
    const enabledPins = pinSeriesList.filter((s) => trackedPins.includes(s.label.replace(/^Pin /, '')));

    const pinSamples = state.oscilloscopeSamples.slice(-windowSize);
    const serSamples = parsedSerialEntries.entries;

    const rows: PlotRow[] = [];
    if (enabledVars.length > 0 && enabledPins.length > 0 && pinSamples.length > 0) {
      const count = Math.max(serSamples.length, pinSamples.length);
      for (let i = 0; i < count; i++) {
        const serIdx = Math.min(
          serSamples.length - 1,
          Math.floor((i * serSamples.length) / count)
        );
        const pinIdx = Math.min(
          pinSamples.length - 1,
          Math.floor((i * pinSamples.length) / count)
        );
        const serEntry = serSamples[serIdx];
        const pinEntry = pinSamples[pinIdx];
        const row: PlotRow = {
          xLabel: `${(pinEntry.timeMs / 1000).toFixed(1)}s`,
        };
        for (const vs of enabledVars) {
          const val = serEntry?.values[vs.label];
          if (val !== undefined) row[vs.dataKey] = val;
        }
        for (const ps of enabledPins) {
          const pinName = ps.label.replace(/^Pin /, '');
          const v = pinEntry?.voltages[pinName];
          if (v !== undefined) row[ps.dataKey] = Number(v.toFixed(3));
        }
        rows.push(row);
      }
    } else if (enabledVars.length > 0) {
      serSamples.forEach((entry, idx) => {
        const row: PlotRow = {
          xLabel: `#${idx + 1}`,
        };
        for (const vs of enabledVars) {
          const val = entry.values[vs.label];
          if (val !== undefined) row[vs.dataKey] = val;
        }
        rows.push(row);
      });
    } else if (enabledPins.length > 0 && pinSamples.length > 0) {
      pinSamples.forEach((sample) => {
        const row: PlotRow = {
          xLabel: `${(sample.timeMs / 1000).toFixed(1)}s`,
        };
        for (const ps of enabledPins) {
          const pinName = ps.label.replace(/^Pin /, '');
          const v = sample.voltages[pinName];
          if (v !== undefined) row[ps.dataKey] = Number(v.toFixed(3));
        }
        rows.push(row);
      });
    }

    return {
      allVarSeries: varSeriesList,
      allPinSeries: pinSeriesList,
      liveRows: rows,
    };
  }, [
    parsedSerialEntries,
    state.oscilloscopeSamples,
    state.pinStates,
    selectedBoard.voltage,
    trackedPins,
    activeSimPins,
    disabledVarNames,
    windowSize,
  ]);

  const activeLiveSeries = useMemo(() => {
    const vars = allVarSeries.filter((s) => !disabledVarNames.includes(s.label));
    const pins = allPinSeries.filter((s) =>
      trackedPins.includes(s.label.replace(/^Pin /, ''))
    );
    return [...vars, ...pins];
  }, [allVarSeries, allPinSeries, disabledVarNames, trackedPins]);

  const displayedSeries = isPaused && pausedSnapshot ? pausedSnapshot.series : activeLiveSeries;
  const displayedRows = isPaused && pausedSnapshot ? pausedSnapshot.rows : liveRows;

  const hasSerialSeries = displayedSeries.some((s) => s.kind === 'var');
  const hasPinSeries = displayedSeries.some((s) => s.kind === 'pin');

  const toggleVar = (varName: string) => {
    setDisabledVarNames((prev) =>
      prev.includes(varName) ? prev.filter((x) => x !== varName) : [...prev, varName]
    );
  };

  const togglePin = (pinName: string) => {
    setTrackedPins((prev) =>
      prev.includes(pinName) ? prev.filter((x) => x !== pinName) : [...prev, pinName]
    );
  };

  const togglePause = () => {
    if (!isPaused) {
      setPausedSnapshot({ rows: liveRows, series: activeLiveSeries });
      setIsPaused(true);
    } else {
      setPausedSnapshot(null);
      setIsPaused(false);
    }
  };

  const availablePinsToAdd = allBoardPins.filter((p) => !trackedPins.includes(p));

  return (
    <div className="flex-1 flex flex-col p-2 gap-1.5 min-h-0">
      {/* Variable & Pin Tracker Controls */}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5 text-[11px] font-mono-code">
        {/* Detected Serial Variables */}
        {allVarSeries.map((s) => {
          const enabled = !disabledVarNames.includes(s.label);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleVar(s.label)}
              title={
                isMs
                  ? `Klik untuk ${enabled ? 'sembunyi' : 'papar'} pemboleh ubah ${s.label}`
                  : `Click to ${enabled ? 'hide' : 'track'} variable ${s.label}`
              }
              className={`h-6 px-2 rounded-md border flex items-center gap-1.5 cursor-pointer transition-opacity ${
                enabled
                  ? 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-800 dark:text-slate-100 font-semibold'
                  : 'bg-transparent border-[var(--ide-border-subtle)]/50 text-slate-400 opacity-55'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${s.color.dotClass}`} />
              <span>{s.label}</span>
              {s.latestValue !== null && (
                <span className="text-slate-500 dark:text-slate-300">
                  : {Number.isInteger(s.latestValue) ? s.latestValue : s.latestValue.toFixed(2)}
                </span>
              )}
            </button>
          );
        })}

        {/* Active / Tracked Board Pins */}
        {allPinSeries.map((s) => {
          const pinName = s.label.replace(/^Pin /, '');
          const enabled = trackedPins.includes(pinName);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => togglePin(pinName)}
              title={
                isMs
                  ? `Klik untuk ${enabled ? 'henti jejak' : 'jejak'} voltan Pin ${pinName}`
                  : `Click to ${enabled ? 'untrack' : 'track'} Pin ${pinName} voltage`
              }
              className={`h-6 px-2 rounded-md border flex items-center gap-1.5 cursor-pointer transition-opacity ${
                enabled
                  ? 'bg-[var(--ide-panel-surface)] border-teal-500/45 text-slate-800 dark:text-slate-100 font-semibold'
                  : 'bg-transparent border-[var(--ide-border-subtle)]/60 text-slate-400 opacity-65 hover:opacity-100'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${s.color.dotClass}`} />
              <span>{s.label}</span>
              {s.latestValue !== null && (
                <span className="text-slate-500 dark:text-slate-300">
                  : {s.latestValue.toFixed(2)}V
                </span>
              )}
            </button>
          );
        })}

        {/* Add Pin Dropdown */}
        {availablePinsToAdd.length > 0 && (
          <div className="relative inline-flex items-center">
            <Plus className="w-3 h-3 text-teal-500 absolute left-1.5 pointer-events-none" />
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) togglePin(e.target.value);
              }}
              aria-label={isMs ? 'Jejak Pin Board' : 'Track Board Pin'}
              className="h-6 pl-5 pr-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[11px] font-mono-code text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="">{isMs ? 'Jejak Pin...' : 'Track Pin...'}</option>
              {availablePinsToAdd.map((pin) => (
                <option key={pin} value={pin}>
                  Pin {pin}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Right Controls: Window Size, Reset, Pause/Resume */}
        <div className="ml-auto flex items-center gap-1 shrink-0">
          <select
            value={windowSize}
            onChange={(e) => setWindowSize(Number(e.target.value))}
            aria-label={isMs ? 'Saiz Tetingkap Sampel' : 'Sample Window Size'}
            className="h-6 px-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[10.5px] font-mono-code text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            {WINDOW_OPTIONS.map((w) => (
              <option key={w} value={w}>
                {w} pts
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={togglePause}
            title={isPaused ? (isMs ? 'Sambung graf' : 'Resume plot') : (isMs ? 'Jeda graf' : 'Pause plot')}
            className={`h-6 px-2 rounded-md border flex items-center gap-1 text-[10.5px] cursor-pointer ${
              isPaused
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-500 font-semibold'
                : 'border-[var(--ide-border-subtle)] text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{isPaused ? (isMs ? 'Sambung' : 'Resume') : (isMs ? 'Jeda' : 'Pause')}</span>
          </button>

          <button
            type="button"
            onClick={() => setSerialTab('OSCILLOSCOPE')}
            title={
              isMs
                ? 'Buka panel analisis gelombang Osiloskop & Penganalisis Logik'
                : 'Open interactive Oscilloscope waveform & Logic Analyzer panel'
            }
            className="h-6 px-2 rounded-md border border-teal-500/40 bg-teal-500/10 hover:bg-teal-500/20 text-teal-600 dark:text-teal-300 flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer"
          >
            <Waves className="w-3 h-3" />
            <span>{isMs ? 'Osiloskop' : 'Scope'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSerialTab('BUS_SNIFFER')}
            title={
              isMs
                ? 'Buka penangkap trafik bas I2C / SPI & penyahkod daftar sensor'
                : 'Open I2C / SPI bus traffic protocol sniffer'
            }
            className="h-6 px-2 rounded-md border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-300 flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer"
          >
            <Cpu className="w-3 h-3" />
            <span>I2C/SPI</span>
          </button>

          {(disabledVarNames.length > 0 || trackedPins.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setDisabledVarNames([]);
                setTrackedPins([]);
              }}
              title={isMs ? 'Set semula pilihan' : 'Reset selection'}
              className="h-6 w-6 rounded-md border border-[var(--ide-border-subtle)] flex items-center justify-center text-slate-500 hover:text-teal-500 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Recharts Graph Viewport */}
      {displayedRows.length === 0 || displayedSeries.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-4 text-xs text-slate-500 rounded-md bg-[var(--ide-canvas-bench)] border border-[var(--ide-border-subtle)] gap-1">
          <span>{t.emptyPlotter}</span>
          <span className="text-[11px] text-slate-400">
            {isMs
              ? 'Format disokong: Serial.println(val), "Temp:24.5,Hum:60", atau pilih pin daripada menu Jejak Pin.'
              : 'Supports Serial.println(val), "Temp:24.5,Hum:60", JSON, or selecting pins via Track Pin.'}
          </span>
        </div>
      ) : (
        <div className="flex-1 min-h-0 w-full rounded-md bg-[var(--ide-canvas-bench)] border border-[var(--ide-border-subtle)] p-1.5">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={displayedRows} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="rgba(148, 163, 184, 0.16)" strokeDasharray="3 3" />
              <XAxis
                dataKey="xLabel"
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                stroke="rgba(148, 163, 184, 0.3)"
                minTickGap={24}
              />
              {hasSerialSeries && (
                <YAxis
                  yAxisId="serial"
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  stroke="rgba(148, 163, 184, 0.3)"
                  width={44}
                />
              )}
              {hasPinSeries && (
                <YAxis
                  yAxisId="pin"
                  orientation={hasSerialSeries ? 'right' : 'left'}
                  domain={[0, Math.ceil(selectedBoard.voltage * 10) / 10]}
                  unit="V"
                  tick={{ fontSize: 10, fill: '#2dd4bf' }}
                  stroke="rgba(45, 212, 191, 0.35)"
                  width={44}
                />
              )}
              <Tooltip content={<PlotterTooltip />} />
              {displayedSeries.map((s) => (
                <Line
                  key={s.id}
                  type="monotone"
                  yAxisId={s.kind === 'pin' ? 'pin' : 'serial'}
                  dataKey={s.dataKey}
                  name={s.kind === 'pin' ? `${s.label} (V)` : s.label}
                  stroke={s.color.hex}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 3.5 }}
                  isAnimationActive={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
