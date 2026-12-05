import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCw,
  SkipForward,
  Square,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BoardDefinition } from '../boards/types';
import { getBoardPinReference } from '../boards/pinReference';
import type { ComponentDefinition, PlacedComponent, WireConnection } from '../comp/types';
import type { TranslationDictionary } from '../i18n';
import type { LanguageCode } from '../i18n';
import {
  BB_COLS,
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_PITCH,
  BB_WIDTH,
  BREADBOARD_HOLES,
  findNearestBreadboardHole,
  getBoardPins,
  getRotatedComponentPinPos,
} from './breadboardLayout';
import { BoardSvg, ComponentBodySvg } from './ComponentArtwork';
import type { BoardPinElectricalState, NetlistResult } from './netlist';

interface BreadboardCanvasProps {
  board: BoardDefinition;
  definitions: ComponentDefinition[];
  components: PlacedComponent[];
  wires: WireConnection[];
  pinStates: Record<string, BoardPinElectricalState>;
  netlist: NetlistResult;
  simRunning: boolean;
  simPaused: boolean;
  simSpeed: number;
  simTimeMs: number;
  onRunSim: () => void;
  onPauseSim: () => void;
  onStopSim: () => void;
  onStepSim: () => void;
  onResetSim: () => void;
  onChangeSpeed: (speed: number) => void;
  onAddComponent: (defId: string, x?: number, y?: number) => void;
  onMoveComponent: (instanceId: string, x: number, y: number) => void;
  onRotateComponent: (instanceId: string) => void;
  onRemoveComponent: (instanceId: string) => void;
  onUpdateComponentParams: (instanceId: string, params: Record<string, string | number | boolean>) => void;
  onUpdateComponentRuntime: (instanceId: string, patch: Partial<PlacedComponent['runtimeState']>) => void;
  onAddWire: (fromRef: string, toRef: string, color: string) => void;
  onRemoveWire: (wireId: string) => void;
  onClearWires: () => void;
  onSwitchTo3D?: () => void;
  lang: LanguageCode;
  t: TranslationDictionary;
}

const WIRE_COLORS = [
  { name: 'Red', hex: '#ef4444' },
  { name: 'Black', hex: '#1e293b' },
  { name: 'Green', hex: '#22c55e' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Yellow', hex: '#eab308' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Purple', hex: '#a855f7' },
];

export const BreadboardCanvas: React.FC<BreadboardCanvasProps> = ({
  board,
  definitions,
  components,
  wires,
  pinStates,
  netlist,
  simRunning,
  simPaused,
  simSpeed,
  simTimeMs,
  onRunSim,
  onPauseSim,
  onStopSim,
  onStepSim,
  onResetSim,
  onChangeSpeed,
  onAddComponent,
  onMoveComponent,
  onRotateComponent,
  onRemoveComponent,
  onUpdateComponentParams,
  onUpdateComponentRuntime,
  onAddWire,
  onRemoveWire,
  onClearWires,
  onSwitchTo3D,
  lang,
  t,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [wireColor, setWireColor] = useState('#22c55e');
  const [wireStart, setWireStart] = useState<{ ref: string; x: number; y: number; label: string } | null>(null);
  const [pointerWorld, setPointerWorld] = useState<{ x: number; y: number } | null>(null);
  const [hoveredHoleStrip, setHoveredHoleStrip] = useState<string | null>(null);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);
  const [hoveredBoardPin, setHoveredBoardPin] = useState<{ ref: string; pinName: string } | null>(null);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [showPalette, setShowPalette] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 960 : true
  );
  const [paletteSearch, setPaletteSearch] = useState('');

  // Dragging state
  const dragRef = useRef<{
    type: 'comp' | 'pan';
    instanceId?: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Two-finger pinch/pan touch state
  const touchGestureRef = useRef<{
    dist: number;
    cx: number;
    cy: number;
    origZoom: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const boardPins = useMemo(() => getBoardPins(board), [board]);

  const pinPositionMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const bp of boardPins) {
      map.set(bp.ref, { x: bp.x, y: bp.y });
      if (bp.pinName === 'GND') map.set('board:GND', { x: bp.x, y: bp.y });
    }
    for (const h of BREADBOARD_HOLES) {
      map.set(h.ref, { x: h.x, y: h.y });
    }
    for (const c of components) {
      const def = definitions.find((d) => d.id === c.defId);
      if (!def) continue;
      for (const p of def.pins) {
        const pos = getRotatedComponentPinPos(c, def, p.name);
        map.set(`${c.instanceId}:${p.name}`, pos);
      }
    }
    return map;
  }, [boardPins, components, definitions]);

  const clientToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const svgPt = pt.matrixTransform(ctm.inverse());
      return {
        x: (svgPt.x - pan.x) / zoom,
        y: (svgPt.y - pan.y) / zoom,
      };
    }
    const rect = svg.getBoundingClientRect();
    const vx = ((clientX - rect.left) / Math.max(1, rect.width)) * 840;
    const vy = ((clientY - rect.top) / Math.max(1, rect.height)) * 620;
    return {
      x: (vx - pan.x) / zoom,
      y: (vy - pan.y) / zoom,
    };
  };

  const handlePinClick = (ref: string, x: number, y: number, label: string) => {
    if (!wireStart) {
      setWireStart({ ref, x, y, label });
      return;
    }
    if (wireStart.ref === ref) {
      setWireStart(null);
      return;
    }
    onAddWire(wireStart.ref, ref, wireColor);
    setWireStart(null);
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setSelectedCompId(null);
    dragRef.current = {
      type: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (wireStart) {
      setPointerWorld(clientToWorld(e.clientX, e.clientY));
    }

    const drag = dragRef.current;
    if (!drag) return;
    if (drag.type === 'pan') {
      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;
      setPan({ x: drag.origX + dx, y: drag.origY + dy });
    } else if (drag.type === 'comp' && drag.instanceId) {
      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;
      onMoveComponent(drag.instanceId, Math.round(drag.origX + dx), Math.round(drag.origY + dy));
    }
  };

  const handleSvgMouseUp = () => {
    if (dragRef.current?.type === 'comp' && dragRef.current.instanceId) {
      const comp = components.find((c) => c.instanceId === dragRef.current?.instanceId);
      const def = comp ? definitions.find((d) => d.id === comp.defId) : null;
      if (comp && def && def.pins.length > 0) {
        const p0 = getRotatedComponentPinPos(comp, def, def.pins[0].name);
        const hole = findNearestBreadboardHole(p0.x, p0.y, 26);
        if (hole) {
          const dx = hole.x - p0.x;
          const dy = hole.y - p0.y;
          onMoveComponent(comp.instanceId, Math.round(comp.x + dx), Math.round(comp.y + dy));
        }
      }
    }
    dragRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 1) {
      const t0 = e.touches[0];
      touchGestureRef.current = {
        dist: 0,
        cx: t0.clientX,
        cy: t0.clientY,
        origZoom: zoom,
        origPanX: pan.x,
        origPanY: pan.y,
      };
    } else if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      touchGestureRef.current = {
        dist,
        cx: (t1.clientX + t2.clientX) / 2,
        cy: (t1.clientY + t2.clientY) / 2,
        origZoom: zoom,
        origPanX: pan.x,
        origPanY: pan.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 1 && touchGestureRef.current && touchGestureRef.current.dist === 0) {
      const t0 = e.touches[0];
      const g = touchGestureRef.current;
      setPan({
        x: g.origPanX + (t0.clientX - g.cx) / zoom,
        y: g.origPanY + (t0.clientY - g.cy) / zoom,
      });
    } else if (e.touches.length === 2 && touchGestureRef.current && touchGestureRef.current.dist > 0) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const cx = (t1.clientX + t2.clientX) / 2;
      const cy = (t1.clientY + t2.clientY) / 2;
      const g = touchGestureRef.current;
      const scale = dist / Math.max(10, g.dist);
      setZoom(Math.max(0.55, Math.min(2.4, g.origZoom * scale)));
      setPan({
        x: g.origPanX + (cx - g.cx),
        y: g.origPanY + (cy - g.cy),
      });
    }
  };

  const handleTouchEnd = () => {
    touchGestureRef.current = null;
  };

  const selectedComp = components.find((c) => c.instanceId === selectedCompId) || null;
  const selectedDef = selectedComp ? definitions.find((d) => d.id === selectedComp.defId) || null : null;

  const filteredDefs = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    if (!q) return definitions;
    return definitions.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.nameMs.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
    );
  }, [definitions, paletteSearch]);

  const hoveredNet = hoveredRef ? netlist.nets[netlist.refToNetId[hoveredRef]] : undefined;
  const hoveredBoardPinInfo = hoveredBoardPin
    ? getBoardPinReference(board, hoveredBoardPin.pinName)
    : null;

  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-slate-900 rounded-none overflow-hidden">
      {/* Compact Simulation Time & Wiring Toolbar */}
      <div className="safe-x flex items-center justify-between gap-1.5 px-2 py-1 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar shrink-0">
        <div className="flex items-center gap-1 shrink-0">
          {!simRunning || simPaused ? (
            <button
              type="button"
              onClick={onRunSim}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {t.actions.runSim}
            </button>
          ) : (
            <button
              type="button"
              onClick={onPauseSim}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <Pause className="w-3.5 h-3.5" />
              {t.actions.pauseSim}
            </button>
          )}
          <button
            type="button"
            onClick={onStepSim}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
            title={t.actions.stepSim}
          >
            <SkipForward className="w-3.5 h-3.5" />
            {t.actions.stepSim}
          </button>
          <button
            type="button"
            onClick={onStopSim}
            disabled={!simRunning}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            title={t.actions.stopSim}
          >
            <Square className="w-3.5 h-3.5" />
            {t.actions.stopSim}
          </button>
          <button
            type="button"
            onClick={onResetSim}
            className="p-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            title={t.actions.resetSim}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <span className="ml-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {(simTimeMs / 1000).toFixed(2)}s
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span>{t.sim.speed}:</span>
            <select
              value={simSpeed}
              onChange={(e) => onChangeSpeed(Number(e.target.value))}
              className="px-1.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs"
            >
              {[0.1, 0.25, 0.5, 1, 2, 5, 10].map((sp) => (
                <option key={sp} value={sp}>
                  {sp}x
                </option>
              ))}
            </select>
          </label>

          {/* Wire Color Picker */}
          <div className="flex items-center gap-1 px-1.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            {WIRE_COLORS.map((wc) => (
              <button
                key={wc.hex}
                type="button"
                onClick={() => setWireColor(wc.hex)}
                className={`w-3.5 h-3.5 rounded-full transition-transform ${
                  wireColor === wc.hex ? 'scale-125 ring-2 ring-teal-500 ring-offset-1 dark:ring-offset-slate-900' : ''
                }`}
                style={{ backgroundColor: wc.hex }}
                title={wc.name}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowPalette((s) => !s)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              showPalette
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            {t.sim.paletteTitle}
          </button>

          {onSwitchTo3D && (
            <button
              type="button"
              onClick={onSwitchTo3D}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <Box className="w-3.5 h-3.5" />
              {lang === 'ms' ? 'Simulator 3D' : '3D View'}
            </button>
          )}
        </div>
      </div>

      {/* Short-circuit or active wiring notice */}
      {(netlist.shortCircuitDetected || wireStart) && (
        <div
          className={`flex items-center justify-between px-3 py-1.5 text-xs border-b ${
            netlist.shortCircuitDetected
              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
              : 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20'
          }`}
        >
          <div className="flex items-center gap-2">
            {netlist.shortCircuitDetected && <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>
              {netlist.shortCircuitDetected
                ? t.sim.shortCircuitWarning
                : `${t.sim.wiringActive}: ${wireStart?.label}`}
            </span>
          </div>
          {wireStart && (
            <button
              type="button"
              onClick={() => setWireStart(null)}
              className="underline font-medium"
            >
              {t.sim.cancelWire}
            </button>
          )}
        </div>
      )}

      {/* Main Canvas + Component Palette + Inspector */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Left Drawer: Component Palette (Overlay on mobile so canvas keeps full width) */}
        {showPalette && (
          <aside className="absolute inset-y-0 left-0 z-20 w-56 shadow-2xl md:static md:w-52 md:shadow-none shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden">
            <div className="p-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5">
              <input
                type="text"
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
                placeholder={t.libs.searchPlaceholder}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 outline-none focus:border-teal-500"
              />
              <button
                type="button"
                onClick={() => setShowPalette(false)}
                className="md:hidden p-1.5 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 shrink-0"
                title="Tutup"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {filteredDefs.map((def) => (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => onAddComponent(def.id)}
                  className="w-full text-left px-2.5 py-2 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 dark:hover:border-teal-500 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                      {lang === 'ms' ? def.nameMs : def.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {def.pins.length} pin · {def.category}
                    </div>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                </button>
              ))}
            </div>
          </aside>
        )}

        {/* Center Workbench SVG Canvas */}
        <div
          className="relative flex-1 bg-slate-50 dark:bg-slate-950 overflow-hidden select-none"
          onWheel={(e) => {
            const delta = e.deltaY > 0 ? -0.08 : 0.08;
            setZoom((z) => Math.max(0.55, Math.min(2.4, Number((z + delta).toFixed(2)))));
          }}
        >
          <svg
            ref={svgRef}
            viewBox="0 0 840 620"
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full block touch-none cursor-grab active:cursor-grabbing"
            onMouseDown={handleSvgMouseDown}
            onMouseMove={handleSvgMouseMove}
            onMouseUp={handleSvgMouseUp}
            onMouseLeave={handleSvgMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            <defs>
              <pattern id="benchGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path
                  d="M 24 0 L 0 0 0 24"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.06"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            <rect x="-3000" y="-3000" width="7600" height="7600" fill="url(#benchGrid)" className="text-slate-500" />

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Breadboard Base */}
              <g>
                <rect
                  x={BB_ORIGIN_X}
                  y={BB_ORIGIN_Y}
                  width={BB_WIDTH}
                  height={BB_HEIGHT}
                  rx={8}
                  fill="#f8fafc"
                  stroke="#cbd5e1"
                  strokeWidth={2}
                />
                {/* Power Rail Stripes */}
                <line
                  x1={BB_ORIGIN_X + 12}
                  y1={BB_ORIGIN_Y + 7}
                  x2={BB_ORIGIN_X + BB_WIDTH - 12}
                  y2={BB_ORIGIN_Y + 7}
                  stroke="#ef4444"
                  strokeWidth={1.5}
                />
                <line
                  x1={BB_ORIGIN_X + 12}
                  y1={BB_ORIGIN_Y + 37}
                  x2={BB_ORIGIN_X + BB_WIDTH - 12}
                  y2={BB_ORIGIN_Y + 37}
                  stroke="#2563eb"
                  strokeWidth={1.5}
                />
                <line
                  x1={BB_ORIGIN_X + 12}
                  y1={BB_ORIGIN_Y + 227}
                  x2={BB_ORIGIN_X + BB_WIDTH - 12}
                  y2={BB_ORIGIN_Y + 227}
                  stroke="#ef4444"
                  strokeWidth={1.5}
                />
                <line
                  x1={BB_ORIGIN_X + 12}
                  y1={BB_ORIGIN_Y + 257}
                  x2={BB_ORIGIN_X + BB_WIDTH - 12}
                  y2={BB_ORIGIN_Y + 257}
                  stroke="#2563eb"
                  strokeWidth={1.5}
                />
                {/* Center Ravine */}
                <rect
                  x={BB_ORIGIN_X + 8}
                  y={BB_ORIGIN_Y + 128}
                  width={BB_WIDTH - 16}
                  height={10}
                  rx={2}
                  fill="#e2e8f0"
                />
                {/* Column labels every 5 cols */}
                {Array.from({ length: BB_COLS }, (_, idx) => idx + 1)
                  .filter((c) => c === 1 || c % 5 === 0)
                  .map((c) => (
                    <text
                      key={c}
                      x={BB_ORIGIN_X + 16 + (c - 1) * BB_PITCH}
                      y={BB_ORIGIN_Y + 46}
                      textAnchor="middle"
                      fontSize={6.5}
                      fill="#64748b"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {c}
                    </text>
                  ))}
                {/* Breadboard Holes */}
                {BREADBOARD_HOLES.map((h) => {
                  const highlighted = hoveredHoleStrip === h.stripId;
                  const isStart = wireStart?.ref === h.ref;
                  return (
                    <rect
                      key={h.ref}
                      x={h.x - 3}
                      y={h.y - 3}
                      width={6}
                      height={6}
                      rx={1}
                      fill={isStart ? '#facc15' : highlighted ? '#0d9488' : '#334155'}
                      stroke={highlighted ? '#2dd4bf' : 'none'}
                      strokeWidth={1}
                      className="cursor-crosshair"
                      onMouseEnter={() => {
                        setHoveredHoleStrip(h.stripId);
                        setHoveredRef(h.ref);
                      }}
                      onMouseLeave={() => {
                        setHoveredHoleStrip(null);
                        setHoveredRef(null);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePinClick(h.ref, h.x, h.y, `Breadboard ${h.rowLabel}${h.col}`);
                      }}
                    />
                  );
                })}
              </g>

              {/* Microcontroller Board */}
              <BoardSvg
                board={board}
                pinStates={pinStates}
                selectedWireStart={wireStart?.ref || null}
                onPinClick={(ref, x, y, label) => handlePinClick(ref, x, y, label)}
                onPinHover={(pin) => {
                  setHoveredBoardPin(pin);
                  setHoveredRef(pin ? pin.ref : null);
                }}
              />

              {/* Placed Components */}
              {components.map((comp) => {
                const def = definitions.find((d) => d.id === comp.defId);
                if (!def) return null;
                const isSelected = selectedCompId === comp.instanceId;
                const cx = def.width / 2;
                const cy = def.height / 2;

                return (
                  <g
                    key={comp.instanceId}
                    transform={`translate(${comp.x}, ${comp.y})`}
                    className="cursor-move"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setSelectedCompId(comp.instanceId);
                      dragRef.current = {
                        type: 'comp',
                        instanceId: comp.instanceId,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origX: comp.x,
                        origY: comp.y,
                      };
                    }}
                  >
                    {isSelected && (
                      <rect
                        x={-4}
                        y={-4}
                        width={def.width + 8}
                        height={def.height + 8}
                        rx={6}
                        fill="none"
                        stroke="#14b8a6"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                      />
                    )}
                    <g transform={`rotate(${comp.rotation}, ${cx}, ${cy})`}>
                      <ComponentBodySvg
                        comp={comp}
                        def={def}
                        onUpdateRuntime={onUpdateComponentRuntime}
                      />
                      {/* Component Interactive Pins */}
                      {def.pins.map((p) => {
                        const ref = `${comp.instanceId}:${p.name}`;
                        const worldPos = getRotatedComponentPinPos(comp, def, p.name);
                        const isWireSrc = wireStart?.ref === ref;
                        return (
                          <g
                            key={p.name}
                            className="cursor-crosshair"
                            onMouseEnter={() => setHoveredRef(ref)}
                            onMouseLeave={() => setHoveredRef(null)}
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePinClick(ref, worldPos.x, worldPos.y, `${def.name}:${p.name}`);
                            }}
                          >
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={4.2}
                              fill={isWireSrc ? '#facc15' : '#0f172a'}
                              stroke="#eab308"
                              strokeWidth={1.2}
                            />
                            <title>{`${p.name} (${p.type})`}</title>
                          </g>
                        );
                      })}
                    </g>
                  </g>
                );
              })}

              {/* Curved Colored Wires */}
              {wires.map((w) => {
                const p1 = pinPositionMap.get(w.fromRef);
                const p2 = pinPositionMap.get(w.toRef);
                if (!p1 || !p2) return null;
                const midX = (p1.x + p2.x) / 2;
                const arch = Math.min(80, Math.max(24, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.25));
                const d = `M ${p1.x} ${p1.y} C ${midX} ${p1.y - arch}, ${midX} ${p2.y - arch}, ${p2.x} ${p2.y}`;
                return (
                  <g
                    key={w.id}
                    className="cursor-pointer group"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveWire(w.id);
                    }}
                  >
                    <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
                    <path
                      d={d}
                      fill="none"
                      stroke={w.color}
                      strokeWidth={3}
                      strokeLinecap="round"
                      className="group-hover:opacity-60"
                    />
                    <circle cx={p1.x} cy={p1.y} r={3} fill={w.color} />
                    <circle cx={p2.x} cy={p2.y} r={3} fill={w.color} />
                    <title>{`${w.fromRef} ↔ ${w.toRef} (${t.actions.deleteWire})`}</title>
                  </g>
                );
              })}

              {/* Rubber-band preview wire */}
              {wireStart && pointerWorld && (
                <path
                  d={`M ${wireStart.x} ${wireStart.y} L ${pointerWorld.x} ${pointerWorld.y}`}
                  fill="none"
                  stroke={wireColor}
                  strokeWidth={2.5}
                  strokeDasharray="5 4"
                />
              )}
            </g>
          </svg>

          {/* Top-Right Canvas Zoom & Net Probe HUD */}
          <div className="absolute top-2 right-2 flex items-center gap-1 bg-white/90 dark:bg-slate-900/90 backdrop-blur border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums px-1">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
              title={t.actions.fitView}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Live Hovered Board Pin Reference & Net Voltage Probe */}
          {(hoveredBoardPinInfo || hoveredNet) && (
            <div className="absolute bottom-2 left-2 max-w-[90%] px-2.5 py-1.5 rounded-md bg-slate-900/95 border border-slate-700 text-slate-100 text-[11px] font-mono tabular-nums pointer-events-none space-y-0.5 shadow-lg">
              {hoveredBoardPinInfo && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-teal-600/30 text-teal-300 font-semibold text-[10px]">
                    {lang === 'ms' ? hoveredBoardPinInfo.sectionLabelMs : hoveredBoardPinInfo.sectionLabelEn}
                  </span>
                  <span className="font-semibold text-white">{hoveredBoardPinInfo.refCode}</span>
                  <span className="text-slate-300 text-[10px]">
                    — {lang === 'ms' ? hoveredBoardPinInfo.noteMs : hoveredBoardPinInfo.noteEn}
                  </span>
                </div>
              )}
              {hoveredNet && (
                <div className="text-slate-300">
                  {t.sim.netLabel} {hoveredNet.netId} ·{' '}
                  {hoveredNet.voltage !== null ? `${hoveredNet.voltage.toFixed(2)}V` : 'FLOAT'}
                  {hoveredNet.boardPins.length > 0 ? ` · Pin ${hoveredNet.boardPins.join(', ')}` : ''}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right / Overlay Inspector Panel when a component is selected */}
        {selectedComp && selectedDef && (
          <aside className="absolute inset-y-0 right-0 z-20 w-64 shadow-2xl md:static md:w-60 md:shadow-none shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col gap-3 overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {lang === 'ms' ? selectedDef.nameMs : selectedDef.name}
                </h4>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {selectedComp.instanceId}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onRotateComponent(selectedComp.instanceId)}
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title={t.sim.rotateComponent}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRemoveComponent(selectedComp.instanceId);
                    setSelectedCompId(null);
                  }}
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title={t.sim.removeComponent}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCompId(null)}
                  className="md:hidden p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Tutup"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Live Electrical Readouts */}
            <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-xs font-mono tabular-nums">
              {selectedComp.runtimeState?.currentMa !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">{t.sim.currentLabel}</span>
                  <span>{selectedComp.runtimeState.currentMa} mA</span>
                </div>
              )}
              {selectedComp.runtimeState?.brightness !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">LED</span>
                  <span>{Math.round(selectedComp.runtimeState.brightness * 100)}%</span>
                </div>
              )}
              {selectedComp.runtimeState?.angleDeg !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Servo</span>
                  <span>{Math.round(selectedComp.runtimeState.angleDeg)}°</span>
                </div>
              )}
              {selectedComp.runtimeState?.voltageDrop !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">{t.sim.voltageLabel}</span>
                  <span>{selectedComp.runtimeState.voltageDrop.toFixed(2)} V</span>
                </div>
              )}
            </div>

            {/* Interactive Controls per Component Model */}
            {selectedDef.model === 'resistor' && (
              <label className="space-y-1 text-xs">
                <span className="text-slate-600 dark:text-slate-300">{t.sim.componentValue} (Ω)</span>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={Number(selectedComp.params.resistanceOhm ?? 220)}
                  onChange={(e) =>
                    onUpdateComponentParams(selectedComp.instanceId, {
                      resistanceOhm: Math.max(1, Number(e.target.value) || 220),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono"
                />
              </label>
            )}

            {selectedDef.model === 'potentiometer' && (
              <label className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span>{t.sim.potentiometerPct}</span>
                  <span className="font-mono tabular-nums">
                    {Number(selectedComp.runtimeState?.knobPct ?? 50)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Number(selectedComp.runtimeState?.knobPct ?? 50)}
                  onChange={(e) =>
                    onUpdateComponentRuntime(selectedComp.instanceId, {
                      knobPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-teal-600"
                />
              </label>
            )}

            {selectedDef.model === 'ldr' && (
              <label className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span>{t.sim.lightLux}</span>
                  <span className="font-mono tabular-nums">
                    {Number(selectedComp.runtimeState?.lightPct ?? 60)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Number(selectedComp.runtimeState?.lightPct ?? 60)}
                  onChange={(e) =>
                    onUpdateComponentRuntime(selectedComp.instanceId, {
                      lightPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-amber-500"
                />
              </label>
            )}

            {selectedDef.model === 'ultrasonic' && (
              <label className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span>{t.sim.distanceCm}</span>
                  <span className="font-mono tabular-nums">
                    {Number(selectedComp.runtimeState?.distanceCm ?? 42)} cm
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={400}
                  value={Number(selectedComp.runtimeState?.distanceCm ?? 42)}
                  onChange={(e) =>
                    onUpdateComponentRuntime(selectedComp.instanceId, {
                      distanceCm: Number(e.target.value),
                    })
                  }
                  className="w-full accent-teal-600"
                />
              </label>
            )}

            {selectedDef.model === 'dht11' && (
              <div className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>{t.sim.temperatureC}</span>
                    <span className="font-mono tabular-nums">
                      {Number(selectedComp.runtimeState?.temperatureC ?? 28)} °C
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={Number(selectedComp.runtimeState?.temperatureC ?? 28)}
                    onChange={(e) =>
                      onUpdateComponentRuntime(selectedComp.instanceId, {
                        temperatureC: Number(e.target.value),
                      })
                    }
                    className="w-full accent-sky-600"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>{t.sim.humidityPct}</span>
                    <span className="font-mono tabular-nums">
                      {Number(selectedComp.runtimeState?.humidityPct ?? 65)} %
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={90}
                    value={Number(selectedComp.runtimeState?.humidityPct ?? 65)}
                    onChange={(e) =>
                      onUpdateComponentRuntime(selectedComp.instanceId, {
                        humidityPct: Number(e.target.value),
                      })
                    }
                    className="w-full accent-sky-600"
                  />
                </label>
              </div>
            )}

            {selectedDef.model === 'pushbutton' && (
              <button
                type="button"
                onPointerDown={() => onUpdateComponentRuntime(selectedComp.instanceId, { pressed: true })}
                onPointerUp={() => onUpdateComponentRuntime(selectedComp.instanceId, { pressed: false })}
                onPointerCancel={() => onUpdateComponentRuntime(selectedComp.instanceId, { pressed: false })}
                onPointerLeave={() => onUpdateComponentRuntime(selectedComp.instanceId, { pressed: false })}
                className="w-full py-2 px-3 rounded-md bg-teal-600 active:bg-teal-700 text-white text-xs font-medium touch-none select-none"
              >
                {t.sim.pressButton}
              </button>
            )}

            {selectedDef.model === 'toggleswitch' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateComponentRuntime(selectedComp.instanceId, {
                    toggled: !selectedComp.runtimeState?.toggled,
                  })
                }
                className="w-full py-2 px-3 rounded-md bg-slate-800 text-white text-xs font-medium"
              >
                {t.sim.toggleSwitch}: {selectedComp.runtimeState?.toggled ? 'ON' : 'OFF'}
              </button>
            )}

            {selectedDef.model === 'pir' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateComponentRuntime(selectedComp.instanceId, {
                    motionDetected: !selectedComp.runtimeState?.motionDetected,
                  })
                }
                className={`w-full py-2 px-3 rounded-md text-xs font-medium ${
                  selectedComp.runtimeState?.motionDetected
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800'
                }`}
              >
                {t.sim.triggerPir}: {selectedComp.runtimeState?.motionDetected ? 'ACTIVE' : 'IDLE'}
              </button>
            )}

            {selectedDef.model === 'rfid_rc522' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateComponentRuntime(selectedComp.instanceId, {
                    rfidPresent: !selectedComp.runtimeState?.rfidPresent,
                  })
                }
                className={`w-full py-2 px-3 rounded-md text-xs font-medium ${
                  selectedComp.runtimeState?.rfidPresent
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800'
                }`}
              >
                {t.sim.tapRfid} ({String(selectedComp.params.uid || 'A3 B4 19 0F')})
              </button>
            )}

            {selectedDef.model === 'ir_receiver' && (
              <div className="space-y-1.5">
                <div className="text-xs text-slate-500">{t.sim.irRemote}</div>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { label: 'PWR', code: 0xffa25d },
                    { label: '1', code: 0xff30cf },
                    { label: '2', code: 0xff18e7 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() =>
                        onUpdateComponentRuntime(selectedComp.instanceId, { lastIrCode: btn.code })
                      }
                      className="py-1.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-teal-600 hover:text-white text-xs font-mono"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Pinout list for selected component */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-medium text-slate-500 mb-1">Pin</div>
              <div className="space-y-1">
                {selectedDef.pins.map((p) => {
                  const nid = netlist.refToNetId[`${selectedComp.instanceId}:${p.name}`];
                  const net = nid ? netlist.nets[nid] : undefined;
                  return (
                    <div
                      key={p.name}
                      className="flex items-center justify-between text-[11px] font-mono"
                    >
                      <span>{p.name}</span>
                      <span className="text-slate-500">
                        {net?.voltage !== null && net?.voltage !== undefined
                          ? `${net.voltage.toFixed(1)}V`
                          : 'NC'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Concise Breadboard & Wire Footer */}
      <div className="safe-x safe-bottom flex items-center justify-between px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="truncate">{t.sim.wireHint}</span>
        {wires.length > 0 && (
          <button
            type="button"
            onClick={onClearWires}
            className="text-rose-500 hover:underline whitespace-nowrap ml-2"
          >
            {t.sim.clearWires} ({wires.length})
          </button>
        )}
      </div>
    </div>
  );
};
