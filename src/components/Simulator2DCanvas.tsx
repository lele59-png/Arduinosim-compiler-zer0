import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  BoxSelect,
  Cable,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  ClipboardPaste,
  CopyPlus,
  Crosshair,
  FileJson,
  Grid3x3,
  Group,
  Hand,
  History,
  LayoutGrid,
  LocateFixed,
  Maximize2,
  Mic,
  Minimize2,
  MoreHorizontal,
  Pencil,
  PlugZap,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Route,
  ScanSearch,
  Scissors,
  SlidersHorizontal,
  StickyNote,
  Tag,
  Trash2,
  Undo2,
  Ungroup,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_PITCH,
  BB_WIDTH,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  findNearestBreadboardHole,
  getBoardPins,
  getHoleByRef,
  getRotatedComponentPinPos,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Y,
  SNAP_GRID_PITCHES,
  snapComponentToBreadboardGrid,
  type PinAlignmentInfo,
  type SnapGridPitch,
} from '../sim/breadboardLayout';
import { resolveComponentLabels } from '../sim/componentLabels';
import { getComponentSimCapability } from '../sim/autoComponentFactory';
import {
  computeAllAutoWireRoutes,
  computeSingleAutoWireRoute,
  distPointToPolyline,
} from '../sim/wireRouter';
import { useIde } from '../state/useIdeStore';
import {
  defaultRuntimeState,
  STICKY_NOTE_COLOR_OPTIONS,
  type CircuitNote,
  type PlacedComponent,
  type WireConnection,
} from '../types/models';
import {
  drawBezierWires,
  drawBreadboardSurface,
  drawComponentDesignatorLabel,
  drawComponentTransformHandles,
  drawMcuBoard,
  drawPlacedComponent,
  drawStickyNotes,
  getComponentTransformHandles,
  getWireBezierControlPoint,
  resolvePinWorldPos,
  traceRoundedPolyline,
  type TransformHandleId,
} from './componentArtworkCanvas';
import { ComponentLibraryPane } from './ComponentLibraryPane';
import { ComponentPropertiesModal } from './ComponentPropertiesModal';
import { exportCircuitToPngFile, exportWiringDiagramJsonFile } from './circuitPngExport';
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
    setSimZoomPct,
    returnToMainWorkspace,
    toggleComponentLabels,
    addComponent,
    copyComponent,
    cutComponent,
    pasteComponent,
    pasteComponentAt,
    duplicateComponent,
    moveComponent,
    moveComponentsDelta,
    snapComponentToHole,
    snapComponentsBlockToGrid,
    alignAllComponentsToGrid,
    groupComponents,
    ungroupComponents,
    duplicateComponentGroup,
    removeComponentGroup,
    wireGroupBlock,
    rotateComponent,
    transformComponent,
    removeComponent,
    updateComponentParams,
    updateComponentRuntime,
    updateResistorValue,
    addNote,
    updateNote,
    removeNote,
    addWire,
    autoRouteAllWires,
    autoArrangeCircuit,
    cleanUnusedAutoComponents,
    removeWire,
    clearWires,
    canUndoCircuit,
    canRedoCircuit,
    undoCircuit,
    redoCircuit,
    undoCircuitSteps,
    redoCircuitSteps,
    pushCircuitUndoSnapshot,
    setShowExportConfig,
    uncertainConnections,
    dismissUncertainConnection,
    dismissAllUncertainConnections,
    replaceUncertainComponent,
    jumpToCodeLine,
  } = useIde();

  const [uncertainDrawerOpen, setUncertainDrawerOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 480 });

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const viewRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });
  viewRef.current = { zoom, pan };
  const [panMode, setPanMode] = useState(false);
  const [showNavOverlay, setShowNavOverlay] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('arduinosim_2d_nav_overlay');
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });
  const [wireMode, setWireMode] = useState(false);
  const [wireInspectorMode, setWireInspectorMode] = useState(false);
  const [noteMode, setNoteMode] = useState(false);
  const [snapGridEnabled, setSnapGridEnabled] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('microcontrolsim_2d_snap_grid_v1');
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });
  const [snapGridPitch, setSnapGridPitch] = useState<SnapGridPitch>(() => {
    try {
      const n = Number(localStorage.getItem('microcontrolsim_2d_snap_pitch_v1'));
      return SNAP_GRID_PITCHES.includes(n as SnapGridPitch) ? (n as SnapGridPitch) : 16;
    } catch {
      return 16;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('microcontrolsim_2d_snap_grid_v1', String(snapGridEnabled));
      localStorage.setItem('microcontrolsim_2d_snap_pitch_v1', String(snapGridPitch));
    } catch {
      // ignore storage errors
    }
  }, [snapGridEnabled, snapGridPitch]);
  const [spacePanActive, setSpacePanActive] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const isPointerInsideCanvasRef = useRef(false);
  const [selectedWireColor, setSelectedWireColor] = useState('#ef4444');
  const [autoConnectMode, setAutoConnectMode] = useState(true);
  const [wiringFromRef, setWiringFromRef] = useState<string | null>(null);
  const [wiringCursorWorld, setWiringCursorWorld] = useState<[number, number] | null>(null);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [selectedCompIds, setSelectedCompIds] = useState<string[]>([]);
  const [marqueeMode, setMarqueeMode] = useState(false);
  const [marqueeRectWorld, setMarqueeRectWorld] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [showHistoryPopover, setShowHistoryPopover] = useState(false);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);
  const [inspectorCallout, setInspectorCallout] = useState<{
    wireId: string;
    worldX: number;
    worldY: number;
  } | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteDraft, setEditingNoteDraft] = useState('');
  const [hoveredNoteResize, setHoveredNoteResize] = useState(false);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);
  const [hoveredHandle, setHoveredHandle] = useState<TransformHandleId | null>(null);
  const [activeHandle, setActiveHandle] = useState<TransformHandleId | null>(null);
  const [probedPinRef, setProbedPinRef] = useState<string | null>(null);

  const [showPalette, setShowPalette] = useState(false);
  const [draggingPaletteDefId, setDraggingPaletteDefId] = useState<string | null>(null);
  const draggingPaletteDefIdRef = useRef<string | null>(null);
  const [dropPreview, setDropPreview] = useState<{
    defId: string;
    x: number;
    y: number;
    snapped: boolean;
    holeRefs: string[];
    pinAlignments: PinAlignmentInfo[];
  } | null>(null);
  const [activeSnapPreview, setActiveSnapPreview] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
    snappedToHoles: boolean;
    pinAlignments: PinAlignmentInfo[];
  } | null>(null);
  const [showCompMenu, setShowCompMenu] = useState(false);
  const [editingPropsCompId, setEditingPropsCompId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    worldX: number;
    worldY: number;
    compId?: string;
    wireId?: string;
    noteId?: string;
  } | null>(null);
  const [resistorDraft, setResistorDraft] = useState('220');
  const [pulsePhase, setPulsePhase] = useState(0);
  const [svgTick, setSvgTick] = useState(0);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [pngExportSuccess, setPngExportSuccess] = useState(false);
  const [jsonExportSuccess, setJsonExportSuccess] = useState(false);
  const [canScroll2dLeft, setCanScroll2dLeft] = useState(false);
  const [canScroll2dRight, setCanScroll2dRight] = useState(false);
  const toolbar2dRef = useRef<HTMLDivElement | null>(null);
  const [liveMicCompId, setLiveMicCompId] = useState<string | null>(null);
  const [liveMicError, setLiveMicError] = useState<string | null>(null);
  const micPulseTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (micPulseTimeoutRef.current !== null) {
        window.clearTimeout(micPulseTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!liveMicCompId) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let timerId: number | null = null;

    const startMic = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setLiveMicError(
          state.lang === 'ms'
            ? 'Pelayar tidak menyokong akses mikrofon.'
            : 'Microphone capture is unavailable in this browser.'
        );
        setLiveMicCompId(null);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) {
          setLiveMicError('AudioContext unavailable');
          setLiveMicCompId(null);
          return;
        }
        audioCtx = new Ctx();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        setLiveMicError(null);

        timerId = window.setInterval(() => {
          analyser.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i++) {
            const norm = (buf[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          const pct = Math.max(5, Math.min(100, Math.round(rms * 280)));
          updateComponentRuntime(liveMicCompId, (rt) => ({
            ...rt,
            soundLevelPct: pct,
          }));
        }, 80);
      } catch {
        if (!cancelled) {
          setLiveMicError(
            state.lang === 'ms'
              ? 'Kebenaran mikrofon ditolak atau tidak tersedia.'
              : 'Microphone permission denied or unavailable.'
          );
          setLiveMicCompId(null);
        }
      }
    };

    void startMic();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      if (audioCtx) void audioCtx.close().catch(() => undefined);
    };
  }, [liveMicCompId, state.lang, updateComponentRuntime]);

  const update2dToolbarScroll = useCallback(() => {
    const el = toolbar2dRef.current;
    if (!el) return;
    setCanScroll2dLeft(el.scrollLeft > 4);
    setCanScroll2dRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = toolbar2dRef.current;
    if (!el) return;
    update2dToolbarScroll();
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta !== 0) {
        el.scrollLeft += delta;
        e.preventDefault();
        update2dToolbarScroll();
      }
    };
    const onScroll = () => update2dToolbarScroll();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update2dToolbarScroll) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
    };
  }, [update2dToolbarScroll]);

  const pointerDragRef = useRef<{
    mode: 'NONE' | 'PAN' | 'COMP' | 'ROTATE' | 'RESIZE' | 'NOTE' | 'NOTE_RESIZE' | 'MARQUEE';
    startScreenX: number;
    startScreenY: number;
    startPanX: number;
    startPanY: number;
    compId?: string;
    compStartX?: number;
    compStartY?: number;
    movingCompIds?: string[];
    lastDeltaX?: number;
    lastDeltaY?: number;
    marqueeStartX?: number;
    marqueeStartY?: number;
    noteId?: string;
    noteStartX?: number;
    noteStartY?: number;
    noteStartW?: number;
    noteStartH?: number;
    centerX?: number;
    centerY?: number;
    startAngleRad?: number;
    compStartRotation?: number;
    startCornerDist?: number;
    compStartScale?: number;
    handleId?: TransformHandleId;
    beforeCircuit?: {
      components: PlacedComponent[];
      wires: WireConnection[];
      notes: CircuitNote[];
      actionLabel?: string;
    };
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

  // Animate energized wire pulses and yellow selected-trace flow smoothly
  const hasWires = state.wires.length > 0;
  useEffect(() => {
    const activeSimFlow = state.simRunning && !state.simPaused;
    if (!hasWires || (!activeSimFlow && !selectedWireId)) return;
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
  }, [state.simRunning, state.simPaused, hasWires, selectedWireId]);

  const userAdjustedViewRef = useRef(false);
  const lastContainerSizeRef = useRef({ w: 0, h: 0 });
  const pushBtnPressRef = useRef<{ compId: string; downAt: number } | null>(null);
  const pushBtnReleaseTimerRef = useRef<number | null>(null);
  const viewAnimRef = useRef<{
    rafId: number;
    startTime: number;
    durationMs: number;
    fromZoom: number;
    fromPanX: number;
    fromPanY: number;
    toZoom: number;
    toPanX: number;
    toPanY: number;
  } | null>(null);

  const cancelViewAnimation = useCallback(() => {
    if (viewAnimRef.current) {
      window.cancelAnimationFrame(viewAnimRef.current.rafId);
      viewAnimRef.current = null;
    }
  }, []);

  const animateViewTo = useCallback(
    (targetZoom: number, targetPan: { x: number; y: number }, durationMs = 200) => {
      const clampedZoom = Math.max(0.3, Math.min(5.0, targetZoom));
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

      cancelViewAnimation();

      if (reducedMotion || durationMs <= 0) {
        viewRef.current = { zoom: clampedZoom, pan: targetPan };
        setZoom(clampedZoom);
        setPan(targetPan);
        return;
      }

      const { zoom: fromZoom, pan: fromPan } = viewRef.current;
      if (
        Math.abs(fromZoom - clampedZoom) < 0.0005 &&
        Math.abs(fromPan.x - targetPan.x) < 0.25 &&
        Math.abs(fromPan.y - targetPan.y) < 0.25
      ) {
        viewRef.current = { zoom: clampedZoom, pan: targetPan };
        setZoom(clampedZoom);
        setPan(targetPan);
        return;
      }

      const startTime = performance.now();
      const animState = {
        rafId: 0,
        startTime,
        durationMs,
        fromZoom,
        fromPanX: fromPan.x,
        fromPanY: fromPan.y,
        toZoom: clampedZoom,
        toPanX: targetPan.x,
        toPanY: targetPan.y,
      };
      viewAnimRef.current = animState;

      const step = (now: number) => {
        if (viewAnimRef.current !== animState) return;
        const progress = Math.min(1, (now - animState.startTime) / animState.durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        const curZoom = animState.fromZoom + (animState.toZoom - animState.fromZoom) * eased;
        const curPan = {
          x: animState.fromPanX + (animState.toPanX - animState.fromPanX) * eased,
          y: animState.fromPanY + (animState.toPanY - animState.fromPanY) * eased,
        };
        viewRef.current = { zoom: curZoom, pan: curPan };
        setZoom(curZoom);
        setPan(curPan);
        if (progress < 1) {
          animState.rafId = window.requestAnimationFrame(step);
        } else {
          viewAnimRef.current = null;
        }
      };

      animState.rafId = window.requestAnimationFrame(step);
    },
    [cancelViewAnimation]
  );

  // Responsive ResizeObserver + initial/orientation fit
  const fitView = useCallback(
    (
      w = canvasSize.w,
      h = canvasSize.h,
      targetZoomMultiplier = 1,
      resetAdjusted = true,
      smooth = false
    ) => {
      if (w <= 10 || h <= 10) return;
      const fitScale = Math.min((w - 28) / WORLD_W, (h - 28) / WORLD_H);
      const nextZoom = Math.max(0.3, Math.min(5.0, fitScale * targetZoomMultiplier));
      const worldCenterX = WORLD_MIN_X + WORLD_W / 2;
      const worldCenterY = WORLD_MIN_Y + WORLD_H / 2;
      const nextPan = {
        x: w / 2 - worldCenterX * nextZoom,
        y: h / 2 - worldCenterY * nextZoom,
      };
      if (resetAdjusted) userAdjustedViewRef.current = false;
      if (smooth) {
        animateViewTo(nextZoom, nextPan, 220);
      } else {
        cancelViewAnimation();
        viewRef.current = { zoom: nextZoom, pan: nextPan };
        setZoom(nextZoom);
        setPan(nextPan);
      }
    },
    [animateViewTo, cancelViewAnimation, canvasSize.h, canvasSize.w]
  );

  const centerView = useCallback(
    (w = canvasSize.w, h = canvasSize.h, smooth = true) => {
      userAdjustedViewRef.current = false;
      const worldCenterX = WORLD_MIN_X + WORLD_W / 2;
      const worldCenterY = WORLD_MIN_Y + WORLD_H / 2;
      const curZoom = viewAnimRef.current?.toZoom ?? viewRef.current.zoom;
      const nextPan = {
        x: w / 2 - worldCenterX * curZoom,
        y: h / 2 - worldCenterY * curZoom,
      };
      if (smooth) {
        animateViewTo(curZoom, nextPan, 200);
      } else {
        cancelViewAnimation();
        viewRef.current = { zoom: curZoom, pan: nextPan };
        setPan(nextPan);
      }
    },
    [animateViewTo, cancelViewAnimation, canvasSize.h, canvasSize.w]
  );

  const zoomAtScreenPoint = useCallback(
    (sx: number, sy: number, factor: number, smooth = false, durationMs = 170) => {
      userAdjustedViewRef.current = true;
      const baseZoom = viewAnimRef.current?.toZoom ?? viewRef.current.zoom;
      const basePan = viewAnimRef.current
        ? { x: viewAnimRef.current.toPanX, y: viewAnimRef.current.toPanY }
        : viewRef.current.pan;
      const nextZoom = Math.max(0.3, Math.min(5.0, baseZoom * factor));
      const wx = (sx - basePan.x) / baseZoom;
      const wy = (sy - basePan.y) / baseZoom;
      const nextPan = {
        x: sx - wx * nextZoom,
        y: sy - wy * nextZoom,
      };
      if (smooth) {
        animateViewTo(nextZoom, nextPan, durationMs);
      } else {
        cancelViewAnimation();
        viewRef.current = { zoom: nextZoom, pan: nextPan };
        setZoom(nextZoom);
        setPan(nextPan);
      }
    },
    [animateViewTo, cancelViewAnimation]
  );

  const setZoomPctSmooth = useCallback(
    (pct: number, smooth = true) => {
      const targetZoom = Math.max(0.3, Math.min(5.0, pct / 100));
      const baseZoom = Math.max(0.05, viewAnimRef.current?.toZoom ?? viewRef.current.zoom);
      zoomAtScreenPoint(
        canvasSize.w / 2,
        canvasSize.h / 2,
        targetZoom / baseZoom,
        smooth,
        180
      );
    },
    [canvasSize.h, canvasSize.w, zoomAtScreenPoint]
  );

  const panByScreenDelta = useCallback(
    (dx: number, dy: number, smooth = true) => {
      userAdjustedViewRef.current = true;
      const baseZoom = viewAnimRef.current?.toZoom ?? viewRef.current.zoom;
      const basePan = viewAnimRef.current
        ? { x: viewAnimRef.current.toPanX, y: viewAnimRef.current.toPanY }
        : viewRef.current.pan;
      const nextPan = {
        x: basePan.x + dx,
        y: basePan.y + dy,
      };
      if (smooth) {
        animateViewTo(baseZoom, nextPan, 160);
      } else {
        cancelViewAnimation();
        viewRef.current = { zoom: baseZoom, pan: nextPan };
        setPan(nextPan);
      }
    },
    [animateViewTo, cancelViewAnimation]
  );

  const toggleNavOverlay = useCallback(() => {
    setShowNavOverlay((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('arduinosim_2d_nav_overlay', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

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
          fitView(w, h, 1, true, false);
        } else if (significantChange && !userAdjustedViewRef.current) {
          lastContainerSizeRef.current = { w, h };
          fitView(w, h, 1, false, false);
        }
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelViewAnimation();
      if (pushBtnReleaseTimerRef.current) {
        window.clearTimeout(pushBtnReleaseTimerRef.current);
      }
    };
  }, [cancelViewAnimation, fitView]);

  useEffect(() => {
    setSimZoomPct(Math.round(zoom * 100));
  }, [zoom, setSimZoomPct]);

  useEffect(() => {
    const onHeaderZoom = (e: Event) => {
      const detail = (e as CustomEvent<{ action: 'IN' | 'OUT' | 'RESET' | 'SET'; pct?: number }>).detail;
      if (!detail) return;
      const cx = canvasSize.w / 2;
      const cy = canvasSize.h / 2;
      if (detail.action === 'IN') {
        zoomAtScreenPoint(cx, cy, 1.18, true);
      } else if (detail.action === 'OUT') {
        zoomAtScreenPoint(cx, cy, 0.85, true);
      } else if (detail.action === 'RESET') {
        fitView(canvasSize.w, canvasSize.h, 1, true, true);
      } else if (detail.action === 'SET' && typeof detail.pct === 'number') {
        setZoomPctSmooth(detail.pct, true);
      }
    };
    window.addEventListener('arduinosim:canvas-zoom', onHeaderZoom);
    return () => window.removeEventListener('arduinosim:canvas-zoom', onHeaderZoom);
  }, [canvasSize.w, canvasSize.h, fitView, setZoomPctSmooth, zoomAtScreenPoint]);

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

  const selectedIdsSet = useMemo(() => {
    const s = new Set<string>(selectedCompIds);
    if (selectedCompId) s.add(selectedCompId);
    return s;
  }, [selectedCompId, selectedCompIds]);

  const activeSelectedComps = useMemo(
    () => state.components.filter((c) => selectedIdsSet.has(c.instanceId)),
    [selectedIdsSet, state.components]
  );

  const activeGroupId = useMemo(() => {
    if (activeSelectedComps.length < 2) return null;
    const gids = new Set(activeSelectedComps.map((c) => c.groupId).filter(Boolean));
    if (gids.size !== 1) return null;
    const candidateGid = Array.from(gids)[0] as string;
    const totalInGroup = state.components.filter((c) => c.groupId === candidateGid).length;
    return totalInGroup === activeSelectedComps.length ? candidateGid : null;
  }, [activeSelectedComps, state.components]);

  const activeGroupLabel = useMemo(() => {
    if (!activeGroupId) return null;
    return activeSelectedComps.find((c) => c.groupLabel)?.groupLabel ?? 'Block';
  }, [activeGroupId, activeSelectedComps]);

  const canGroupSelection = activeSelectedComps.length >= 2 && !activeGroupId;

  const componentGroups = useMemo(() => {
    const byGroup = new Map<string, PlacedComponent[]>();
    for (const c of state.components) {
      if (!c.groupId) continue;
      const list = byGroup.get(c.groupId) ?? [];
      list.push(c);
      byGroup.set(c.groupId, list);
    }
    const result: Array<{
      groupId: string;
      label: string;
      members: PlacedComponent[];
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
      freePinCount: number;
    }> = [];
    for (const [groupId, members] of byGroup.entries()) {
      if (members.length < 2) continue;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let freePinCount = 0;
      for (const comp of members) {
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        minX = Math.min(minX, comp.x);
        minY = Math.min(minY, comp.y);
        maxX = Math.max(maxX, comp.x + def.width);
        maxY = Math.max(maxY, comp.y + def.height);
        for (const p of def.pins) {
          const ref = `${comp.instanceId}:${p.name}`;
          if (!state.wires.some((w) => w.fromRef === ref || w.toRef === ref)) {
            freePinCount += 1;
          }
        }
      }
      if (!Number.isFinite(minX)) continue;
      result.push({
        groupId,
        label: members.find((m) => m.groupLabel)?.groupLabel ?? 'Block',
        members,
        minX,
        minY,
        maxX,
        maxY,
        freePinCount,
      });
    }
    return result;
  }, [state.components, state.definitions, state.wires]);

  const selectCompWithGroup = useCallback(
    (compId: string, opts?: { shiftKey?: boolean; altKey?: boolean }) => {
      const comp = state.components.find((c) => c.instanceId === compId);
      if (!comp) return;
      const groupMembers =
        !opts?.altKey && comp.groupId
          ? state.components.filter((c) => c.groupId === comp.groupId).map((c) => c.instanceId)
          : [compId];
      if (opts?.shiftKey) {
        setSelectedCompIds((prev) => {
          const base = new Set(prev.length > 0 ? prev : selectedCompId ? [selectedCompId] : []);
          const allPresent = groupMembers.every((id) => base.has(id));
          if (allPresent) {
            groupMembers.forEach((id) => base.delete(id));
          } else {
            groupMembers.forEach((id) => base.add(id));
          }
          const arr = Array.from(base);
          setSelectedCompId(arr.length > 0 ? arr[arr.length - 1] : null);
          return arr;
        });
      } else {
        setSelectedCompIds(groupMembers);
        setSelectedCompId(compId);
      }
    },
    [selectedCompId, state.components]
  );

  const clearCompSelection = useCallback(() => {
    setSelectedCompId(null);
    setSelectedCompIds([]);
  }, []);

  useEffect(() => {
    if (selectedComp && selectedDef?.model === 'resistor') {
      setResistorDraft(String(selectedComp.params.resistanceOhm ?? selectedDef.params.resistanceOhm ?? 220));
    }
  }, [selectedComp, selectedDef]);

  useEffect(() => {
    const validIds = new Set(state.components.map((c) => c.instanceId));
    if (selectedCompId && !validIds.has(selectedCompId)) {
      setSelectedCompId(null);
      setShowCompMenu(false);
    }
    setSelectedCompIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    if (editingPropsCompId && !validIds.has(editingPropsCompId)) {
      setEditingPropsCompId(null);
    }
  }, [editingPropsCompId, selectedCompId, state.components]);

  useEffect(() => {
    if (selectedNoteId && !state.notes.some((n) => n.id === selectedNoteId)) {
      setSelectedNoteId(null);
    }
    if (editingNoteId && !state.notes.some((n) => n.id === editingNoteId)) {
      setEditingNoteId(null);
    }
  }, [editingNoteId, selectedNoteId, state.notes]);

  const componentLabelMap = useMemo(
    () => resolveComponentLabels(state.components, state.definitions),
    [state.components, state.definitions]
  );

  const selectedNote = useMemo(
    () => state.notes.find((n) => n.id === selectedNoteId) ?? null,
    [selectedNoteId, state.notes]
  );
  const selectedWire = useMemo(
    () => state.wires.find((w) => w.id === selectedWireId) ?? null,
    [selectedWireId, state.wires]
  );
  useEffect(() => {
    if (selectedWireId && !state.wires.some((w) => w.id === selectedWireId)) {
      setSelectedWireId(null);
    }
    if (inspectorCallout && !state.wires.some((w) => w.id === inspectorCallout.wireId)) {
      setInspectorCallout(null);
    }
  }, [inspectorCallout, selectedWireId, state.wires]);
  const editingNote = useMemo(
    () => state.notes.find((n) => n.id === editingNoteId) ?? null,
    [editingNoteId, state.notes]
  );

  const openNoteEditor = useCallback(
    (noteId: string) => {
      const target = state.notes.find((n) => n.id === noteId);
      if (!target) return;
      setSelectedNoteId(noteId);
      setSelectedCompId(null);
      setSelectedWireId(null);
      setEditingNoteId(noteId);
      setEditingNoteDraft(target.text);
    },
    [state.notes]
  );

  const commitNoteEditor = useCallback(() => {
    if (!editingNoteId) return;
    const target = state.notes.find((n) => n.id === editingNoteId);
    if (target && target.text !== editingNoteDraft) {
      updateNote(editingNoteId, { text: editingNoteDraft });
    }
    setEditingNoteId(null);
  }, [editingNoteDraft, editingNoteId, state.notes, updateNote]);

  const handleExportCircuitPng = useCallback(async () => {
    if (isExportingPng) return;
    setIsExportingPng(true);
    try {
      await exportCircuitToPngFile({
        sketchName: state.sketchName,
        board: selectedBoard,
        components: state.components,
        definitions: state.definitions,
        wires: state.wires,
        notes: state.notes,
        pinStates: state.pinStates,
        netlist: state.netlist,
        breadboardColor: state.breadboardColor,
        showComponentLabels: state.showComponentLabels,
        isDark: state.theme !== 'LIGHT',
        lang: state.lang,
      });
      setPngExportSuccess(true);
      window.setTimeout(() => setPngExportSuccess(false), 2000);
    } finally {
      setIsExportingPng(false);
    }
  }, [
    isExportingPng,
    selectedBoard,
    state.breadboardColor,
    state.components,
    state.definitions,
    state.lang,
    state.netlist,
    state.notes,
    state.pinStates,
    state.showComponentLabels,
    state.sketchName,
    state.theme,
    state.wires,
  ]);

  const handleExportWiringJson = useCallback(() => {
    exportWiringDiagramJsonFile({
      sketchName: state.sketchName,
      viewMode: 'VIEW_2D',
      board: selectedBoard,
      components: state.components,
      definitions: state.definitions,
      wires: state.wires,
      notes: state.notes,
      netlist: state.netlist,
      breadboardColor: state.breadboardColor,
    });
    setJsonExportSuccess(true);
    window.setTimeout(() => setJsonExportSuccess(false), 2000);
  }, [
    selectedBoard,
    state.breadboardColor,
    state.components,
    state.definitions,
    state.netlist,
    state.notes,
    state.sketchName,
    state.wires,
  ]);

  const routedWirePaths = useMemo(
    () =>
      computeAllAutoWireRoutes(
        state.wires,
        selectedBoard,
        state.components,
        state.definitions
      ),
    [selectedBoard, state.components, state.definitions, state.wires]
  );

  const previewAutoRoute = useMemo(() => {
    if (!autoConnectMode || !wiringFromRef || !hoveredRef || wiringFromRef === hoveredRef) {
      return null;
    }
    return computeSingleAutoWireRoute(
      wiringFromRef,
      hoveredRef,
      selectedBoard,
      state.components,
      state.definitions,
      state.wires
    );
  }, [
    autoConnectMode,
    hoveredRef,
    selectedBoard,
    state.components,
    state.definitions,
    state.wires,
    wiringFromRef,
  ]);

  // Hit-testing helpers (respects rotation & scale!)
  const findSelectedHandleAtWorld = useCallback(
    (wx: number, wy: number): TransformHandleId | null => {
      if (!selectedComp || !selectedDef) return null;
      const handles = getComponentTransformHandles(selectedComp, selectedDef, zoom);
      const hitRadius = Math.max(9.5, Math.min(16, 12 / Math.max(0.5, zoom)));
      if (Math.hypot(wx - handles.rotate.x, wy - handles.rotate.y) <= hitRadius) {
        return 'rotate';
      }
      for (const c of handles.corners) {
        if (Math.hypot(wx - c.x, wy - c.y) <= hitRadius) {
          return c.id;
        }
      }
      return null;
    },
    [selectedComp, selectedDef, zoom]
  );

  const formatPinRefLabel = useCallback(
    (ref: string): string => {
      if (ref.startsWith('board:')) {
        return `${selectedBoard.name.split(' ')[0]}:${ref.slice(6)}`;
      }
      if (ref.startsWith('bb:')) {
        const h = getHoleByRef(ref);
        if (!h) return ref;
        if (h.rowLabel === 'TP') return `BB +Top(${h.col})`;
        if (h.rowLabel === 'TN') return `BB -Top(${h.col})`;
        if (h.rowLabel === 'BP') return `BB +Bot(${h.col})`;
        if (h.rowLabel === 'BN') return `BB -Bot(${h.col})`;
        return `BB ${h.rowLabel}${h.col}`;
      }
      if (ref.includes(':')) {
        const [cid, pin] = ref.split(':');
        const comp = state.components.find((c) => c.instanceId === cid);
        const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;
        const designator = componentLabelMap.get(cid);
        return `${designator || def?.name || 'Part'}:${pin}`;
      }
      return ref;
    },
    [componentLabelMap, selectedBoard.name, state.components, state.definitions]
  );

  const describeWireEndpoint = useCallback(
    (ref: string): { title: string; subtitle: string; coords: string; rawRef: string } => {
      const worldPt = resolvePinWorldPos(ref, selectedBoard, state.components, state.definitions);
      const coords = worldPt ? `(${Math.round(worldPt[0])}, ${Math.round(worldPt[1])})` : '—';
      const isMsLocal = state.lang === 'ms';

      if (ref.startsWith('board:')) {
        const pinName = ref.slice(6);
        const bp = getBoardPins(selectedBoard).find((p) => p.ref === ref);
        const caps = bp?.functions.length ? bp.functions.join(' · ') : 'MCU Pin';
        return {
          title: `${selectedBoard.name} · ${pinName}`,
          subtitle: `${caps} (${bp?.side === 'bottom' ? (isMsLocal ? 'Baris Bawah' : 'Bottom Header') : (isMsLocal ? 'Baris Atas' : 'Top Header')})`,
          coords,
          rawRef: ref,
        };
      }

      if (ref.startsWith('bb:')) {
        const h = getHoleByRef(ref);
        if (h) {
          const railNames: Record<string, string> = {
            TP: isMsLocal ? 'Rel + Atas' : 'Top + Rail',
            TN: isMsLocal ? 'Rel − Atas' : 'Top − Rail',
            BP: isMsLocal ? 'Rel + Bawah' : 'Bottom + Rail',
            BN: isMsLocal ? 'Rel − Bawah' : 'Bottom − Rail',
          };
          const holeName = railNames[h.rowLabel]
            ? `${railNames[h.rowLabel]} · Col ${h.col}`
            : `${isMsLocal ? 'Lubang' : 'Hole'} ${h.rowLabel}${h.col}`;
          return {
            title: `Breadboard · ${holeName}`,
            subtitle: `${isMsLocal ? 'Jalur' : 'Strip'}: ${h.stripId} · R:${h.rowLabel} C:${h.col}`,
            coords,
            rawRef: ref,
          };
        }
      }

      if (ref.includes(':')) {
        const [cid, pin] = ref.split(':');
        const comp = state.components.find((c) => c.instanceId === cid);
        const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;
        const designator = componentLabelMap.get(cid);
        const compTitle = designator || (isMsLocal ? def?.nameMs : def?.name) || 'Part';
        const compFull = (isMsLocal ? def?.nameMs : def?.name) ?? def?.model ?? 'Component';
        const pinDef = def?.pins.find((p) => p.name === pin);
        const funcs = pinDef?.functions?.length ? ` · ${pinDef.functions.join('/')}` : '';
        return {
          title: `${compTitle} · ${pin}`,
          subtitle: `${compFull}${funcs}`,
          coords,
          rawRef: ref,
        };
      }

      return { title: ref, subtitle: 'Endpoint', coords, rawRef: ref };
    },
    [componentLabelMap, selectedBoard, state.components, state.definitions, state.lang]
  );

  const findDirectPinAtWorld = useCallback(
    (wx: number, wy: number, boardRadius = 8, compDirectRadius = 7): string | null => {
      for (const bp of getBoardPins(selectedBoard)) {
        if (Math.hypot(bp.x - wx, bp.y - wy) <= boardRadius) return bp.ref;
      }
      let closestCompPin: { ref: string; dist: number } | null = null;
      for (const comp of state.components) {
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        for (const p of def.pins) {
          const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
          const d = Math.hypot(px - wx, py - wy);
          if (d <= compDirectRadius && (!closestCompPin || d < closestCompPin.dist)) {
            closestCompPin = { ref: `${comp.instanceId}:${p.name}`, dist: d };
          }
        }
      }
      return closestCompPin ? closestCompPin.ref : null;
    },
    [selectedBoard, state.components, state.definitions]
  );

  const findPinAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      const direct = findDirectPinAtWorld(
        wx,
        wy,
        wireMode ? 11 : 9,
        wireMode ? 9.5 : 7.5
      );
      if (direct) return direct;

      const holeRadius = wireMode ? 13.5 : 9.5;
      const hole = findNearestBreadboardHole(wx, wy, holeRadius);
      if (hole) return hole.ref;
      for (const comp of state.components) {
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        for (const p of def.pins) {
          const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
          if (Math.hypot(px - wx, py - wy) <= 10.5) return `${comp.instanceId}:${p.name}`;
        }
      }
      return null;
    },
    [findDirectPinAtWorld, state.components, state.definitions, wireMode]
  );

  const findComponentAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      for (let i = state.components.length - 1; i >= 0; i--) {
        const comp = state.components[i];
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        const scale = comp.scale ?? 1;
        const cx = comp.x + def.width / 2;
        const cy = comp.y + def.height / 2;
        const rad = -((comp.rotation ?? 0) * Math.PI) / 180;
        const dx = wx - cx;
        const dy = wy - cy;
        const lx = def.width / 2 + (dx * Math.cos(rad) - dy * Math.sin(rad)) / scale;
        const ly = def.height / 2 + (dx * Math.sin(rad) + dy * Math.cos(rad)) / scale;
        if (lx >= -4 && lx <= def.width + 4 && ly >= -4 && ly <= def.height + 4) {
          return comp.instanceId;
        }
      }
      return null;
    },
    [state.components, state.definitions]
  );

  const findNoteResizeHandleAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      if (!selectedNote) return null;
      const hitRadius = Math.max(9.5, Math.min(16, 12 / Math.max(0.5, zoom)));
      const hx = selectedNote.x + selectedNote.width;
      const hy = selectedNote.y + selectedNote.height;
      return Math.hypot(wx - hx, wy - hy) <= hitRadius ? selectedNote.id : null;
    },
    [selectedNote, zoom]
  );

  const findNoteAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      for (let i = state.notes.length - 1; i >= 0; i--) {
        const n = state.notes[i];
        if (wx >= n.x && wx <= n.x + n.width && wy >= n.y && wy <= n.y + n.height) {
          return n.id;
        }
      }
      return null;
    },
    [state.notes]
  );

  const findWireAtWorld = useCallback(
    (wx: number, wy: number): string | null => {
      let bestId: string | null = null;
      let bestDist = 11;
      for (const w of state.wires) {
        const routedPts =
          routedWirePaths.get(w.id) ??
          (w.waypoints && w.waypoints.length >= 2 ? w.waypoints : null);
        if (routedPts && routedPts.length >= 2) {
          const d = distPointToPolyline(wx, wy, routedPts);
          if (d < bestDist) {
            bestDist = d;
            bestId = w.id;
          }
          continue;
        }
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
    [routedWirePaths, selectedBoard, state.components, state.definitions, state.wires]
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
    ctx.fillStyle = isDark ? '#060608' : '#f4faf5';
    ctx.fillRect(0, 0, canvasSize.w, canvasSize.h);

    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // Breadboard-aligned snapping grid (8px fine / 16px hole pitch / 32px coarse; major lines every 5 steps)
    const activePitch = snapGridPitch || BB_PITCH;
    const minorStartX =
      GRID_ORIGIN_X + Math.floor((WORLD_MIN_X - 200 - GRID_ORIGIN_X) / activePitch) * activePitch;
    const minorStartY =
      GRID_ORIGIN_Y + Math.floor((WORLD_MIN_Y - 200 - GRID_ORIGIN_Y) / activePitch) * activePitch;
    ctx.lineWidth = 1 / zoom;
    for (let gx = minorStartX; gx < WORLD_MAX_X + 200; gx += activePitch) {
      const colStep = Math.round((gx - GRID_ORIGIN_X) / activePitch);
      const isMajor = colStep % 5 === 0;
      ctx.strokeStyle = snapGridEnabled
        ? isMajor
          ? isDark
            ? 'rgba(220,38,38,0.18)'
            : 'rgba(22,163,74,0.16)'
          : isDark
          ? 'rgba(255,255,255,0.06)'
          : 'rgba(9,9,11,0.055)'
        : isMajor
        ? isDark
          ? 'rgba(220,38,38,0.08)'
          : 'rgba(22,163,74,0.06)'
        : 'transparent';
      if (ctx.strokeStyle === 'transparent') continue;
      ctx.beginPath();
      ctx.moveTo(gx, WORLD_MIN_Y - 200);
      ctx.lineTo(gx, WORLD_MAX_Y + 200);
      ctx.stroke();
    }
    for (let gy = minorStartY; gy < WORLD_MAX_Y + 200; gy += activePitch) {
      const rowStep = Math.round((gy - GRID_ORIGIN_Y) / activePitch);
      const isMajor = rowStep % 5 === 0;
      ctx.strokeStyle = snapGridEnabled
        ? isMajor
          ? isDark
            ? 'rgba(45,212,191,0.12)'
            : 'rgba(13,148,136,0.13)'
          : isDark
          ? 'rgba(148,163,184,0.07)'
          : 'rgba(15,23,42,0.055)'
        : isMajor
        ? isDark
          ? 'rgba(148,163,184,0.045)'
          : 'rgba(15,23,42,0.04)'
        : 'transparent';
      if (ctx.strokeStyle === 'transparent') continue;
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
      state.netlist,
      state.breadboardColor
    );
    drawMcuBoard(ctx, selectedBoard, state.pinStates, state.netlist, hoveredRef, wiringFromRef);

    // Draw component group block frames behind placed components
    for (const grp of componentGroups) {
      const isActiveGrp = activeGroupId === grp.groupId || grp.members.some((m) => selectedIdsSet.has(m.instanceId));
      const padX = 10;
      const padTop = 18;
      const padBot = 10;
      const bx = grp.minX - padX;
      const by = grp.minY - padTop;
      const bw = grp.maxX - grp.minX + padX * 2;
      const bh = grp.maxY - grp.minY + padTop + padBot;
      ctx.save();
      ctx.fillStyle = isActiveGrp
        ? isDark
          ? 'rgba(20, 184, 166, 0.09)'
          : 'rgba(13, 148, 136, 0.08)'
        : isDark
        ? 'rgba(56, 189, 248, 0.045)'
        : 'rgba(2, 132, 199, 0.04)';
      ctx.strokeStyle = isActiveGrp ? '#14b8a6' : isDark ? 'rgba(56, 189, 248, 0.45)' : 'rgba(2, 132, 199, 0.42)';
      ctx.lineWidth = (isActiveGrp ? 1.8 : 1.2) / Math.max(0.5, zoom);
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 8);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // Group block header tag
      const tagText = `${grp.label} · ${grp.members.length}${state.lang === 'ms' ? ' kom.' : 'p'}`;
      ctx.font = 'bold 9px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tagText).width;
      const pillW = tw + 10;
      const pillH = 14;
      ctx.fillStyle = isActiveGrp ? '#0f766e' : isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(241, 245, 249, 0.96)';
      ctx.strokeStyle = isActiveGrp ? '#2dd4bf' : isDark ? 'rgba(56, 189, 248, 0.6)' : 'rgba(2, 132, 199, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx + 6, by - 7, pillW, pillH, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isActiveGrp ? '#ffffff' : isDark ? '#e0f2fe' : '#0f172a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, bx + 11, by);
      ctx.restore();
    }

    for (const comp of state.components) {
      const def = state.definitions.find((d) => d.id === comp.defId);
      if (!def) continue;
      const isSelectedItem = selectedIdsSet.has(comp.instanceId);
      drawPlacedComponent(
        ctx,
        comp,
        def,
        isSelectedItem,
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
      pulsePhase,
      routedWirePaths,
      hoveredWireId
    );

    // Highlight unconnected block pins when a group block is active
    if (activeGroupId) {
      for (const comp of activeSelectedComps) {
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        for (const p of def.pins) {
          const ref = `${comp.instanceId}:${p.name}`;
          const alreadyWired = state.wires.some((w) => w.fromRef === ref || w.toRef === ref);
          if (alreadyWired) continue;
          const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
          ctx.save();
          ctx.strokeStyle = '#2dd4bf';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(px, py, 5.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Component Auto-Labels (e.g. R1, LED1, BTN1)
    if (state.showComponentLabels) {
      for (const comp of state.components) {
        const def = state.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        const designator = componentLabelMap.get(comp.instanceId) ?? '';
        drawComponentDesignatorLabel(
          ctx,
          comp,
          def,
          designator,
          selectedIdsSet.has(comp.instanceId),
          isDark
        );
      }
    }

    // Sticky text notes
    drawStickyNotes(
      ctx,
      state.notes,
      selectedNoteId,
      zoom,
      state.lang === 'ms' ? 'Klik 2x untuk edit nota...' : 'Double-click to edit...'
    );

    // Selected wire origin -> destination endpoint callouts directly on breadboard
    if (selectedWire && !wiringFromRef) {
      const p1 = resolvePinWorldPos(
        selectedWire.fromRef,
        selectedBoard,
        state.components,
        state.definitions
      );
      const p2 = resolvePinWorldPos(
        selectedWire.toRef,
        selectedBoard,
        state.components,
        state.definitions
      );
      if (p1 && p2) {
        const isMsCanvas = state.lang === 'ms';
        const fromBadge = `${isMsCanvas ? 'MULA' : 'START'}: ${formatPinRefLabel(selectedWire.fromRef)}`;
        const toBadge = `${isMsCanvas ? 'TUJUAN' : 'TO'}: ${formatPinRefLabel(selectedWire.toRef)}`;
        const placeEndBelow = Math.abs(p1[1] - p2[1]) < 26 && Math.abs(p1[0] - p2[0]) < 150;

        const drawEndpointBadge = (
          pt: [number, number],
          text: string,
          accent: string,
          below: boolean
        ) => {
          ctx.save();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 7.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 3.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          const tw = ctx.measureText(text).width;
          const bw = tw + 12;
          const bh = 16;
          const bx = pt[0] - bw / 2;
          const by = below ? pt[1] + 10 : pt[1] - bh - 10;

          ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)';
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, pt[0], by + bh / 2 + 0.3);
          ctx.restore();
        };

        drawEndpointBadge(p1, fromBadge, '#10b981', false);
        drawEndpointBadge(p2, toBadge, '#38bdf8', placeEndBelow);
      }
    }

    // Live visual wiring rubberband & endpoint snap indicator
    if (wiringFromRef) {
      const p1 = resolvePinWorldPos(wiringFromRef, selectedBoard, state.components, state.definitions);
      if (p1) {
        ctx.save();
        ctx.strokeStyle = selectedWireColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p1[0], p1[1], 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = selectedWireColor;
        ctx.beginPath();
        ctx.arc(p1[0], p1[1], 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (hoveredRef && hoveredRef !== wiringFromRef) {
          const p2 = resolvePinWorldPos(hoveredRef, selectedBoard, state.components, state.definitions);
          if (autoConnectMode && previewAutoRoute && previewAutoRoute.length >= 2) {
            ctx.save();
            ctx.setLineDash([6, 4]);
            ctx.strokeStyle = selectedWireColor;
            ctx.lineWidth = 2.8;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            traceRoundedPolyline(ctx, previewAutoRoute, 7.5);
            ctx.stroke();
            ctx.restore();
          } else if (p2) {
            const [cx, cy] = getWireBezierControlPoint(p1[0], p1[1], p2[0], p2[1]);
            ctx.save();
            ctx.setLineDash([6, 4]);
            ctx.strokeStyle = selectedWireColor;
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.moveTo(p1[0], p1[1]);
            ctx.quadraticCurveTo(cx, cy, p2[0], p2[1]);
            ctx.stroke();
            ctx.restore();
          }
          if (p2) {
            ctx.save();
            ctx.strokeStyle = selectedWireColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(p2[0], p2[1], 7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = selectedWireColor;
            ctx.beginPath();
            ctx.arc(p2[0], p2[1], 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        } else if (wiringCursorWorld) {
          const [tx, ty] = wiringCursorWorld;
          const [cx, cy] = getWireBezierControlPoint(p1[0], p1[1], tx, ty);
          ctx.save();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = selectedWireColor;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p1[0], p1[1]);
          ctx.quadraticCurveTo(cx, cy, tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = selectedWireColor;
          ctx.beginPath();
          ctx.arc(tx, ty, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Floating pin label near hovered pin while wiring or using Wire Tool
    if ((wireMode || wiringFromRef) && hoveredRef) {
      const hp = resolvePinWorldPos(hoveredRef, selectedBoard, state.components, state.definitions);
      if (hp) {
        const label = formatPinRefLabel(hoveredRef);
        ctx.save();
        ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
        const padX = 6;
        const textW = ctx.measureText(label).width;
        const boxW = textW + padX * 2;
        const boxH = 16;
        const bx = hp[0] - boxW / 2;
        const by = hp[1] - 24;
        ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.95)';
        ctx.strokeStyle = selectedWireColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, hp[0], by + boxH / 2);
        ctx.restore();
      }
    }

    // Selected component resize & rotate drag-handles (drawn last so always visible and accessible)
    if (selectedComp && selectedDef) {
      drawComponentTransformHandles(
        ctx,
        selectedComp,
        selectedDef,
        zoom,
        hoveredHandle,
        activeHandle,
        isDark
      );
    }

    // Live drag-to-breadboard snap alignment indicators (crosshairs, hole rings, & coordinate badge)
    if (activeSnapPreview) {
      ctx.save();
      if (activeSnapPreview.snappedToHoles && activeSnapPreview.pinAlignments.length > 0) {
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1 / Math.max(0.5, zoom);
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.35)';
        for (const pa of activeSnapPreview.pinAlignments) {
          ctx.beginPath();
          ctx.moveTo(pa.x, BB_ORIGIN_Y + 10);
          ctx.lineTo(pa.x, BB_ORIGIN_Y + BB_HEIGHT - 10);
          ctx.moveTo(BB_ORIGIN_X + 8, pa.y);
          ctx.lineTo(BB_ORIGIN_X + BB_WIDTH - 8, pa.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        for (const pa of activeSnapPreview.pinAlignments) {
          ctx.beginPath();
          ctx.arc(pa.x, pa.y, 5.8, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(20, 184, 166, 0.25)';
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = '#14b8a6';
          ctx.stroke();
        }
      }
      const badgeLabel =
        activeSnapPreview.pinAlignments.length > 0
          ? activeSnapPreview.pinAlignments
              .slice(0, 3)
              .map((p) => `${p.pinName}:${p.holeLabel}`)
              .join(' · ') + (activeSnapPreview.pinAlignments.length > 3 ? ' …' : '')
          : `Grid ${snapGridPitch}px`;
      ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
      const tw = ctx.measureText(badgeLabel).width;
      const bw = tw + 12;
      const bh = 16;
      const bx = activeSnapPreview.x + activeSnapPreview.w / 2 - bw / 2;
      const by = activeSnapPreview.y - 24;
      ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.95)';
      ctx.strokeStyle = activeSnapPreview.snappedToHoles ? '#14b8a6' : '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = activeSnapPreview.snappedToHoles ? '#2dd4bf' : isDark ? '#e2e8f0' : '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeLabel, activeSnapPreview.x + activeSnapPreview.w / 2, by + bh / 2);
      ctx.restore();
    }

    // Live drag-and-drop preview from ComponentLibraryPane onto breadboard
    if (dropPreview) {
      const previewDef = state.definitions.find((d) => d.id === dropPreview.defId);
      if (previewDef) {
        if (dropPreview.pinAlignments.length > 0) {
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1 / Math.max(0.5, zoom);
          ctx.strokeStyle = 'rgba(20, 184, 166, 0.32)';
          for (const pa of dropPreview.pinAlignments) {
            ctx.beginPath();
            ctx.moveTo(pa.x, BB_ORIGIN_Y + 10);
            ctx.lineTo(pa.x, BB_ORIGIN_Y + BB_HEIGHT - 10);
            ctx.moveTo(BB_ORIGIN_X + 8, pa.y);
            ctx.lineTo(BB_ORIGIN_X + BB_WIDTH - 8, pa.y);
            ctx.stroke();
          }
          ctx.restore();
        }
        for (const hRef of dropPreview.holeRefs) {
          const h = getHoleByRef(hRef);
          if (!h) continue;
          ctx.save();
          ctx.beginPath();
          ctx.arc(h.x, h.y, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(20, 184, 166, 0.28)';
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = '#14b8a6';
          ctx.stroke();
          ctx.restore();
        }
        const ghostComp: PlacedComponent = {
          instanceId: '__drop_preview__',
          defId: previewDef.id,
          x: dropPreview.x,
          y: dropPreview.y,
          rotation: 0,
          params: { ...previewDef.params },
          runtimeState: defaultRuntimeState(previewDef.params),
        };
        ctx.save();
        ctx.globalAlpha = 0.72;
        drawPlacedComponent(
          ctx,
          ghostComp,
          previewDef,
          false,
          state.netlist,
          null,
          null,
          () => setSvgTick((n) => n + 1)
        );
        ctx.globalAlpha = 0.95;
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.8 / Math.max(0.5, zoom);
        ctx.strokeStyle = dropPreview.snapped ? '#14b8a6' : '#38bdf8';
        ctx.strokeRect(
          dropPreview.x - 3,
          dropPreview.y - 3,
          previewDef.width + 6,
          previewDef.height + 6
        );
        if (dropPreview.pinAlignments.length > 0) {
          const dropLabel =
            dropPreview.pinAlignments
              .slice(0, 3)
              .map((p) => `${p.pinName}:${p.holeLabel}`)
              .join(' · ') + (dropPreview.pinAlignments.length > 3 ? ' …' : '');
          ctx.setLineDash([]);
          ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(dropLabel).width;
          const bw = tw + 12;
          const bh = 16;
          const bx = dropPreview.x + previewDef.width / 2 - bw / 2;
          const by = dropPreview.y - 24;
          ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.95)';
          ctx.strokeStyle = '#14b8a6';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#2dd4bf';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(dropLabel, dropPreview.x + previewDef.width / 2, by + bh / 2);
        }
        ctx.restore();
      }
    }

    // Marquee multi-selection rectangle
    if (marqueeRectWorld) {
      const rx = Math.min(marqueeRectWorld.x1, marqueeRectWorld.x2);
      const ry = Math.min(marqueeRectWorld.y1, marqueeRectWorld.y2);
      const rw = Math.abs(marqueeRectWorld.x2 - marqueeRectWorld.x1);
      const rh = Math.abs(marqueeRectWorld.y2 - marqueeRectWorld.y1);
      ctx.save();
      ctx.fillStyle = 'rgba(20, 184, 166, 0.14)';
      ctx.strokeStyle = '#14b8a6';
      ctx.lineWidth = 1.5 / Math.max(0.5, zoom);
      ctx.setLineDash([5, 3]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }

    ctx.restore();
  }, [
    activeGroupId,
    activeHandle,
    activeSelectedComps,
    activeSnapPreview,
    autoConnectMode,
    canvasSize,
    componentGroups,
    componentLabelMap,
    dropPreview,
    formatPinRefLabel,
    hoveredHandle,
    hoveredRef,
    hoveredWireId,
    marqueeRectWorld,
    pan,
    previewAutoRoute,
    pulsePhase,
    routedWirePaths,
    selectedBoard,
    selectedComp,
    selectedDef,
    selectedIdsSet,
    selectedNoteId,
    selectedWire,
    selectedWireColor,
    selectedWireId,
    snapGridEnabled,
    snapGridPitch,
    state.breadboardColor,
    state.components,
    state.definitions,
    state.lang,
    state.netlist,
    state.notes,
    state.pinStates,
    state.showComponentLabels,
    state.theme,
    state.wires,
    svgTick,
    wireMode,
    wiringCursorWorld,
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

  // Non-passive wheel zoom-to-cursor & Spacebar temporary pan
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userAdjustedViewRef.current = true;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      const deltaMultiplier = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1;
      const rawDeltaY = e.deltaY * deltaMultiplier;
      const rawDeltaX = e.deltaX * deltaMultiplier;

      if (e.shiftKey && Math.abs(rawDeltaY) > 0 && !e.ctrlKey && !e.metaKey) {
        cancelViewAnimation();
        const cur = viewRef.current;
        const nextPan = {
          x: cur.pan.x - (Math.abs(rawDeltaX) > 0 ? rawDeltaX : rawDeltaY),
          y: cur.pan.y,
        };
        viewRef.current = { ...cur, pan: nextPan };
        setPan(nextPan);
        return;
      }

      const clampedDelta = Math.max(-240, Math.min(240, rawDeltaY));
      if (Math.abs(clampedDelta) < 0.01) return;
      const factor = Math.exp(-clampedDelta * 0.0018);
      zoomAtScreenPoint(sx, sy, factor, true, 110);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [cancelViewAnimation, zoomAtScreenPoint]);

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingNoteId) {
          e.preventDefault();
          setEditingNoteId(null);
          return;
        }
        if (noteMode) {
          e.preventDefault();
          setNoteMode(false);
          return;
        }
        if (wiringFromRef) {
          e.preventDefault();
          setWiringFromRef(null);
          setWiringCursorWorld(null);
          return;
        }
        if (inspectorCallout) {
          e.preventDefault();
          setInspectorCallout(null);
          return;
        }
        if (wireInspectorMode) {
          e.preventDefault();
          setWireInspectorMode(false);
          setHoveredWireId(null);
          return;
        }
        if (showHistoryPopover) {
          e.preventDefault();
          setShowHistoryPopover(false);
          return;
        }
        if (marqueeMode) {
          e.preventDefault();
          setMarqueeMode(false);
          setMarqueeRectWorld(null);
          return;
        }
        if (wireMode) {
          e.preventDefault();
          setWireMode(false);
          return;
        }
      }

      if (
        !isEditableTarget(e.target) &&
        !editingPropsCompId &&
        !editingNoteId &&
        !state.activeModal &&
        !state.pendingUnsavedAction &&
        !state.showKeyboardShortcuts &&
        !state.showThemeCustomizer &&
        !state.showSyntaxThemePreview &&
        !state.showHardwareUpload
      ) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.repeat) {
          const key = e.key.toLowerCase();
          if (key === 'z' && !e.shiftKey) {
            e.preventDefault();
            undoCircuit();
            return;
          }
          if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
            e.preventDefault();
            redoCircuit();
            return;
          }
          if (key === 'a' && !e.shiftKey && state.components.length > 0) {
            e.preventDefault();
            const allIds = state.components.map((c) => c.instanceId);
            setSelectedCompIds(allIds);
            setSelectedCompId(allIds[allIds.length - 1] ?? null);
            setSelectedWireId(null);
            setSelectedNoteId(null);
            return;
          }
          if (key === 'g' && !e.shiftKey && canGroupSelection) {
            e.preventDefault();
            groupComponents(activeSelectedComps.map((c) => c.instanceId));
            return;
          }
          if (key === 'g' && e.shiftKey && activeGroupId) {
            e.preventDefault();
            ungroupComponents(activeGroupId);
            return;
          }
          if (key === 'c' && !e.shiftKey && selectedCompId) {
            e.preventDefault();
            copyComponent(selectedCompId);
            return;
          }
          if (key === 'x' && !e.shiftKey && selectedCompId) {
            e.preventDefault();
            cutComponent(selectedCompId);
            clearCompSelection();
            setShowCompMenu(false);
            return;
          }
          if (key === 'v' && !e.shiftKey && state.clipboardComponent) {
            e.preventDefault();
            const pastedId = pasteComponent();
            if (pastedId) {
              setSelectedCompId(pastedId);
              setSelectedCompIds([pastedId]);
              setSelectedWireId(null);
            }
            return;
          }
          if (key === 'd' && !e.shiftKey) {
            if (activeGroupId) {
              e.preventDefault();
              const ids = duplicateComponentGroup(activeGroupId);
              if (ids.length > 0) {
                setSelectedCompIds(ids);
                setSelectedCompId(ids[0]);
                setSelectedWireId(null);
              }
              return;
            }
            if (selectedCompId) {
              e.preventDefault();
              const dupId = duplicateComponent(selectedCompId);
              if (dupId) {
                setSelectedCompId(dupId);
                setSelectedCompIds([dupId]);
                setSelectedWireId(null);
              }
              return;
            }
          }
        }

        if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (selectedNoteId) {
            e.preventDefault();
            removeNote(selectedNoteId);
            setSelectedNoteId(null);
            return;
          }
          if (activeSelectedComps.length > 1) {
            e.preventDefault();
            removeComponentGroup(activeSelectedComps.map((c) => c.instanceId));
            clearCompSelection();
            setShowCompMenu(false);
            return;
          }
          if (selectedCompId) {
            e.preventDefault();
            removeComponent(selectedCompId);
            clearCompSelection();
            setShowCompMenu(false);
            return;
          }
          if (selectedWireId) {
            e.preventDefault();
            removeWire(selectedWireId);
            setSelectedWireId(null);
            return;
          }
        }

        if (
          activeSelectedComps.length > 0 &&
          !e.ctrlKey &&
          !e.metaKey &&
          (e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight' ||
            e.key === 'ArrowUp' ||
            e.key === 'ArrowDown')
        ) {
          e.preventDefault();
          const step = e.altKey ? 1 : snapGridEnabled ? snapGridPitch : 4;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          if (activeSelectedComps.length > 1) {
            moveComponentsDelta(
              activeSelectedComps.map((c) => c.instanceId),
              dx,
              dy
            );
            return;
          }
          const comp = activeSelectedComps[0];
          const def = state.definitions.find((d) => d.id === comp.defId);
          if (comp && def) {
            const rawX = comp.x + dx;
            const rawY = comp.y + dy;
            if (snapGridEnabled && !e.altKey) {
              const snap = snapComponentToBreadboardGrid(
                { ...comp, x: rawX, y: rawY },
                def,
                24,
                snapGridPitch
              );
              moveComponent(comp.instanceId, snap.x, snap.y);
            } else {
              moveComponent(comp.instanceId, rawX, rawY);
            }
            return;
          }
        }
      }

      if (e.code !== 'Space' || e.repeat) return;
      if (isEditableTarget(e.target)) return;
      if (!isPointerInsideCanvasRef.current && document.activeElement !== canvasRef.current) return;
      e.preventDefault();
      setSpacePanActive(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePanActive(false);
      }
    };
    const onBlur = () => setSpacePanActive(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    activeGroupId,
    activeSelectedComps,
    canGroupSelection,
    clearCompSelection,
    copyComponent,
    cutComponent,
    duplicateComponent,
    duplicateComponentGroup,
    editingNoteId,
    editingPropsCompId,
    groupComponents,
    inspectorCallout,
    marqueeMode,
    moveComponent,
    moveComponentsDelta,
    noteMode,
    pasteComponent,
    redoCircuit,
    removeComponent,
    removeComponentGroup,
    removeNote,
    removeWire,
    selectedCompId,
    selectedNoteId,
    selectedWireId,
    showHistoryPopover,
    snapGridEnabled,
    snapGridPitch,
    state.activeModal,
    state.clipboardComponent,
    state.components,
    state.definitions,
    state.pendingUnsavedAction,
    state.showHardwareUpload,
    state.showKeyboardShortcuts,
    state.showSyntaxThemePreview,
    state.showThemeCustomizer,
    undoCircuit,
    ungroupComponents,
    wireInspectorMode,
    wireMode,
    wiringFromRef,
  ]);

  const snapshotCurrentCircuit = useCallback(
    () => ({
      components: state.components.map((c) => ({
        ...c,
        params: { ...c.params },
        runtimeState: { ...c.runtimeState },
      })),
      wires: state.wires.map((w) => ({ ...w })),
      notes: state.notes.map((n) => ({ ...n })),
    }),
    [state.components, state.notes, state.wires]
  );

  const handlePointerDown: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    setContextMenu(null);
    if (e.button === 2 || pinchRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);

    if (e.button === 1 || panMode || spacePanActive) {
      e.preventDefault();
      cancelViewAnimation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
      setIsPanning(true);
      pointerDragRef.current = {
        mode: 'PAN',
        startScreenX: sx,
        startScreenY: sy,
        startPanX: viewRef.current.pan.x,
        startPanY: viewRef.current.pan.y,
        moved: false,
      };
      return;
    }

    if (noteMode || wireInspectorMode) {
      pointerDragRef.current = {
        mode: 'NONE',
        startScreenX: sx,
        startScreenY: sy,
        startPanX: pan.x,
        startPanY: pan.y,
        moved: false,
      };
      return;
    }

    if (wireMode) {
      const pinRef = findPinAtWorld(wx, wy);
      if (pinRef) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        pointerDragRef.current = {
          mode: 'NONE',
          startScreenX: sx,
          startScreenY: sy,
          startPanX: pan.x,
          startPanY: pan.y,
          moved: false,
        };
        return;
      }
    }

    const noteResizeId = findNoteResizeHandleAtWorld(wx, wy);
    if (noteResizeId && selectedNote) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      pointerDragRef.current = {
        mode: 'NOTE_RESIZE',
        startScreenX: sx,
        startScreenY: sy,
        startPanX: pan.x,
        startPanY: pan.y,
        noteId: selectedNote.id,
        noteStartW: selectedNote.width,
        noteStartH: selectedNote.height,
        beforeCircuit: snapshotCurrentCircuit(),
        moved: false,
      };
      return;
    }

    const hitHandle = findSelectedHandleAtWorld(wx, wy);
    if (hitHandle && selectedComp && selectedDef) {
      const handles = getComponentTransformHandles(selectedComp, selectedDef, zoom);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
      const beforeCircuit = snapshotCurrentCircuit();
      setActiveHandle(hitHandle);
      if (hitHandle === 'rotate') {
        pointerDragRef.current = {
          mode: 'ROTATE',
          startScreenX: sx,
          startScreenY: sy,
          startPanX: pan.x,
          startPanY: pan.y,
          compId: selectedComp.instanceId,
          centerX: handles.centerX,
          centerY: handles.centerY,
          startAngleRad: Math.atan2(wy - handles.centerY, wx - handles.centerX),
          compStartRotation: selectedComp.rotation ?? 0,
          handleId: 'rotate',
          beforeCircuit,
          moved: false,
        };
      } else {
        pointerDragRef.current = {
          mode: 'RESIZE',
          startScreenX: sx,
          startScreenY: sy,
          startPanX: pan.x,
          startPanY: pan.y,
          compId: selectedComp.instanceId,
          centerX: handles.centerX,
          centerY: handles.centerY,
          startCornerDist: Math.max(8, Math.hypot(wx - handles.centerX, wy - handles.centerY)),
          compStartScale: selectedComp.scale ?? 1,
          handleId: hitHandle,
          beforeCircuit,
          moved: false,
        };
      }
      return;
    }

    const noteId = !wireMode ? findNoteAtWorld(wx, wy) : null;
    if (noteId) {
      const n = state.notes.find((item) => item.id === noteId);
      if (n) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        pointerDragRef.current = {
          mode: 'NOTE',
          startScreenX: sx,
          startScreenY: sy,
          startPanX: pan.x,
          startPanY: pan.y,
          noteId,
          noteStartX: n.x,
          noteStartY: n.y,
          beforeCircuit: snapshotCurrentCircuit(),
          moved: false,
        };
        return;
      }
    }

    const compId = findComponentAtWorld(wx, wy);
    const pinRef = findPinAtWorld(wx, wy);

    if (compId && !pinRef && !wireMode) {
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
      let movingCompIds: string[] = [compId];
      if (!e.altKey) {
        if (comp?.groupId) {
          movingCompIds = state.components
            .filter((c) => c.groupId === comp.groupId)
            .map((c) => c.instanceId);
        } else if (selectedIdsSet.has(compId) && selectedIdsSet.size > 1) {
          movingCompIds = Array.from(selectedIdsSet);
        }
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
        movingCompIds,
        lastDeltaX: 0,
        lastDeltaY: 0,
        beforeCircuit: snapshotCurrentCircuit(),
        moved: false,
      };
      return;
    }

    if (marqueeMode || e.shiftKey) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setMarqueeRectWorld({ x1: wx, y1: wy, x2: wx, y2: wy });
      pointerDragRef.current = {
        mode: 'MARQUEE',
        startScreenX: sx,
        startScreenY: sy,
        startPanX: pan.x,
        startPanY: pan.y,
        marqueeStartX: wx,
        marqueeStartY: wy,
        moved: false,
      };
      return;
    }

    cancelViewAnimation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    setIsPanning(true);
    pointerDragRef.current = {
      mode: 'PAN',
      startScreenX: sx,
      startScreenY: sy,
      startPanX: viewRef.current.pan.x,
      startPanY: viewRef.current.pan.y,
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
    if (drag.mode === 'MARQUEE' && drag.marqueeStartX !== undefined && drag.marqueeStartY !== undefined) {
      if (Math.hypot(sx - drag.startScreenX, sy - drag.startScreenY) > 3) {
        drag.moved = true;
      }
      setMarqueeRectWorld({ x1: drag.marqueeStartX, y1: drag.marqueeStartY, x2: wx, y2: wy });
      return;
    }
    if (drag.mode === 'NOTE_RESIZE' && drag.noteId) {
      const dx = (sx - drag.startScreenX) / zoom;
      const dy = (sy - drag.startScreenY) / zoom;
      if (Math.hypot(sx - drag.startScreenX, sy - drag.startScreenY) > 2) {
        drag.moved = true;
      }
      if (drag.moved) {
        updateNote(
          drag.noteId,
          {
            width: Math.max(92, Math.min(360, Math.round((drag.noteStartW ?? 148) + dx))),
            height: Math.max(54, Math.min(280, Math.round((drag.noteStartH ?? 76) + dy))),
          },
          { skipHistory: true }
        );
      }
      return;
    }

    if (drag.mode === 'NOTE' && drag.noteId) {
      const dx = sx - drag.startScreenX;
      const dy = sy - drag.startScreenY;
      if (Math.hypot(dx, dy) > 4) {
        drag.moved = true;
      }
      if (drag.moved) {
        updateNote(
          drag.noteId,
          {
            x: Math.round((drag.noteStartX ?? 0) + dx / zoom),
            y: Math.round((drag.noteStartY ?? 0) + dy / zoom),
          },
          { skipHistory: true }
        );
      }
      return;
    }

    if (drag.mode === 'ROTATE' && drag.compId && drag.centerX !== undefined && drag.centerY !== undefined) {
      if (Math.hypot(sx - drag.startScreenX, sy - drag.startScreenY) > 3) {
        drag.moved = true;
      }
      const curAngle = Math.atan2(wy - drag.centerY, wx - drag.centerX);
      const deltaDeg = ((curAngle - (drag.startAngleRad ?? 0)) * 180) / Math.PI;
      let nextDeg = (((drag.compStartRotation ?? 0) + deltaDeg) % 360 + 360) % 360;
      if (e.shiftKey) {
        nextDeg = Math.round(nextDeg / 15) * 15;
      } else if (!e.altKey) {
        // Gentle magnetic snap near 45° / 90° angles for breadboard alignment
        const nearest45 = Math.round(nextDeg / 45) * 45;
        if (Math.abs(nextDeg - nearest45) <= 4) {
          nextDeg = nearest45 % 360;
        }
      }
      transformComponent(drag.compId, { rotation: nextDeg }, { skipHistory: true });
      return;
    }

    if (drag.mode === 'RESIZE' && drag.compId && drag.centerX !== undefined && drag.centerY !== undefined) {
      if (Math.hypot(sx - drag.startScreenX, sy - drag.startScreenY) > 2) {
        drag.moved = true;
      }
      const curDist = Math.max(6, Math.hypot(wx - drag.centerX, wy - drag.centerY));
      const ratio = curDist / Math.max(8, drag.startCornerDist ?? 20);
      let nextScale = Math.max(0.55, Math.min(2.2, (drag.compStartScale ?? 1) * ratio));
      if (!e.altKey && Math.abs(nextScale - 1) <= 0.04) {
        nextScale = 1;
      }
      transformComponent(drag.compId, { scale: nextScale }, { skipHistory: true });
      return;
    }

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
        const rawDx = dx / zoom;
        const rawDy = dy / zoom;
        const rawX = (drag.compStartX ?? 0) + rawDx;
        const rawY = (drag.compStartY ?? 0) + rawDy;
        const comp = state.components.find((c) => c.instanceId === drag.compId);
        const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;

        if (drag.movingCompIds && drag.movingCompIds.length > 1) {
          let targetDx = rawDx;
          let targetDy = rawDy;
          if (comp && def && snapGridEnabled && !e.altKey) {
            const snap = snapComponentToBreadboardGrid(
              { ...comp, x: rawX, y: rawY },
              def,
              24,
              snapGridPitch
            );
            targetDx = snap.x - (drag.compStartX ?? 0);
            targetDy = snap.y - (drag.compStartY ?? 0);
            setActiveSnapPreview({
              x: snap.x,
              y: snap.y,
              w: def.width,
              h: def.height,
              snappedToHoles: snap.snappedToHoles,
              pinAlignments: snap.pinAlignments,
            });
          } else {
            setActiveSnapPreview(null);
          }
          const incDx = targetDx - (drag.lastDeltaX ?? 0);
          const incDy = targetDy - (drag.lastDeltaY ?? 0);
          if (Math.abs(incDx) > 0.001 || Math.abs(incDy) > 0.001) {
            moveComponentsDelta(drag.movingCompIds, incDx, incDy, { skipHistory: true });
            drag.lastDeltaX = targetDx;
            drag.lastDeltaY = targetDy;
          }
          return;
        }

        if (comp && def && snapGridEnabled && !e.altKey) {
          const snap = snapComponentToBreadboardGrid(
            { ...comp, x: rawX, y: rawY },
            def,
            24,
            snapGridPitch
          );
          moveComponent(drag.compId, snap.x, snap.y, { skipHistory: true });
          setActiveSnapPreview({
            x: snap.x,
            y: snap.y,
            w: def.width,
            h: def.height,
            snappedToHoles: snap.snappedToHoles,
            pinAlignments: snap.pinAlignments,
          });
        } else {
          moveComponent(drag.compId, rawX, rawY, { skipHistory: true });
          setActiveSnapPreview(null);
        }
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
        const nextPan = { x: drag.startPanX + dx, y: drag.startPanY + dy };
        viewRef.current = { zoom: viewRef.current.zoom, pan: nextPan };
        setPan(nextPan);
      }
      return;
    }

    const noteResize = wireMode || noteMode || wireInspectorMode ? null : findNoteResizeHandleAtWorld(wx, wy);
    setHoveredNoteResize(Boolean(noteResize));
    const handle = wireMode || noteMode || wireInspectorMode || noteResize ? null : findSelectedHandleAtWorld(wx, wy);
    setHoveredHandle(handle);
    const wireHover =
      wireMode || wiringFromRef || noteMode || noteResize || handle
        ? null
        : findWireAtWorld(wx, wy);
    setHoveredWireId(wireHover);
    const pin =
      handle || noteResize || noteMode || (wireInspectorMode && wireHover)
        ? null
        : findPinAtWorld(wx, wy);
    setHoveredRef(pin);
    if (wiringFromRef) {
      setWiringCursorWorld([wx, wy]);
    } else if (wiringCursorWorld) {
      setWiringCursorWorld(null);
    }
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
    const drag = pointerDragRef.current;
    if (drag.moved && drag.beforeCircuit) {
      pushCircuitUndoSnapshot(drag.beforeCircuit);
    }
    setActiveHandle(null);
    setActiveSnapPreview(null);
    setMarqueeRectWorld(null);
    setIsPanning(false);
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
    setActiveHandle(null);
    setActiveSnapPreview(null);
    setMarqueeRectWorld(null);
    setIsPanning(false);
    if (pinchRef.current) return;

    if (drag.mode === 'MARQUEE' && drag.marqueeStartX !== undefined && drag.marqueeStartY !== undefined) {
      if (drag.moved) {
        const minX = Math.min(drag.marqueeStartX, wx);
        const maxX = Math.max(drag.marqueeStartX, wx);
        const minY = Math.min(drag.marqueeStartY, wy);
        const maxY = Math.max(drag.marqueeStartY, wy);
        const hitIds = new Set<string>();
        for (const comp of state.components) {
          const def = state.definitions.find((d) => d.id === comp.defId);
          if (!def) continue;
          const cx1 = comp.x;
          const cy1 = comp.y;
          const cx2 = comp.x + def.width;
          const cy2 = comp.y + def.height;
          if (cx2 >= minX && cx1 <= maxX && cy2 >= minY && cy1 <= maxY) {
            hitIds.add(comp.instanceId);
            if (comp.groupId) {
              state.components
                .filter((m) => m.groupId === comp.groupId)
                .forEach((m) => hitIds.add(m.instanceId));
            }
          }
        }
        const arr = Array.from(hitIds);
        setSelectedCompIds(arr);
        setSelectedCompId(arr.length > 0 ? arr[arr.length - 1] : null);
        setSelectedWireId(null);
        setSelectedNoteId(null);
        if (!e.shiftKey) setMarqueeMode(false);
      } else {
        clearCompSelection();
      }
      return;
    }

    if (drag.mode === 'NOTE_RESIZE' && drag.noteId) {
      if (drag.moved && drag.beforeCircuit) {
        pushCircuitUndoSnapshot({
          ...drag.beforeCircuit,
          actionLabel: isMs ? 'Saiz Semula Nota' : 'Resize Note',
        });
      }
      return;
    }

    if (drag.mode === 'NOTE' && drag.noteId) {
      if (drag.moved && drag.beforeCircuit) {
        pushCircuitUndoSnapshot({
          ...drag.beforeCircuit,
          actionLabel: isMs ? 'Alih Nota' : 'Move Note',
        });
      }
      setSelectedNoteId(drag.noteId);
      clearCompSelection();
      setSelectedWireId(null);
      setShowCompMenu(false);
      return;
    }

    if (drag.mode === 'ROTATE' && drag.compId) {
      const rotComp = state.components.find((c) => c.instanceId === drag.compId);
      if (!drag.moved) {
        rotateComponent(drag.compId);
      } else {
        transformComponent(
          drag.compId,
          { snapIfAligned: snapGridEnabled && !e.altKey },
          { skipHistory: true }
        );
        if (drag.beforeCircuit) {
          pushCircuitUndoSnapshot({
            ...drag.beforeCircuit,
            actionLabel: `${isMs ? 'Putar' : 'Rotate'} ${rotComp?.label || 'Part'}`,
          });
        }
      }
      return;
    }

    if (drag.mode === 'RESIZE' && drag.compId) {
      const resComp = state.components.find((c) => c.instanceId === drag.compId);
      if (drag.moved) {
        transformComponent(
          drag.compId,
          { snapIfAligned: snapGridEnabled && !e.altKey },
          { skipHistory: true }
        );
        if (drag.beforeCircuit) {
          pushCircuitUndoSnapshot({
            ...drag.beforeCircuit,
            actionLabel: `${isMs ? 'Ubah Saiz' : 'Resize'} ${resComp?.label || 'Part'}`,
          });
        }
      }
      return;
    }

    if (drag.mode === 'COMP' && drag.moved && drag.compId) {
      const movedComp = state.components.find((c) => c.instanceId === drag.compId);
      if (drag.movingCompIds && drag.movingCompIds.length > 1) {
        if (snapGridEnabled && !e.altKey) {
          snapComponentsBlockToGrid(drag.movingCompIds, drag.compId, snapGridPitch, { skipHistory: true });
        }
        if (drag.beforeCircuit) {
          pushCircuitUndoSnapshot({
            ...drag.beforeCircuit,
            actionLabel: isMs
              ? `Alih Blok (${drag.movingCompIds.length} kom.)`
              : `Move Block (${drag.movingCompIds.length} parts)`,
          });
        }
      } else {
        if (snapGridEnabled && !e.altKey) {
          snapComponentToHole(drag.compId, { skipHistory: true, gridPitch: snapGridPitch });
        }
        if (drag.beforeCircuit) {
          pushCircuitUndoSnapshot({
            ...drag.beforeCircuit,
            actionLabel: `${isMs ? 'Alih' : 'Move'} ${movedComp?.label || 'Part'}`,
          });
        }
      }
      selectCompWithGroup(drag.compId, { altKey: e.altKey });
      setSelectedWireId(null);
      setSelectedNoteId(null);
      return;
    }

    if (drag.moved) return;

    if (noteMode) {
      const id = addNote(wx - 74, wy - 38, '', 'AMBER');
      setSelectedNoteId(id);
      setSelectedCompId(null);
      setSelectedWireId(null);
      setShowCompMenu(false);
      setEditingNoteId(id);
      setEditingNoteDraft('');
      if (!e.shiftKey) setNoteMode(false);
      return;
    }

    // Wiring Inspector mode: clicking any wire highlights its trace in yellow and opens transient callout
    if (wireInspectorMode) {
      const inspectedWireId = findWireAtWorld(wx, wy);
      if (inspectedWireId) {
        setSelectedWireId(inspectedWireId);
        setInspectorCallout({ wireId: inspectedWireId, worldX: wx, worldY: wy });
        setSelectedCompId(null);
        setSelectedNoteId(null);
        setProbedPinRef(null);
        setShowCompMenu(false);
        return;
      }
      const probed = findPinAtWorld(wx, wy);
      if (probed) {
        setProbedPinRef(probed);
        setInspectorCallout(null);
        setSelectedWireId(null);
        return;
      }
      setInspectorCallout(null);
      setSelectedWireId(null);
      setSelectedCompId(null);
      setSelectedNoteId(null);
      setShowCompMenu(false);
      return;
    }

    // Treat as Tap / Click
    if (wireMode || wiringFromRef) {
      const pinRef = findPinAtWorld(wx, wy);
      if (pinRef) {
        setProbedPinRef(pinRef);
        setSelectedNoteId(null);
        setSelectedWireId(null);
        setInspectorCallout(null);
        if (!wiringFromRef) {
          setWiringFromRef(pinRef);
          setWiringCursorWorld([wx, wy]);
        } else if (wiringFromRef === pinRef) {
          setWiringFromRef(null);
          setWiringCursorWorld(null);
        } else {
          addWire(wiringFromRef, pinRef, selectedWireColor, { autoRoute: autoConnectMode });
          setWiringFromRef(null);
          setWiringCursorWorld(null);
        }
        return;
      }
    }

    // In normal mode, let direct board/component pins match first, then wires on breadboard, then components, then empty holes
    const directPinRef = findDirectPinAtWorld(wx, wy, 7.5, 6.8);
    if (directPinRef) {
      setProbedPinRef(directPinRef);
      setSelectedNoteId(null);
      setSelectedWireId(null);
      setInspectorCallout(null);
      setWiringFromRef(directPinRef);
      setWiringCursorWorld([wx, wy]);
      return;
    }

    const wireId = findWireAtWorld(wx, wy);
    if (wireId) {
      setSelectedWireId(wireId);
      setInspectorCallout(null);
      setSelectedCompId(null);
      setSelectedNoteId(null);
      setProbedPinRef(null);
      setShowCompMenu(false);
      return;
    }

    const compId = findComponentAtWorld(wx, wy);
    if (compId) {
      const comp = state.components.find((c) => c.instanceId === compId);
      const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;
      if (def?.model === 'toggleswitch' || def?.model === 'tilt_switch') {
        updateComponentRuntime(compId, (rt) => ({ ...rt, toggled: !rt.toggled }));
      } else if (def?.model === 'touch_ttp223') {
        updateComponentRuntime(compId, (rt) => ({ ...rt, pressed: !rt.pressed }));
      } else if (def?.model === 'ir_obstacle') {
        updateComponentRuntime(compId, (rt) => ({ ...rt, obstacleDetected: !rt.obstacleDetected }));
      } else if (def?.model === 'flame_sensor') {
        updateComponentRuntime(compId, (rt) => ({ ...rt, flameDetected: !rt.flameDetected }));
      } else if (def?.model === 'hall_sensor') {
        updateComponentRuntime(compId, (rt) => ({ ...rt, magneticDetected: !rt.magneticDetected }));
      } else if (def?.model === 'dip_switch_4' && comp && def) {
        const lx = wx - comp.x;
        const idx = Math.max(0, Math.min(3, Math.floor(((lx - 4) / Math.max(1, def.width - 8)) * 4)));
        updateComponentRuntime(compId, (rt) => {
          const next = [...(rt.dipStates ?? [false, false, false, false])];
          next[idx] = !next[idx];
          return { ...rt, dipStates: next };
        });
      } else if (def?.model === 'rotary_encoder') {
        updateComponentRuntime(compId, (rt) => {
          const next = (rt.rotaryPos ?? 0) + 1;
          const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
          const [pa, pb] = phases[((next % 4) + 4) % 4];
          return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
        });
      }
      selectCompWithGroup(compId, { shiftKey: e.shiftKey, altKey: e.altKey });
      setSelectedWireId(null);
      setInspectorCallout(null);
      setSelectedNoteId(null);
      setShowCompMenu(false);
      return;
    }

    const holePinRef = findPinAtWorld(wx, wy);
    if (holePinRef) {
      setProbedPinRef(holePinRef);
      setSelectedNoteId(null);
      setSelectedWireId(null);
      setInspectorCallout(null);
      setWiringFromRef(holePinRef);
      setWiringCursorWorld([wx, wy]);
      return;
    }

    clearCompSelection();
    setSelectedWireId(null);
    setInspectorCallout(null);
    setSelectedNoteId(null);
    setShowCompMenu(false);
  };

  const handleDoubleClick: React.MouseEventHandler<HTMLCanvasElement> = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const [wx, wy] = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const noteId = findNoteAtWorld(wx, wy);
    if (noteId) {
      openNoteEditor(noteId);
      return;
    }
    const hitHandle = findSelectedHandleAtWorld(wx, wy);
    if (hitHandle && selectedComp) {
      if (hitHandle === 'rotate') {
        transformComponent(selectedComp.instanceId, { rotation: 0, snapIfAligned: true });
      } else {
        transformComponent(selectedComp.instanceId, { scale: 1, snapIfAligned: true });
      }
      return;
    }
    const compId = findComponentAtWorld(wx, wy);
    if (compId) {
      setSelectedCompId(compId);
      setSelectedWireId(null);
      setSelectedNoteId(null);
      setShowCompMenu(false);
      setEditingPropsCompId(compId);
    }
  };

  const handleTouchStart: React.TouchEventHandler<HTMLCanvasElement> = (e) => {
    if (e.touches.length >= 2) {
      cancelViewAnimation();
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
      const nextZoom = Math.max(0.3, Math.min(5.0, pinchRef.current.zoom * scale));
      const wx = (pinchRef.current.midX - pinchRef.current.panX) / pinchRef.current.zoom;
      const wy = (pinchRef.current.midY - pinchRef.current.panY) / pinchRef.current.zoom;
      const curMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const curMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      const nextPan = { x: curMidX - wx * nextZoom, y: curMidY - wy * nextZoom };
      viewRef.current = { zoom: nextZoom, pan: nextPan };
      setZoom(nextZoom);
      setPan(nextPan);
    }
  };

  const handleTouchEnd: React.TouchEventHandler<HTMLCanvasElement> = (e) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const isInsideBoardOrBreadboard = (wx: number, wy: number) =>
    (wx >= BB_ORIGIN_X - 18 &&
      wx <= BB_ORIGIN_X + BB_WIDTH + 18 &&
      wy >= BB_ORIGIN_Y - 18 &&
      wy <= BB_ORIGIN_Y + BB_HEIGHT + 18) ||
    (wx >= BOARD_X - 24 &&
      wx <= BOARD_X + BOARD_W + 24 &&
      wy >= BOARD_Y - 24 &&
      wy <= BOARD_Y + BOARD_H + 24);

  const handleContextMenu: React.MouseEventHandler<HTMLCanvasElement> = (e) => {
    e.preventDefault();
    if (wiringFromRef) {
      setWiringFromRef(null);
      setWiringCursorWorld(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);
    const noteId = findNoteAtWorld(wx, wy) ?? undefined;
    const compId = noteId ? undefined : findComponentAtWorld(wx, wy) ?? undefined;
    const wireId = noteId || compId ? undefined : findWireAtWorld(wx, wy) ?? undefined;
    if (noteId) {
      setSelectedNoteId(noteId);
      clearCompSelection();
      setSelectedWireId(null);
    } else if (compId) {
      if (!selectedIdsSet.has(compId)) {
        selectCompWithGroup(compId);
      }
      setSelectedWireId(null);
      setSelectedNoteId(null);
    } else if (wireId) {
      setSelectedWireId(wireId);
      clearCompSelection();
      setSelectedNoteId(null);
    } else if (!isInsideBoardOrBreadboard(wx, wy)) {
      // Right-clicking outside the Breadboard & Microcontroller returns to Code + Below-Code + Simulator view
      setContextMenu(null);
      returnToMainWorkspace();
      return;
    }
    setContextMenu({ x: sx, y: sy, worldX: wx, worldY: wy, compId, wireId, noteId });
  };

  const computeDropPreview = useCallback(
    (defId: string, clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const def = state.definitions.find((d) => d.id === defId);
      if (!def) return null;
      const [wx, wy] = screenToWorld(clientX - rect.left, clientY - rect.top);
      const rawX = wx - def.width / 2;
      const rawY = wy - def.height / 2;
      let x = rawX;
      let y = rawY;
      let snapped = false;
      const candidate: PlacedComponent = {
        instanceId: '__drop_preview__',
        defId,
        x: rawX,
        y: rawY,
        rotation: 0,
        params: { ...def.params },
        runtimeState: defaultRuntimeState(def.params),
      };
      if (snapGridEnabled) {
        const snap = snapComponentToBreadboardGrid(candidate, def, 28, snapGridPitch);
        x = snap.x;
        y = snap.y;
        snapped = snap.snappedToHoles;
        return {
          defId,
          x,
          y,
          snapped,
          holeRefs: snap.matchedHoleRefs,
          pinAlignments: snap.pinAlignments,
        };
      }
      return { defId, x, y, snapped: false, holeRefs: [], pinAlignments: [] };
    },
    [screenToWorld, snapGridEnabled, snapGridPitch, state.definitions]
  );

  const commitPaletteDropAtClient = useCallback(
    (defId: string, clientX: number, clientY: number) => {
      setDropPreview(null);
      draggingPaletteDefIdRef.current = null;
      setDraggingPaletteDefId(null);
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const rect = canvas.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return false;
      }
      if (!state.definitions.some((d) => d.id === defId)) return false;
      const [wx, wy] = screenToWorld(clientX - rect.left, clientY - rect.top);
      const newId = addComponent(defId, {
        worldX: wx,
        worldY: wy,
        snapToBreadboard: snapGridEnabled,
        gridPitch: snapGridPitch,
      });
      if (newId) {
        setSelectedCompId(newId);
        setSelectedCompIds([newId]);
        setSelectedWireId(null);
        setShowCompMenu(false);
      }
      return true;
    },
    [addComponent, screenToWorld, snapGridEnabled, snapGridPitch, state.definitions]
  );

  const isComponentDragEvent = (dt: DataTransfer) => {
    const activeDragId = draggingPaletteDefIdRef.current ?? draggingPaletteDefId;
    return (
      dt.types.includes('application/x-arduinosim-component') ||
      (dt.types.includes('text/plain') && Boolean(activeDragId)) ||
      Boolean(activeDragId)
    );
  };

  const handleCanvasDragEnter: React.DragEventHandler<HTMLElement> = (e) => {
    if (!isComponentDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleCanvasDragOver: React.DragEventHandler<HTMLElement> = (e) => {
    if (!isComponentDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const activeDragId = draggingPaletteDefIdRef.current ?? draggingPaletteDefId;
    if (activeDragId) {
      setDropPreview(computeDropPreview(activeDragId, e.clientX, e.clientY));
    }
  };

  const handleCanvasDragLeave: React.DragEventHandler<HTMLElement> = (e) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDropPreview(null);
  };

  const handleCanvasDrop: React.DragEventHandler<HTMLElement> = (e) => {
    const activeDragId = draggingPaletteDefIdRef.current ?? draggingPaletteDefId;
    const droppedDefId =
      e.dataTransfer.getData('application/x-arduinosim-component') ||
      e.dataTransfer.getData('text/plain') ||
      activeDragId;
    if (!droppedDefId) {
      setDropPreview(null);
      draggingPaletteDefIdRef.current = null;
      setDraggingPaletteDefId(null);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    commitPaletteDropAtClient(droppedDefId, e.clientX, e.clientY);
  };

  const isMs = state.lang === 'ms';

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--ide-canvas-bench)] overflow-hidden select-none">
      {/* Top 2D Simulator Toolbar */}
      <div className="shrink-0 flex items-center gap-1 px-2 py-1.5 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
        {canScroll2dLeft && (
          <button
            type="button"
            onClick={() => toolbar2dRef.current?.scrollBy({ left: -200, behavior: 'smooth' })}
            title={isMs ? 'Tatal bar alat ke kiri' : 'Scroll toolbar left'}
            aria-label="Scroll 2D toolbar left"
            className="h-7 w-6 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}
        <div
          ref={toolbar2dRef}
          className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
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

        {/* Visual Wire Tool, Colors & Auto-Connect Routing */}
        <div className="flex items-center gap-1 px-1.5 border-x border-[var(--ide-border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => {
              setWireMode((v) => {
                const next = !v;
                if (next) {
                  setPanMode(false);
                  setNoteMode(false);
                  setWireInspectorMode(false);
                  setInspectorCallout(null);
                } else {
                  setWiringFromRef(null);
                  setWiringCursorWorld(null);
                }
                return next;
              });
            }}
            aria-pressed={wireMode}
            title={
              isMs
                ? 'Alat Wayar: klik dua lubang breadboard atau pin untuk melukis wayar berwarna'
                : 'Wire Tool: click two breadboard holes or pins to create a colored wire'
            }
            className={`h-7 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer border transition-colors ${
              wireMode || wiringFromRef
                ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
            }`}
          >
            <Cable className="w-3.5 h-3.5" />
            <span>{isMs ? 'Wayar' : 'Wire'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setWireInspectorMode((v) => {
                const next = !v;
                if (next) {
                  setWireMode(false);
                  setPanMode(false);
                  setNoteMode(false);
                  setWiringFromRef(null);
                  setWiringCursorWorld(null);
                } else {
                  setInspectorCallout(null);
                }
                return next;
              });
            }}
            aria-pressed={wireInspectorMode}
            title={
              isMs
                ? 'Pemeriksa Wayar: klik mana-mana wayar untuk sorot laluan kuning dan lihat pin mula/tujuan serta koordinat'
                : 'Wiring Inspector: click any wire to highlight its trace in yellow and inspect start/end pin coordinates & labels'
            }
            className={`h-7 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer border transition-colors ${
              wireInspectorMode
                ? 'bg-yellow-400/20 border-yellow-400 text-yellow-600 dark:text-yellow-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-yellow-400'
            }`}
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span>{isMs ? 'Periksa Wayar' : 'Inspect'}</span>
          </button>

          {WIRE_PALETTE.map((c) => {
            const active = selectedWireColor.toLowerCase() === c.hex.toLowerCase();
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

          <label
            title={isMs ? 'Pilih warna wayar tersuai' : 'Custom wire color'}
            className="w-4 h-4 rounded-full border border-[var(--ide-border-subtle)] overflow-hidden cursor-pointer shrink-0 flex items-center justify-center"
            style={{
              background:
                'conic-gradient(#ef4444, #eab308, #22c55e, #3b82f6, #a855f7, #ef4444)',
            }}
          >
            <input
              type="color"
              value={selectedWireColor}
              onChange={(e) => setSelectedWireColor(e.target.value)}
              aria-label={isMs ? 'Pilih warna wayar tersuai' : 'Custom wire color'}
              className="opacity-0 w-full h-full cursor-pointer"
            />
          </label>

          <button
            type="button"
            onClick={() => setAutoConnectMode((v) => !v)}
            aria-pressed={autoConnectMode}
            title={
              isMs
                ? 'Auto-Connect: klik dua pin untuk melukis wayar laluan pintar mengelak komponen'
                : 'Auto-Connect: click two pins to draw an obstacle-avoiding routed wire'
            }
            className={`ml-1 h-7 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer border transition-colors ${
              autoConnectMode
                ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            <span>{isMs ? 'Auto-Sambung' : 'Auto-Connect'}</span>
          </button>

          {state.wires.some((w) => !w.autoRoute) && (
            <button
              type="button"
              onClick={autoRouteAllWires}
              title={
                isMs
                  ? 'Susun semula semua wayar sedia ada mengelak komponen'
                  : 'Re-route all existing wires around components'
              }
              className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500 flex items-center gap-1 cursor-pointer"
            >
              <span>{isMs ? 'Laluan Pintar' : 'Tidy Wires'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={autoArrangeCircuit}
            disabled={state.components.length === 0}
            title={
              isMs
                ? 'Susun automatik komponen tanpa bertindih & halakan wayar'
                : 'Auto-arrange components without overlap & tidy wires'
            }
            className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{isMs ? 'Auto-Susun' : 'Arrange'}</span>
          </button>

          {state.components.length > 0 && (
            <button
              type="button"
              onClick={cleanUnusedAutoComponents}
              title={
                isMs
                  ? 'Buang komponen tidak digunakan oleh kod semasa'
                  : 'Remove components unused by current code'
              }
              className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-500 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isMs ? 'Bersih' : 'Clean'}</span>
            </button>
          )}
        </div>

        {/* Pan Mode, Zoom Controls & Auto Fit / Center */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPanMode((v) => {
                const next = !v;
                if (next) {
                  setWireMode(false);
                  setWireInspectorMode(false);
                  setNoteMode(false);
                  setInspectorCallout(null);
                  setWiringFromRef(null);
                  setWiringCursorWorld(null);
                }
                return next;
              });
            }}
            aria-pressed={panMode}
            title={
              isMs
                ? 'Mod Alih / Pan: seret di mana-mana kawasan breadboard (atau tahan Space / klik tengah tetikus)'
                : 'Pan Mode: drag anywhere across breadboard & dense parts (or hold Space / middle-drag)'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              panMode
                ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            <span>{isMs ? 'Alih' : 'Pan'}</span>
          </button>

          <button
            type="button"
            onClick={() => zoomAtScreenPoint(canvasSize.w / 2, canvasSize.h / 2, 0.85, true)}
            title={isMs ? 'Zum keluar' : 'Zoom out'}
            aria-label={isMs ? 'Zum keluar' : 'Zoom out'}
            className="h-7 w-7 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500 flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <span
            title={isMs ? 'Tahap zum semasa (tatal tetikus ke kursor)' : 'Current zoom (scroll wheel zooms to cursor)'}
            className="h-7 px-1.5 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-mono-code tabular-nums text-slate-600 dark:text-slate-300 flex items-center"
          >
            {Math.round(zoom * 100)}%
          </span>

          <button
            type="button"
            onClick={() => zoomAtScreenPoint(canvasSize.w / 2, canvasSize.h / 2, 1.18, true)}
            title={isMs ? 'Zum masuk' : 'Zoom in'}
            aria-label={isMs ? 'Zum masuk' : 'Zoom in'}
            className="h-7 w-7 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500 flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          {[0.5, 1, 2].map((mult) => (
            <button
              key={mult}
              type="button"
              onClick={() => fitView(canvasSize.w, canvasSize.h, mult, true, true)}
              className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-mono-code text-slate-600 dark:text-slate-300 hover:border-teal-500 cursor-pointer"
            >
              {mult}x
            </button>
          ))}
          <button
            type="button"
            onClick={() => fitView(canvasSize.w, canvasSize.h, 1, true, true)}
            title={t.fitView}
            className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:border-teal-500 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>{isMs ? 'Auto Fit' : 'Auto Fit'}</span>
          </button>
          <button
            type="button"
            onClick={() => centerView(canvasSize.w, canvasSize.h, true)}
            title="Auto Center"
            className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:border-teal-500 cursor-pointer"
          >
            <Crosshair className="w-3 h-3" />
            <span>{isMs ? 'Tengah' : 'Center'}</span>
          </button>
        </div>

        {/* Snap-to-Grid Alignment Controls, Box Select, Grouping & Command History */}
        <div className="flex items-center gap-1 px-1.5 border-l border-[var(--ide-border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => setSnapGridEnabled((v) => !v)}
            aria-pressed={snapGridEnabled}
            title={
              isMs
                ? 'Snap-to-Grid: sejajarkan komponen ke grid & lubang breadboard (tahan Alt untuk alih bebas)'
                : 'Snap-to-Grid: align parts cleanly to grid & breadboard holes (hold Alt while dragging to bypass)'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              snapGridEnabled
                ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
            }`}
          >
            <Grid3x3 className="w-3.5 h-3.5" />
            <span>{isMs ? 'Snap' : 'Snap'}</span>
          </button>

          <select
            value={snapGridPitch}
            onChange={(e) => setSnapGridPitch(Number(e.target.value) as SnapGridPitch)}
            aria-label={isMs ? 'Saiz Grid Snap' : 'Snap Grid Size'}
            title={isMs ? 'Saiz grid penjajaran (px)' : 'Grid alignment spacing (px)'}
            className="h-7 px-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[10.5px] text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {SNAP_GRID_PITCHES.map((pitch) => (
              <option key={pitch} value={pitch}>
                {pitch}px
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={state.components.length === 0}
            onClick={() => {
              if (activeSelectedComps.length > 1) {
                snapComponentsBlockToGrid(
                  activeSelectedComps.map((c) => c.instanceId),
                  selectedCompId ?? undefined,
                  snapGridPitch
                );
              } else if (selectedCompId) {
                snapComponentToHole(selectedCompId, { gridPitch: snapGridPitch });
              } else {
                alignAllComponentsToGrid(snapGridPitch);
              }
            }}
            title={
              selectedCompId
                ? isMs
                  ? 'Sejajarkan komponen/blok dipilih ke grid sekarang'
                  : 'Snap selected component/block to grid now'
                : isMs
                ? 'Sejajarkan semua komponen ke grid untuk pendawaian kemas'
                : 'Align all components to grid for clean wiring'
            }
            className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 disabled:opacity-40 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <LocateFixed className="w-3.5 h-3.5 text-teal-500" />
            <span>{isMs ? 'Sejajar' : 'Align'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMarqueeMode((v) => {
                const next = !v;
                if (next) {
                  setWireMode(false);
                  setWireInspectorMode(false);
                  setPanMode(false);
                  setNoteMode(false);
                }
                return next;
              });
            }}
            aria-pressed={marqueeMode}
            title={
              isMs
                ? 'Pilih Kotak: seret di atas komponen untuk pilih & kumpul sebagai satu blok (atau tahan Shift+Seret)'
                : 'Box Select: drag across components to select & group into a block (or Shift+Drag)'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              marqueeMode
                ? 'bg-sky-500/20 border-sky-500 text-sky-600 dark:text-sky-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-sky-500'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" />
            <span>{isMs ? 'Pilih Blok' : 'Select'}</span>
          </button>

          {canGroupSelection && (
            <button
              type="button"
              onClick={() => groupComponents(activeSelectedComps.map((c) => c.instanceId))}
              title={
                isMs
                  ? 'Kumpul komponen dipilih menjadi satu blok (Ctrl+G)'
                  : 'Group selected components into a single block (Ctrl+G)'
              }
              className="h-7 px-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Group className="w-3.5 h-3.5" />
              <span>
                {isMs ? `Kumpul (${activeSelectedComps.length})` : `Group (${activeSelectedComps.length})`}
              </span>
            </button>
          )}

          {activeGroupId && (
            <>
              <button
                type="button"
                onClick={() =>
                  wireGroupBlock(activeGroupId, {
                    connectPower: true,
                    connectSignals: true,
                    wireColor: selectedWireColor,
                  })
                }
                title={
                  isMs
                    ? 'Sambung kuasa (GND/VCC) & pin isyarat seluruh blok secara automatik'
                    : 'Auto-wire block GND/VCC power rails & free signal pins as one block'
                }
                className="h-7 px-2 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <PlugZap className="w-3.5 h-3.5" />
                <span>{isMs ? 'Wayar Blok' : 'Wire Block'}</span>
              </button>
              <button
                type="button"
                onClick={() => ungroupComponents(activeGroupId)}
                title={isMs ? 'Pisahkan kumpulan blok ini (Ctrl+Shift+G)' : 'Ungroup this block (Ctrl+Shift+G)'}
                className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-amber-500 text-[11px] font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Ungroup className="w-3.5 h-3.5" />
                <span>{isMs ? 'Pisah' : 'Ungroup'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleComponentLabels}
            aria-pressed={state.showComponentLabels}
            title={
              isMs
                ? 'Tunjuk/sembunyi label auto komponen (cth. R1, LED1)'
                : 'Toggle component auto-labels (e.g. R1, LED1)'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              state.showComponentLabels
                ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>{isMs ? 'Label' : 'Labels'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNoteMode((v) => {
                const next = !v;
                if (next) {
                  setWireMode(false);
                  setWireInspectorMode(false);
                  setPanMode(false);
                  setMarqueeMode(false);
                  setInspectorCallout(null);
                  setWiringFromRef(null);
                  setWiringCursorWorld(null);
                }
                return next;
              });
            }}
            aria-pressed={noteMode}
            title={
              isMs
                ? 'Tambah Nota Lekat: klik di mana-mana kawasan breadboard untuk menambah nota teks'
                : 'Sticky Note Tool: click anywhere on the breadboard canvas to place a sticky note'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              noteMode
                ? 'bg-amber-400/25 border-amber-400 text-amber-600 dark:text-amber-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-amber-400'
            }`}
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span>{isMs ? 'Nota' : 'Note'}</span>
          </button>

          {/* Undo / Redo Command History Cluster */}
          <div className="flex items-center gap-0.5 pl-1 border-l border-[var(--ide-border-subtle)]">
            <button
              type="button"
              onClick={undoCircuit}
              disabled={!canUndoCircuit}
              title={
                canUndoCircuit
                  ? `${isMs ? 'Buat Asal' : 'Undo'}: ${state.circuitUndoStack[state.circuitUndoStack.length - 1]?.actionLabel ?? (isMs ? 'Tindakan terakhir' : 'Last action')} (Ctrl+Z)`
                  : isMs
                  ? 'Tiada sejarah Buat Asal (Ctrl+Z)'
                  : 'Nothing to Undo (Ctrl+Z)'
              }
              aria-label={isMs ? 'Buat Asal breadboard' : 'Undo breadboard action'}
              className="h-7 px-2 rounded-l-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>{isMs ? 'Asal' : 'Undo'}</span>
              {state.circuitUndoStack.length > 0 && (
                <span className="font-mono-code text-[10px] text-teal-600 dark:text-teal-300">
                  ({state.circuitUndoStack.length})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={redoCircuit}
              disabled={!canRedoCircuit}
              title={
                canRedoCircuit
                  ? `${isMs ? 'Buat Semula' : 'Redo'}: ${state.circuitRedoStack[state.circuitRedoStack.length - 1]?.actionLabel ?? (isMs ? 'Tindakan' : 'Action')} (Ctrl+Y)`
                  : isMs
                  ? 'Tiada sejarah Buat Semula (Ctrl+Y)'
                  : 'Nothing to Redo (Ctrl+Y)'
              }
              aria-label={isMs ? 'Buat Semula breadboard' : 'Redo breadboard action'}
              className="h-7 px-2 bg-[var(--ide-panel-surface)] border-y border-r border-[var(--ide-border-subtle)] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span>{isMs ? 'Semula' : 'Redo'}</span>
              {state.circuitRedoStack.length > 0 && (
                <span className="font-mono-code text-[10px] text-amber-600 dark:text-amber-300">
                  ({state.circuitRedoStack.length})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowHistoryPopover((v) => !v)}
              aria-pressed={showHistoryPopover}
              title={isMs ? 'Lihat sejarah arahan penempatan & pendawaian' : 'View placement & wiring command history'}
              aria-label={isMs ? 'Sejarah Arahan Litar' : 'Circuit Command History'}
              className={`h-7 px-1.5 rounded-r-md border-y border-r text-[11px] font-semibold flex items-center gap-0.5 cursor-pointer transition-colors ${
                showHistoryPopover
                  ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
                  : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>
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
                    setEditingPropsCompId(selectedComp.instanceId);
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 font-semibold text-teal-600 dark:text-teal-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Sifat Komponen' : 'Properties'}</span>
                </button>
                <div className="my-1 border-t border-[var(--ide-border-subtle)]" />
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
                <button
                  type="button"
                  onClick={() => {
                    snapComponentToHole(selectedComp.instanceId, { gridPitch: snapGridPitch });
                    setShowCompMenu(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <Grid3x3 className="w-3.5 h-3.5 text-teal-500" />
                  <span>{isMs ? 'Sejajar ke Grid' : 'Snap to Grid'}</span>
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

        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportCircuitPng()}
            disabled={isExportingPng}
            title={
              isMs
                ? 'Eksport litar breadboard semasa sebagai imej PNG resolusi tinggi'
                : 'Export current 2D breadboard wiring diagram as high-resolution PNG'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
              pngExportSuccess
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
            }`}
          >
            {pngExportSuccess ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            <span>{pngExportSuccess ? (isMs ? 'Dieksport' : 'Saved PNG') : 'PNG'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportWiringJson}
            title={
              isMs
                ? 'Eksport rajah pendawaian breadboard semasa sebagai fail JSON'
                : 'Export current breadboard wiring diagram as JSON file'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              jsonExportSuccess
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-amber-500'
            }`}
          >
            {jsonExportSuccess ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <FileJson className="w-3.5 h-3.5" />
            )}
            <span>{jsonExportSuccess ? (isMs ? 'Disimpan' : 'Saved') : 'JSON'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowExportConfig(true)}
            title={
              isMs
                ? 'Konfigurasi Eksport Lanjutan (Resolusi PNG, DPI & Format JSON)'
                : 'Advanced Export Config (PNG Resolution, DPI & JSON Format)'
            }
            aria-label={isMs ? 'Tetapan Eksport' : 'Export Settings'}
            className="h-7 w-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-slate-600 dark:text-slate-300 hover:border-sky-500 hover:text-sky-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <SimulatorMoreMenu />
        </div>
        </div>
        {canScroll2dRight && (
          <button
            type="button"
            onClick={() => toolbar2dRef.current?.scrollBy({ left: 200, behavior: 'smooth' })}
            title={isMs ? 'Tatal bar alat ke kanan' : 'Scroll toolbar right'}
            aria-label="Scroll 2D toolbar right"
            className="h-7 w-6 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Contextual Banners */}
      {state.netlist.shortCircuitDetected && (
        <div className="shrink-0 px-3 py-1 bg-rose-500/20 border-b border-rose-500/40 text-rose-500 text-xs font-semibold flex items-center gap-2">
          <Zap className="w-4 h-4 shrink-0" />
          <span>{t.shortCircuitWarning}</span>
        </div>
      )}

      {uncertainConnections.length > 0 && (
        <div className="shrink-0 bg-amber-500/12 border-b border-amber-500/35 text-xs">
          <div className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>
                {isMs
                  ? `Auto Circuit Builder: ${uncertainConnections.length} sambungan/komponen tidak pasti untuk disemak.`
                  : `Auto Circuit Builder: ${uncertainConnections.length} uncertain connection(s) need user review.`}
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setUncertainDrawerOpen((v) => !v)}
                className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
              >
                {uncertainDrawerOpen
                  ? isMs
                    ? 'Tutup Semakan'
                    : 'Hide Review'
                  : isMs
                  ? 'Semak Sambungan'
                  : 'Review Connections'}
              </button>
              <button
                type="button"
                onClick={dismissAllUncertainConnections}
                className="px-2 py-0.5 rounded border border-amber-500/40 text-amber-700 dark:text-amber-200 hover:bg-amber-500/15 font-semibold cursor-pointer"
              >
                {isMs ? 'Sahkan Semua' : 'Confirm All'}
              </button>
            </div>
          </div>

          {uncertainDrawerOpen && (
            <div className="px-3 pb-2.5 pt-1 max-h-48 overflow-y-auto space-y-1.5 border-t border-amber-500/25">
              {uncertainConnections.map((u) => (
                <div
                  key={u.id}
                  className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-wrap items-start justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-mono-code text-[10px]">
                        Pin {u.pin}
                      </span>
                      <span className="text-[11px]">{u.componentLabel}</span>
                      {u.lineNumber !== null && (
                        <button
                          type="button"
                          onClick={() => jumpToCodeLine(u.lineNumber!)}
                          className="text-[10px] font-mono-code text-sky-500 hover:underline cursor-pointer"
                        >
                          {isMs ? `Baris ${u.lineNumber}` : `Line ${u.lineNumber}`}
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {isMs ? u.reasonMs : u.reasonEn}
                    </p>
                    {u.alternatives.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="text-[10px] text-slate-500">
                          {isMs ? 'Tukar kepada:' : 'Swap to:'}
                        </span>
                        {u.alternatives.map((alt) => (
                          <button
                            key={alt.defId}
                            type="button"
                            onClick={() => replaceUncertainComponent(u.id, alt.defId)}
                            className="px-1.5 py-0.5 rounded border border-[var(--ide-border-subtle)] hover:border-[var(--ide-accent)] text-[10px] font-semibold cursor-pointer"
                          >
                            {alt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissUncertainConnection(u.id)}
                    title={isMs ? 'Sahkan sambungan ini' : 'Confirm this connection'}
                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Check className="w-3 h-3" />
                    <span>{isMs ? 'Sah' : 'Confirm'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(wiringFromRef || wireMode) && (
        <div className="shrink-0 px-3 py-1 bg-amber-500/20 border-b border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0 truncate">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
              style={{ backgroundColor: selectedWireColor }}
            />
            {wiringFromRef ? (
              <span className="truncate">
                {autoConnectMode
                  ? isMs
                    ? 'Auto-Sambung: klik pin kedua untuk sambung wayar dari'
                    : 'Auto-Connect: click destination point to wire from'
                  : t.wiringActive}{' '}
                <strong className="font-mono-code">{formatPinRefLabel(wiringFromRef)}</strong>
                {hoveredRef && hoveredRef !== wiringFromRef ? (
                  <>
                    {' → '}
                    <strong className="font-mono-code">{formatPinRefLabel(hoveredRef)}</strong>
                  </>
                ) : null}
              </span>
            ) : (
              <span className="truncate">
                {isMs
                  ? 'Alat Wayar Aktif: klik mana-mana dua lubang breadboard atau pin untuk sambung wayar.'
                  : 'Wire Tool Active: click any two breadboard holes or pins to create a colored wire.'}
              </span>
            )}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {wiringFromRef && (
              <button
                type="button"
                onClick={() => {
                  setWiringFromRef(null);
                  setWiringCursorWorld(null);
                }}
                className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 font-semibold cursor-pointer"
              >
                {t.cancelWire}
              </button>
            )}
            {wireMode && (
              <button
                type="button"
                onClick={() => {
                  setWireMode(false);
                  setWiringFromRef(null);
                  setWiringCursorWorld(null);
                }}
                className="px-2 py-0.5 rounded bg-slate-900/20 hover:bg-slate-900/35 font-semibold cursor-pointer"
              >
                {isMs ? 'Selesai' : 'Done'}
              </button>
            )}
          </div>
        </div>
      )}

      {wireInspectorMode && (
        <div className="shrink-0 px-3 py-1 bg-yellow-400/15 border-b border-yellow-400/40 text-yellow-700 dark:text-yellow-300 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 truncate">
            <ScanSearch className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isMs
                ? 'Pemeriksa Wayar Aktif: klik mana-mana wayar untuk sorot laluan kuning dan papar koordinat pin mula & tujuan.'
                : 'Wiring Inspector Active: click any wire to highlight its trace in yellow and inspect start/end pin coordinates.'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setWireInspectorMode(false);
              setInspectorCallout(null);
            }}
            className="px-2 py-0.5 rounded bg-slate-900/20 hover:bg-slate-900/35 font-semibold cursor-pointer shrink-0"
          >
            {isMs ? 'Selesai' : 'Done'}
          </button>
        </div>
      )}

      {noteMode && (
        <div className="shrink-0 px-3 py-1 bg-amber-400/20 border-b border-amber-400/40 text-amber-700 dark:text-amber-300 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 truncate">
            <StickyNote className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isMs
                ? 'Alat Nota Aktif: klik di mana-mana kanvas untuk meletakkan nota lekat (tahan Shift untuk banyak nota).'
                : 'Note Tool Active: click anywhere on the canvas to drop a sticky note (hold Shift for multiple).'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setNoteMode(false)}
            className="px-2 py-0.5 rounded bg-slate-900/20 hover:bg-slate-900/35 font-semibold cursor-pointer shrink-0"
          >
            {isMs ? 'Batal' : 'Cancel'}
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

        {marqueeMode && (
          <div className="shrink-0 px-3 py-1 bg-sky-500/15 border-b border-sky-500/35 text-sky-600 dark:text-sky-300 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 truncate">
              <BoxSelect className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isMs
                  ? 'Mod Pilih Blok: seret kotak di atas beberapa komponen untuk kumpul atau alih sebagai satu blok.'
                  : 'Box Select Active: drag a rectangle around components to group or move them as a single block.'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setMarqueeMode(false);
                setMarqueeRectWorld(null);
              }}
              className="px-2 py-0.5 rounded bg-slate-900/20 hover:bg-slate-900/35 font-semibold cursor-pointer shrink-0"
            >
              {isMs ? 'Selesai' : 'Done'}
            </button>
          </div>
        )}

        {/* Canvas + Component Palette Drawer */}
      <div
        ref={containerRef}
        onDragEnter={handleCanvasDragEnter}
        onDragOver={handleCanvasDragOver}
        onDragLeave={handleCanvasDragLeave}
        onDrop={handleCanvasDrop}
        className="relative flex-1 min-h-0 overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          tabIndex={0}
          onMouseDown={(e) => {
            if (e.button === 1) e.preventDefault();
          }}
          onPointerEnter={() => {
            isPointerInsideCanvasRef.current = true;
          }}
          onPointerLeave={() => {
            isPointerInsideCanvasRef.current = false;
            setWiringCursorWorld(null);
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onDoubleClick={handleDoubleClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onContextMenu={handleContextMenu}
          className={`w-full h-full block touch-none focus:outline-none ${
            isPanning
              ? 'cursor-grabbing'
              : panMode || spacePanActive
              ? 'cursor-grab'
              : hoveredNoteResize
              ? 'cursor-nwse-resize'
              : activeHandle === 'rotate' || hoveredHandle === 'rotate'
              ? 'cursor-grab'
              : activeHandle === 'nw' || activeHandle === 'se' || hoveredHandle === 'nw' || hoveredHandle === 'se'
              ? 'cursor-nwse-resize'
              : activeHandle === 'ne' || activeHandle === 'sw' || hoveredHandle === 'ne' || hoveredHandle === 'sw'
              ? 'cursor-nesw-resize'
              : hoveredRef || (wireInspectorMode && hoveredWireId)
              ? 'cursor-pointer'
              : marqueeMode
              ? 'cursor-crosshair'
              : wireInspectorMode
              ? 'cursor-crosshair'
              : 'cursor-crosshair'
          }`}
        />

        {/* Undo / Redo Command History Popover */}
        {showHistoryPopover && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-2 right-2 z-40 w-72 max-h-80 flex flex-col rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
              <span className="font-bold flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-teal-500" />
                <span>{isMs ? 'Sejarah Arahan Litar' : 'Command History'}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowHistoryPopover(false)}
                aria-label={isMs ? 'Tutup sejarah' : 'Close history'}
                className="w-5 h-5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800/70 font-bold text-slate-400 cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {state.circuitRedoStack.length > 0 && (
                <div className="space-y-0.5 pb-1 border-b border-[var(--ide-border-subtle)]">
                  <div className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                    {isMs ? 'Buat Semula (Redo)' : 'Redo Stack'}
                  </div>
                  {[...state.circuitRedoStack].reverse().slice(0, 8).map((entry, idx) => (
                    <button
                      key={`redo_${idx}`}
                      type="button"
                      onClick={() => {
                        redoCircuitSteps(idx + 1);
                        setShowHistoryPopover(false);
                      }}
                      className="w-full px-2 py-1 rounded-md text-left hover:bg-amber-500/15 flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <Redo2 className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="truncate">{entry.actionLabel || (isMs ? 'Tindakan litar' : 'Circuit edit')}</span>
                      </span>
                      <span className="text-[10px] font-mono-code text-slate-400 shrink-0">
                        {entry.components.length}c · {entry.wires.length}w
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="px-2 py-1 rounded-md bg-teal-500/12 border border-teal-500/30 font-semibold text-teal-700 dark:text-teal-300 flex items-center justify-between gap-2">
                <span>{isMs ? 'Keadaan Semasa' : 'Current State'}</span>
                <span className="font-mono-code text-[10px]">
                  {state.components.length}c · {state.wires.length}w
                </span>
              </div>

              {state.circuitUndoStack.length === 0 ? (
                <div className="px-2 py-3 text-center text-[11px] text-slate-500">
                  {isMs ? 'Belum ada perubahan direkodkan.' : 'No placement or wiring history yet.'}
                </div>
              ) : (
                <div className="space-y-0.5 pt-0.5">
                  <div className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {isMs ? 'Buat Asal (Undo)' : 'Undo Stack'}
                  </div>
                  {[...state.circuitUndoStack].reverse().slice(0, 15).map((entry, idx) => (
                    <button
                      key={`undo_${idx}`}
                      type="button"
                      onClick={() => {
                        undoCircuitSteps(idx + 1);
                        setShowHistoryPopover(false);
                      }}
                      className="w-full px-2 py-1 rounded-md text-left hover:bg-teal-500/15 flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <Undo2 className="w-3 h-3 text-teal-500 shrink-0" />
                        <span className="truncate">{entry.actionLabel || (isMs ? 'Tindakan litar' : 'Circuit edit')}</span>
                      </span>
                      <span className="text-[10px] font-mono-code text-slate-400 shrink-0">
                        {entry.components.length}c · {entry.wires.length}w
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Desktop Right-Click Context Menu */}
        {contextMenu && (
          <div
            style={{
              left: Math.max(8, Math.min(contextMenu.x, Math.max(8, canvasSize.w - 205))),
              top: Math.max(8, Math.min(contextMenu.y, Math.max(8, canvasSize.h - 260))),
            }}
            className="absolute z-30 w-48 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-xl py-1 text-xs"
          >
            {contextMenu.compId && (
              <>
                {(canGroupSelection || activeGroupId) && (
                  <>
                    {canGroupSelection && (
                      <button
                        type="button"
                        onClick={() => {
                          groupComponents(activeSelectedComps.map((c) => c.instanceId));
                          setContextMenu(null);
                        }}
                        className="w-full px-3 py-1.5 text-left font-semibold text-emerald-600 dark:text-emerald-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                      >
                        <Group className="w-3.5 h-3.5" />
                        <span>
                          {isMs
                            ? `Kumpul Blok (${activeSelectedComps.length})`
                            : `Group Block (${activeSelectedComps.length})`}
                        </span>
                      </button>
                    )}
                    {activeGroupId && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            wireGroupBlock(activeGroupId, {
                              connectPower: true,
                              connectSignals: true,
                              wireColor: selectedWireColor,
                            });
                            setContextMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left font-semibold text-teal-600 dark:text-teal-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                        >
                          <PlugZap className="w-3.5 h-3.5" />
                          <span>{isMs ? 'Wayar Blok Automatik' : 'Wire Group Block'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const ids = duplicateComponentGroup(activeGroupId);
                            if (ids.length > 0) {
                              setSelectedCompIds(ids);
                              setSelectedCompId(ids[0]);
                            }
                            setContextMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                        >
                          <CopyPlus className="w-3.5 h-3.5 text-teal-500" />
                          <span>{isMs ? 'Pendua Blok' : 'Duplicate Block'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            ungroupComponents(activeGroupId);
                            setContextMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left text-amber-600 dark:text-amber-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                        >
                          <Ungroup className="w-3.5 h-3.5" />
                          <span>{isMs ? 'Pisah Blok' : 'Ungroup Block'}</span>
                        </button>
                      </>
                    )}
                    <div className="my-1 border-t border-[var(--ide-border-subtle)]" />
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingPropsCompId(contextMenu.compId!);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left font-semibold text-teal-600 dark:text-teal-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Sifat...' : 'Properties...'}</span>
                </button>
                <div className="my-1 border-t border-[var(--ide-border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    copyComponent(contextMenu.compId!);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <ClipboardCopy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cutComponent(contextMenu.compId!);
                    clearCompSelection();
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <Scissors className="w-3.5 h-3.5 text-slate-400" />
                  <span>Cut</span>
                </button>
                <button
                  type="button"
                  disabled={!state.clipboardComponent}
                  onClick={() => {
                    const id = pasteComponentAt(contextMenu.worldX, contextMenu.worldY);
                    if (id) {
                      setSelectedCompId(id);
                      setSelectedCompIds([id]);
                    }
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left disabled:opacity-40 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-slate-400" />
                  <span>Paste</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = duplicateComponent(contextMenu.compId!);
                    if (id) {
                      setSelectedCompId(id);
                      setSelectedCompIds([id]);
                    }
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <CopyPlus className="w-3.5 h-3.5 text-slate-400" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rotateComponent(contextMenu.compId!);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <RotateCw className="w-3.5 h-3.5 text-slate-400" />
                  <span>{t.rotateComponent}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    snapComponentToHole(contextMenu.compId!, { gridPitch: snapGridPitch });
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <Grid3x3 className="w-3.5 h-3.5 text-teal-500" />
                  <span>{isMs ? 'Sejajar ke Grid' : 'Snap to Grid'}</span>
                </button>
                <div className="my-1 border-t border-[var(--ide-border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    if (activeGroupId) {
                      removeComponentGroup(activeGroupId);
                    } else {
                      removeComponent(contextMenu.compId!);
                    }
                    clearCompSelection();
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-rose-500 hover:bg-rose-500/15 cursor-pointer flex items-center gap-2 font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {activeGroupId
                      ? isMs
                        ? 'Padam Blok'
                        : 'Delete Block'
                      : isMs
                      ? 'Padam'
                      : t.removeComponent}
                  </span>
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
            {contextMenu.noteId && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const id = contextMenu.noteId!;
                    setContextMenu(null);
                    openNoteEditor(id);
                  }}
                  className="w-full px-3 py-1.5 text-left font-semibold text-amber-600 dark:text-amber-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Edit Nota' : 'Edit Note'}</span>
                </button>
                <div className="px-3 py-1.5 flex items-center gap-1.5">
                  {STICKY_NOTE_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={isMs ? opt.labelMs : opt.labelEn}
                      onClick={() => {
                        updateNote(contextMenu.noteId!, { color: opt.id });
                        setContextMenu(null);
                      }}
                      style={{ backgroundColor: opt.bgHex, borderColor: opt.borderHex }}
                      className="w-4 h-4 rounded-full border cursor-pointer hover:scale-110 transition-transform"
                    />
                  ))}
                </div>
                <div className="my-1 border-t border-[var(--ide-border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    removeNote(contextMenu.noteId!);
                    setSelectedNoteId(null);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                >
                  {isMs ? 'Padam Nota' : 'Delete Note'}
                </button>
              </>
            )}
            {!contextMenu.compId && !contextMenu.wireId && !contextMenu.noteId && (
              <>
                {state.clipboardComponent && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = pasteComponentAt(contextMenu.worldX, contextMenu.worldY);
                      if (id) setSelectedCompId(id);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left font-semibold text-sky-600 dark:text-sky-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Tampal (Paste) Di Sini' : 'Paste Here'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const id = addNote(contextMenu.worldX - 74, contextMenu.worldY - 38, '', 'AMBER');
                    setContextMenu(null);
                    setSelectedNoteId(id);
                    setEditingNoteId(id);
                    setEditingNoteDraft('');
                  }}
                  className="w-full px-3 py-1.5 text-left font-semibold text-amber-600 dark:text-amber-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <StickyNote className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Tambah Nota Di Sini' : 'Add Sticky Note Here'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    void handleExportCircuitPng();
                  }}
                  className="w-full px-3 py-1.5 text-left font-medium text-teal-600 dark:text-teal-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Eksport Litar (PNG)' : 'Export Circuit (PNG)'}</span>
                </button>
                <div className="my-1 border-t border-[var(--ide-border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    returnToMainWorkspace();
                  }}
                  className="w-full px-3 py-1.5 text-left font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer flex items-center gap-2"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Kembali ke Kod + Simulator' : 'Return to Code + Simulator'}</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Selected Wire Origin -> Destination Quick Bar */}
        {selectedWire && !inspectorCallout && (() => {
          const fromLabel = formatPinRefLabel(selectedWire.fromRef);
          const toLabel = formatPinRefLabel(selectedWire.toRef);
          const netInfo = state.netlist.getRefInfo(selectedWire.fromRef);
          return (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[94%] flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-full bg-[var(--ide-panel-surface)] border border-yellow-400/60 shadow-lg text-xs">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                style={{ backgroundColor: selectedWire.color }}
              />
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {isMs ? 'Dari:' : 'From:'}
                </span>
                <strong className="font-mono-code text-slate-900 dark:text-slate-100 truncate">
                  {fromLabel}
                </strong>
                <span className="text-yellow-500 font-bold">→</span>
                <span className="text-sky-600 dark:text-sky-400 font-semibold">
                  {isMs ? 'Ke:' : 'To:'}
                </span>
                <strong className="font-mono-code text-slate-900 dark:text-slate-100 truncate">
                  {toLabel}
                </strong>
              </span>
              {netInfo.connected && (
                <span
                  className={`px-1.5 py-0.5 rounded-full font-mono-code text-[10px] font-semibold ${
                    netInfo.shortCircuit
                      ? 'bg-rose-500/20 text-rose-500'
                      : 'bg-teal-500/15 text-teal-600 dark:text-teal-300'
                  }`}
                >
                  {netInfo.shortCircuit
                    ? 'SHORT!'
                    : netInfo.voltage !== null
                    ? `${netInfo.voltage.toFixed(1)}V`
                    : netInfo.netId}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  removeWire(selectedWire.id);
                  setSelectedWireId(null);
                }}
                className="px-2 py-0.5 rounded-full bg-rose-500 hover:bg-rose-400 text-white font-semibold cursor-pointer"
              >
                {t.deleteWire}
              </button>
              <button
                type="button"
                onClick={() => setSelectedWireId(null)}
                aria-label={isMs ? 'Tutup info wayar' : 'Close wire info'}
                className="px-1.5 py-0.5 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-400 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>
          );
        })()}

        {/* Transient Wiring Inspector Callout Overlay */}
        {inspectorCallout && (() => {
          const w = state.wires.find((item) => item.id === inspectorCallout.wireId);
          if (!w) return null;
          const fromDesc = describeWireEndpoint(w.fromRef);
          const toDesc = describeWireEndpoint(w.toRef);
          const netInfo = state.netlist.getRefInfo(w.fromRef);
          const screenX = inspectorCallout.worldX * zoom + pan.x;
          const screenY = inspectorCallout.worldY * zoom + pan.y;
          const cardW = 286;
          const cardH = 200;
          const left = Math.max(10, Math.min(screenX + 12, Math.max(10, canvasSize.w - cardW - 10)));
          const top = Math.max(10, Math.min(screenY - cardH / 2, Math.max(10, canvasSize.h - cardH - 10)));

          return (
            <div
              style={{ left, top, width: cardW }}
              onClick={(e) => e.stopPropagation()}
              className="absolute z-40 rounded-xl border border-yellow-400/75 bg-[var(--ide-panel-surface)] shadow-2xl overflow-hidden text-xs"
            >
              <div className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
                <div className="flex items-center gap-2 min-w-0">
                  <ScanSearch className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                    style={{ backgroundColor: w.color }}
                  />
                  <span className="font-bold truncate">
                    {isMs ? 'Pemeriksa Wayar' : 'Wiring Inspector'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono-code text-[10px] font-semibold ${
                      netInfo.shortCircuit
                        ? 'bg-rose-500/20 text-rose-500'
                        : netInfo.connected
                        ? 'bg-teal-500/15 text-teal-600 dark:text-teal-300'
                        : 'bg-slate-500/15 text-slate-400'
                    }`}
                  >
                    {netInfo.shortCircuit
                      ? 'SHORT!'
                      : netInfo.connected
                      ? netInfo.voltage !== null
                        ? `${netInfo.voltage.toFixed(1)}V · ${netInfo.netId}`
                        : netInfo.netId
                      : 'NC'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectorCallout(null)}
                    aria-label={isMs ? 'Tutup panggilan' : 'Close callout'}
                    className="w-5 h-5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-400 font-bold flex items-center justify-center cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="p-2.5 space-y-2">
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/8 px-2.5 py-1.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      {isMs ? 'Mula (Asal)' : 'Start Pin'}
                    </span>
                    <span className="font-mono-code text-[10px] text-slate-500 dark:text-slate-400">
                      {fromDesc.coords}
                    </span>
                  </div>
                  <div className="font-mono-code font-bold text-slate-900 dark:text-slate-100 truncate">
                    {fromDesc.title}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                    {fromDesc.subtitle}
                  </div>
                </div>

                <div className="rounded-lg border border-sky-500/35 bg-sky-500/8 px-2.5 py-1.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                      {isMs ? 'Tujuan (Akhir)' : 'End Pin'}
                    </span>
                    <span className="font-mono-code text-[10px] text-slate-500 dark:text-slate-400">
                      {toDesc.coords}
                    </span>
                  </div>
                  <div className="font-mono-code font-bold text-slate-900 dark:text-slate-100 truncate">
                    {toDesc.title}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                    {toDesc.subtitle}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      removeWire(w.id);
                      setInspectorCallout(null);
                      setSelectedWireId(null);
                    }}
                    className="px-2 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 font-semibold cursor-pointer flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{t.deleteWire}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectorCallout(null)}
                    className="px-2.5 py-1 rounded-md bg-yellow-400/20 hover:bg-yellow-400/30 text-yellow-700 dark:text-yellow-300 font-semibold cursor-pointer"
                  >
                    {isMs ? 'Tutup' : 'Close'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Selected Sticky Note Quick Bar */}
        {selectedNote && !editingNote && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[94%] overflow-x-auto no-scrollbar flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] shadow-lg text-xs">
            <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <div className="flex items-center gap-1">
              {STICKY_NOTE_COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={isMs ? opt.labelMs : opt.labelEn}
                  onClick={() => updateNote(selectedNote.id, { color: opt.id })}
                  style={{ backgroundColor: opt.bgHex, borderColor: opt.borderHex }}
                  className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                    selectedNote.color === opt.id ? 'ring-2 ring-teal-400 scale-110' : 'opacity-85 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => openNoteEditor(selectedNote.id)}
              className="px-2 py-0.5 rounded-full bg-teal-600 hover:bg-teal-500 text-white font-semibold cursor-pointer flex items-center gap-1"
            >
              <Pencil className="w-3 h-3" />
              <span>{isMs ? 'Edit' : 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                removeNote(selectedNote.id);
                setSelectedNoteId(null);
              }}
              className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-semibold cursor-pointer"
            >
              {isMs ? 'Padam' : 'Delete'}
            </button>
          </div>
        )}

        {/* Inline Floating Sticky Note Editor */}
        {editingNote && (
          <div
            style={{
              left: Math.max(
                10,
                Math.min(
                  editingNote.x * zoom + pan.x,
                  Math.max(10, canvasSize.w - 256)
                )
              ),
              top: Math.max(
                10,
                Math.min(
                  editingNote.y * zoom + pan.y,
                  Math.max(10, canvasSize.h - 190)
                )
              ),
            }}
            onClick={(e) => e.stopPropagation()}
            className="absolute z-40 w-60 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
              <div className="flex items-center gap-1.5">
                <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="font-semibold text-[11px]">
                  {isMs ? 'Nota Lekat' : 'Sticky Note'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {STICKY_NOTE_COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={isMs ? opt.labelMs : opt.labelEn}
                    onClick={() => updateNote(editingNote.id, { color: opt.id })}
                    style={{ backgroundColor: opt.bgHex, borderColor: opt.borderHex }}
                    className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                      editingNote.color === opt.id ? 'ring-2 ring-teal-400 scale-110' : 'opacity-85 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="p-2.5 space-y-2">
              <textarea
                autoFocus
                rows={4}
                value={editingNoteDraft}
                onChange={(e) => setEditingNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    commitNoteEditor();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setEditingNoteId(null);
                  }
                }}
                placeholder={
                  isMs
                    ? 'Catat sambungan pin, voltan, atau logik litar...'
                    : 'Document circuit connections, pinouts, or logic...'
                }
                className="w-full rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] p-2 text-xs text-slate-900 dark:text-slate-100 resize-y focus:outline-none focus:border-teal-500"
              />
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    removeNote(editingNote.id);
                    setEditingNoteId(null);
                    setSelectedNoteId(null);
                  }}
                  className="px-2 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 font-semibold cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isMs ? 'Padam' : 'Delete'}</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingNoteId(null)}
                    className="px-2 py-1 rounded-md bg-slate-200/70 dark:bg-slate-800/70 text-[11px] cursor-pointer"
                  >
                    {isMs ? 'Batal' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={commitNoteEditor}
                    className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 text-white font-semibold cursor-pointer"
                  >
                    {isMs ? 'Simpan' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Searchable Component Library Pane with Live Artwork Preview */}
        {showPalette && (
          <ComponentLibraryPane
            onClose={() => setShowPalette(false)}
            onDragComponentChange={(defId) => {
              draggingPaletteDefIdRef.current = defId;
              setDraggingPaletteDefId(defId);
              if (!defId) setDropPreview(null);
            }}
            onTouchDragMove={(defId, cx, cy) => {
              setDropPreview(computeDropPreview(defId, cx, cy));
            }}
            onTouchDragDrop={(defId, cx, cy) => {
              commitPaletteDropAtClient(defId, cx, cy);
            }}
          />
        )}

        {/* Smooth Zoom & Pan Inspection Controls Overlay */}
        <div className="pointer-events-none absolute bottom-3 right-3 z-20 flex flex-col items-end gap-1.5">
          {showNavOverlay ? (
            <div
              role="region"
              aria-label={isMs ? 'Kawalan Zum dan Pan Litar' : 'Circuit Zoom and Pan Controls'}
              className="pointer-events-auto rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]/92 backdrop-blur-md shadow-xl p-2 flex flex-col gap-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPanMode((v) => {
                        const next = !v;
                        if (next) {
                          setWireMode(false);
                          setWireInspectorMode(false);
                          setNoteMode(false);
                          setInspectorCallout(null);
                          setWiringFromRef(null);
                          setWiringCursorWorld(null);
                        }
                        return next;
                      });
                    }}
                    aria-pressed={panMode}
                    title={
                      isMs
                        ? 'Mod Alih / Pan (seret mana-mana bahagian kanvas)'
                        : 'Drag Pan Mode (drag anywhere across canvas)'
                    }
                    className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                      panMode
                        ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
                        : 'bg-[var(--ide-editor-bg)]/80 border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Pan' : 'Pan'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fitView(canvasSize.w, canvasSize.h, 1, true, true)}
                    title={isMs ? 'Muat Litar Ke Skrin' : 'Fit Circuit to View'}
                    className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>{isMs ? 'Muat' : 'Fit'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={toggleNavOverlay}
                  title={isMs ? 'Kecilkan kawalan zum & pan' : 'Minimize zoom & pan overlay'}
                  aria-label={isMs ? 'Kecilkan kawalan zum & pan' : 'Minimize zoom & pan overlay'}
                  className="h-7 w-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 text-slate-500 hover:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                {/* Smooth Directional Pan Pad */}
                <div
                  className="grid grid-cols-3 gap-0.5 shrink-0"
                  role="group"
                  aria-label={isMs ? 'Pad arah pan lancar' : 'Smooth directional pan pad'}
                >
                  <span />
                  <button
                    type="button"
                    onClick={() => panByScreenDelta(0, 110, true)}
                    title={isMs ? 'Pan ke atas' : 'Pan up'}
                    aria-label={isMs ? 'Pan ke atas' : 'Pan up'}
                    className="w-7 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 hover:text-teal-500 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <span />

                  <button
                    type="button"
                    onClick={() => panByScreenDelta(110, 0, true)}
                    title={isMs ? 'Pan ke kiri' : 'Pan left'}
                    aria-label={isMs ? 'Pan ke kiri' : 'Pan left'}
                    className="w-7 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 hover:text-teal-500 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => centerView(canvasSize.w, canvasSize.h, true)}
                    title={isMs ? 'Tengahkan litar' : 'Center circuit'}
                    aria-label={isMs ? 'Tengahkan litar' : 'Center circuit'}
                    className="w-7 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 hover:text-teal-500 text-teal-600 dark:text-teal-400 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => panByScreenDelta(-110, 0, true)}
                    title={isMs ? 'Pan ke kanan' : 'Pan right'}
                    aria-label={isMs ? 'Pan ke kanan' : 'Pan right'}
                    className="w-7 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 hover:text-teal-500 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  <span />
                  <button
                    type="button"
                    onClick={() => panByScreenDelta(0, -110, true)}
                    title={isMs ? 'Pan ke bawah' : 'Pan down'}
                    aria-label={isMs ? 'Pan ke bawah' : 'Pan down'}
                    className="w-7 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 hover:text-teal-500 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <span />
                </div>

                {/* Smooth Zoom Slider & Preset Controls */}
                <div className="flex flex-col gap-1.5 min-w-[136px]">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        zoomAtScreenPoint(canvasSize.w / 2, canvasSize.h / 2, 0.82, true)
                      }
                      title={isMs ? 'Zum keluar lancar' : 'Smooth zoom out'}
                      aria-label={isMs ? 'Zum keluar lancar' : 'Smooth zoom out'}
                      className="w-7 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 hover:text-teal-500 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setZoomPctSmooth(100, true)}
                      title={isMs ? 'Tetapkan zum 100%' : 'Reset zoom to 100%'}
                      className="flex-1 h-7 px-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 font-mono-code tabular-nums text-[11px] font-semibold text-slate-700 dark:text-slate-200 text-center cursor-pointer transition-colors"
                    >
                      {Math.round(zoom * 100)}%
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        zoomAtScreenPoint(canvasSize.w / 2, canvasSize.h / 2, 1.22, true)
                      }
                      title={isMs ? 'Zum masuk lancar' : 'Smooth zoom in'}
                      aria-label={isMs ? 'Zum masuk lancar' : 'Smooth zoom in'}
                      className="w-7 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/80 hover:border-teal-500 hover:text-teal-500 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <input
                    type="range"
                    min={30}
                    max={400}
                    step={5}
                    value={Math.min(400, Math.max(30, Math.round(zoom * 100)))}
                    onChange={(e) => setZoomPctSmooth(Number(e.target.value), false)}
                    aria-label={isMs ? 'Pelaras zum kanvas' : 'Canvas zoom slider'}
                    className="w-full h-1.5 accent-teal-500 cursor-pointer"
                  />

                  <div className="flex items-center justify-between gap-1">
                    {[0.75, 1, 1.5, 2].map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => fitView(canvasSize.w, canvasSize.h, mult, true, true)}
                        className="flex-1 h-6 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/75 hover:border-teal-500 hover:text-teal-500 font-mono-code text-[10px] text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
                      >
                        {mult}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]/92 backdrop-blur-md shadow-lg p-1">
              <button
                type="button"
                onClick={() =>
                  zoomAtScreenPoint(canvasSize.w / 2, canvasSize.h / 2, 0.85, true)
                }
                title={isMs ? 'Zum keluar' : 'Zoom out'}
                aria-label={isMs ? 'Zum keluar' : 'Zoom out'}
                className="w-7 h-7 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800/60 flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleNavOverlay}
                title={isMs ? 'Buka kawalan zum & pan' : 'Expand zoom & pan controls'}
                className="h-7 px-2 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800/60 font-mono-code tabular-nums text-[11px] font-semibold text-teal-600 dark:text-teal-300 cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  zoomAtScreenPoint(canvasSize.w / 2, canvasSize.h / 2, 1.18, true)
                }
                title={isMs ? 'Zum masuk' : 'Zoom in'}
                aria-label={isMs ? 'Zum masuk' : 'Zoom in'}
                className="w-7 h-7 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800/60 flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Multi-Component Selection / Grouped Block Controls & Pin Bus Wiring */}
      {activeSelectedComps.length >= 2 && (
        <div className="shrink-0 max-h-40 overflow-auto border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] px-3 py-2 space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Group className="w-4 h-4 text-teal-500 shrink-0" />
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {activeGroupId
                  ? `${activeGroupLabel} · ${activeSelectedComps.length} ${isMs ? 'Komponen' : 'Parts'}`
                  : `${activeSelectedComps.length} ${isMs ? 'Komponen Dipilih' : 'Components Selected'}`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {canGroupSelection && (
                <button
                  type="button"
                  onClick={() => groupComponents(activeSelectedComps.map((c) => c.instanceId))}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Group className="w-3 h-3" />
                  <span>{isMs ? 'Kumpul Sebagai Blok' : 'Group as Block'}</span>
                </button>
              )}
              {activeGroupId && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      wireGroupBlock(activeGroupId, {
                        connectPower: true,
                        connectSignals: true,
                        wireColor: selectedWireColor,
                      })
                    }
                    className="px-2.5 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <PlugZap className="w-3 h-3" />
                    <span>{isMs ? 'Auto-Wayar Blok' : 'Auto-Wire Block'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      wireGroupBlock(activeGroupId, {
                        connectPower: true,
                        connectSignals: false,
                      })
                    }
                    className="px-2 py-1 rounded bg-slate-200/75 dark:bg-slate-800/75 hover:border-teal-500 border border-[var(--ide-border-subtle)] text-[11px] font-medium cursor-pointer"
                  >
                    <span>{isMs ? 'Wayar Kuasa Sahaja' : 'Wire Power Bus'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ids = duplicateComponentGroup(activeGroupId);
                      if (ids.length > 0) {
                        setSelectedCompIds(ids);
                        setSelectedCompId(ids[0]);
                      }
                    }}
                    className="px-2 py-1 rounded bg-slate-200/75 dark:bg-slate-800/75 hover:border-teal-500 border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <CopyPlus className="w-3 h-3" />
                    <span>{isMs ? 'Pendua Blok' : 'Duplicate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ungroupComponents(activeGroupId)}
                    className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Ungroup className="w-3 h-3" />
                    <span>{isMs ? 'Pisah' : 'Ungroup'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() =>
                  snapComponentsBlockToGrid(
                    activeSelectedComps.map((c) => c.instanceId),
                    selectedCompId ?? undefined,
                    snapGridPitch
                  )
                }
                className="px-2 py-1 rounded bg-slate-200/75 dark:bg-slate-800/75 border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Grid3x3 className="w-3 h-3 text-teal-500" />
                <span>{isMs ? 'Sejajar Blok' : 'Snap Block'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  removeComponentGroup(activeSelectedComps.map((c) => c.instanceId));
                  clearCompSelection();
                }}
                className="px-2 py-1 rounded bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>{isMs ? 'Padam' : 'Delete'}</span>
              </button>
            </div>
          </div>

          {activeGroupId && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10.5px] font-semibold text-slate-500">
                {isMs ? 'Klik pin untuk sambung wayar blok:' : 'Click block pin to start wire:'}
              </span>
              {activeSelectedComps.flatMap((comp) => {
                const def = state.definitions.find((d) => d.id === comp.defId);
                if (!def) return [];
                const designator = componentLabelMap.get(comp.instanceId) || def.name;
                return def.pins.map((p) => {
                  const ref = `${comp.instanceId}:${p.name}`;
                  const info = state.netlist.getRefInfo(ref);
                  const isStart = wiringFromRef === ref;
                  return (
                    <button
                      key={ref}
                      type="button"
                      onClick={() => {
                        setWireMode(true);
                        setWiringFromRef(ref);
                      }}
                      title={
                        info.connected
                          ? `${designator}:${p.name} (${info.netId})`
                          : isMs
                          ? `Mula wayar dari ${designator}:${p.name}`
                          : `Start wire from ${designator}:${p.name}`
                      }
                      className={`px-1.5 py-0.5 rounded font-mono-code text-[10px] border cursor-pointer transition-colors ${
                        isStart
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : info.connected
                          ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                          : 'bg-[var(--ide-panel-surface)] border-teal-500/40 text-teal-600 dark:text-teal-300 hover:bg-teal-500/15'
                      }`}
                    >
                      {designator}:{p.name}
                    </button>
                  );
                });
              })}
            </div>
          )}
        </div>
      )}

      {/* Bottom Component Properties & Live Pin Status Inspector */}
      {selectedComp && selectedDef && activeSelectedComps.length <= 1 && (
        <div className="shrink-0 max-h-48 overflow-auto border-t border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] px-3 py-2 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {isMs ? selectedDef.nameMs : selectedDef.name}
              </span>
              <span className="ml-2 font-mono-code text-[11px] text-slate-500">
                ({selectedComp.runtimeState.currentMa.toFixed(1)} mA)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800/60 font-mono-code text-[10.5px] text-slate-600 dark:text-slate-300">
                {Math.round(((selectedComp.rotation ?? 0) % 360 + 360) % 360)}° ·{' '}
                {Math.round((selectedComp.scale ?? 1) * 100)}%
              </span>
              {((selectedComp.rotation ?? 0) % 360 !== 0 || Math.abs((selectedComp.scale ?? 1) - 1) > 0.01) && (
                <button
                  type="button"
                  onClick={() =>
                    transformComponent(selectedComp.instanceId, {
                      rotation: 0,
                      scale: 1,
                      snapIfAligned: true,
                    })
                  }
                  title={isMs ? 'Set semula saiz & sudut' : 'Reset size & rotation'}
                  className="px-2 py-1 rounded bg-slate-200/70 dark:bg-slate-800/70 hover:bg-slate-300/70 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isMs ? 'Set Semula' : 'Reset'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingPropsCompId(selectedComp.instanceId)}
                className="px-2 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>{isMs ? 'Sifat' : 'Properties'}</span>
              </button>
              <button
                type="button"
                onClick={() => snapComponentToHole(selectedComp.instanceId, { gridPitch: snapGridPitch })}
                title={isMs ? 'Sejajarkan komponen ini ke grid / lubang' : 'Snap this component to grid / breadboard holes'}
                className="px-2 py-1 rounded bg-slate-200/70 dark:bg-slate-800/70 hover:bg-slate-300/70 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Grid3x3 className="w-3 h-3 text-teal-500" />
                <span>{isMs ? 'Snap Grid' : 'Snap Grid'}</span>
              </button>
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

          {(selectedDef.model === 'dht11' || selectedDef.model === 'dht22' || selectedDef.model === 'bme280') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
              {selectedDef.model === 'bme280' && (
                <label className="flex items-center gap-2">
                  <span className="shrink-0">
                    {Math.round(selectedComp.runtimeState.pressureHpa ?? 1013)} hPa
                  </span>
                  <input
                    type="range"
                    min={850}
                    max={1100}
                    value={Math.round(selectedComp.runtimeState.pressureHpa ?? 1013)}
                    onChange={(e) =>
                      updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                        ...rt,
                        pressureHpa: Number(e.target.value),
                      }))
                    }
                    className="flex-1 accent-purple-500"
                  />
                </label>
              )}
            </div>
          )}

          {selectedDef.model === 'soil_moisture' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">
                {isMs ? 'Kelembapan Tanah' : 'Soil Moisture'}:{' '}
                {Math.round(selectedComp.runtimeState.moisturePct ?? 45)}%
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(selectedComp.runtimeState.moisturePct ?? 45)}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    moisturePct: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-emerald-500"
              />
            </label>
          )}

          {selectedDef.model === 'mic_sound' && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 min-w-[170px] flex-1">
                <span className="shrink-0">
                  {isMs ? 'Bunyi (AO)' : 'Sound (AO)'}:{' '}
                  {Math.round(selectedComp.runtimeState.soundLevelPct ?? 25)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedComp.runtimeState.soundLevelPct ?? 25)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      soundLevelPct: val,
                    }));
                  }}
                  className="flex-1 accent-rose-500"
                />
              </label>
              <label className="flex items-center gap-2 min-w-[155px]">
                <span className="shrink-0">
                  {isMs ? 'Ambang' : 'Threshold'}:{' '}
                  {Math.round(selectedComp.runtimeState.soundThresholdPct ?? 55)}%
                </span>
                <input
                  type="range"
                  min={10}
                  max={95}
                  value={Math.round(selectedComp.runtimeState.soundThresholdPct ?? 55)}
                  onChange={(e) => {
                    const thr = Number(e.target.value);
                    updateComponentParams(selectedComp.instanceId, { soundThresholdPct: thr });
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      soundThresholdPct: thr,
                    }));
                  }}
                  className="w-24 accent-amber-500"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const prev = selectedComp.runtimeState.soundLevelPct ?? 25;
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    soundLevelPct: 92,
                  }));
                  if (micPulseTimeoutRef.current !== null) {
                    window.clearTimeout(micPulseTimeoutRef.current);
                  }
                  micPulseTimeoutRef.current = window.setTimeout(() => {
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      soundLevelPct: prev >= 85 ? 25 : prev,
                    }));
                    micPulseTimeoutRef.current = null;
                  }, 450);
                }}
                className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
              >
                {isMs ? 'Tepuk / Bunyi Kuat' : 'Clap / Spike'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setLiveMicCompId((cur) =>
                    cur === selectedComp.instanceId ? null : selectedComp.instanceId
                  )
                }
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  liveMicCompId === selectedComp.instanceId
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>
                  {liveMicCompId === selectedComp.instanceId
                    ? isMs
                      ? 'Henti Mic'
                      : 'Stop Mic'
                    : isMs
                    ? 'Mikrofon Sebenar'
                    : 'Live Mic'}
                </span>
              </button>
              {liveMicError && (
                <span className="text-[11px] text-rose-500">{liveMicError}</span>
              )}
            </div>
          )}

          {selectedDef.model === 'touch_ttp223' && (
            <button
              type="button"
              onClick={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                  ...rt,
                  pressed: !rt.pressed,
                }))
              }
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                selectedComp.runtimeState.pressed
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            >
              {isMs
                ? `Sentuh Pad TTP223: ${selectedComp.runtimeState.pressed ? 'TERTOUCH' : 'TIADA'}`
                : `Touch Pad TTP223: ${selectedComp.runtimeState.pressed ? 'TOUCHED' : 'IDLE'}`}
            </button>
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

          {(selectedDef.model === 'tilt_switch' ||
            selectedDef.model === 'ir_obstacle' ||
            selectedDef.model === 'flame_sensor' ||
            selectedDef.model === 'hall_sensor') && (
            <button
              type="button"
              onClick={() =>
                updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                  ...rt,
                  ...(selectedDef.model === 'tilt_switch'
                    ? { toggled: !rt.toggled }
                    : selectedDef.model === 'ir_obstacle'
                    ? { obstacleDetected: !rt.obstacleDetected }
                    : selectedDef.model === 'flame_sensor'
                    ? { flameDetected: !rt.flameDetected }
                    : { magneticDetected: !rt.magneticDetected }),
                }))
              }
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                (selectedDef.model === 'tilt_switch'
                  ? selectedComp.runtimeState.toggled
                  : selectedDef.model === 'ir_obstacle'
                  ? selectedComp.runtimeState.obstacleDetected
                  : selectedDef.model === 'flame_sensor'
                  ? selectedComp.runtimeState.flameDetected
                  : selectedComp.runtimeState.magneticDetected)
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            >
              {selectedDef.model === 'tilt_switch'
                ? selectedComp.runtimeState.toggled
                  ? isMs ? 'TERCONDONG' : 'TILTED'
                  : isMs ? 'TEGAK' : 'UPRIGHT'
                : (selectedDef.model === 'ir_obstacle'
                    ? selectedComp.runtimeState.obstacleDetected
                    : selectedDef.model === 'flame_sensor'
                    ? selectedComp.runtimeState.flameDetected
                    : selectedComp.runtimeState.magneticDetected)
                ? 'TRIGGERED'
                : 'IDLE'}
            </button>
          )}

          {selectedDef.model === 'dip_switch_4' && (
            <div className="flex flex-wrap gap-1.5">
              {[0, 1, 2, 3].map((idx) => {
                const active = Boolean((selectedComp.runtimeState.dipStates ?? [])[idx]);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      updateComponentRuntime(selectedComp.instanceId, (rt) => {
                        const next = [...(rt.dipStates ?? [false, false, false, false])];
                        next[idx] = !next[idx];
                        return { ...rt, dipStates: next };
                      })
                    }
                    className={`px-2.5 py-1 rounded font-mono-code font-bold cursor-pointer ${
                      active ? 'bg-teal-600 text-white' : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  >
                    SW{idx + 1}: {active ? 'ON' : 'OFF'}
                  </button>
                );
              })}
            </div>
          )}

          {selectedDef.model === 'joystick_ky023' && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5">
                <span className="font-mono-code">X: {Math.round(selectedComp.runtimeState.joyX ?? 50)}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedComp.runtimeState.joyX ?? 50)}
                  onChange={(e) =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      joyX: Number(e.target.value),
                    }))
                  }
                  className="w-24 accent-teal-500"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span className="font-mono-code">Y: {Math.round(selectedComp.runtimeState.joyY ?? 50)}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedComp.runtimeState.joyY ?? 50)}
                  onChange={(e) =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      joyY: Number(e.target.value),
                    }))
                  }
                  className="w-24 accent-sky-500"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    pressed: !rt.pressed,
                  }))
                }
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  selectedComp.runtimeState.pressed ? 'bg-teal-600 text-white' : 'bg-slate-200 dark:bg-slate-800'
                }`}
              >
                SW
              </button>
            </div>
          )}

          {selectedDef.model === 'rotary_encoder' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => {
                    const next = (rt.rotaryPos ?? 0) - 1;
                    const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
                    const [pa, pb] = phases[((next % 4) + 4) % 4];
                    return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
                  })
                }
                className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 font-semibold cursor-pointer"
              >
                ↺ -1
              </button>
              <span className="font-mono-code font-bold text-teal-500">
                {selectedComp.runtimeState.rotaryPos ?? 0}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => {
                    const next = (rt.rotaryPos ?? 0) + 1;
                    const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
                    const [pa, pb] = phases[((next % 4) + 4) % 4];
                    return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
                  })
                }
                className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 font-semibold cursor-pointer"
              >
                +1 ↻
              </button>
              <button
                type="button"
                onClick={() =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    pressed: !rt.pressed,
                  }))
                }
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  selectedComp.runtimeState.pressed ? 'bg-teal-600 text-white' : 'bg-slate-200 dark:bg-slate-800'
                }`}
              >
                SW
              </button>
            </div>
          )}

          {selectedDef.model === 'gas_mq2' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">Gas: {Math.round(selectedComp.runtimeState.gasPpm ?? 180)} ppm</span>
              <input
                type="range"
                min={50}
                max={1000}
                step={10}
                value={Math.round(selectedComp.runtimeState.gasPpm ?? 180)}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    gasPpm: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-orange-500"
              />
            </label>
          )}

          {selectedDef.model === 'water_level' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">{isMs ? 'Paras Air' : 'Water'}: {Math.round(selectedComp.runtimeState.waterLevelPct ?? 0)}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(selectedComp.runtimeState.waterLevelPct ?? 0)}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    waterLevelPct: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-sky-500"
              />
            </label>
          )}

          {selectedDef.model === 'ds18b20' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">{t.temperatureC}: {selectedComp.runtimeState.temperatureC.toFixed(1)}°C</span>
              <input
                type="range"
                min={-25}
                max={85}
                step={0.5}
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
          )}

          {selectedDef.model === 'bh1750' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">Lux: {Math.round(selectedComp.runtimeState.lux ?? 450)} lx</span>
              <input
                type="range"
                min={0}
                max={2500}
                step={10}
                value={Math.round(selectedComp.runtimeState.lux ?? 450)}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    lux: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-amber-500"
              />
            </label>
          )}

          {selectedDef.model === 'bmp280' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2">
                <span className="shrink-0">
                  {t.temperatureC}: {selectedComp.runtimeState.temperatureC.toFixed(1)}°C
                </span>
                <input
                  type="range"
                  min={-20}
                  max={70}
                  step={0.5}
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
                <span className="shrink-0">
                  {Math.round(selectedComp.runtimeState.pressureHpa ?? 1013)} hPa
                </span>
                <input
                  type="range"
                  min={850}
                  max={1100}
                  value={Math.round(selectedComp.runtimeState.pressureHpa ?? 1013)}
                  onChange={(e) =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      pressureHpa: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-purple-500"
                />
              </label>
            </div>
          )}

          {selectedDef.model === 'sht31' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2">
                <span className="shrink-0">
                  {t.temperatureC}: {selectedComp.runtimeState.temperatureC.toFixed(1)}°C
                </span>
                <input
                  type="range"
                  min={-20}
                  max={80}
                  step={0.5}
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
                <span className="shrink-0">
                  {t.humidityPct}: {Math.round(selectedComp.runtimeState.humidityPct)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedComp.runtimeState.humidityPct)}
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

          {selectedDef.model === 'vl53l0x' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">
                {t.distanceCm}: {Math.round(selectedComp.runtimeState.distanceCm)} cm ({Math.round(selectedComp.runtimeState.distanceCm * 10)} mm)
              </span>
              <input
                type="range"
                min={3}
                max={200}
                value={Math.round(selectedComp.runtimeState.distanceCm)}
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

          {selectedDef.model === 'hx711' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">
                {isMs ? 'Berat' : 'Weight'}: {Math.round(selectedComp.runtimeState.weightGrams ?? 250)} g
              </span>
              <input
                type="range"
                min={0}
                max={5000}
                step={10}
                value={Math.round(selectedComp.runtimeState.weightGrams ?? 250)}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    weightGrams: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-teal-500"
              />
            </label>
          )}

          {selectedDef.model === 'ads1115' && (
            <label className="flex items-center gap-3">
              <span className="shrink-0">
                AIN0: {(selectedComp.runtimeState.adcVolts ?? 2.5).toFixed(2)} V
              </span>
              <input
                type="range"
                min={0}
                max={5}
                step={0.05}
                value={selectedComp.runtimeState.adcVolts ?? 2.5}
                onChange={(e) =>
                  updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                    ...rt,
                    adcVolts: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-emerald-500"
              />
            </label>
          )}

          {selectedDef.model === 'ina219' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2">
                <span className="shrink-0">
                  Vbus: {(selectedComp.runtimeState.busVoltageV ?? 5.0).toFixed(2)} V
                </span>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.1}
                  value={selectedComp.runtimeState.busVoltageV ?? 5.0}
                  onChange={(e) =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      busVoltageV: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-sky-500"
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="shrink-0">
                  I: {Math.round(selectedComp.runtimeState.currentSensorMa ?? 120)} mA
                </span>
                <input
                  type="range"
                  min={0}
                  max={2000}
                  step={10}
                  value={Math.round(selectedComp.runtimeState.currentSensorMa ?? 120)}
                  onChange={(e) =>
                    updateComponentRuntime(selectedComp.instanceId, (rt) => ({
                      ...rt,
                      currentSensorMa: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-amber-500"
                />
              </label>
            </div>
          )}

          {(() => {
            const capInfo = getComponentSimCapability(selectedDef);
            if (capInfo.capability === 'SIMULATED') return null;
            return (
              <div className="mt-1 text-[10.5px] text-amber-500 dark:text-amber-300">
                {isMs ? capInfo.noteMs : capInfo.noteEn}
              </div>
            );
          })()}
        </div>
      )}

      <SimulationTransportBar />

      {editingPropsCompId && (
        <ComponentPropertiesModal
          componentId={editingPropsCompId}
          onClose={() => setEditingPropsCompId(null)}
          onDeleted={() => {
            setSelectedCompId(null);
            setEditingPropsCompId(null);
          }}
        />
      )}
    </div>
  );
};
