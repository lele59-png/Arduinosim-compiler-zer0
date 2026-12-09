import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Crosshair,
  Download,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Waves,
  Zap,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import type { LogicTransitionEvent, OscilloscopeSample } from '../types/models';
import { parseSerialLineTelemetry } from './SerialPlotterPane';

const SCOPE_COLORS = [
  '#2dd4bf',
  '#fbbf24',
  '#38bdf8',
  '#fb7185',
  '#a78bfa',
  '#34d399',
  '#fb923c',
  '#22d3ee',
  '#f472b6',
  '#84cc16',
];

const WINDOW_SIZES = [30, 60, 120, 240] as const;
type CouplingMode = 'DC' | 'AC';
type VerticalScaleMode = 'FULL' | 'AUTO';
type TriggerEdge = 'FREE' | 'RISING' | 'FALLING';
type SecondaryPanelMode = 'LOGIC' | 'SPECTRUM';
type LogicThresholdPreset = 'AUTO' | 'TTL_1V4' | 'CMOS_3V3' | 'CMOS_5V';

interface ChannelMetric {
  id: string;
  label: string;
  color: string;
  isSerial: boolean;
  latest: number;
  min: number;
  max: number;
  vpp: number;
  avg: number;
  rms: number;
  stdDev: number;
  freqHz: number | null;
  dutyPct: number | null;
  edges: number;
}

interface LogicSegment {
  tStart: number;
  tEnd: number;
  level: 0 | 1;
}

interface DigitalPinTimingSummary {
  pin: string;
  roleTag: string | null;
  color: string;
  currentLevel: 0 | 1;
  risingEdges: number;
  fallingEdges: number;
  lastHighMs: number | null;
  lastLowMs: number | null;
  periodMs: number | null;
  freqHz: number | null;
  dutyPct: number;
  pwmPct: number | null;
  segments: LogicSegment[];
}

function computeChannelMetrics(
  id: string,
  label: string,
  color: string,
  isSerial: boolean,
  values: number[],
  timesMs: number[],
  threshold: number
): ChannelMetric {
  if (values.length === 0) {
    return {
      id,
      label,
      color,
      isSerial,
      latest: 0,
      min: 0,
      max: 0,
      vpp: 0,
      avg: 0,
      rms: 0,
      stdDev: 0,
      freqHz: null,
      dutyPct: null,
      edges: 0,
    };
  }

  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let sumSq = 0;

  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    sumSq += v * v;
  }

  const n = values.length;
  const avg = sum / n;
  const rms = Math.sqrt(sumSq / n);
  const vpp = max - min;

  let varSum = 0;
  for (const v of values) {
    const d = v - avg;
    varSum += d * d;
  }
  const stdDev = Math.sqrt(varSum / n);

  const dynThreshold = vpp > 0.15 ? min + vpp * 0.5 : threshold;
  let highCount = 0;
  let edges = 0;
  const risingTimes: number[] = [];

  let prevHigh = values[0] >= dynThreshold;
  if (prevHigh) highCount++;

  for (let i = 1; i < n; i++) {
    const isHigh = values[i] >= dynThreshold;
    if (isHigh) highCount++;
    if (isHigh !== prevHigh) {
      edges++;
      if (isHigh && timesMs[i] !== undefined) {
        risingTimes.push(timesMs[i]);
      }
      prevHigh = isHigh;
    }
  }

  let freqHz: number | null = null;
  if (risingTimes.length >= 2) {
    let periodSum = 0;
    for (let i = 1; i < risingTimes.length; i++) {
      periodSum += risingTimes[i] - risingTimes[i - 1];
    }
    const avgPeriodMs = periodSum / (risingTimes.length - 1);
    if (avgPeriodMs > 0.1) {
      freqHz = 1000 / avgPeriodMs;
    }
  }

  const dutyPct = n > 0 ? (highCount / n) * 100 : null;

  return {
    id,
    label,
    color,
    isSerial,
    latest: values[n - 1],
    min,
    max,
    vpp,
    avg,
    rms,
    stdDev,
    freqHz,
    dutyPct,
    edges,
  };
}

function computeDftSpectrum(values: number[], sampleRateHz: number): Array<{ freqHz: number; mag: number }> {
  const n = Math.min(128, values.length);
  if (n < 8 || sampleRateHz <= 0) return [];
  const slice = values.slice(-n);
  const mean = slice.reduce((a, b) => a + b, 0) / n;
  const bins: Array<{ freqHz: number; mag: number }> = [];
  const half = Math.floor(n / 2);

  for (let k = 1; k <= half; k++) {
    let re = 0;
    let im = 0;
    for (let t = 0; t < n; t++) {
      const win = 0.5 * (1 - Math.cos((2 * Math.PI * t) / (n - 1)));
      const x = (slice[t] - mean) * win;
      const angle = (2 * Math.PI * k * t) / n;
      re += x * Math.cos(angle);
      im -= x * Math.sin(angle);
    }
    const mag = (2 * Math.hypot(re, im)) / n;
    bins.push({ freqHz: (k * sampleRateHz) / n, mag });
  }
  return bins;
}

function buildDigitalPinTiming(
  pin: string,
  roleTag: string | null,
  color: string,
  tStart: number,
  tEnd: number,
  thresholdV: number,
  transitions: LogicTransitionEvent[],
  samples: OscilloscopeSample[],
  pwmDuty: number | null
): DigitalPinTimingSummary {
  const span = Math.max(1, tEnd - tStart);

  // Gather exact transitions for this pin
  const pinEvents = transitions
    .filter((ev) => ev.pin === pin)
    .sort((a, b) => a.timeMs - b.timeMs);

  let initialLevel: 0 | 1 = 0;
  // Find latest level at or before tStart
  for (const ev of pinEvents) {
    if (ev.timeMs <= tStart) initialLevel = ev.level;
    else break;
  }

  // Fallback / augment with oscilloscopeSamples if no VM transitions exist for this pin (e.g. external circuit input)
  const inWindowEvents: Array<{ timeMs: number; level: 0 | 1 }> = pinEvents
    .filter((ev) => ev.timeMs > tStart && ev.timeMs <= tEnd)
    .map((ev) => ({ timeMs: ev.timeMs, level: ev.level }));

  if (pinEvents.length === 0 && samples.length > 0) {
    const firstV = samples[0].voltages[pin] ?? 0;
    initialLevel = firstV >= thresholdV ? 1 : 0;
    let prevL: 0 | 1 = initialLevel;
    for (let i = 1; i < samples.length; i++) {
      const v = samples[i].voltages[pin] ?? 0;
      const lvl: 0 | 1 = v >= thresholdV ? 1 : 0;
      if (lvl !== prevL) {
        inWindowEvents.push({ timeMs: samples[i].timeMs, level: lvl });
        prevL = lvl;
      }
    }
  }

  const segments: LogicSegment[] = [];
  let cursorT = tStart;
  let cursorL: 0 | 1 = initialLevel;
  let risingEdges = 0;
  let fallingEdges = 0;
  const risingTimes: number[] = [];

  for (const ev of inWindowEvents) {
    if (ev.timeMs > cursorT) {
      segments.push({ tStart: cursorT, tEnd: ev.timeMs, level: cursorL });
    }
    if (ev.level !== cursorL) {
      if (ev.level === 1) {
        risingEdges++;
        risingTimes.push(ev.timeMs);
      } else {
        fallingEdges++;
      }
      cursorL = ev.level;
    }
    cursorT = Math.max(cursorT, ev.timeMs);
  }
  if (cursorT < tEnd || segments.length === 0) {
    segments.push({ tStart: cursorT, tEnd: Math.max(tEnd, cursorT + 0.1), level: cursorL });
  }

  let highTotalMs = 0;
  let lastHighMs: number | null = null;
  let lastLowMs: number | null = null;
  for (const seg of segments) {
    const dur = Math.max(0, seg.tEnd - seg.tStart);
    if (seg.level === 1) {
      highTotalMs += dur;
      if (dur > 0) lastHighMs = dur;
    } else if (dur > 0) {
      lastLowMs = dur;
    }
  }

  let periodMs: number | null = null;
  let freqHz: number | null = null;
  if (risingTimes.length >= 2) {
    periodMs = (risingTimes[risingTimes.length - 1] - risingTimes[0]) / (risingTimes.length - 1);
    if (periodMs > 0.05) {
      freqHz = 1000 / periodMs;
    }
  }

  const dutyPct = Math.min(100, Math.max(0, (highTotalMs / span) * 100));

  return {
    pin,
    roleTag,
    color,
    currentLevel: cursorL,
    risingEdges,
    fallingEdges,
    lastHighMs,
    lastLowMs,
    periodMs,
    freqHz,
    dutyPct,
    pwmPct: pwmDuty !== null && pwmDuty > 0 && pwmDuty < 1 ? Math.round(pwmDuty * 100) : null,
    segments,
  };
}

export const OscilloscopeAnalysisPane: React.FC = () => {
  const { state, selectedBoard } = useIde();
  const isMs = state.lang === 'ms';

  const [isHold, setIsHold] = useState(false);
  const [singleArmed, setSingleArmed] = useState(false);
  const [frozenSamples, setFrozenSamples] = useState<OscilloscopeSample[] | null>(null);
  const [frozenLogic, setFrozenLogic] = useState<LogicTransitionEvent[] | null>(null);
  const [windowSize, setWindowSize] = useState<number>(120);
  const [panOffset, setPanOffset] = useState(0);
  const [coupling, setCoupling] = useState<CouplingMode>('DC');
  const [verticalScale, setVerticalScale] = useState<VerticalScaleMode>('FULL');
  const [triggerEdge, setTriggerEdge] = useState<TriggerEdge>('FREE');
  const [triggerPin, setTriggerPin] = useState<string>('');
  const [triggerLevel, setTriggerLevel] = useState<number>(() =>
    Number((selectedBoard.voltage * 0.5).toFixed(2))
  );
  const [hiddenChannels, setHiddenChannels] = useState<string[]>([]);
  const [includeSerialTelemetry, setIncludeSerialTelemetry] = useState<boolean>(true);
  const [secondaryMode, setSecondaryMode] = useState<SecondaryPanelMode>('LOGIC');
  const [logicThresholdPreset, setLogicThresholdPreset] = useState<LogicThresholdPreset>('AUTO');
  const [pinnedLogicPins, setPinnedLogicPins] = useState<string[]>([]);
  const [hiddenLogicPins, setHiddenLogicPins] = useState<string[]>([]);
  const [cursorsEnabled, setCursorsEnabled] = useState<boolean>(false);
  const [cursorAFrac, setCursorAFrac] = useState<number>(0.28);
  const [cursorBFrac, setCursorBFrac] = useState<number>(0.72);
  const [activeCursorDrag, setActiveCursorDrag] = useState<'A' | 'B' | null>(null);
  const [hoverFrac, setHoverFrac] = useState<number | null>(null);
  const [hoverLogicLaneIdx, setHoverLogicLaneIdx] = useState<number | null>(null);
  const [primarySpectrumId, setPrimarySpectrumId] = useState<string>('');
  const [showLogicTimingTable, setShowLogicTimingTable] = useState<boolean>(false);

  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const secondaryCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Keep trigger level sensible when switching boards
  useEffect(() => {
    setTriggerLevel((prev) => Math.min(selectedBoard.voltage, Math.max(0.2, prev)));
  }, [selectedBoard.voltage]);

  const logicThresholdV = useMemo(() => {
    if (logicThresholdPreset === 'TTL_1V4') return 1.4;
    if (logicThresholdPreset === 'CMOS_3V3') return 1.65;
    if (logicThresholdPreset === 'CMOS_5V') return 2.5;
    return Number((selectedBoard.voltage * 0.45).toFixed(2));
  }, [logicThresholdPreset, selectedBoard.voltage]);

  // Single-shot trigger detector
  const prevTrigSampleRef = useRef<number | null>(null);
  useEffect(() => {
    if (!singleArmed || isHold) return;
    const samples = state.oscilloscopeSamples;
    if (samples.length < 2) return;
    const targetPin = triggerPin || Object.keys(samples[samples.length - 1].voltages)[0];
    if (!targetPin) return;

    const curr = samples[samples.length - 1].voltages[targetPin];
    const prev = prevTrigSampleRef.current ?? samples[samples.length - 2].voltages[targetPin];
    if (curr === undefined || prev === undefined) return;
    prevTrigSampleRef.current = curr;

    const triggered =
      triggerEdge === 'RISING'
        ? prev < triggerLevel && curr >= triggerLevel
        : triggerEdge === 'FALLING'
        ? prev > triggerLevel && curr <= triggerLevel
        : Math.abs(curr - prev) > 0.05;

    if (triggered) {
      setFrozenSamples(samples.slice());
      setFrozenLogic(state.logicTransitions.slice());
      setIsHold(true);
      setSingleArmed(false);
    }
  }, [
    state.oscilloscopeSamples,
    state.logicTransitions,
    singleArmed,
    isHold,
    triggerPin,
    triggerEdge,
    triggerLevel,
  ]);

  const activeSamples = useMemo(() => {
    const base = isHold && frozenSamples ? frozenSamples : state.oscilloscopeSamples;
    if (base.length === 0) return [];
    const maxOffset = Math.max(0, base.length - windowSize);
    const clampedOffset = Math.min(maxOffset, Math.max(0, panOffset));
    const end = base.length - clampedOffset;
    const start = Math.max(0, end - windowSize);
    return base.slice(start, end);
  }, [isHold, frozenSamples, state.oscilloscopeSamples, windowSize, panOffset]);

  const activeLogicTransitions = useMemo(
    () => (isHold && frozenLogic ? frozenLogic : state.logicTransitions),
    [isHold, frozenLogic, state.logicTransitions]
  );

  // Build Analog/Scope Pin + Optional Serial Sensor channels
  const { channels, seriesMap, timesMs } = useMemo(() => {
    const pinSet = new Set<string>();
    for (const s of activeSamples) {
      for (const k of Object.keys(s.voltages)) pinSet.add(k);
    }
    for (const k of Object.keys(state.pinStates)) pinSet.add(k);
    const pinList = Array.from(pinSet).slice(0, 6);

    const parsedSerialRows = includeSerialTelemetry
      ? state.serialLines.slice(-activeSamples.length || -60).map((ln) => ({
          ts: ln.timestampMs,
          vals: parseSerialLineTelemetry(ln.text),
        }))
      : [];
    const serialKeySet = new Set<string>();
    for (const row of parsedSerialRows) {
      for (const k of Object.keys(row.vals)) serialKeySet.add(k);
    }
    const serialKeys = Array.from(serialKeySet).slice(0, 3);

    const outChannels: Array<{ id: string; label: string; color: string; isSerial: boolean }> = [];
    const map = new Map<string, number[]>();

    pinList.forEach((pin, idx) => {
      const id = `pin:${pin}`;
      outChannels.push({
        id,
        label: `Pin ${pin}`,
        color: SCOPE_COLORS[idx % SCOPE_COLORS.length],
        isSerial: false,
      });
      map.set(
        id,
        activeSamples.map((s) => s.voltages[pin] ?? 0)
      );
    });

    if (includeSerialTelemetry && activeSamples.length > 0 && parsedSerialRows.length > 0) {
      serialKeys.forEach((key, idx) => {
        const id = `ser:${key}`;
        outChannels.push({
          id,
          label: key,
          color: SCOPE_COLORS[(pinList.length + idx) % SCOPE_COLORS.length],
          isSerial: true,
        });
        const aligned: number[] = [];
        for (let i = 0; i < activeSamples.length; i++) {
          const sIdx = Math.min(
            parsedSerialRows.length - 1,
            Math.floor((i * parsedSerialRows.length) / Math.max(1, activeSamples.length))
          );
          const v = parsedSerialRows[sIdx]?.vals[key];
          aligned.push(typeof v === 'number' && Number.isFinite(v) ? v : aligned[aligned.length - 1] ?? 0);
        }
        map.set(id, aligned);
      });
    }

    return {
      channels: outChannels,
      seriesMap: map,
      timesMs: activeSamples.map((s) => s.timeMs),
    };
  }, [activeSamples, state.pinStates, state.serialLines, includeSerialTelemetry]);

  const visibleChannels = useMemo(
    () => channels.filter((ch) => !hiddenChannels.includes(ch.id)),
    [channels, hiddenChannels]
  );

  // Build Multi-Channel Digital Logic Analyzer pin list (up to 10 channels)
  const getPinRoleTag = (pin: string): string | null => {
    if (pin === selectedBoard.i2c.sda) return 'SDA';
    if (pin === selectedBoard.i2c.scl) return 'SCL';
    if (pin === selectedBoard.spi.mosi) return 'MOSI';
    if (pin === selectedBoard.spi.miso) return 'MISO';
    if (pin === selectedBoard.spi.sck) return 'SCK';
    if (pin === selectedBoard.spi.ss) return 'SS';
    if (state.pinStates[pin]?.toneFreq) return 'TONE';
    if (state.pinStates[pin]?.pwmDuty && state.pinStates[pin].pwmDuty > 0 && state.pinStates[pin].pwmDuty < 1) {
      return 'PWM';
    }
    return null;
  };

  const detectedLogicPins = useMemo(() => {
    const set = new Set<string>();
    for (const p of pinnedLogicPins) set.add(p);
    for (const ev of activeLogicTransitions) set.add(ev.pin);
    for (const k of Object.keys(state.pinStates)) set.add(k);
    for (const s of activeSamples) {
      for (const k of Object.keys(s.voltages)) set.add(k);
    }
    // Include wired board pins from netlist
    for (const wire of state.wires) {
      for (const ref of [wire.fromRef, wire.toRef]) {
        if (ref.startsWith('board:')) {
          const p = ref.slice(6);
          if (selectedBoard.digitalPins.includes(p) || selectedBoard.analogPins.includes(p)) {
            set.add(p);
          }
        }
      }
    }
    if (set.size === 0) {
      set.add(selectedBoard.ledBuiltin || '13');
    }
    return Array.from(set).slice(0, 12);
  }, [
    pinnedLogicPins,
    activeLogicTransitions,
    state.pinStates,
    activeSamples,
    state.wires,
    selectedBoard,
  ]);

  const visibleLogicPins = useMemo(
    () => detectedLogicPins.filter((p) => !hiddenLogicPins.includes(p)).slice(0, 10),
    [detectedLogicPins, hiddenLogicPins]
  );

  const windowTimeStart = timesMs.length > 0 ? timesMs[0] : 0;
  const windowTimeEnd = timesMs.length > 1 ? timesMs[timesMs.length - 1] : windowTimeStart + 100;

  const logicPinSummaries = useMemo<DigitalPinTimingSummary[]>(() => {
    return visibleLogicPins.map((pin, idx) => {
      const color = SCOPE_COLORS[idx % SCOPE_COLORS.length];
      const roleTag = getPinRoleTag(pin);
      const pwmDuty = state.pinStates[pin]?.pwmDuty ?? null;
      return buildDigitalPinTiming(
        pin,
        roleTag,
        color,
        windowTimeStart,
        windowTimeEnd,
        logicThresholdV,
        activeLogicTransitions,
        activeSamples,
        pwmDuty
      );
    });
  }, [
    visibleLogicPins,
    windowTimeStart,
    windowTimeEnd,
    logicThresholdV,
    activeLogicTransitions,
    activeSamples,
    state.pinStates,
  ]);

  // Ensure default trigger pin & spectrum channel
  useEffect(() => {
    const pinChs = channels.filter((c) => !c.isSerial);
    if (!triggerPin && pinChs.length > 0) {
      setTriggerPin(pinChs[0].id.replace(/^pin:/, ''));
    }
    if ((!primarySpectrumId || !channels.some((c) => c.id === primarySpectrumId)) && channels.length > 0) {
      setPrimarySpectrumId(channels[0].id);
    }
  }, [channels, triggerPin, primarySpectrumId]);

  const channelMetrics = useMemo<ChannelMetric[]>(() => {
    return visibleChannels.map((ch) =>
      computeChannelMetrics(
        ch.id,
        ch.label,
        ch.color,
        ch.isSerial,
        seriesMap.get(ch.id) ?? [],
        timesMs,
        triggerLevel
      )
    );
  }, [visibleChannels, seriesMap, timesMs, triggerLevel]);

  const totalCurrentMa = useMemo(
    () => state.components.reduce((acc, c) => acc + (c.runtimeState.currentMa || 0), 0),
    [state.components]
  );

  const { yMin, yMax } = useMemo(() => {
    const boardMax = Math.max(3.3, selectedBoard.voltage);
    if (coupling === 'DC' && verticalScale === 'FULL' && !visibleChannels.some((c) => c.isSerial)) {
      return { yMin: 0, yMax: boardMax };
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const ch of visibleChannels) {
      const vals = seriesMap.get(ch.id) ?? [];
      if (vals.length === 0) continue;
      const mean = coupling === 'AC' ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      for (const raw of vals) {
        const v = raw - mean;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      return coupling === 'AC' ? { yMin: -2.5, yMax: 2.5 } : { yMin: 0, yMax: boardMax };
    }
    const span = Math.max(0.2, hi - lo);
    const pad = span * 0.14;
    return { yMin: lo - pad, yMax: hi + pad };
  }, [visibleChannels, seriesMap, coupling, verticalScale, selectedBoard.voltage]);

  // Cursor / Hover calculations (synchronized across Oscilloscope + Logic Analyzer)
  const sampleCount = activeSamples.length;
  const hoverIdx =
    hoverFrac !== null && sampleCount > 0
      ? Math.min(sampleCount - 1, Math.max(0, Math.round(hoverFrac * (sampleCount - 1))))
      : null;

  const cursorAIdx =
    sampleCount > 0 ? Math.min(sampleCount - 1, Math.max(0, Math.round(cursorAFrac * (sampleCount - 1)))) : 0;
  const cursorBIdx =
    sampleCount > 0 ? Math.min(sampleCount - 1, Math.max(0, Math.round(cursorBFrac * (sampleCount - 1)))) : 0;

  const cursorStats = useMemo(() => {
    if (!cursorsEnabled || sampleCount < 2) return null;
    const span = Math.max(0.1, windowTimeEnd - windowTimeStart);
    const tA = windowTimeStart + cursorAFrac * span;
    const tB = windowTimeStart + cursorBFrac * span;
    const dtMs = Math.abs(tB - tA);
    const freqHz = dtMs > 0.05 ? 1000 / dtMs : null;
    const primary = visibleChannels[0];
    const primaryVals = primary ? seriesMap.get(primary.id) ?? [] : [];
    const vA = primaryVals[cursorAIdx] ?? 0;
    const vB = primaryVals[cursorBIdx] ?? 0;
    return {
      tA,
      tB,
      dtMs,
      freqHz,
      dv: vB - vA,
      primaryLabel: primary?.label ?? '',
      vA,
      vB,
    };
  }, [
    cursorsEnabled,
    sampleCount,
    windowTimeStart,
    windowTimeEnd,
    cursorAFrac,
    cursorBFrac,
    cursorAIdx,
    cursorBIdx,
    visibleChannels,
    seriesMap,
  ]);

  // Hover pulse readout on Logic Analyzer
  const hoveredPulseInfo = useMemo(() => {
    if (hoverFrac === null || hoverLogicLaneIdx === null) return null;
    const summary = logicPinSummaries[hoverLogicLaneIdx];
    if (!summary) return null;
    const span = Math.max(0.1, windowTimeEnd - windowTimeStart);
    const tHover = windowTimeStart + hoverFrac * span;
    const seg =
      summary.segments.find((s) => tHover >= s.tStart && tHover <= s.tEnd) ??
      summary.segments[summary.segments.length - 1];
    if (!seg) return null;
    return {
      pin: summary.pin,
      level: seg.level,
      durationMs: Math.max(0, seg.tEnd - seg.tStart),
      tStart: seg.tStart,
      tEnd: seg.tEnd,
    };
  }, [hoverFrac, hoverLogicLaneIdx, logicPinSummaries, windowTimeStart, windowTimeEnd]);

  // Draw Main Oscilloscope Canvas
  useEffect(() => {
    const canvas = scopeCanvasRef.current;
    if (!canvas || activeSamples.length === 0 || visibleChannels.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const padLeft = 40;
    const padRight = 10;
    const padTop = 10;
    const padBottom = 16;
    const plotW = Math.max(20, w - padLeft - padRight);
    const plotH = Math.max(20, h - padTop - padBottom);
    const ySpan = Math.max(0.05, yMax - yMin);

    const valToY = (v: number) => padTop + plotH - ((v - yMin) / ySpan) * plotH;

    // Graticule grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const gy = padTop + (plotH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padLeft, gy);
      ctx.lineTo(padLeft + plotW, gy);
      ctx.stroke();

      const labelV = yMax - (ySpan * g) / 4;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${labelV.toFixed(2)}`, padLeft - 4, gy + 3);
    }

    for (let xDiv = 0; xDiv <= 8; xDiv++) {
      const gx = padLeft + (plotW * xDiv) / 8;
      ctx.beginPath();
      ctx.moveTo(gx, padTop);
      ctx.lineTo(gx, padTop + plotH);
      ctx.stroke();
    }

    if (timesMs.length >= 2) {
      const tStart = (timesMs[0] / 1000).toFixed(2);
      const tEnd = (timesMs[timesMs.length - 1] / 1000).toFixed(2);
      const dtTotal = Math.max(0, timesMs[timesMs.length - 1] - timesMs[0]);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.font = '9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${tStart}s`, padLeft, h - 4);
      ctx.textAlign = 'center';
      ctx.fillText(`Δ${Math.round(dtTotal)}ms (${Math.round(dtTotal / 8)}ms/div)`, padLeft + plotW / 2, h - 4);
      ctx.textAlign = 'right';
      ctx.fillText(`${tEnd}s`, padLeft + plotW, h - 4);
    }

    if (coupling === 'DC' && triggerLevel >= yMin && triggerLevel <= yMax) {
      const trigY = valToY(triggerLevel);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padLeft, trigY);
      ctx.lineTo(padLeft + plotW, trigY);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`T:${triggerLevel.toFixed(1)}V`, padLeft + 4, Math.max(padTop + 9, trigY - 3));
    }

    const stepX = activeSamples.length > 1 ? plotW / (activeSamples.length - 1) : plotW;
    visibleChannels.forEach((ch) => {
      const rawVals = seriesMap.get(ch.id) ?? [];
      if (rawVals.length === 0) return;
      const mean = coupling === 'AC' ? rawVals.reduce((a, b) => a + b, 0) / rawVals.length : 0;

      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      rawVals.forEach((raw, idx) => {
        const v = raw - mean;
        const x = padLeft + idx * stepX;
        const y = Math.max(padTop, Math.min(padTop + plotH, valToY(v)));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    if (cursorsEnabled && activeSamples.length > 1) {
      const drawCursor = (frac: number, label: string, color: string) => {
        const cx = padLeft + frac * plotW;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, padTop);
        ctx.lineTo(cx, padTop + plotH);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = color;
        ctx.fillRect(cx - 8, padTop, 16, 12);
        ctx.fillStyle = '#090d16';
        ctx.font = 'bold 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, cx, padTop + 9);
      };
      drawCursor(cursorAFrac, 'A', '#f43f5e');
      drawCursor(cursorBFrac, 'B', '#38bdf8');
    }

    if (hoverFrac !== null && activeSamples.length > 0) {
      const hx = padLeft + hoverFrac * plotW;
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, padTop + plotH);
      ctx.stroke();
      ctx.restore();

      if (hoverIdx !== null) {
        visibleChannels.forEach((ch) => {
          const rawVals = seriesMap.get(ch.id) ?? [];
          const raw = rawVals[hoverIdx];
          if (raw === undefined) return;
          const mean = coupling === 'AC' ? rawVals.reduce((a, b) => a + b, 0) / rawVals.length : 0;
          const py = Math.max(padTop, Math.min(padTop + plotH, valToY(raw - mean)));
          ctx.fillStyle = ch.color;
          ctx.beginPath();
          ctx.arc(padLeft + hoverIdx * stepX, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.stroke();
        });
      }
    }
  }, [
    activeSamples,
    visibleChannels,
    seriesMap,
    timesMs,
    yMin,
    yMax,
    coupling,
    triggerLevel,
    cursorsEnabled,
    cursorAFrac,
    cursorBFrac,
    hoverFrac,
    hoverIdx,
  ]);

  // Draw Secondary Canvas: Digital Multi-Channel Logic Analyzer OR FFT Frequency Spectrum
  useEffect(() => {
    const canvas = secondaryCanvasRef.current;
    if (!canvas || activeSamples.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    if (secondaryMode === 'LOGIC') {
      if (logicPinSummaries.length === 0) return;
      const padLeft = 68;
      const padRight = 8;
      const padTop = 6;
      const padBottom = 16;
      const graphW = Math.max(20, w - padLeft - padRight);
      const graphH = Math.max(24, h - padTop - padBottom);
      const laneH = graphH / logicPinSummaries.length;
      const spanMs = Math.max(1, windowTimeEnd - windowTimeStart);

      // Vertical timing division lines (8 divs)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      for (let d = 0; d <= 8; d++) {
        const gx = padLeft + (graphW * d) / 8;
        ctx.beginPath();
        ctx.moveTo(gx, padTop);
        ctx.lineTo(gx, padTop + graphH);
        ctx.stroke();
      }

      // Time axis footer
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.font = '9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${(windowTimeStart / 1000).toFixed(2)}s`, padLeft, h - 4);
      ctx.textAlign = 'center';
      ctx.fillText(
        `${(spanMs / 8).toFixed(1)}ms/div · Th:${logicThresholdV.toFixed(2)}V`,
        padLeft + graphW / 2,
        h - 4
      );
      ctx.textAlign = 'right';
      ctx.fillText(`${(windowTimeEnd / 1000).toFixed(2)}s`, padLeft + graphW, h - 4);

      logicPinSummaries.forEach((lane, li) => {
        const topY = padTop + li * laneH;
        const padLane = Math.max(3, Math.min(6, laneH * 0.16));
        const highY = topY + padLane;
        const lowY = topY + laneH - padLane;

        // Highlight hovered lane
        if (hoverLogicLaneIdx === li) {
          ctx.fillStyle = 'rgba(20, 184, 166, 0.08)';
          ctx.fillRect(0, topY, w, laneH);
        }

        // Pin label + bus role tag
        ctx.fillStyle = lane.color;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        const pinText = lane.roleTag ? `${lane.pin}[${lane.roleTag}]` : `D:${lane.pin}`;
        ctx.fillText(pinText.slice(0, 10), 4, topY + laneH * 0.55 + 2);

        // Current logic badge
        ctx.fillStyle = lane.currentLevel === 1 ? 'rgba(16,185,129,0.9)' : 'rgba(148,163,184,0.55)';
        ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(lane.currentLevel === 1 ? '1' : '0', padLeft - 4, topY + laneH * 0.55 + 2);

        // Lane divider
        ctx.strokeStyle = 'rgba(148,163,184,0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, topY + laneH);
        ctx.lineTo(w, topY + laneH);
        ctx.stroke();

        // Shade HIGH regions for crisp digital timing readability
        lane.segments.forEach((seg) => {
          if (seg.level !== 1) return;
          const x1 = padLeft + Math.max(0, Math.min(1, (seg.tStart - windowTimeStart) / spanMs)) * graphW;
          const x2 = padLeft + Math.max(0, Math.min(1, (seg.tEnd - windowTimeStart) / spanMs)) * graphW;
          if (x2 > x1) {
            ctx.fillStyle = lane.color;
            ctx.globalAlpha = 0.16;
            ctx.fillRect(x1, highY, x2 - x1, lowY - highY);
            ctx.globalAlpha = 1;
          }
        });

        // Draw digital step trace + edge markers
        ctx.strokeStyle = lane.color;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        lane.segments.forEach((seg, si) => {
          const x1 = padLeft + Math.max(0, Math.min(1, (seg.tStart - windowTimeStart) / spanMs)) * graphW;
          const x2 = padLeft + Math.max(0, Math.min(1, (seg.tEnd - windowTimeStart) / spanMs)) * graphW;
          const y = seg.level === 1 ? highY : lowY;
          if (si === 0) {
            ctx.moveTo(x1, y);
          } else {
            ctx.lineTo(x1, y);
          }
          ctx.lineTo(x2, y);
        });
        ctx.stroke();

        // Edge transition dots
        for (let si = 1; si < lane.segments.length; si++) {
          const ex =
            padLeft +
            Math.max(0, Math.min(1, (lane.segments[si].tStart - windowTimeStart) / spanMs)) * graphW;
          const ey = (highY + lowY) / 2;
          ctx.fillStyle = lane.segments[si].level === 1 ? '#34d399' : '#fb7185';
          ctx.beginPath();
          ctx.arc(ex, ey, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Synchronized A/B cursors on Logic Analyzer
      if (cursorsEnabled) {
        const drawLogicCursor = (frac: number, label: string, color: string) => {
          const cx = padLeft + frac * graphW;
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.3;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(cx, padTop);
          ctx.lineTo(cx, padTop + graphH);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = color;
          ctx.fillRect(cx - 7, padTop, 14, 11);
          ctx.fillStyle = '#090d16';
          ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(label, cx, padTop + 8.5);
        };
        drawLogicCursor(cursorAFrac, 'A', '#f43f5e');
        drawLogicCursor(cursorBFrac, 'B', '#38bdf8');
      }

      // Synchronized Hover Crosshair
      if (hoverFrac !== null) {
        const hx = padLeft + hoverFrac * graphW;
        ctx.save();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, padTop);
        ctx.lineTo(hx, padTop + graphH);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // FFT Spectrum View
      if (visibleChannels.length === 0) return;
      const targetCh =
        visibleChannels.find((c) => c.id === primarySpectrumId) ?? visibleChannels[0];
      const vals = targetCh ? seriesMap.get(targetCh.id) ?? [] : [];
      const dtMs =
        timesMs.length >= 2
          ? Math.max(1, (timesMs[timesMs.length - 1] - timesMs[0]) / (timesMs.length - 1))
          : 32;
      const sampleRateHz = 1000 / dtMs;
      const bins = computeDftSpectrum(vals, sampleRateHz);

      if (bins.length === 0) {
        ctx.fillStyle = 'rgba(148,163,184,0.7)';
        ctx.font = '11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          isMs ? 'Perlukan lebih banyak sampel untuk spektrum FFT' : 'Need more samples for FFT spectrum',
          w / 2,
          h / 2
        );
        return;
      }

      const maxMag = Math.max(0.05, ...bins.map((b) => b.mag));
      const padL = 12;
      const padR = 10;
      const padB = 18;
      const padT = 16;
      const gw = Math.max(20, w - padL - padR);
      const gh = Math.max(20, h - padT - padB);
      const barW = Math.max(2, gw / bins.length - 1.5);

      let peakBin = bins[0];
      bins.forEach((b) => {
        if (b.mag > peakBin.mag) peakBin = b;
      });

      bins.forEach((b, i) => {
        const bh = (b.mag / maxMag) * gh;
        const bx = padL + (i * gw) / bins.length;
        const by = padT + gh - bh;
        ctx.fillStyle = b === peakBin ? '#fbbf24' : targetCh?.color ?? '#2dd4bf';
        ctx.globalAlpha = b === peakBin ? 0.95 : 0.72;
        ctx.fillRect(bx, by, barW, bh);
      });
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(
        `${targetCh?.label}: Peak ${peakBin.freqHz.toFixed(1)} Hz (${peakBin.mag.toFixed(2)})`,
        padL,
        12
      );

      ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
      ctx.font = '9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('0 Hz', padL, h - 4);
      ctx.textAlign = 'right';
      ctx.fillText(`${(sampleRateHz / 2).toFixed(1)} Hz (Nyquist)`, w - padR, h - 4);
    }
  }, [
    activeSamples,
    visibleChannels,
    seriesMap,
    timesMs,
    secondaryMode,
    primarySpectrumId,
    logicPinSummaries,
    windowTimeStart,
    windowTimeEnd,
    logicThresholdV,
    cursorsEnabled,
    cursorAFrac,
    cursorBFrac,
    hoverFrac,
    hoverLogicLaneIdx,
    isMs,
  ]);

  const toggleHold = () => {
    if (!isHold) {
      setFrozenSamples(state.oscilloscopeSamples.slice());
      setFrozenLogic(state.logicTransitions.slice());
      setIsHold(true);
      setSingleArmed(false);
    } else {
      setFrozenSamples(null);
      setFrozenLogic(null);
      setIsHold(false);
      setPanOffset(0);
    }
  };

  const armSingleTrigger = () => {
    if (triggerEdge === 'FREE') {
      setTriggerEdge('RISING');
    }
    setFrozenSamples(null);
    setFrozenLogic(null);
    setIsHold(false);
    setSingleArmed(true);
    prevTrigSampleRef.current = null;
  };

  const toggleChannel = (id: string) => {
    setHiddenChannels((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleLogicPin = (pin: string) => {
    setHiddenLogicPins((prev) =>
      prev.includes(pin) ? prev.filter((x) => x !== pin) : [...prev, pin]
    );
  };

  const exportCsv = () => {
    if (activeSamples.length === 0 || visibleChannels.length === 0) return;
    const headers = ['time_ms', ...visibleChannels.map((c) => c.label.replace(/,/g, '_'))];
    const rows = [headers.join(',')];
    for (let i = 0; i < activeSamples.length; i++) {
      const tMs = activeSamples[i].timeMs.toFixed(2);
      const vals = visibleChannels.map((ch) => {
        const arr = seriesMap.get(ch.id) ?? [];
        const v = arr[i];
        return v !== undefined ? v.toFixed(4) : '';
      });
      rows.push([tMs, ...vals].join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(state.sketchName || 'waveform').replace(/[^a-zA-Z0-9_-]/g, '_')}-oscilloscope.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCanvasPointer = (
    clientX: number,
    clientY: number,
    rect: DOMRect,
    padLeft: number,
    padRight: number,
    isLogicCanvas: boolean
  ) => {
    const plotW = Math.max(20, rect.width - padLeft - padRight);
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - padLeft) / plotW));
    setHoverFrac(frac);
    if (isLogicCanvas && logicPinSummaries.length > 0) {
      const padTop = 6;
      const padBottom = 16;
      const graphH = Math.max(24, rect.height - padTop - padBottom);
      const laneIdx = Math.floor(((clientY - rect.top - padTop) / graphH) * logicPinSummaries.length);
      if (laneIdx >= 0 && laneIdx < logicPinSummaries.length) {
        setHoverLogicLaneIdx(laneIdx);
      } else {
        setHoverLogicLaneIdx(null);
      }
    }
    if (activeCursorDrag === 'A') {
      setCursorAFrac(frac);
    } else if (activeCursorDrag === 'B') {
      setCursorBFrac(frac);
    }
  };

  const totalCaptured = (isHold && frozenSamples ? frozenSamples : state.oscilloscopeSamples).length;
  const maxPan = Math.max(0, totalCaptured - windowSize);
  const availableBoardPinsToAdd = useMemo(
    () =>
      selectedBoard.digitalPins.filter((p) => !detectedLogicPins.includes(p)),
    [selectedBoard.digitalPins, detectedLogicPins]
  );

  // Dynamic canvas height for multi-channel logic analyzer so 8-10 lanes never squash
  const logicCanvasHeightPx = Math.max(150, Math.min(280, logicPinSummaries.length * 24 + 26));

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
      {/* Live Voltage & Current Meter Bar */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-code">
        <span className="px-2 py-0.5 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
          Vbus: <strong className="text-teal-500">{selectedBoard.voltage.toFixed(1)}V</strong>
        </span>
        <span className="px-2 py-0.5 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
          Iload: <strong className="text-sky-500">{totalCurrentMa.toFixed(1)}mA</strong>
        </span>
        <span className="px-2 py-0.5 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
          P: <strong className="text-amber-500">{(selectedBoard.voltage * totalCurrentMa).toFixed(1)}mW</strong>
        </span>

        {channels.map((ch) => {
          const enabled = !hiddenChannels.includes(ch.id);
          const vals = seriesMap.get(ch.id) ?? [];
          const latestV = vals[vals.length - 1];
          const pinName = ch.isSerial ? '' : ch.id.replace(/^pin:/, '');
          const st = pinName ? state.pinStates[pinName] : undefined;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => toggleChannel(ch.id)}
              title={
                isMs
                  ? `Klik untuk ${enabled ? 'sembunyi' : 'papar'} saluran ${ch.label}`
                  : `Click to ${enabled ? 'hide' : 'show'} channel ${ch.label}`
              }
              className={`px-2 py-0.5 rounded-md border flex items-center gap-1.5 cursor-pointer transition-opacity ${
                enabled
                  ? 'bg-[var(--ide-header-surface)] border-[var(--ide-border-subtle)] text-slate-800 dark:text-slate-100'
                  : 'bg-transparent border-[var(--ide-border-subtle)]/50 text-slate-400 opacity-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ch.color }} />
              <span>{ch.label}:</span>
              <strong>
                {latestV !== undefined
                  ? ch.isSerial
                    ? Number.isInteger(latestV)
                      ? latestV
                      : latestV.toFixed(2)
                    : `${latestV.toFixed(2)}V`
                  : st?.digitalOut
                  ? `${selectedBoard.voltage}V`
                  : '0.00V'}
              </strong>
              {st && st.pwmDuty > 0 && st.pwmDuty < 1 && (
                <span className="text-amber-500">({Math.round(st.pwmDuty * 100)}%)</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Interactive Oscilloscope & Logic Control Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-mono-code">
        <button
          type="button"
          onClick={toggleHold}
          className={`h-6 px-2 rounded border font-semibold flex items-center gap-1 cursor-pointer ${
            isHold
              ? 'bg-amber-500/20 border-amber-500 text-amber-500'
              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
          }`}
        >
          {isHold ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          <span>{isHold ? 'HOLD' : 'RUN'}</span>
        </button>

        <button
          type="button"
          onClick={armSingleTrigger}
          title={
            isMs
              ? 'Tangkap satu gelombang apabila melepasi aras trigger'
              : 'Arm single-shot capture on trigger threshold'
          }
          className={`h-6 px-2 rounded border font-semibold flex items-center gap-1 cursor-pointer ${
            singleArmed
              ? 'bg-rose-500/20 border-rose-500 text-rose-400 animate-pulse'
              : 'border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
          }`}
        >
          <Zap className="w-3 h-3" />
          <span>{singleArmed ? (isMs ? 'MENUNGGU...' : 'ARMED') : 'SINGLE'}</span>
        </button>

        <select
          value={windowSize}
          onChange={(e) => {
            setWindowSize(Number(e.target.value));
            setPanOffset(0);
          }}
          aria-label="Timebase"
          className="h-6 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] cursor-pointer"
        >
          {WINDOW_SIZES.map((ws) => (
            <option key={ws} value={ws}>
              {ws} pts
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setCoupling((c) => (c === 'DC' ? 'AC' : 'DC'))}
          title={
            isMs
              ? 'DC: voltan mutlak · AC: tapis offset DC untuk lihat riak sensor'
              : 'DC: absolute voltage · AC: remove DC offset to inspect sensor ripple'
          }
          className={`h-6 px-2 rounded border font-semibold cursor-pointer ${
            coupling === 'AC'
              ? 'bg-sky-500/20 border-sky-500 text-sky-400'
              : 'border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300'
          }`}
        >
          {coupling}
        </button>

        <button
          type="button"
          onClick={() => setVerticalScale((v) => (v === 'FULL' ? 'AUTO' : 'FULL'))}
          title={
            isMs
              ? 'Auto-Fit skala menegak untuk isyarat kecil'
              : 'Toggle Full Vbus vs Auto-Fit vertical scaling'
          }
          className={`h-6 px-2 rounded border font-semibold cursor-pointer ${
            verticalScale === 'AUTO'
              ? 'bg-teal-500/20 border-teal-500 text-teal-400'
              : 'border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300'
          }`}
        >
          {verticalScale === 'AUTO' ? 'V:AUTO' : `0-${selectedBoard.voltage.toFixed(0)}V`}
        </button>

        <div className="flex items-center gap-1 pl-1 border-l border-[var(--ide-border-subtle)]">
          <select
            value={triggerEdge}
            onChange={(e) => setTriggerEdge(e.target.value as TriggerEdge)}
            aria-label="Trigger Edge"
            className="h-6 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10.5px] cursor-pointer"
          >
            <option value="FREE">Trig: Free</option>
            <option value="RISING">Trig: ↑ Rise</option>
            <option value="FALLING">Trig: ↓ Fall</option>
          </select>
          {triggerEdge !== 'FREE' && (
            <label className="flex items-center gap-1 text-[10px]">
              <input
                type="range"
                min={0.2}
                max={selectedBoard.voltage}
                step={0.1}
                value={triggerLevel}
                onChange={(e) => setTriggerLevel(Number(e.target.value))}
                className="w-16 accent-amber-400 cursor-pointer"
              />
              <span className="text-amber-400 w-8">{triggerLevel.toFixed(1)}V</span>
            </label>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCursorsEnabled((v) => !v)}
          className={`h-6 px-2 rounded border font-semibold flex items-center gap-1 cursor-pointer ${
            cursorsEnabled
              ? 'bg-rose-500/20 border-rose-500 text-rose-400'
              : 'border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
          }`}
        >
          <Crosshair className="w-3 h-3" />
          <span>{isMs ? 'Kursor Δ' : 'Cursors'}</span>
        </button>

        <button
          type="button"
          onClick={() => setIncludeSerialTelemetry((v) => !v)}
          title={
            isMs
              ? 'Sertakan data telemetri sensor daripada Serial.println dalam osiloskop'
              : 'Overlay parsed Serial sensor telemetry inside oscilloscope'
          }
          className={`h-6 px-2 rounded border font-semibold flex items-center gap-1 cursor-pointer ${
            includeSerialTelemetry
              ? 'bg-teal-500/15 border-teal-500/50 text-teal-500'
              : 'border-[var(--ide-border-subtle)] text-slate-500'
          }`}
        >
          <Radio className="w-3 h-3" />
          <span>{isMs ? 'Sensor Serial' : 'Serial Sensors'}</span>
        </button>

        <div className="ml-auto flex items-center gap-1">
          <div className="flex rounded border border-[var(--ide-border-subtle)] overflow-hidden">
            <button
              type="button"
              onClick={() => setSecondaryMode('LOGIC')}
              className={`h-6 px-2 text-[10.5px] font-semibold cursor-pointer ${
                secondaryMode === 'LOGIC'
                  ? 'bg-teal-600 text-white'
                  : 'bg-[var(--ide-panel-surface)] text-slate-500'
              }`}
            >
              Logic ({visibleLogicPins.length}ch)
            </button>
            <button
              type="button"
              onClick={() => setSecondaryMode('SPECTRUM')}
              className={`h-6 px-2 text-[10.5px] font-semibold cursor-pointer ${
                secondaryMode === 'SPECTRUM'
                  ? 'bg-teal-600 text-white'
                  : 'bg-[var(--ide-panel-surface)] text-slate-500'
              }`}
            >
              FFT
            </button>
          </div>

          {activeSamples.length > 0 && (
            <button
              type="button"
              onClick={exportCsv}
              title={isMs ? 'Eksport sampel gelombang ke CSV' : 'Export waveform samples as CSV'}
              className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center gap-1 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
          )}

          {(hiddenChannels.length > 0 || hiddenLogicPins.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setHiddenChannels([]);
                setHiddenLogicPins([]);
              }}
              title={isMs ? 'Papar semua saluran' : 'Show all channels'}
              className="h-6 w-6 rounded border border-[var(--ide-border-subtle)] flex items-center justify-center text-slate-500 hover:text-teal-500 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Horizontal History Pan Slider */}
      {maxPan > 0 && (
        <div className="flex items-center gap-2 px-2 text-[10.5px] font-mono-code text-slate-400">
          <span>{isMs ? 'Sejarah Tangkapan:' : 'History Pan:'}</span>
          <input
            type="range"
            min={0}
            max={maxPan}
            value={panOffset}
            onChange={(e) => setPanOffset(Number(e.target.value))}
            className="flex-1 accent-teal-500 cursor-pointer"
            style={{ direction: 'rtl' }}
          />
          <span>-{panOffset} pts</span>
        </div>
      )}

      {/* Synchronized Cursor Delta Readout Banner */}
      {cursorsEnabled && cursorStats && (
        <div className="flex flex-wrap items-center gap-3 px-2.5 py-1 rounded-md bg-slate-900/60 border border-[var(--ide-border-subtle)] text-[11px] font-mono-code">
          <span className="text-rose-400 font-semibold">
            A: {(cursorStats.tA / 1000).toFixed(3)}s ({cursorStats.vA.toFixed(2)}V)
          </span>
          <span className="text-sky-400 font-semibold">
            B: {(cursorStats.tB / 1000).toFixed(3)}s ({cursorStats.vB.toFixed(2)}V)
          </span>
          <span className="text-teal-400 font-bold">
            ΔT: {cursorStats.dtMs.toFixed(2)} ms
            {cursorStats.freqHz ? ` (${cursorStats.freqHz.toFixed(2)} Hz)` : ''}
          </span>
          <span className="text-amber-400 font-bold">
            ΔV ({cursorStats.primaryLabel}): {cursorStats.dv >= 0 ? '+' : ''}
            {cursorStats.dv.toFixed(3)} V
          </span>
          <span className="ml-auto text-[10px] text-slate-400">
            {isMs ? 'Kursor A/B disegerakkan pada kedua-dua panel' : 'Synced A/B cursors across Scope & Logic'}
          </span>
        </div>
      )}

      {/* Circuit Diagnostics */}
      {state.netlist.diagnostics.length > 0 ? (
        <div className="space-y-1">
          {state.netlist.diagnostics.map((d, idx) => (
            <div
              key={`${d.code}_${idx}`}
              className={`px-2.5 py-1.5 rounded-md flex items-center gap-2 font-mono-code text-[11px] ${
                d.severity === 'error'
                  ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                  : 'bg-amber-500/12 text-amber-500 border border-amber-500/30'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                [{d.code}] {isMs ? d.messageMs : d.messageEn}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-500 text-[11px] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>
            {isMs
              ? 'Diagnostik litar sihat — tiada litar pintas atau konflik pin.'
              : 'Circuit diagnostics healthy — zero short circuits or pin conflicts.'}
          </span>
        </div>
      )}

      {/* Oscilloscope + Digital Multi-Channel Logic Analyzer / FFT Canvases */}
      {activeSamples.length === 0 ? (
        <div className="py-6 text-center text-slate-500">
          {isMs
            ? 'Jalankan simulasi untuk merakam gelombang Osiloskop & Penganalisis Logik Digital.'
            : 'Run the simulation to capture real-time Oscilloscope waveforms & multi-channel Logic Analyzer timing.'}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
            {/* Left: Interactive Analog/Sensor Oscilloscope */}
            <div className="space-y-1 relative">
              <div className="flex items-center justify-between text-[10.5px] font-mono-code text-slate-400">
                <span className="flex items-center gap-1">
                  <Waves className="w-3 h-3 text-teal-400" />
                  {isMs ? 'Osiloskop Gelombang Interaktif' : 'Interactive Waveform Oscilloscope'}
                </span>
                {hoverIdx !== null && timesMs[hoverIdx] !== undefined && (
                  <span className="text-teal-400 truncate max-w-[55%]">
                    @ {(timesMs[hoverIdx] / 1000).toFixed(2)}s:{' '}
                    {visibleChannels
                      .slice(0, 3)
                      .map((c) => {
                        const v = (seriesMap.get(c.id) ?? [])[hoverIdx];
                        return `${c.label.replace(/^Pin /, '')}=${v !== undefined ? v.toFixed(2) : '-'}`;
                      })
                      .join(' · ')}
                  </span>
                )}
              </div>
              <canvas
                ref={scopeCanvasRef}
                style={{ height: `${logicCanvasHeightPx}px` }}
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const padLeft = 40;
                  const plotW = Math.max(20, rect.width - padLeft - 10);
                  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padLeft) / plotW));
                  if (cursorsEnabled) {
                    const pick =
                      Math.abs(frac - cursorAFrac) <= Math.abs(frac - cursorBFrac) ? 'A' : 'B';
                    setActiveCursorDrag(pick);
                    if (pick === 'A') setCursorAFrac(frac);
                    else setCursorBFrac(frac);
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
                  handleCanvasPointer(e.clientX, e.clientY, rect, 40, 10, false);
                }}
                onPointerMove={(e) => {
                  handleCanvasPointer(
                    e.clientX,
                    e.clientY,
                    e.currentTarget.getBoundingClientRect(),
                    40,
                    10,
                    false
                  );
                }}
                onPointerUp={(e) => {
                  setActiveCursorDrag(null);
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                onPointerLeave={() => {
                  setHoverFrac(null);
                  setActiveCursorDrag(null);
                }}
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) < 4) return;
                  e.preventDefault();
                  const idx = WINDOW_SIZES.indexOf(windowSize as (typeof WINDOW_SIZES)[number]);
                  const nextIdx =
                    e.deltaY < 0
                      ? Math.max(0, idx - 1)
                      : Math.min(WINDOW_SIZES.length - 1, idx + 1);
                  setWindowSize(WINDOW_SIZES[nextIdx]);
                }}
                className={`w-full rounded-md bg-[var(--ide-canvas-bench)] border border-[var(--ide-border-subtle)] touch-none ${
                  cursorsEnabled ? 'cursor-col-resize' : 'cursor-crosshair'
                }`}
              />
            </div>

            {/* Right: Digital Multi-Channel Logic Analyzer OR FFT Frequency Spectrum */}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-mono-code text-slate-400">
                <span className="flex items-center gap-1">
                  {secondaryMode === 'LOGIC' ? (
                    <Cpu className="w-3 h-3 text-sky-400" />
                  ) : (
                    <SlidersHorizontal className="w-3 h-3 text-amber-400" />
                  )}
                  {secondaryMode === 'LOGIC'
                    ? isMs
                      ? 'Penganalisis Logik Berbilang Saluran'
                      : 'Digital Multi-Channel Logic Analyzer'
                    : isMs
                    ? 'Analisis Spektrum Frekuensi (FFT)'
                    : 'FFT Frequency Spectrum Analysis'}
                </span>

                {secondaryMode === 'LOGIC' ? (
                  <div className="flex items-center gap-1">
                    {hoveredPulseInfo && (
                      <span className="text-sky-400">
                        D{hoveredPulseInfo.pin}={hoveredPulseInfo.level ? 'HIGH' : 'LOW'} ({hoveredPulseInfo.durationMs.toFixed(1)}ms)
                      </span>
                    )}
                    <select
                      value={logicThresholdPreset}
                      onChange={(e) => setLogicThresholdPreset(e.target.value as LogicThresholdPreset)}
                      aria-label="Logic Threshold"
                      className="h-5 px-1 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10px] text-slate-300 cursor-pointer"
                    >
                      <option value="AUTO">Th: Auto ({(selectedBoard.voltage * 0.45).toFixed(1)}V)</option>
                      <option value="TTL_1V4">TTL (1.4V)</option>
                      <option value="CMOS_3V3">3.3V CMOS (1.65V)</option>
                      <option value="CMOS_5V">5V CMOS (2.5V)</option>
                    </select>
                    {availableBoardPinsToAdd.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const p = e.target.value;
                          if (!p) return;
                          setPinnedLogicPins((prev) => (prev.includes(p) ? prev : [...prev, p]));
                          setHiddenLogicPins((prev) => prev.filter((x) => x !== p));
                        }}
                        aria-label="Add digital pin"
                        className="h-5 px-1 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10px] text-teal-400 cursor-pointer"
                      >
                        <option value="">+ Pin</option>
                        {availableBoardPinsToAdd.map((p) => (
                          <option key={p} value={p}>
                            Pin {p}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  visibleChannels.length > 1 && (
                    <select
                      value={primarySpectrumId}
                      onChange={(e) => setPrimarySpectrumId(e.target.value)}
                      className="h-5 px-1 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10px] text-slate-300"
                    >
                      {visibleChannels.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  )
                )}
              </div>

              <canvas
                ref={secondaryCanvasRef}
                style={{ height: `${logicCanvasHeightPx}px` }}
                onPointerDown={(e) => {
                  if (secondaryMode !== 'LOGIC') return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const padLeft = 68;
                  const plotW = Math.max(20, rect.width - padLeft - 8);
                  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padLeft) / plotW));
                  if (cursorsEnabled) {
                    const pick =
                      Math.abs(frac - cursorAFrac) <= Math.abs(frac - cursorBFrac) ? 'A' : 'B';
                    setActiveCursorDrag(pick);
                    if (pick === 'A') setCursorAFrac(frac);
                    else setCursorBFrac(frac);
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
                  handleCanvasPointer(e.clientX, e.clientY, rect, 68, 8, true);
                }}
                onPointerMove={(e) => {
                  if (secondaryMode !== 'LOGIC') return;
                  handleCanvasPointer(
                    e.clientX,
                    e.clientY,
                    e.currentTarget.getBoundingClientRect(),
                    68,
                    8,
                    true
                  );
                }}
                onPointerUp={(e) => {
                  setActiveCursorDrag(null);
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                onPointerLeave={() => {
                  setHoverFrac(null);
                  setHoverLogicLaneIdx(null);
                  setActiveCursorDrag(null);
                }}
                className={`w-full rounded-md bg-[var(--ide-canvas-bench)] border border-[var(--ide-border-subtle)] touch-none ${
                  secondaryMode === 'LOGIC'
                    ? cursorsEnabled
                      ? 'cursor-col-resize'
                      : 'cursor-crosshair'
                    : ''
                }`}
              />

              {/* Multi-channel Logic Pin Toggle Pills */}
              {secondaryMode === 'LOGIC' && detectedLogicPins.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px] font-mono-code">
                  {detectedLogicPins.map((pin, idx) => {
                    const enabled = !hiddenLogicPins.includes(pin);
                    const color = SCOPE_COLORS[idx % SCOPE_COLORS.length];
                    const role = getPinRoleTag(pin);
                    return (
                      <button
                        key={pin}
                        type="button"
                        onClick={() => toggleLogicPin(pin)}
                        className={`px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer transition-opacity ${
                          enabled
                            ? 'bg-[var(--ide-header-surface)] border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200'
                            : 'opacity-45 border-[var(--ide-border-subtle)]/40 text-slate-500'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                        <span>{pin}</span>
                        {role && <span className="text-[9px] text-amber-400">{role}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Toggle between Analog Signal Metrics and Digital Logic Timing Table */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-mono-code text-slate-400">
              <span>
                {showLogicTimingTable
                  ? isMs
                    ? 'Jadual Pemasaan Pin Digital (Pulse / Tempoh / Kitaran Tugas)'
                    : 'Digital Pin Timing Analysis (Pulse Width / Period / Duty)'
                  : isMs
                  ? 'Metrik Isyarat & Analisis Sensor Saluran'
                  : 'Channel Signal & Sensor Analysis Metrics'}
              </span>
              <div className="flex rounded border border-[var(--ide-border-subtle)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowLogicTimingTable(false)}
                  className={`px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                    !showLogicTimingTable
                      ? 'bg-teal-600 text-white'
                      : 'bg-[var(--ide-panel-surface)] text-slate-500'
                  }`}
                >
                  {isMs ? 'Isyarat Analog' : 'Analog Metrics'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowLogicTimingTable(true)}
                  className={`px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                    showLogicTimingTable
                      ? 'bg-sky-600 text-white'
                      : 'bg-[var(--ide-panel-surface)] text-slate-500'
                  }`}
                >
                  {isMs ? 'Pemasaan Logik' : 'Logic Timing'}
                </button>
              </div>
            </div>

            {!showLogicTimingTable ? (
              <div className="rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-x-auto">
                <table className="w-full text-left font-mono-code text-[10.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--ide-border-subtle)] text-slate-400">
                      <th className="py-1 px-2">{isMs ? 'Saluran' : 'Channel'}</th>
                      <th className="py-1 px-2">Min</th>
                      <th className="py-1 px-2">Max</th>
                      <th className="py-1 px-2">Vpp</th>
                      <th className="py-1 px-2">Avg</th>
                      <th className="py-1 px-2">RMS</th>
                      <th className="py-1 px-2">{isMs ? 'Riak (σ)' : 'Noise (σ)'}</th>
                      <th className="py-1 px-2">Freq</th>
                      <th className="py-1 px-2">Duty</th>
                      <th className="py-1 px-2">{isMs ? 'Pinggir' : 'Edges'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {channelMetrics.map((m) => (
                      <tr
                        key={m.id}
                        className="border-b last:border-b-0 border-[var(--ide-border-subtle)]/60 hover:bg-slate-500/5"
                      >
                        <td className="py-1 px-2 font-semibold flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                          <span>{m.label}</span>
                        </td>
                        <td className="py-1 px-2">{m.min.toFixed(2)}</td>
                        <td className="py-1 px-2">{m.max.toFixed(2)}</td>
                        <td className="py-1 px-2 text-teal-500 font-semibold">{m.vpp.toFixed(2)}</td>
                        <td className="py-1 px-2">{m.avg.toFixed(2)}</td>
                        <td className="py-1 px-2">{m.rms.toFixed(2)}</td>
                        <td className="py-1 px-2 text-amber-500">
                          {m.isSerial ? m.stdDev.toFixed(2) : `${(m.stdDev * 1000).toFixed(0)}mV`}
                        </td>
                        <td className="py-1 px-2 text-sky-400">
                          {m.freqHz ? `${m.freqHz.toFixed(1)}Hz` : '—'}
                        </td>
                        <td className="py-1 px-2">
                          {m.dutyPct !== null ? `${m.dutyPct.toFixed(0)}%` : '—'}
                        </td>
                        <td className="py-1 px-2">{m.edges}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-x-auto">
                <table className="w-full text-left font-mono-code text-[10.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--ide-border-subtle)] text-slate-400">
                      <th className="py-1 px-2">Pin</th>
                      <th className="py-1 px-2">{isMs ? 'Aras' : 'Level'}</th>
                      <th className="py-1 px-2">↑ Rise</th>
                      <th className="py-1 px-2">↓ Fall</th>
                      <th className="py-1 px-2">tHigh</th>
                      <th className="py-1 px-2">tLow</th>
                      <th className="py-1 px-2">Period</th>
                      <th className="py-1 px-2">Freq</th>
                      <th className="py-1 px-2">Duty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logicPinSummaries.map((l) => (
                      <tr
                        key={l.pin}
                        className="border-b last:border-b-0 border-[var(--ide-border-subtle)]/60 hover:bg-slate-500/5"
                      >
                        <td className="py-1 px-2 font-semibold flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: l.color }} />
                          <span>{l.pin}</span>
                          {l.roleTag && (
                            <span className="px-1 rounded bg-amber-500/15 text-amber-400 text-[9px]">
                              {l.roleTag}
                            </span>
                          )}
                        </td>
                        <td className="py-1 px-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                              l.currentLevel === 1
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-slate-500/15 text-slate-400'
                            }`}
                          >
                            {l.currentLevel === 1 ? 'HIGH' : 'LOW'}
                          </span>
                        </td>
                        <td className="py-1 px-2 text-emerald-400">{l.risingEdges}</td>
                        <td className="py-1 px-2 text-rose-400">{l.fallingEdges}</td>
                        <td className="py-1 px-2">
                          {l.lastHighMs !== null ? `${l.lastHighMs.toFixed(1)}ms` : '—'}
                        </td>
                        <td className="py-1 px-2">
                          {l.lastLowMs !== null ? `${l.lastLowMs.toFixed(1)}ms` : '—'}
                        </td>
                        <td className="py-1 px-2">
                          {l.periodMs !== null ? `${l.periodMs.toFixed(1)}ms` : '—'}
                        </td>
                        <td className="py-1 px-2 text-sky-400">
                          {l.freqHz !== null ? `${l.freqHz.toFixed(1)}Hz` : '—'}
                        </td>
                        <td className="py-1 px-2 text-teal-400">
                          {l.pwmPct !== null ? `${l.pwmPct}% PWM` : `${l.dutyPct.toFixed(0)}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
