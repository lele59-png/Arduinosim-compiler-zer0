import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Grid,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import {
  BB_COLS,
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_PITCH,
  BB_WIDTH,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  getBoardPins,
} from '../sim/breadboardLayout';
import { useIde } from '../state/useIdeStore';
import { parseHexColor, resolvePinWorldPos, withAlpha } from './componentArtworkCanvas';
import { SimulationTransportBar } from './SimulationTransportBar';
import { SimulatorMoreMenu } from './SimulatorMoreMenu';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

type ViewPreset = 'ISO' | 'TOP' | 'SIDE' | 'BOARD';

const PRESET_ANGLES: Record<ViewPreset, { yaw: number; pitch: number; centerX?: number; centerY?: number }> = {
  ISO: { yaw: 0.42, pitch: 0.72 },
  TOP: { yaw: 0.0, pitch: 1.48 },
  SIDE: { yaw: 1.32, pitch: 0.36 },
  BOARD: { yaw: -0.35, pitch: 0.85, centerX: BOARD_X + BOARD_W / 2, centerY: BOARD_Y + BOARD_H / 2 },
};

const WORLD_CENTER_X = 410;
const WORLD_CENTER_Y = 415;
const SCENE_SPAN_W = 790;
const SCENE_SPAN_H = 420;

export const Simulator3DCanvas: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    setSimViewMode,
    updateComponentRuntime,
  } = useIde();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });

  const [yaw, setYaw] = useState(PRESET_ANGLES.ISO.yaw);
  const [pitch, setPitch] = useState(PRESET_ANGLES.ISO.pitch);
  const [zoom, setZoom] = useState(1.0);
  const [focusCenter, setFocusCenter] = useState({ x: WORLD_CENTER_X, y: WORLD_CENTER_Y });
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [activePreset, setActivePreset] = useState<ViewPreset>('ISO');
  const [pulsePhase, setPulsePhase] = useState(0);

  const dragRef = useRef<{
    active: boolean;
    mode: 'ORBIT' | 'PAN';
    sx: number;
    sy: number;
    startYaw: number;
    startPitch: number;
    startPanX: number;
    startPanY: number;
  }>({ active: false, mode: 'ORBIT', sx: 0, sy: 0, startYaw: 0, startPitch: 0, startPanX: 0, startPanY: 0 });

  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({
          w: Math.max(120, Math.round(entry.contentRect.width)),
          h: Math.max(120, Math.round(entry.contentRect.height)),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!state.simRunning || state.simPaused) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPulsePhase((p) => (p + dt * 1.4) % 1);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [state.simRunning, state.simPaused]);

  const applyPreset = useCallback((preset: ViewPreset) => {
    const cfg = PRESET_ANGLES[preset];
    setActivePreset(preset);
    setYaw(cfg.yaw);
    setPitch(cfg.pitch);
    setPanOffset({ x: 0, y: 0 });
    setFocusCenter({
      x: cfg.centerX ?? WORLD_CENTER_X,
      y: cfg.centerY ?? WORLD_CENTER_Y,
    });
    setZoom(preset === 'BOARD' ? 1.5 : 1.0);
  }, []);

  const autoFit = useCallback(() => {
    setFocusCenter({ x: WORLD_CENTER_X, y: WORLD_CENTER_Y });
    setPanOffset({ x: 0, y: 0 });
    setZoom(1.0);
  }, []);

  const autoCenter = useCallback(() => {
    setPanOffset({ x: 0, y: 0 });
    setFocusCenter({ x: WORLD_CENTER_X, y: WORLD_CENTER_Y });
  }, []);

  const resetCamera = useCallback(() => {
    applyPreset('ISO');
  }, [applyPreset]);

  // Dynamic viewport-adaptive base scale so nothing clips on phone, tablet, or desktop
  const baseScale = useMemo(() => {
    const cosY = Math.abs(Math.cos(yaw));
    const sinY = Math.abs(Math.sin(yaw));
    const sinP = Math.max(0.32, Math.abs(Math.sin(pitch)));
    const projSpanX = SCENE_SPAN_W * cosY + SCENE_SPAN_H * sinY;
    const projSpanY = (SCENE_SPAN_W * sinY + SCENE_SPAN_H * cosY) * sinP + 90;
    return Math.min((size.w * 0.88) / Math.max(100, projSpanX), (size.h * 0.84) / Math.max(100, projSpanY));
  }, [pitch, size.h, size.w, yaw]);

  const interactiveInputs = useMemo(
    () =>
      state.components
        .map((comp) => ({
          comp,
          def: state.definitions.find((d) => d.id === comp.defId),
        }))
        .filter(
          (x): x is { comp: typeof x.comp; def: NonNullable<typeof x.def> } =>
            Boolean(x.def) &&
            ['pushbutton', 'toggleswitch', 'potentiometer', 'ldr', 'ultrasonic', 'pir', 'rfid_rc522'].includes(
              x.def!.model
            )
        ),
    [state.components, state.definitions]
  );

  // Render 3D scene
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    const isDark = state.theme !== 'LIGHT';
    const scale = baseScale * zoom;

    // Background gradient workbench
    const bg = ctx.createLinearGradient(0, 0, 0, size.h);
    bg.addColorStop(0, isDark ? '#020617' : '#e2e8f0');
    bg.addColorStop(1, isDark ? '#0b1324' : '#f8fafc');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size.w, size.h);

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const project = (wx: number, wy: number, wz: number): { sx: number; sy: number; depth: number } => {
      const dx = wx - focusCenter.x;
      const dy = wy - focusCenter.y;
      const rx = dx * cosY - dy * sinY;
      const ry = dx * sinY + dy * cosY;
      const syProj = ry * sinP - wz * cosP;
      const depth = ry * cosP + wz * sinP;
      return {
        sx: size.w / 2 + panOffset.x + rx * scale,
        sy: size.h / 2 + panOffset.y + syProj * scale,
        depth,
      };
    };

    const drawQuad = (pts: Vec3[], fill: string, stroke?: string, lineWidth = 1) => {
      const p = pts.map((v) => project(v.x, v.y, v.z));
      ctx.beginPath();
      ctx.moveTo(p[0].sx, p[0].sy);
      for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].sx, p[i].sy);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    };

    const drawBox = (
      x: number,
      y: number,
      z0: number,
      w: number,
      h: number,
      thickness: number,
      topCol: string,
      sideColA: string,
      sideColB: string,
      edgeCol = 'rgba(15,23,42,0.45)'
    ) => {
      const z1 = z0 + thickness;
      const b0 = { x, y, z: z0 };
      const b1 = { x: x + w, y, z: z0 };
      const b2 = { x: x + w, y: y + h, z: z0 };
      const b3 = { x, y: y + h, z: z0 };
      const t0 = { x, y, z: z1 };
      const t1 = { x: x + w, y, z: z1 };
      const t2 = { x: x + w, y: y + h, z: z1 };
      const t3 = { x, y: y + h, z: z1 };

      // Pick visible vertical sides based on yaw
      const faces: Array<{ pts: Vec3[]; col: string; d: number }> = [
        { pts: [b0, b1, t1, t0], col: sideColA, d: project(x + w / 2, y, (z0 + z1) / 2).depth },
        { pts: [b1, b2, t2, t1], col: sideColB, d: project(x + w, y + h / 2, (z0 + z1) / 2).depth },
        { pts: [b2, b3, t3, t2], col: sideColA, d: project(x + w / 2, y + h, (z0 + z1) / 2).depth },
        { pts: [b3, b0, t0, t3], col: sideColB, d: project(x, y + h / 2, (z0 + z1) / 2).depth },
      ].sort((a, b) => a.d - b.d);

      for (const f of faces.slice(0, 2)) {
        drawQuad(f.pts, f.col, edgeCol, 0.8);
      }
      drawQuad([t0, t1, t2, t3], topCol, edgeCol, 1);
    };

    // Workbench mat floor grid
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(15, 23, 42, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = -20; gx <= 840; gx += 40) {
      const a = project(gx, 160, 0);
      const b = project(gx, 660, 0);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }
    for (let gy = 160; gy <= 660; gy += 40) {
      const a = project(-20, gy, 0);
      const b = project(840, gy, 0);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }

    // 1) MCU Board 3D slab
    const pcbHex = parseHexColor(selectedBoard.pcbColor, selectedBoard.family === 'esp32' ? '#1e293b' : '#006d77');
    drawBox(BOARD_X, BOARD_Y, 2, BOARD_W, BOARD_H, 8, pcbHex, '#0f172a', '#1e293b');
    // USB Silver Socket
    drawBox(BOARD_X - 10, BOARD_Y + BOARD_H / 2 - 18, 10, 22, 36, 14, '#e2e8f0', '#94a3b8', '#64748b');
    // RF Shield / Main Chip
    if (selectedBoard.hasRfShield || selectedBoard.family === 'esp32') {
      drawBox(BOARD_X + 132, BOARD_Y + 38, 10, 56, 54, 10, '#cbd5e1', '#64748b', '#475569');
    } else {
      drawBox(BOARD_X + 78, BOARD_Y + 48, 10, 72, 42, 6, '#1e293b', '#090d16', '#0f172a');
    }

    // Built-in LED glow on MCU
    const builtinSt = state.pinStates[selectedBoard.ledBuiltin];
    const builtinLit = builtinSt && (builtinSt.digitalOut > 0 || builtinSt.pwmDuty > 0);
    const ledProj = project(BOARD_X + 64, BOARD_Y + 36, 13);
    if (builtinLit) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.beginPath();
      ctx.arc(ledProj.sx, ledProj.sy, 11 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = builtinLit ? '#fbbf24' : '#475569';
    ctx.beginPath();
    ctx.arc(ledProj.sx, ledProj.sy, Math.max(2, 3.2 * scale), 0, Math.PI * 2);
    ctx.fill();

    // Board Label on Top
    const titleP = project(BOARD_X + BOARD_W / 2, BOARD_Y + BOARD_H - 36, 11);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `bold ${Math.max(8, Math.round(9.5 * scale))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(selectedBoard.name.slice(0, 20), titleP.sx, titleP.sy);

    // MCU Header Pins
    for (const bp of getBoardPins(selectedBoard)) {
      const pTop = project(bp.x, bp.y, 18);
      const info = state.netlist.getRefInfo(bp.ref);
      drawBox(bp.x - 3.5, bp.y - 3.5, 10, 7, 7, 7, '#0f172a', '#020617', '#1e293b');
      ctx.fillStyle = info.voltage && info.voltage > 1.5 ? '#fbbf24' : info.connected ? '#2dd4bf' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(pTop.sx, pTop.sy, Math.max(1.4, 2 * scale), 0, Math.PI * 2);
      ctx.fill();
    }

    // 2) Breadboard 3D Block
    drawBox(
      BB_ORIGIN_X,
      BB_ORIGIN_Y,
      0,
      BB_WIDTH,
      BB_HEIGHT,
      14,
      isDark ? '#e6e8ec' : '#f8fafc',
      '#94a3b8',
      '#cbd5e1'
    );
    // Rail color strips on Breadboard top z=14.2
    const railLines: Array<[number, string]> = [
      [BB_ORIGIN_Y + 7, '#ef4444'],
      [BB_ORIGIN_Y + 36, '#3b82f6'],
      [BB_ORIGIN_Y + 227, '#ef4444'],
      [BB_ORIGIN_Y + 256, '#3b82f6'],
    ];
    for (const [ry, col] of railLines) {
      const a = project(BB_ORIGIN_X + 12, ry, 14.3);
      const b = project(BB_ORIGIN_X + BB_WIDTH - 12, ry, 14.3);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, 2 * scale);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }

    // Breadboard Holes grid
    const rowsY = [14, 30, 54, 70, 86, 102, 118, 146, 162, 178, 194, 210, 234, 250].map((dy) => BB_ORIGIN_Y + dy);
    ctx.fillStyle = '#1e293b';
    const holeR = Math.max(1, 1.8 * scale);
    for (let c = 1; c <= BB_COLS; c++) {
      const hx = BB_ORIGIN_X + 16 + (c - 1) * BB_PITCH;
      for (const hy of rowsY) {
        const hp = project(hx, hy, 14.4);
        ctx.fillRect(hp.sx - holeR, hp.sy - holeR, holeR * 2, holeR * 2);
      }
    }

    // 3) Sort components by projected depth back-to-front
    const sortedComps = state.components
      .map((comp) => {
        const def = state.definitions.find((d) => d.id === comp.defId);
        const depth = def
          ? project(comp.x + def.width / 2, comp.y + def.height / 2, 20).depth
          : 0;
        return { comp, def, depth };
      })
      .filter((x): x is { comp: typeof x.comp; def: NonNullable<typeof x.def>; depth: number } => Boolean(x.def))
      .sort((a, b) => a.depth - b.depth);

    for (const { comp, def } of sortedComps) {
      const rt = comp.runtimeState;
      const cx = comp.x + def.width / 2;
      const cy = comp.y + def.height / 2;
      const zBase = 15;

      if (def.model === 'led') {
        const col = parseHexColor(comp.params.color ?? def.params.color, '#ef4444');
        const br = Math.max(0, Math.min(1, rt.brightness));
        const domeTop = project(cx, cy, zBase + 22);
        const domeBase = project(cx, cy, zBase + 8);
        if (br > 0.05) {
          const grad = ctx.createRadialGradient(domeTop.sx, domeTop.sy, 2, domeTop.sx, domeTop.sy, 26 * scale);
          grad.addColorStop(0, withAlpha(col, 0.9 * br));
          grad.addColorStop(1, withAlpha(col, 0));
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(domeTop.sx, domeTop.sy, 26 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
        // Leads
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = Math.max(1.2, 2 * scale);
        for (const p of def.pins) {
          const [px, py] = [comp.x + p.x, comp.y + p.y];
          const p0 = project(px, py, 14);
          const p1 = project(px, py, zBase + 10);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.stroke();
        }
        ctx.fillStyle = br > 0.05 ? col : withAlpha(col, 0.48);
        ctx.beginPath();
        ctx.arc(domeBase.sx, domeBase.sy, Math.max(4, 9 * scale), 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(domeTop.sx, domeTop.sy, Math.max(3.5, 8 * scale), 0, Math.PI * 2);
        ctx.fill();
      } else if (def.model === 'resistor') {
        drawBox(comp.x + 8, comp.y + 3, zBase + 4, def.width - 16, def.height - 6, 8, '#e7cfa0', '#b45309', '#92400e');
      } else if (def.model === 'servo') {
        drawBox(comp.x, comp.y + 4, zBase, def.width, def.height - 8, 22, '#0284c7', '#0369a1', '#075985');
        const hub = project(cx, cy - 2, zBase + 25);
        const rad = ((rt.angleDeg - 90) * Math.PI) / 180;
        const tip = project(cx + Math.cos(rad) * 20, cy - 2 + Math.sin(rad) * 20, zBase + 25);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = Math.max(2, 4.5 * scale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(hub.sx, hub.sy);
        ctx.lineTo(tip.sx, tip.sy);
        ctx.stroke();
      } else if (def.model === 'lcd_i2c' || def.model === 'lcd_parallel') {
        drawBox(comp.x, comp.y, zBase, def.width, def.height - 6, 14, '#065f46', '#064e3b', '#047857');
        drawBox(
          comp.x + 8,
          comp.y + 8,
          zBase + 14,
          def.width - 16,
          def.height - 22,
          2,
          rt.lcdBacklight ? '#65a30d' : '#1e293b',
          '#365314',
          '#1a2e05'
        );
        const tp = project(comp.x + 14, comp.y + 18, zBase + 17);
        ctx.fillStyle = rt.lcdBacklight ? '#0f172a' : '#94a3b8';
        ctx.font = `bold ${Math.max(7, Math.round(8.5 * scale))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.fillText((rt.lcdLines[0] || 'LCD 16x2').slice(0, 14), tp.sx, tp.sy);
      } else if (def.model === 'oled_ssd1306') {
        drawBox(comp.x, comp.y, zBase, def.width, def.height - 6, 10, '#0284c7', '#0369a1', '#075985');
        drawBox(comp.x + 6, comp.y + 8, zBase + 10, def.width - 12, def.height - 22, 2, '#020617', '#0f172a', '#1e293b');
        const tp = project(comp.x + 10, comp.y + 18, zBase + 13);
        ctx.fillStyle = '#38bdf8';
        ctx.font = `${Math.max(7, Math.round(8 * scale))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.fillText((rt.oledLines[0] || 'OLED 128x64').slice(0, 15), tp.sx, tp.sy);
      } else {
        const boxHeight = def.model === 'ultrasonic' || def.model === 'potentiometer' ? 20 : 12;
        const col =
          def.model === 'pushbutton'
            ? rt.pressed
              ? '#14b8a6'
              : '#334155'
            : def.model === 'toggleswitch'
            ? rt.toggled
              ? '#14b8a6'
              : '#475569'
            : def.model === 'buzzer'
            ? rt.buzzerOn
              ? '#d97706'
              : '#1e293b'
            : def.model === 'relay'
            ? '#0284c7'
            : '#334155';
        drawBox(comp.x + 2, comp.y + 2, zBase, def.width - 4, def.height - 4, boxHeight, col, '#1e293b', '#0f172a');
      }
    }

    // 4) 3D Arched Jumper Wires with live signal pulses
    for (const w of state.wires) {
      const p1 = resolvePinWorldPos(w.fromRef, selectedBoard, state.components, state.definitions);
      const p2 = resolvePinWorldPos(w.toRef, selectedBoard, state.components, state.definitions);
      if (!p1 || !p2) continue;

      const z1 = w.fromRef.startsWith('board:') ? 18 : 15;
      const z2 = w.toRef.startsWith('board:') ? 18 : 15;
      const dist = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const archZ = Math.min(82, Math.max(26, dist * 0.24));

      const s1 = project(p1[0], p1[1], z1);
      const sc = project((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, Math.max(z1, z2) + archZ);
      const s2 = project(p2[0], p2[1], z2);
      const col = parseHexColor(w.color, '#22c55e');

      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = Math.max(2, 4 * scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s1.sx, s1.sy);
      ctx.quadraticCurveTo(sc.sx, sc.sy, s2.sx, s2.sy);
      ctx.stroke();

      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.5, 2.5 * scale);
      ctx.beginPath();
      ctx.moveTo(s1.sx, s1.sy);
      ctx.quadraticCurveTo(sc.sx, sc.sy, s2.sx, s2.sy);
      ctx.stroke();

      const info = state.netlist.getRefInfo(w.fromRef);
      if (info.voltage !== null && info.voltage > 0.4) {
        const tVal = (pulsePhase % 1 + 1) % 1;
        const omt = 1 - tVal;
        const px = omt * omt * s1.sx + 2 * omt * tVal * sc.sx + tVal * tVal * s2.sx;
        const py = omt * omt * s1.sy + 2 * omt * tVal * sc.sy + tVal * tVal * s2.sy;
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2, 2.8 * scale), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }, [
    baseScale,
    focusCenter,
    panOffset,
    pitch,
    pulsePhase,
    selectedBoard,
    size,
    state.components,
    state.definitions,
    state.netlist,
    state.pinStates,
    state.theme,
    state.wires,
    yaw,
    zoom,
  ]);

  const handlePointerDown: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      mode: e.shiftKey || e.button === 2 ? 'PAN' : 'ORBIT',
      sx: e.clientX,
      sy: e.clientY,
      startYaw: yaw,
      startPitch: pitch,
      startPanX: panOffset.x,
      startPanY: panOffset.y,
    };
  };

  const handlePointerMove: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (d.mode === 'PAN') {
      setPanOffset({ x: d.startPanX + dx, y: d.startPanY + dy });
    } else {
      setYaw(d.startYaw + dx * 0.008);
      setPitch(Math.max(0.2, Math.min(1.52, d.startPitch + dy * 0.008)));
    }
  };

  const handlePointerUp: React.PointerEventHandler<HTMLCanvasElement> = () => {
    dragRef.current.active = false;
  };

  const handleWheel: React.WheelEventHandler<HTMLCanvasElement> = (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.max(0.45, Math.min(2.6, z * factor)));
  };

  const handleTouchStart: React.TouchEventHandler<HTMLCanvasElement> = (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), zoom };
    }
  };

  const handleTouchMove: React.TouchEventHandler<HTMLCanvasElement> = (e) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const scale = Math.hypot(dx, dy) / Math.max(10, pinchRef.current.dist);
      setZoom(Math.max(0.45, Math.min(2.6, pinchRef.current.zoom * scale)));
    }
  };

  const isMs = state.lang === 'ms';

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--ide-canvas-bench)] overflow-hidden select-none">
      {/* 3D Camera & View Preset Toolbar */}
      <div className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setSimViewMode('VIEW_2D')}
          className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Grid className="w-3.5 h-3.5" />
          <span>{isMs ? '2D Breadboard' : '2D Breadboard'}</span>
        </button>

        {/* Camera Presets: ISO / TOP / SIDE / BOARD */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] shrink-0">
          {(['ISO', 'TOP', 'SIDE', 'BOARD'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`h-6 px-2 rounded text-[11px] font-mono-code font-semibold cursor-pointer ${
                activePreset === preset
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        {/* Zoom 0.5x / 1x / 2x */}
        <div className="flex items-center gap-1 shrink-0">
          {[0.5, 1, 2].map((zVal) => (
            <button
              key={zVal}
              type="button"
              onClick={() => setZoom(zVal)}
              className={`h-7 px-2 rounded-md border text-[11px] font-mono-code cursor-pointer ${
                Math.abs(zoom - zVal) < 0.08
                  ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300 font-bold'
                  : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300'
              }`}
            >
              {zVal}x
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={autoFit}
          className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 hover:border-teal-500 shrink-0 cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
          <span>Auto Fit</span>
        </button>
        <button
          type="button"
          onClick={autoCenter}
          className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 hover:border-teal-500 shrink-0 cursor-pointer"
        >
          <Crosshair className="w-3 h-3" />
          <span>{isMs ? 'Tengah' : 'Center'}</span>
        </button>
        <button
          type="button"
          onClick={resetCamera}
          className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 hover:border-teal-500 shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>{isMs ? 'Set Semula' : 'Reset'}</span>
        </button>

        <div className="ml-auto shrink-0">
          <SimulatorMoreMenu />
        </div>
      </div>

      {/* 3D Viewport */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onContextMenu={(e) => e.preventDefault()}
          className="w-full h-full block touch-none cursor-grab active:cursor-grabbing"
        />

        <div className="pointer-events-none absolute top-2 right-2 px-2.5 py-1 rounded-md bg-slate-900/70 text-[10.5px] font-mono-code text-slate-200">
          {isMs ? 'Seret: Orbit · Shift+Seret: Pan · Tatal: Zum' : 'Drag: Orbit · Shift+Drag: Pan · Scroll: Zoom'}
        </div>
      </div>

      {/* Quick Interactive Strip in 3D Mode */}
      {interactiveInputs.length > 0 && (
        <div className="shrink-0 flex items-center gap-3 px-3 py-1.5 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] overflow-x-auto no-scrollbar text-xs">
          {interactiveInputs.map(({ comp, def }) => (
            <div key={comp.instanceId} className="flex items-center gap-2 shrink-0 px-2 py-1 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
              <span className="font-semibold text-[11px]">{isMs ? def.nameMs : def.name}</span>
              {def.model === 'pushbutton' && (
                <button
                  type="button"
                  onMouseDown={() => updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: true }))}
                  onMouseUp={() => updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: false }))}
                  onMouseLeave={() => updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: false }))}
                  className="px-2 py-0.5 rounded bg-teal-600 text-white text-[11px] cursor-pointer"
                >
                  {t.pressButton}
                </button>
              )}
              {def.model === 'toggleswitch' && (
                <button
                  type="button"
                  onClick={() => updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, toggled: !rt.toggled }))}
                  className="px-2 py-0.5 rounded bg-teal-600 text-white text-[11px] cursor-pointer"
                >
                  {comp.runtimeState.toggled ? 'ON' : 'OFF'}
                </button>
              )}
              {def.model === 'potentiometer' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comp.runtimeState.knobPct}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, knobPct: Number(e.target.value) }))
                  }
                  className="w-20 accent-teal-500"
                />
              )}
              {def.model === 'ldr' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comp.runtimeState.lightPct}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, lightPct: Number(e.target.value) }))
                  }
                  className="w-20 accent-amber-500"
                />
              )}
              {def.model === 'ultrasonic' && (
                <input
                  type="range"
                  min={2}
                  max={400}
                  value={comp.runtimeState.distanceCm}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, distanceCm: Number(e.target.value) }))
                  }
                  className="w-20 accent-sky-500"
                />
              )}
              {def.model === 'pir' && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      motionDetected: !rt.motionDetected,
                    }))
                  }
                  className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[11px] font-semibold cursor-pointer"
                >
                  {comp.runtimeState.motionDetected ? 'MOTION' : 'IDLE'}
                </button>
              )}
              {def.model === 'rfid_rc522' && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, rfidPresent: !rt.rfidPresent }))
                  }
                  className="px-2 py-0.5 rounded bg-sky-600 text-white text-[11px] cursor-pointer"
                >
                  {comp.runtimeState.rfidPresent ? 'CARD IN' : t.tapRfid}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <SimulationTransportBar />
    </div>
  );
};
