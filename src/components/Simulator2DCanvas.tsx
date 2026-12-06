import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Cable,
  ClipboardCopy,
  ClipboardPaste,
  CopyPlus,
  Crosshair,
  Maximize2,
  MoreHorizontal,
  Plus,
  RotateCw,
  Scissors,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_WIDTH,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  findNearestBreadboardHole,
  getBoardPins,
  getHoleByRef,
  getRotatedComponentPinPos,
} from '../sim/breadboardLayout';
import { useIde } from '../state/useIdeStore';
import {
  drawBezierWires,
  drawBreadboardSurface,
  drawMcuBoard,
  drawPlacedComponent,
  getWireBezierControlPoint,
  resolvePinWorldPos,
} from './componentArtworkCanvas';
import { SimulationTransportBar } from './SimulationTransportBar';
import { SimulatorMoreMenu } from './SimulatorMoreMenu';

const WIRE_PALETTE = [
  { label: 'Red', hex: '#ef4444' },
  { label: 'Black', hex: '#1e293b' },
  { label: 'Yellow', hex: '#eab308' },
  { label: 'Green', hex: '#22c55e' },
  { label: 'Blue', hex: '#3b82f6' },
  { label: 'Orange', hex: '#f97316' },
  { label: 'Purple', hex: '#a855f7' },
];

const KEYPAD_KEYS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

const IR_REMOTE_KEYS: Array<[string, string]> = [
  ['PWR', '0xFFA25D'],
  ['VOL+', '0xFF629D'],
  ['VOL-', '0xFFA857'],
  ['PLAY', '0xFF02FD'],
  ['1', '0xFF30CF'],
  ['2', '0xFF18E7'],
  ['3', '0xFF7A85'],
];

const WORLD_MIN_X = Math.min(BOARD_X - 24, BB_ORIGIN_X - 20);
const WORLD_MAX_X = Math.max(BOARD_X + BOARD_W + 24, BB_ORIGIN_X + BB_WIDTH + 20);
const WORLD_MIN_Y = Math.min(BOARD_Y - 24, BB_ORIGIN_Y - 20);
const WORLD_MAX_Y = Math.max(BOARD_Y + BOARD_H + 24, BB_ORIGIN_Y + BB_HEIGHT + 24);
const WORLD_W = WORLD_MAX_X - WORLD_MIN_X;
const WORLD_H = WORLD_MAX_Y - WORLD_MIN_Y;

function distPointToQuadBezier(
  px: number,
  py: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number
): number {
  let minD = Infinity;
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const omt = 1 - t;
    const bx = omt * omt * x1 + 2 * omt * t * cx + t * t * x2;
    const by = omt * omt * y1 + 2 * omt * t * cy + t * t * y2;
    const d = Math.hypot(px - bx, py - by);
    if (d < minD) minD = d;
  }
  return minD;
}

export const Simulator2DCanvas: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    setSimViewMode,
    addComponent,
    copyComponent,
    cutComponent,
    pasteComponent,
    duplicateComponent,
    moveComponent,
    snapComponentToHole,
    rotateComponent,
    removeComponent,
    updateComponentRuntime,
    updateResistorValue,
    addWire,
    removeWire,
    clearWires,
  } = useIde();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 480 });

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedWireColor, setSelectedWireColor] = useState('#ef4444');
  const [wiringFromRef, setWiringFromRef] = useState<string | null>(null);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);
  const [probedPinRef, setProbedPinRef] = useState<string | null>(null);

  const [showPalette, setShowPalette] = useState(false);
  const [paletteSearch, setPaletteSearch] = useState('');
  const [showCompMenu, setShowCompMenu] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    compId?: string;
    wireId?: string;
  } | null>(null);
  const [resistorDraft, setResistorDraft] = useState('220');
  const [pulsePhase, setPulsePhase] = useState(0);
  const [svgTick, setSvgTick] = useState(0);

  const pointerDragRef = useRef<{
    mode: 'NONE' | 'PAN' | 'COMP';
    startScreenX: number;
    startScreenY: number;
    startPanX: number;
    startPanY: number;
    compId?: string;
    compStartX?: number;
    compStartY?: number;
    moved: boolean;
  }>({ mode: 'NONE', startScreenX: 0, startScreenY: 0, startPanX: 0, startPanY: 0, moved: false });

  const pinchRef = useRef<{
    dist: number;
    zoom: number;
    panX: number;
    panY: number;
    midX: number;
    midY: number;
  } | null>(null);

  // Animate energized wire pulses smoothly while simulation runs (~30fps, only when wires exist)
  const hasWires = state.wires.length > 0;
  useEffect(() => {
    if (!state.simRunning || state.simPaused || !hasWires) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const elapsed = now - last;
      if (elapsed >= 32) {
        last = now;
        setPulsePhase((p) => (p + (elapsed / 1000) * 1.4) % 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state.simRunning, state.simPaused, hasWires]);

  const userAdjustedViewRef = useRef(false);
  const lastContainerSizeRef = useRef({ w: 0, h: 0 });
  const pushBtnPressRef = useRef<{ compId: string; downAt: number } | null>(null);
  const pushBtnReleaseTimerRef = useRef<number | null>(null);

  // Responsive ResizeObserver + initial/orientation fit
  const fitView = useCallback(
    (w = canvasSize.w, h = canvasSize.h, targetZoomMultiplier = 1, resetAdjusted = true) => {
      if (w <= 10 || h <= 10) return;
      const fitScale = Math.min((w - 28) / WORLD_W, (h - 28) / WORLD_H);
      const nextZoom = Math.max(0.35, Math.min(2.6, fitScale * targetZoomMultiplier));
      const worldCenterX = WORLD_MIN_X + WORLD_W / 2;
      const worldCenterY = WORLD_MIN_Y + WORLD_H / 2;
      if (resetAdjusted) userAdjustedViewRef.current = false;
      setZoom(nextZoom);
      setPan({
        x: w / 2 - worldCenterX * nextZoom,
        y: h / 2 - worldCenterY * nextZoom,
      });
    },
    [canvasSize.h, canvasSize.w]
  );

  const centerView = useCallback(
    (w = canvasSize.w, h = canvasSize.h) => {
      userAdjustedViewRef.current = false;
      const worldCenterX = WORLD_MIN_X + WORLD_W / 2;
      const worldCenterY = WORLD_MIN_Y + WORLD_H / 2;
      setPan({
        x: w / 2 - worldCenterX * zoom,
        y: h / 2 - worldCenterY * zoom,
      });
    },
    [canvasSize.h, canvasSize.w, zoom]
  );

  const initialFitDoneRef = useRef(false);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(120, Math.round(entry.contentRect.height));
        setCanvasSize({ w, h });
        const prev = lastContainerSizeRef.current;
        const significantChange = Math.abs(w - prev.w) > 32 || Math.abs(h - prev.h) > 32;
        if (!initialFitDoneRef.current) {
          initialFitDoneRef.current = true;
          lastContainerSizeRef.current = { w, h };
          fitView(w, h, 1, true);
        } else if (significantChange && !userAdjustedViewRef.current) {
          lastContainerSizeRef.current = { w, h };
          fitView(w, h, 1, false);
        }
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (pushBtnReleaseTimerRef.current) {
        window.clearTimeout(pushBtnReleaseTimerRef.current);
      }
    };
  }, [fitView]);

  const screenToWorld = useCallback(
    (sx: number, sy: number): [number, number] => [(sx - pan.x) / zoom, (sy - pan.y) / zoom],
    [pan.x, pan.y, zoom]
  );

  const selectedComp = useMemo(
    () => state.components.find((c) => c.instanceId === selectedCompId) ?? null,
    [state.components, selectedCompId]
  );
  const selectedDef = useMemo(
    () => (selectedComp ? state.definitions.find((d) => d.id === selectedComp.defId) ?? null : null),
    [state.definitions, selectedComp]
  );

  useEffect(() => {
    if (selectedComp && selectedDef?.model === 'resistor') {
      setResistorDraft(String(selectedComp.params.resistanceOhm ?? selectedDef.params.resistanceOhm ?? 220));
    }
  }, [selectedComp, selectedDef]);

  useEffect(() => {
    if (selectedCompId && !state.components.some((c) => c.instanceId === selectedCompId)) {
      setSelectedCompId(null);
      setShowCompMenu(false);
    }
  }, [selectedCompId, state.components]);

  // Hit-testing helpers (respects rotation!)
  const findPinAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      for (const bp of getBoardPins(selectedBoard)) {
        if (Math.hypot(bp.x - wx, bp.y - wy) <= 9) return bp.ref;
      }
      const hole = findNearestBreadboardHole(wx, wy, 9.5);
      if (hole) return hole.ref;
      for (const comp of state.components) {
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        for (const p of def.pins) {
          const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
          if (Math.hypot(px - wx, py - wy) <= 10) return `${comp.instanceId}:${p.name}`;
        }
      }
      return null;
    },
    [selectedBoard, state.components, state.definitions]
  );

  const findComponentAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      for (let i = state.components.length - 1; i >= 0; i--) {
        const comp = state.components[i];
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        const cx = comp.x + def.width / 2;
        const cy = comp.y + def.height / 2;
        const rad = -((comp.rotation ?? 0) * Math.PI) / 180;
        const dx = wx - cx;
        const dy = wy - cy;
        const lx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
        if (
          lx >= comp.x - 4 &&
          lx <= comp.x + def.width + 4 &&
          ly >= comp.y - 4 &&
          ly <= comp.y + def.height + 4
        ) {
          return comp.instanceId;
        }
      }
      return null;
    },
    [state.components, state.definitions]
  );

  const findWireAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      let bestId: string | null = null;
      let bestDist = 11;
      for (const w of state.wires) {
        const p1 = resolvePinWorldPos(w.fromRef, selectedBoard, state.components, state.definitions);
        const p2 = resolvePinWorldPos(w.toRef, selectedBoard, state.components, state.definitions);
        if (!p1 || !p2) continue;
        const [cx, cy] = getWireBezierControlPoint(p1[0], p1[1], p2[0], p2[1]);
        const d = distPointToQuadBezier(wx, wy, p1[0], p1[1], cx, cy, p2[0], p2[1]);
        if (d < bestDist) {
          bestDist = d;
          bestId = w.id;
        }
      }
      return bestId;
    },
    [selectedBoard, state.components, state.definitions, state.wires]
  );

  // Draw HiDPI canvas frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasSize.w * dpr);
    canvas.height = Math.round(canvasSize.h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, canvasSize.w, canvasSize.h);

    const isDark = state.theme !== 'LIGHT';
    ctx.fillStyle = isDark ? '#060b18' : '#eff4f9';
    ctx.fillRect(0, 0, canvasSize.w, canvasSize.h);

    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // Subtle workbench grid
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.05)';
    ctx.lineWidth = 1 / zoom;
    const step = 32;
    for (let gx = Math.floor((WORLD_MIN_X - 200) / step) * step; gx < WORLD_MAX_X + 200; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, WORLD_MIN_Y - 200);
      ctx.lineTo(gx, WORLD_MAX_Y + 200);
      ctx.stroke();
    }
    for (let gy = Math.floor((WORLD_MIN_Y - 200) / step) * step; gy < WORLD_MAX_Y + 200; gy += step) {
      ctx.beginPath();
      ctx.moveTo(WORLD_MIN_X - 200, gy);
      ctx.lineTo(WORLD_MAX_X + 200, gy);
      ctx.stroke();
    }

    drawBreadboardSurface(
      ctx,
      isDark,
      hoveredRef?.startsWith('bb:') ? hoveredRef : null,
      wiringFromRef,
      state.netlist
    );
    drawMcuBoard(ctx, selectedBoard, state.pinStates, state.netlist, hoveredRef, wiringFromRef);

    for (const comp of state.components) {
      const def = state.definitions.find((d) => d.id === comp.defId);
      if (!def) continue;
      drawPlacedComponent(
        ctx,
        comp,
        def,
        comp.instanceId === selectedCompId,
        state.netlist,
        hoveredRef,
        wiringFromRef,
        () => setSvgTick((n) => n + 1)
      );
    }

    drawBezierWires(
      ctx,
      state.wires,
      selectedBoard,
      state.components,
      state.definitions,
      state.netlist,
      selectedWireId,
      pulsePhase
    );

    // Wiring preview rubberband
    if (wiringFromRef && hoveredRef && wiringFromRef !== hoveredRef) {
      const p1 = resolvePinWorldPos(wiringFromRef, selectedBoard, state.components, state.definitions);
      const p2 = resolvePinWorldPos(hoveredRef, selectedBoard, state.components, state.definitions);
      if (p1 && p2) {
        const [cx, cy] = getWireBezierControlPoint(p1[0], p1[1], p2[0], p2[1]);
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = selectedWireColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.quadraticCurveTo(cx, cy, p2[0], p2[1]);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }, [
    canvasSize,
    hoveredRef,
    pan,
    pulsePhase,
    selectedBoard,
    selectedCompId,
    selectedWireColor,
    selectedWireId,
    state.components,
    state.definitions,
    state.netlist,
    state.pinStates,
    state.theme,
    state.wires,
    svgTick,
    wiringFromRef,
    zoom,
  ]);

  const probeDescription = useMemo(() => {
    if (!probedPinRef) return null;
    const info = state.netlist.getRefInfo(probedPinRef);
    let label = probedPinRef;
    if (probedPinRef.startsWith('board:')) {
      label = `${selectedBoard.name.split(' ')[0]}:${probedPinRef.slice(6)}`;
    } else if (probedPinRef.startsWith('bb:')) {
      const h = getHoleByRef(probedPinRef);
      label = h ? `BB ${h.rowLabel}${h.col}` : probedPinRef;
    } else if (probedPinRef.includes(':')) {
      const [cid, pin] = probedPinRef.split(':');
      const comp = state.components.find((c) => c.instanceId === cid);
      const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;
      label = `${def?.name ?? 'Part'}:${pin}`;
    }
    return {
      label,
      netId: info.netId ?? 'NC',
      connected: info.connected,
      voltage: info.voltage,
      shortCircuit: info.shortCircuit,
    };
  }, [probedPinRef, selectedBoard.name, state.components, state.definitions, state.netlist]);

  // Pointer & Wheel Handlers
  const releaseActivePushbutton = useCallback(() => {
    const active = pushBtnPressRef.current;
    if (!active) return;
    pushBtnPressRef.current = null;
    const elapsed = performance.now() - active.downAt;
    const delayMs = Math.max(0, 180 - elapsed);
    if (pushBtnReleaseTimerRef.current) {
      window.clearTimeout(pushBtnReleaseTimerRef.current);
    }
    if (delayMs === 0) {
      updateComponentRuntime(active.compId, (rt) => ({ ...rt, pressed: false }));
    } else {
      pushBtnReleaseTimerRef.current = window.setTimeout(() => {
        updateComponentRuntime(active.compId, (rt) => ({ ...rt, pressed: false }));
        pushBtnReleaseTimerRef.current = null;
      }, delayMs);
    }
  }, [updateComponentRuntime]);

  const handlePointerDown: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    setContextMenu(null);
    if (e.button === 2 || pinchRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);

    const compId = findComponentAtWorld(wx, wy);
    const pinRef = findPinAtWorld(wx, wy);

    if (compId && !pinRef) {
      const comp = state.components.find((c) => c.instanceId === compId);
      const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;
      if (def?.model === 'pushbutton') {
        if (pushBtnReleaseTimerRef.current) {
          window.clearTimeout(pushBtnReleaseTimerRef.current);
          pushBtnReleaseTimerRef.current = null;
        }
        pushBtnPressRef.current = { compId, downAt: performance.now() };
        updateComponentRuntime(compId, (rt) => ({ ...rt, pressed: true }));
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
      pointerDragRef.current = {
        mode: 'COMP',
        startScreenX: sx,
        startScreenY: sy,
        startPanX: pan.x,
        startPanY: pan.y,
        compId,
        compStartX: comp?.x ?? 0,
        compStartY: comp?.y ?? 0,
        moved: false,
      };
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    pointerDragRef.current = {
      mode: 'PAN',
      startScreenX: sx,
      startScreenY: sy,
      startPanX: pan.x,
      startPanY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    if (pinchRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);

    const drag = pointerDragRef.current;
    if (drag.mode === 'COMP' && drag.compId) {
      const dx = sx - drag.startScreenX;
      const dy = sy - drag.startScreenY;
      if (Math.hypot(dx, dy) > 5) {
        drag.moved = true;
        if (pushBtnPressRef.current?.compId === drag.compId) {
          pushBtnPressRef.current = null;
          updateComponentRuntime(drag.compId, (rt) => ({ ...rt, pressed: false }));
        }
      }
      if (drag.moved) {
        moveComponent(
          drag.compId,
          (drag.compStartX ?? 0) + dx / zoom,
          (drag.compStartY ?? 0) + dy / zoom
        );
      }
      return;
    }
    if (drag.mode === 'PAN') {
      const dx = sx - drag.startScreenX;
      const dy = sy - drag.startScreenY;
      if (Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        userAdjustedViewRef.current = true;
      }
      if (drag.moved) {
        setPan({ x: drag.startPanX + dx, y: drag.startPanY + dy });
      }
      return;
    }

    const pin = findPinAtWorld(wx, wy);
    setHoveredRef(pin);
  };

  const releaseCaptureSafe = (target: HTMLCanvasElement, pointerId: number) => {
    try {
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore
    }
  };

  const handlePointerCancel: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    releaseActivePushbutton();
    releaseCaptureSafe(e.currentTarget, e.pointerId);
    pointerDragRef.current = {
      mode: 'NONE',
      startScreenX: 0,
      startScreenY: 0,
      startPanX: 0,
      startPanY: 0,
      moved: false,
    };
  };

  const handlePointerUp: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    releaseActivePushbutton();
    releaseCaptureSafe(e.currentTarget, e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);

    const drag = pointerDragRef.current;
    pointerDragRef.current = { mode: 'NONE', startScreenX: 0, startScreenY: 0, startPanX: 0, startPanY: 0, moved: false };
    if (pinchRef.current) return;

    if (drag.mode === 'COMP' && drag.moved && drag.compId) {
      snapComponentToHole(drag.compId);
      setSelectedCompId(drag.compId);
      setSelectedWireId(null);
      return;
    }

    if (drag.moved) return;

    // Treat as Tap / Click
    const pinRef = findPinAtWorld(wx, wy);
    if (pinRef) {
      setProbedPinRef(pinRef);
      if (!wiringFromRef) {
        setWiringFromRef(pinRef);
      } else if (wiringFromRef === pinRef) {
        setWiringFromRef(null);
      } else {
        addWire(wiringFromRef, pinRef, selectedWireColor);
        setWiringFromRef(null);
      }
      return;
    }

    const compId = findComponentAtWorld(wx, wy);
    if (compId) {
      const comp = state.components.find((c) => c.instanceId === compId);
      const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;
      if (def?.model === 'toggleswitch') {
        updateComponentRuntime(compId, (rt) => ({ ...rt, toggled: !rt.toggled }));
      }
      setSelectedCompId(compId);
      setSelectedWireId(null);
      setShowCompMenu(false);
      return;
    }

    const wireId = findWireAtWorld(wx, wy);
    if (wireId) {
      setSelectedWireId(wireId);
      setSelectedCompId(null);
      return;
    }

    setSelectedCompId(null);
    setSelectedWireId(null);
    setShowCompMenu(false);
  };

  const handleWheel: React.WheelEventHandler<HTMLCanvasElement> = (e) => {
    e.preventDefault();
    userAdjustedViewRef.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.35, Math.min(3.2, zoom * factor));
    setZoom(nextZoom);
    setPan({ x: sx - wx * nextZoom, y: sy - wy * nextZoom });
  };

  const handleTouchStart: React.TouchEventHandler<HTMLCanvasElement> = (e) => {
    if (e.touches.length >= 2) {
      releaseActivePushbutton();
      pointerDragRef.current = {
        mode: 'NONE',
        startScreenX: 0,
        startScreenY: 0,
        startPanX: 0,
        startPanY: 0,
        moved: false,
      };
      const rect = e.currentTarget.getBoundingClientRect();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      pinchRef.current = {
        dist: Math.max(10, Math.hypot(dx, dy)),
        zoom,
        panX: pan.x,
        panY: pan.y,
        midX,
        midY,
      };
    }
  };

  const handleTouchMove: React.TouchEventHandler<HTMLCanvasElement> = (e) => {
    if (e.touches.length >= 2 && pinchRef.current) {
      userAdjustedViewRef.current = true;
      const rect = e.currentTarget.getBoundingClientRect();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy);
      const scale = d / Math.max(10, pinchRef.current.dist);
      const nextZoom = Math.max(0.35, Math.min(3.2, pinchRef.current.zoom * scale));
      const wx = (pinchRef.current.midX - pinchRef.current.panX) / pinchRef.current.zoom;
      const wy = (pinchRef.current.midY - pinchRef.current.panY) / pinchRef.current.zoom;
      const curMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const curMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      setZoom(nextZoom);
      setPan({ x: curMidX - wx * nextZoom, y: curMidY - wy * nextZoom });
    }
  };

  const handleTouchEnd: React.TouchEventHandler<HTMLCanvasElement> = (e) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const handleContextMenu: React.MouseEventHandler<HTMLCanvasElement> = (e) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);
    const compId = findComponentAtWorld(wx, wy);
    const wireId = compId ? undefined : findWireAtWorld(wx, wy) ?? undefined;
    if (compId) {
      setSelectedCompId(compId);
      setSelectedWireId(null);
    } else if (wireId) {
      setSelectedWireId(wireId);
      setSelectedCompId(null);
    }
    setContextMenu({ x: sx, y: sy, compId: compId ?? undefined, wireId });
  };

  const filteredDefs = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    if (!q) return state.definitions;
    return state.definitions.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.nameMs.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
    );
  }, [paletteSearch, state.definitions]);

  const isMs = state.lang === 'ms';

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--ide-canvas-bench)] overflow-hidden select-none">
      {/* Top 2D Simulator Toolbar */}
      <div className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setSimViewMode('VIEW_3D')}
          className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Box className="w-3.5 h-3.5" />
          <span>{isMs ? '3D Realistik' : '3D Realistic'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowPalette((v) => !v)}
          className={`h-7 px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer border ${
            showPalette
              ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
              : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t.addComponent}</span>
        </button>

        {/* Wire Colors */}
        <div className="flex items-center gap-1 px-1.5 border-x border-[var(--ide-border-subtle)] shrink-0">
          <Cable className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
          {WIRE_PALETTE.map((c) => {
            const active = selectedWireColor === c.hex;
            return (
              <button
                key={c.hex}
                type="button"
                title={c.label}
                onClick={() => setSelectedWireColor(c.hex)}
                style={{ backgroundColor: c.hex }}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  active ? 'ring-2 ring-teal-400 ring-offset-1 ring-offset-slate-900 scale-110' : 'opacity-80 hover:opacity-100'
                }`}
              />
            );
          })}
        </div>

        {/* Zoom 0.5x / 1x / 2x & Auto Fit / Center */}
        <div className="flex items-center gap-1 shrink-0">
          {[0.5, 1, 2].map((mult) => (
            <button
              key={mult}
              type="button"
              onClick={() => fitView(canvasSize.w, canvasSize.h, mult)}
              className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-mono-code text-slate-600 dark:text-slate-300 hover:border-teal-500 cursor-pointer"
            >
              {mult}x
            </button>
          ))}
          <button
            type="button"
            onClick={() => fitView(canvasSize.w, canvasSize.h, 1)}
            title={t.fitView}
            className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:border-teal-500 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>{isMs ? 'Auto Fit' : 'Auto Fit'}</span>
          </button>
          <button
            type="button"
            onClick={() => centerView(canvasSize.w, canvasSize.h)}
            title="Auto Center"
            className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:border-teal-500 cursor-pointer"
          >
            <Crosshair className="w-3 h-3" />
            <span>{isMs ? 'Tengah' : 'Center'}</span>
          </button>
        </div>

        {/* Gated Component Menu + Quick Paste */}
        {selectedComp && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowCompMenu((v) => !v)}
              className="h-7 px-2.5 rounded-md bg-teal-600/20 border border-teal-500/40 text-teal-600 dark:text-teal-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
              <span>Menu</span>
            </button>
            {showCompMenu && (
              <div className="absolute right-0 top-8 z-30 w-44 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-xl py-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    copyComponent(selectedComp.instanceId);
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cutComponent(selectedComp.instanceId);
                    setSelectedCompId(null);
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Cut</span>
                </button>
                <button
                  type="button"
                  disabled={!state.clipboardComponent}
                  onClick={() => {
                    const id = pasteComponent();
                    if (id) setSelectedCompId(id);
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 disabled:opacity-40 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = duplicateComponent(selectedComp.instanceId);
                    if (id) setSelectedCompId(id);
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rotateComponent(selectedComp.instanceId);
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{t.rotateComponent}</span>
                </button>
                <div className="my-1 border-t border-[var(--ide-border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    removeComponent(selectedComp.instanceId);
                    setSelectedCompId(null);
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        )}

        {!selectedComp && state.clipboardComponent && (
          <button
            type="button"
            onClick={() => {
              const id = pasteComponent();
              if (id) setSelectedCompId(id);
            }}
            className="h-7 px-2 rounded-md bg-teal-500/15 text-teal-600 dark:text-teal-300 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Paste</span>
          </button>
        )}

        {state.wires.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clearWires();
              setSelectedWireId(null);
            }}
            title={t.clearWires}
            className="h-7 px-2 rounded-md text-rose-500 hover:bg-rose-500/15 text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.clearWires}</span>
          </button>
        )}

        <div className="ml-auto shrink-0">
          <SimulatorMoreMenu />
        </div>
      </div>

      {/* Contextual Banners */}
      {state.netlist.shortCircuitDetected && (
        <div className="shrink-0 px-3 py-1 bg-rose-500/20 border-b border-rose-500/40 text-rose-500 text-xs font-semibold flex items-center gap-2">
          <Zap className="w-4 h-4 shrink-0" />
          <span>{t.shortCircuitWarning}</span>
        </div>
      )}

      {wiringFromRef && (
        <div className="shrink-0 px-3 py-1 bg-amber-500/20 border-b border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs flex items-center justify-between gap-2">
          <span>
            {t.wiringActive}: <strong className="font-mono-code">{wiringFromRef}</strong>
          </span>
          <button
            type="button"
            onClick={() => setWiringFromRef(null)}
            className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 font-semibold cursor-pointer"
          >
            {t.cancelWire}
          </button>
        </div>
      )}

      {probeDescription && (
        <div className="shrink-0 px-3 py-1 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] text-[11px] font-mono-code flex items-center gap-3 overflow-x-auto no-scrollbar">
          <span className="font-semibold text-teal-600 dark:text-teal-400">
            Pin: {probeDescription.label}
          </span>
          <span>
            {t.netLabel}: <strong>{probeDescription.netId}</strong>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded font-semibold ${
              probeDescription.shortCircuit
                ? 'bg-rose-500/20 text-rose-500'
                : probeDescription.connected
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'bg-slate-500/15 text-slate-400'
            }`}
          >
            {probeDescription.shortCircuit
              ? 'SHORT!'
              : probeDescription.connected
              ? isMs
                ? 'TERSAMBUNG'
                : 'CONNECTED'
              : 'NC'}
          </span>
          <span>
            {t.voltageLabel}:{' '}
            <strong>
              {probeDescription.voltage !== null ? `${probeDescription.voltage.toFixed(2)}V` : 'Floating'}
            </strong>
          </span>
        </div>
      )}

      {/* Canvas + Component Palette Drawer */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onContextMenu={handleContextMenu}
          className="w-full h-full block touch-none cursor-crosshair"
        />

        {/* Desktop Right-Click Context Menu */}
        {contextMenu && (contextMenu.compId || contextMenu.wireId) && (
          <div
            style={{
              left: Math.max(8, Math.min(contextMenu.x, Math.max(8, canvasSize.w - 170))),
              top: Math.max(8, Math.min(contextMenu.y, Math.max(8, canvasSize.h - 170))),
            }}
            className="absolute z-30 w-40 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-xl py-1 text-xs"
          >
            {contextMenu.compId && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    copyComponent(contextMenu.compId!);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = duplicateComponent(contextMenu.compId!);
                    if (id) setSelectedCompId(id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rotateComponent(contextMenu.compId!);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  {t.rotateComponent}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    removeComponent(contextMenu.compId!);
                    setSelectedCompId(null);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                >
                  {t.removeComponent}
                </button>
              </>
            )}
            {contextMenu.wireId && (
              <button
                type="button"
                onClick={() => {
                  removeWire(contextMenu.wireId!);
                  setSelectedWireId(null);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-rose-500 hover:bg-rose-500/15 cursor-pointer"
              >
                {t.deleteWire}
              </button>
            )}
          </div>
        )}

        {/* Selected Wire Quick Bar */}
        {selectedWireId && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] shadow-lg text-xs">
            <span className="font-mono-code">Wire #{selectedWireId.slice(-4)}</span>
            <button
              type="button"
              onClick={() => {
                removeWire(selectedWireId);
                setSelectedWireId(null);
              }}
              className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-semibold cursor-pointer"
            >
              {t.deleteWire}
            </button>
          </div>
        )}

        {/* Searchable Component Palette Drawer */}
        {showPalette && (
          <div className="absolute top-2 left-2 bottom-2 w-64 max-w-[82vw] z-20 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
              <span className="text-xs font-bold">{t.paletteTitle}</span>
              <button
                type="button"
                onClick={() => setShowPalette(false)}
                className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-2 border-b border-[var(--ide-border-subtle)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={paletteSearch}
                  onChange={(e) => setPaletteSearch(e.target.value)}
                  placeholder={isMs ? 'Cari komponen...' : 'Search parts...'}
                  className="w-full h-8 pl-8 pr-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {filteredDefs.map((def) => (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => {
                    addComponent(def.id);
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-teal-500/12 border border-transparent hover:border-teal-500/30 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {isMs ? def.nameMs : def.name}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono-code">
                      {def.category} · {def.pins.length} pins
                    </div>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Component Properties & Live Pin Status Inspector */}
      {selectedComp && selectedDef && (
        <div className="shrink-0 max-h-48 overflow-y-auto border-t border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] px-3 py-2 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {isMs ? selectedDef.nameMs : selectedDef.name}
              </span>
              <span className="ml-2 font-mono-code text-[11px] text-slate-500">
                ({selectedComp.runtimeState.currentMa.toFixed(1)} mA)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => rotateComponent(selectedComp.instanceId)}
                className="px-2 py-1 rounded bg-slate-200/70 dark:bg-slate-800/70 hover:bg-slate-300/70 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3 h-3" />
                <span>{t.rotateComponent}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  removeComponent(selectedComp.instanceId);
                  setSelectedCompId(null);
                }}
                className="px-2 py-1 rounded bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>{t.removeComponent}</span>
              </button>
            </div>
          </div>

          {/* Per-pin Electrical Connection & Voltage Badges */}
          <div className="flex flex-wrap gap-1.5">
            {selectedDef.pins.map((p) => {
              const info = state.netlist.getRefInfo(`${selectedComp.instanceId}:${p.name}`);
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
                  {p.name}: {info.connected ? `${info.voltage !== null ? `${info.voltage.toFixed(1)}V` : info.netId}` : 'NC'}
                </span>
              );
            })}
          </div>

          {/* Interactive Value Controls */}
          {selectedDef.model === 'resistor' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {[220, 330, 1000, 4700, 10000].map((ohm) => (
                <button
                  key={ohm}
                  type="button"
                  onClick={() => {
                    updateResistorValue(selectedComp.instanceId, ohm);
                    setResistorDraft(String(ohm));
                  }}
                  className={`px-2 py-0.5 rounded font-mono-code text-[11px] cursor-pointer ${
                    (selectedComp.params.resistanceOhm ?? 220) === ohm
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-200/70 dark:bg-slate-800/70'
                  }`}
                >
                  {ohm >= 1000 ? `${ohm / 1000}kΩ` : `${ohm}Ω`}
                </button>
              ))}
              <input
                type="number"
                min={1}
                value={resistorDraft}
                onChange={(e) => setResistorDraft(e.target.value)}
                onBlur={() => {
                  const val = Math.max(1, Number(resistorDraft) || 220);
                  updateResistorValue(selectedComp.instanceId, val);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const val = Math.max(1, Number(resistorDraft) || 220);
                    updateResistorValue(selectedComp.instanceId, val);
                  }
                }}
                className="w-20 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
              />
              <span className="text-slate-500">Ω</span>
            </div>
          )}

          {selectedDef.model === 'potentiometer' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">{t.potentiometerPct}: {Math.round(selectedComp.runtimeState.knobPct)}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={selectedComp.runtimeState.knobPct}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    knobPct: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-teal-500"
              />
            </label>
          )}

          {selectedDef.model === 'ldr' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">{t.lightLux}: {Math.round(selectedComp.runtimeState.lightPct)}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={selectedComp.runtimeState.lightPct}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    lightPct: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-amber-500"
              />
            </label>
          )}

          {selectedDef.model === 'ultrasonic' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">{t.distanceCm}: {Math.round(selectedComp.runtimeState.distanceCm)} cm</span>
              <input
                type="range"
                min={2}
                max={400}
                value={selectedComp.runtimeState.distanceCm}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    distanceCm: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-sky-500"
              />
            </label>
          )}

          {selectedDef.model === 'dht11' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2">
                <span className="shrink-0">{t.temperatureC}: {selectedComp.runtimeState.temperatureC}°C</span>
                <input
                  type="range"
                  min={-10}
                  max={60}
                  value={selectedComp.runtimeState.temperatureC}
                  onChange={(e) =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      temperatureC: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-rose-500"
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="shrink-0">{t.humidityPct}: {selectedComp.runtimeState.humidityPct}%</span>
                <input
                  type="range"
                  min={10}
                  max={99}
                  value={selectedComp.runtimeState.humidityPct}
                  onChange={(e) =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      humidityPct: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-sky-500"
                />
              </label>
            </div>
          )}

          {selectedDef.model === 'pushbutton' && (
            <button
              type="button"
              onPointerDown={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, pressed: true }))
              }
              onPointerUp={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, pressed: false }))
              }
              onPointerCancel={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, pressed: false }))
              }
              onPointerLeave={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, pressed: false }))
              }
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer touch-none ${
                selectedComp.runtimeState.pressed
                  ? 'bg-teal-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            >
              {t.pressButton}
            </button>
          )}

          {selectedDef.model === 'toggleswitch' && (
            <button
              type="button"
              onClick={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, toggled: !rt.toggled }))
              }
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                selectedComp.runtimeState.toggled ? 'bg-teal-600 text-white' : 'bg-slate-200 dark:bg-slate-800'
              }`}
            >
              {t.toggleSwitch}: {selectedComp.runtimeState.toggled ? 'ON' : 'OFF'}
            </button>
          )}

          {selectedDef.model === 'pir' && (
            <button
              type="button"
              onClick={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                  ...rt,
                  motionDetected: !rt.motionDetected,
                }))
              }
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                selectedComp.runtimeState.motionDetected
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            >
              {t.triggerPir}: {selectedComp.runtimeState.motionDetected ? 'DETECTED' : 'IDLE'}
            </button>
          )}

          {selectedDef.model === 'rfid_rc522' && (
            <button
              type="button"
              onClick={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                  ...rt,
                  rfidPresent: !rt.rfidPresent,
                }))
              }
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                selectedComp.runtimeState.rfidPresent
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            >
              {t.tapRfid} ({selectedComp.runtimeState.rfidUid})
            </button>
          )}

          {selectedDef.model === 'ir_receiver' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500">{t.irRemote}:</span>
              {IR_REMOTE_KEYS.map(([lbl, code]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, irCode: code }))
                  }
                  className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-teal-600 hover:text-white font-mono-code text-[11px] cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {selectedDef.model === 'keypad_4x4' && (
            <div className="grid grid-cols-4 gap-1 max-w-[200px]">
              {KEYPAD_KEYS.flat().map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={() =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, activeKey: k }))
                  }
                  onPointerUp={() =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, activeKey: null }))
                  }
                  onPointerCancel={() =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, activeKey: null }))
                  }
                  onPointerLeave={() =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({ ...rt, activeKey: null }))
                  }
                  className={`h-7 rounded font-mono-code font-bold cursor-pointer touch-none ${
                    selectedComp.runtimeState.activeKey === k
                      ? 'bg-teal-500 text-white'
                      : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <SimulationTransportBar />
    </div>
  );
};
