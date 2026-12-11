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
  BREADBOARD_HOLES,
  getBoardPins,
  getHoleByRef,
  getRotatedComponentPinPos,
} from '../sim/breadboardLayout';
import type { BoardPinElectricalState, NetlistResult } from '../sim/netlistSolver';
import {
  freqToMusicalNote,
  renderLcdToCanvas,
  renderOledFrameToCanvas,
  renderTftFrameToCanvas,
} from '../sim/displayRenderer';
import { samplePointAlongPolyline, type Point2D } from '../sim/wireRouter';
import {
  STICKY_NOTE_COLOR_OPTIONS,
  type BoardDefinition,
  type BreadboardColor,
  type CircuitNote,
  type ComponentDefinition,
  type ComponentParams,
  type PlacedComponent,
  type WireConnection,
} from '../types/models';

export function parseHexColor(hex?: string | null, fallback = '#22c55e'): string {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean) || /^#[0-9a-fA-F]{3}$/.test(clean)) {
    return clean;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const norm =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(norm, 16);
  if (Number.isNaN(n)) return [34, 197, 94];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(parseHexColor(hex));
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

// Cache offscreen SVG plugin images safely (no raw HTML DOM injection)
const svgImageCache = new Map<string, HTMLImageElement | 'loading' | 'error'>();

function getSvgPluginImage(
  defId: string,
  svgBody: string,
  width: number,
  height: number,
  onReady?: () => void
): HTMLImageElement | null {
  const key = `${defId}_${width}x${height}_${svgBody.length}`;
  const cached = svgImageCache.get(key);
  if (cached === 'loading' || cached === 'error') return null;
  if (cached) return cached;

  svgImageCache.set(key, 'loading');
  const wrapped = svgBody.trim().startsWith('<svg')
    ? svgBody
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${svgBody}</svg>`;
  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(wrapped)}`;
  const img = new Image();
  img.onload = () => {
    svgImageCache.set(key, img);
    onReady?.();
  };
  img.onerror = () => {
    svgImageCache.set(key, 'error');
  };
  img.src = encoded;
  return null;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

const BB_2D_PALETTES: Record<
  BreadboardColor,
  {
    bodyDark: string;
    bodyLight: string;
    borderDark: string;
    borderLight: string;
    ravine: string;
    label: string;
    holeFill: string;
    holeRim?: string;
    redRail: string;
    blueRail: string;
  }
> = {
  WHITE: {
    bodyDark: '#e6e8ec',
    bodyLight: '#f8fafc',
    borderDark: '#94a3b8',
    borderLight: '#cbd5e1',
    ravine: '#cbd5e1',
    label: '#64748b',
    holeFill: '#1e293b',
    redRail: '#ef4444',
    blueRail: '#3b82f6',
  },
  BLACK: {
    bodyDark: '#181c24',
    bodyLight: '#222733',
    borderDark: '#475569',
    borderLight: '#64748b',
    ravine: '#0b0f17',
    label: '#94a3b8',
    holeFill: '#05070b',
    holeRim: 'rgba(148, 163, 184, 0.25)',
    redRail: '#f87171',
    blueRail: '#60a5fa',
  },
  BLUE: {
    bodyDark: '#1b3b6f',
    bodyLight: '#1e4280',
    borderDark: '#60a5fa',
    borderLight: '#3b82f6',
    ravine: '#11264a',
    label: '#bfdbfe',
    holeFill: '#091529',
    holeRim: 'rgba(191, 219, 254, 0.22)',
    redRail: '#fb7185',
    blueRail: '#7dd3fc',
  },
  GREEN: {
    bodyDark: '#164e34',
    bodyLight: '#195a3c',
    borderDark: '#4ade80',
    borderLight: '#22c55e',
    ravine: '#0d3322',
    label: '#bbf7d0',
    holeFill: '#071c12',
    holeRim: 'rgba(187, 247, 208, 0.22)',
    redRail: '#f87171',
    blueRail: '#60a5fa',
  },
};

export function drawBreadboardSurface(
  ctx: CanvasRenderingContext2D,
  isDark: boolean,
  hoveredHoleRef: string | null,
  activeWireFromRef: string | null,
  netlist: NetlistResult,
  breadboardColor: BreadboardColor = 'WHITE'
): void {
  const bx = BB_ORIGIN_X;
  const by = BB_ORIGIN_Y;
  const bw = BB_WIDTH;
  const bh = BB_HEIGHT;
  const pal = BB_2D_PALETTES[breadboardColor] ?? BB_2D_PALETTES.WHITE;

  // Drop shadow + board body
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.14)';
  roundRect(ctx, bx + 3, by + 5, bw, bh, 12);
  ctx.fill();

  ctx.fillStyle = isDark ? pal.bodyDark : pal.bodyLight;
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();

  ctx.strokeStyle = isDark ? pal.borderDark : pal.borderLight;
  ctx.lineWidth = 1.5;
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.stroke();

  // Power rail stripes (+ red, - blue)
  const topRedY = by + 7;
  const topBlueY = by + 36;
  const botRedY = by + 227;
  const botBlueY = by + 256;

  ctx.lineWidth = 2;
  ctx.strokeStyle = pal.redRail;
  ctx.beginPath();
  ctx.moveTo(bx + 14, topRedY);
  ctx.lineTo(bx + bw - 14, topRedY);
  ctx.moveTo(bx + 14, botRedY);
  ctx.lineTo(bx + bw - 14, botRedY);
  ctx.stroke();

  ctx.strokeStyle = pal.blueRail;
  ctx.beginPath();
  ctx.moveTo(bx + 14, topBlueY);
  ctx.lineTo(bx + bw - 14, topBlueY);
  ctx.moveTo(bx + 14, botBlueY);
  ctx.lineTo(bx + bw - 14, botBlueY);
  ctx.stroke();

  // + / - labels on rails
  ctx.font = 'bold 9px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.redRail;
  ctx.fillText('+', bx + 5, by + 14);
  ctx.fillText('+', bx + 5, by + 234);
  ctx.fillStyle = pal.blueRail;
  ctx.fillText('-', bx + 6, by + 30);
  ctx.fillText('-', bx + 6, by + 250);

  // Center DIP ravine channel
  ctx.fillStyle = pal.ravine;
  roundRect(ctx, bx + 10, by + 126, bw - 20, 12, 3);
  ctx.fill();

  // Row labels (A..E, F..J)
  const rowLabels: Array<[string, number]> = [
    ['A', by + 54],
    ['B', by + 70],
    ['C', by + 86],
    ['D', by + 102],
    ['E', by + 118],
    ['F', by + 146],
    ['G', by + 162],
    ['H', by + 178],
    ['I', by + 194],
    ['J', by + 210],
  ];
  ctx.fillStyle = pal.label;
  ctx.font = 'bold 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  for (const [label, ry] of rowLabels) {
    ctx.fillText(label, bx + 7, ry);
  }

  // Column numbers every 5 columns
  ctx.font = '7.5px "JetBrains Mono", monospace';
  for (let c = 1; c <= BB_COLS; c++) {
    if (c === 1 || c % 5 === 0) {
      const cx = bx + 16 + (c - 1) * BB_PITCH;
      ctx.fillText(String(c), cx, by + 44);
      ctx.fillText(String(c), cx, by + 220);
    }
  }

  // Highlight hovered column/rail electrical strip
  if (hoveredHoleRef) {
    const hoveredHole = getHoleByRef(hoveredHoleRef);
    if (hoveredHole) {
      ctx.fillStyle = 'rgba(45, 212, 191, 0.2)';
      for (const h of BREADBOARD_HOLES) {
        if (h.stripId === hoveredHole.stripId) {
          ctx.beginPath();
          ctx.arc(h.x, h.y, 5.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Holes
  for (const h of BREADBOARD_HOLES) {
    const nid = netlist.refToNetId[h.ref];
    const net = nid ? netlist.nets[nid] : undefined;
    const energized = net?.voltage !== null && net?.voltage !== undefined && net.voltage > 0.4;
    const isSelectedWireStart = activeWireFromRef === h.ref;

    ctx.fillStyle = pal.holeFill;
    roundRect(ctx, h.x - 3, h.y - 3, 6, 6, 1.4);
    ctx.fill();

    if (energized) {
      ctx.strokeStyle = net?.isGnd ? '#64748b' : '#2dd4bf';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else if (pal.holeRim) {
      ctx.strokeStyle = pal.holeRim;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    if (isSelectedWireStart || hoveredHoleRef === h.ref) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawMcuBoard(
  ctx: CanvasRenderingContext2D,
  board: BoardDefinition,
  pinStates: Record<string, BoardPinElectricalState>,
  netlist: NetlistResult,
  hoveredRef: string | null,
  activeWireFromRef: string | null
): void {
  const x = BOARD_X;
  const y = BOARD_Y;
  const w = BOARD_W;
  const h = BOARD_H;
  const pcbColor = parseHexColor(board.pcbColor, board.family === 'esp32' ? '#1e293b' : '#006d77');

  ctx.save();
  // Board shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, x + 3, y + 5, w, h, 10);
  ctx.fill();

  // PCB body
  ctx.fillStyle = pcbColor;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();

  // USB connector on left
  ctx.fillStyle = '#cbd5e1';
  roundRect(ctx, x - 12, y + h / 2 - 18, 22, 36, 4);
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 10, y + h / 2 - 13, 12, 26);

  // Barrel jack for Uno/Mega/Due
  if (board.hasBarrelJack) {
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, x - 8, y + h - 38, 24, 24, 3);
    ctx.fill();
  }

  // RF shield or Main MCU IC
  if (board.hasRfShield || board.family === 'esp32') {
    ctx.fillStyle = '#94a3b8';
    roundRect(ctx, x + 132, y + 38, 56, 54, 4);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(board.rfShieldLabel || 'ESP-WROOM', x + 160, y + 65);
  } else {
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, x + 78, y + 48, 72, 42, 4);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(board.mcu, x + 114, y + 69);
  }

  // Builtin LED Indicator
  const builtinSt = pinStates[board.ledBuiltin];
  const builtinLit = builtinSt && (builtinSt.digitalOut > 0 || builtinSt.pwmDuty > 0);
  const builtinX = x + 64;
  const builtinY = y + 36;
  if (builtinLit) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.beginPath();
    ctx.arc(builtinX, builtinY, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = builtinLit ? '#fbbf24' : '#475569';
  ctx.fillRect(builtinX - 4, builtinY - 3, 8, 6);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '7px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`L(${board.ledBuiltin})`, builtinX + 7, builtinY);

  // Board name watermark
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(board.name.slice(0, 22), x + w / 2, y + h / 2 + 24);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '7.5px "JetBrains Mono", monospace';
  ctx.fillText(`${board.voltage}V · ${Math.round(board.clockHz / 1_000_000)}MHz`, x + w / 2, y + h / 2 + 36);

  // Header pins (top & bottom rows)
  const pins = getBoardPins(board);
  for (const p of pins) {
    const info = netlist.getRefInfo(p.ref);
    const st = pinStates[p.pinName];
    const isHigh =
      p.pinName === '5V' ||
      p.pinName === '3.3V' ||
      p.pinName === 'VIN' ||
      (info.voltage !== null && info.voltage > 1.8) ||
      Boolean(st && st.digitalOut > 0);

    const isStart = activeWireFromRef === p.ref;
    const isHover = hoveredRef === p.ref;

    // Header socket
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, p.x - 4.5, p.y - 4.5, 9, 9, 1.5);
    ctx.fill();

    // Inner metal pin / connection dot
    ctx.fillStyle = info.shortCircuit
      ? '#f43f5e'
      : isHigh
      ? '#fbbf24'
      : info.connected
      ? '#2dd4bf'
      : '#94a3b8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (isStart || isHover) {
      ctx.strokeStyle = isStart ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Label
    ctx.fillStyle = '#f8fafc';
    ctx.font = '6.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = p.side === 'top' ? 'top' : 'bottom';
    ctx.fillText(p.pinName, p.x, p.side === 'top' ? p.y + 6.5 : p.y - 6.5);
  }

  ctx.restore();
}

export function resolvePinWorldPos(
  ref: string,
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[]
): [number, number] | null {
  if (ref.startsWith('board:')) {
    const bp = getBoardPins(board).find((p) => p.ref === ref);
    if (bp) return [bp.x, bp.y];
    const normalized = ref === 'board:GND2' ? 'board:GND' : ref;
    const bp2 = getBoardPins(board).find((p) => p.ref === normalized || `board:${p.pinName}` === normalized);
    return bp2 ? [bp2.x, bp2.y] : null;
  }
  if (ref.startsWith('bb:')) {
    const h = getHoleByRef(ref);
    return h ? [h.x, h.y] : null;
  }
  const colonIdx = ref.indexOf(':');
  if (colonIdx > 0) {
    const compId = ref.slice(0, colonIdx);
    const pinName = ref.slice(colonIdx + 1);
    const comp = components.find((c) => c.instanceId === compId);
    const def = comp ? definitions.find((d) => d.id === comp.defId) : undefined;
    if (comp && def) {
      return getRotatedComponentPinPos(comp, def, pinName);
    }
  }
  return null;
}

export function getWireBezierControlPoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): [number, number] {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);

  // Short vertical jumpers (column to power rail, or across ravine) bow cleanly sideways
  if (Math.abs(dx) < 12) {
    const side = dy >= 0 ? 11 : -11;
    return [mx + side, my];
  }

  // Wires between MCU board and lower breadboard rows sweep cleanly around the bottom-left gap
  const oneOnBoard = Math.min(x1, x2) < BB_ORIGIN_X - 10;
  const maxY = Math.max(y1, y2);
  if (oneOnBoard && maxY >= BB_ORIGIN_Y + 140) {
    const gapX = Math.max(BOARD_X + BOARD_W + 14, Math.min(x1, x2) + 84);
    return [gapX, maxY + 26];
  }

  // Wires fully in the lower breadboard half bow downward to avoid crossing upper components
  if (y1 > BB_ORIGIN_Y + 132 && y2 > BB_ORIGIN_Y + 132) {
    const archDown = Math.min(44, Math.max(14, dist * 0.2));
    return [mx, my + archDown];
  }

  const arch = Math.min(68, Math.max(18, dist * 0.22));
  return [mx, my - arch];
}

export function traceRoundedPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Point2D[],
  cornerRadius = 7
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 2) {
    ctx.lineTo(pts[1][0], pts[1][1]);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1 = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    const d2 = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
    const r = Math.min(cornerRadius, d1 * 0.45, d2 * 0.45);
    if (r < 0.8) {
      ctx.lineTo(curr[0], curr[1]);
      continue;
    }
    const t1x = curr[0] - ((curr[0] - prev[0]) / d1) * r;
    const t1y = curr[1] - ((curr[1] - prev[1]) / d1) * r;
    const t2x = curr[0] + ((next[0] - curr[0]) / d2) * r;
    const t2y = curr[1] + ((next[1] - curr[1]) / d2) * r;
    ctx.lineTo(t1x, t1y);
    ctx.quadraticCurveTo(curr[0], curr[1], t2x, t2y);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

export function drawBezierWires(
  ctx: CanvasRenderingContext2D,
  wires: WireConnection[],
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  netlist: NetlistResult,
  selectedWireId: string | null,
  pulsePhase: number,
  routedPaths?: Map<string, Point2D[]>,
  hoveredWireId: string | null = null
): void {
  // Draw unselected wires first so any clicked/selected wire trace always renders cleanly on top
  const orderedWires = selectedWireId
    ? [...wires.filter((w) => w.id !== selectedWireId), ...wires.filter((w) => w.id === selectedWireId)]
    : wires;

  const tracePath = (pts: Point2D[] | null, p1: Point2D, cx: number, cy: number, p2: Point2D) => {
    if (pts && pts.length >= 2) {
      traceRoundedPolyline(ctx, pts, 7.5);
    } else {
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.quadraticCurveTo(cx, cy, p2[0], p2[1]);
    }
  };

  for (const w of orderedWires) {
    const p1 = resolvePinWorldPos(w.fromRef, board, components, definitions);
    const p2 = resolvePinWorldPos(w.toRef, board, components, definitions);
    if (!p1 || !p2) continue;

    const routedPts = routedPaths?.get(w.id) ?? (w.waypoints && w.waypoints.length >= 2 ? w.waypoints : null);
    const [cx, cy] = getWireBezierControlPoint(p1[0], p1[1], p2[0], p2[1]);
    const color = parseHexColor(w.color, '#22c55e');
    const isSelected = w.id === selectedWireId;
    const isHovered = !isSelected && w.id === hoveredWireId;
    const fromInfo = netlist.getRefInfo(w.fromRef);
    const energized = fromInfo.voltage !== null && fromInfo.voltage > 0.4;

    ctx.save();
    // Outer shadow / yellow selection glow / hover preview
    tracePath(routedPts, p1, cx, cy, p2);
    if (isSelected) {
      ctx.shadowColor = 'rgba(250, 204, 21, 0.85)';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 11.5;
    } else if (isHovered) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 8;
    } else {
      ctx.strokeStyle = fromInfo.shortCircuit
        ? 'rgba(244, 63, 94, 0.55)'
        : 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 5;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Main wire body (or bright yellow highlighted trace when selected)
    tracePath(routedPts, p1, cx, cy, p2);
    ctx.strokeStyle = isSelected ? '#facc15' : color;
    ctx.lineWidth = isSelected ? 5.2 : isHovered ? 3.8 : 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Directional dashed tracer along selected wire from start -> end
    if (isSelected) {
      ctx.save();
      tracePath(routedPts, p1, cx, cy, p2);
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -(pulsePhase * 28);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Animated signal flow dot on energized wire
    if (energized || isSelected) {
      const t = (pulsePhase % 1 + 1) % 1;
      let px: number;
      let py: number;
      if (routedPts && routedPts.length >= 2) {
        const pt = samplePointAlongPolyline(routedPts, t) ?? p1;
        px = pt[0];
        py = pt[1];
      } else {
        const omt = 1 - t;
        px = omt * omt * p1[0] + 2 * omt * t * cx + t * t * p2[0];
        py = omt * omt * p1[1] + 2 * omt * t * cy + t * t * p2[1];
      }
      ctx.fillStyle = isSelected ? '#ffffff' : '#fef08a';
      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 3.8 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Endpoint insulation boots
    const endA = routedPts && routedPts.length >= 2 ? routedPts[0] : p1;
    const endB = routedPts && routedPts.length >= 2 ? routedPts[routedPts.length - 1] : p2;
    [
      { pt: endA, accent: '#10b981' },
      { pt: endB, accent: '#38bdf8' },
    ].forEach(({ pt: [ex, ey], accent }) => {
      if (isSelected) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, 6.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = isSelected ? accent : '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, ey, isSelected ? 4.4 : 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isSelected ? '#fef08a' : color;
      ctx.beginPath();
      ctx.arc(ex, ey, 2.1, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}

export type TransformHandleId = 'nw' | 'ne' | 'se' | 'sw' | 'rotate';

export interface ComponentTransformHandleSet {
  centerX: number;
  centerY: number;
  rotDeg: number;
  scale: number;
  halfW: number;
  halfH: number;
  corners: Array<{ id: 'nw' | 'ne' | 'se' | 'sw'; x: number; y: number }>;
  rotate: { x: number; y: number; stemX: number; stemY: number };
}

export function getComponentTransformHandles(
  comp: PlacedComponent,
  def: ComponentDefinition,
  zoom = 1
): ComponentTransformHandleSet {
  const scale = comp.scale ?? 1;
  const rotDeg = comp.rotation ?? 0;
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const centerX = comp.x + def.width / 2;
  const centerY = comp.y + def.height / 2;
  const pad = Math.max(5, Math.min(9, 6 / Math.max(0.5, zoom)));
  const halfW = (def.width * scale) / 2 + pad;
  const halfH = (def.height * scale) / 2 + pad;
  const stemLen = Math.max(16, Math.min(26, 20 / Math.max(0.65, zoom)));

  const toWorld = (lx: number, ly: number): [number, number] => [
    centerX + lx * cos - ly * sin,
    centerY + lx * sin + ly * cos,
  ];

  const nw = toWorld(-halfW, -halfH);
  const ne = toWorld(halfW, -halfH);
  const se = toWorld(halfW, halfH);
  const sw = toWorld(-halfW, halfH);
  const stem = toWorld(0, -halfH);
  const rotPt = toWorld(0, -halfH - stemLen);

  return {
    centerX,
    centerY,
    rotDeg,
    scale,
    halfW,
    halfH,
    corners: [
      { id: 'nw', x: nw[0], y: nw[1] },
      { id: 'ne', x: ne[0], y: ne[1] },
      { id: 'se', x: se[0], y: se[1] },
      { id: 'sw', x: sw[0], y: sw[1] },
    ],
    rotate: {
      x: rotPt[0],
      y: rotPt[1],
      stemX: stem[0],
      stemY: stem[1],
    },
  };
}

export function drawComponentTransformHandles(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  def: ComponentDefinition,
  zoom: number,
  hoveredHandle: TransformHandleId | null,
  activeHandle: TransformHandleId | null,
  isDark: boolean
): void {
  const h = getComponentTransformHandles(comp, def, zoom);
  const invZ = 1 / Math.max(0.5, zoom);
  const boxSize = Math.max(6.5, Math.min(10.5, 8.2 * invZ));
  const rotRadius = Math.max(7.5, Math.min(11.5, 9 * invZ));

  ctx.save();
  // Selection bounding frame in rotated space
  ctx.save();
  ctx.translate(h.centerX, h.centerY);
  ctx.rotate((h.rotDeg * Math.PI) / 180);
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = Math.max(1.2, 1.8 * invZ);
  ctx.setLineDash([4 * invZ, 3 * invZ]);
  roundRect(ctx, -h.halfW, -h.halfH, h.halfW * 2, h.halfH * 2, 5);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Rotate handle stem
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = Math.max(1.2, 1.7 * invZ);
  ctx.beginPath();
  ctx.moveTo(h.rotate.stemX, h.rotate.stemY);
  ctx.lineTo(h.rotate.x, h.rotate.y);
  ctx.stroke();

  // Rotate knob
  const rotHot = hoveredHandle === 'rotate' || activeHandle === 'rotate';
  ctx.fillStyle = rotHot ? '#14b8a6' : isDark ? '#0f172a' : '#ffffff';
  ctx.strokeStyle = rotHot ? '#f8fafc' : '#2dd4bf';
  ctx.lineWidth = Math.max(1.4, 1.8 * invZ);
  ctx.beginPath();
  ctx.arc(h.rotate.x, h.rotate.y, rotRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Curved rotation arrow glyph inside rotate knob
  ctx.strokeStyle = rotHot ? '#ffffff' : '#2dd4bf';
  ctx.lineWidth = Math.max(1.2, 1.4 * invZ);
  ctx.beginPath();
  ctx.arc(h.rotate.x, h.rotate.y, rotRadius * 0.5, -Math.PI * 0.75, Math.PI * 0.55);
  ctx.stroke();
  const arrowAngle = Math.PI * 0.55;
  const ax = h.rotate.x + Math.cos(arrowAngle) * rotRadius * 0.5;
  const ay = h.rotate.y + Math.sin(arrowAngle) * rotRadius * 0.5;
  ctx.fillStyle = rotHot ? '#ffffff' : '#2dd4bf';
  ctx.beginPath();
  ctx.arc(ax, ay, Math.max(1.3, 1.6 * invZ), 0, Math.PI * 2);
  ctx.fill();

  // Corner resize square handles
  for (const c of h.corners) {
    const hot = hoveredHandle === c.id || activeHandle === c.id;
    ctx.fillStyle = hot ? '#f59e0b' : '#ffffff';
    ctx.strokeStyle = hot ? '#0f172a' : '#0d9488';
    ctx.lineWidth = Math.max(1.3, 1.6 * invZ);
    roundRect(ctx, c.x - boxSize / 2, c.y - boxSize / 2, boxSize, boxSize, 2);
    ctx.fill();
    ctx.stroke();
  }

  // Live feedback pill during active rotate/resize drag
  if (activeHandle) {
    const badgeText =
      activeHandle === 'rotate'
        ? `${Math.round(((h.rotDeg % 360) + 360) % 360)}°`
        : `${Math.round(h.scale * 100)}%`;
    const anchorX =
      activeHandle === 'rotate'
        ? h.rotate.x
        : h.corners.find((c) => c.id === activeHandle)?.x ?? h.centerX;
    const anchorY =
      activeHandle === 'rotate'
        ? h.rotate.y - rotRadius - 8 * invZ
        : (h.corners.find((c) => c.id === activeHandle)?.y ?? h.centerY) - boxSize - 6 * invZ;

    ctx.font = `bold ${Math.round(10 * invZ)}px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(badgeText).width;
    const pw = tw + 10 * invZ;
    const ph = 15 * invZ;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 1 * invZ;
    roundRect(ctx, anchorX - pw / 2, anchorY - ph / 2, pw, ph, 4 * invZ);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, anchorX, anchorY);
  }

  ctx.restore();
}

export function drawPlacedComponent(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  def: ComponentDefinition,
  selected: boolean,
  netlist: NetlistResult,
  hoveredPinRef: string | null,
  activeWireFromRef: string | null,
  onPluginImageLoaded?: () => void
): void {
  const cx = def.width / 2;
  const cy = def.height / 2;
  const scale = comp.scale ?? 1;
  const rt = comp.runtimeState;

  ctx.save();
  ctx.translate(comp.x + cx, comp.y + cy);
  ctx.rotate(((comp.rotation ?? 0) * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Custom plugin SVG support
  if (def.isCustomPlugin && def.svg) {
    const img = getSvgPluginImage(def.id, def.svg, def.width, def.height, onPluginImageLoaded);
    if (img) {
      ctx.drawImage(img, 0, 0, def.width, def.height);
    } else {
      ctx.fillStyle = '#1e293b';
      roundRect(ctx, 2, 2, def.width - 4, def.height - 4, 6);
      ctx.fill();
    }
  } else {
    drawComponentBody(ctx, comp, def, rt);
  }

  // Advanced thermal & electrical damage indicators on the part body
  if (rt.damaged) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    roundRect(ctx, 1, 1, def.width - 2, def.height - 2, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#f43f5e';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BURNT', def.width / 2, Math.min(def.height - 8, 12));
  } else if (rt.overheated || (rt.temperatureC ?? 25) >= 75) {
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
    ctx.lineWidth = 1.8;
    roundRect(ctx, 0, 0, def.width, def.height, 6);
    ctx.stroke();
    ctx.fillStyle = '#fb923c';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(rt.temperatureC ?? 75)}°C`, def.width / 2, 9);
  }

  ctx.restore();

  // Draw pins in unrotated world coords so labels stay legible & click-accurate
  for (const p of def.pins) {
    const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
    const ref = `${comp.instanceId}:${p.name}`;
    const info = netlist.getRefInfo(ref);
    const hole = findHoleUnderPin(px, py);
    const isStart = activeWireFromRef === ref || (hole ? activeWireFromRef === hole.ref : false);
    const isHover = hoveredPinRef === ref || (hole ? hoveredPinRef === hole.ref : false);

    // Pin lead pad (compact metal pin tip when seated in breadboard hole; full pad when floating off-breadboard)
    ctx.save();
    ctx.fillStyle = info.shortCircuit
      ? '#f43f5e'
      : info.voltage !== null && info.voltage > 0.5
      ? '#fbbf24'
      : info.connected
      ? '#2dd4bf'
      : hole
      ? '#cbd5e1'
      : '#64748b';
    ctx.beginPath();
    ctx.arc(px, py, hole ? (selected ? 3.1 : 2.3) : selected ? 4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = hole ? 0.8 : 1;
    ctx.stroke();

    if (isStart || isHover) {
      ctx.strokeStyle = isStart ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (selected || isHover) {
      ctx.font = 'bold 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const label = info.connected ? p.name : `${p.name} (NC)`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      roundRect(ctx, px - tw / 2 - 4, py - 19, tw + 8, 12, 3);
      ctx.fill();
      ctx.fillStyle = info.connected ? '#5eead4' : '#cbd5e1';
      ctx.fillText(label, px, py - 8);
    }
    ctx.restore();
  }
}

function findHoleUnderPin(px: number, py: number) {
  return BREADBOARD_HOLES.find((h) => Math.hypot(h.x - px, h.y - py) <= 3.5);
}

function drawComponentBody(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  def: ComponentDefinition,
  rt: PlacedComponent['runtimeState']
): void {
  const w = def.width;
  const h = def.height;
  const model = def.model;

  const drawBottomLeads = (fromY: number, strokeWidth = 2.2) => {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    for (const p of def.pins) {
      if (p.y >= fromY) {
        ctx.beginPath();
        ctx.moveTo(p.x, fromY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }
  };

  if (model === 'led') {
    const colorHex = parseHexColor(comp.params.color ?? def.params.color, '#ef4444');
    const b = Math.max(0, Math.min(1, rt.brightness));
    if (b > 0.04) {
      const grad = ctx.createRadialGradient(w / 2, 16, 2, w / 2, 16, 24);
      grad.addColorStop(0, withAlpha(colorHex, 0.85 * b));
      grad.addColorStop(1, withAlpha(colorHex, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w / 2, 16, 24, 0, Math.PI * 2);
      ctx.fill();
    }
    // Leads
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(def.pins[0].x, 26);
    ctx.lineTo(def.pins[0].x, def.pins[0].y);
    ctx.moveTo(def.pins[1].x, 26);
    ctx.lineTo(def.pins[1].x, def.pins[1].y);
    ctx.stroke();

    // Dome
    ctx.fillStyle = b > 0.05 ? colorHex : withAlpha(colorHex, 0.38);
    ctx.beginPath();
    ctx.arc(w / 2, 15, 11, Math.PI, 0);
    ctx.lineTo(w / 2 + 11, 25);
    ctx.lineTo(w / 2 - 11, 25);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Base rim
    ctx.fillStyle = withAlpha(colorHex, 0.65);
    roundRect(ctx, w / 2 - 13, 24, 26, 4, 2);
    ctx.fill();
  } else if (model === 'led_rgb') {
    const [r, g, b] = rt.rgb;
    const lit = r > 8 || g > 8 || b > 8;
    if (lit) {
      const grad = ctx.createRadialGradient(w / 2, 16, 2, w / 2, 16, 24);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.85)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w / 2, 16, 24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    for (const p of def.pins) {
      ctx.beginPath();
      ctx.moveTo(p.x, 26);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.fillStyle = lit ? `rgb(${r},${g},${b})` : '#e2e8f0';
    roundRect(ctx, w / 2 - 16, 6, 32, 22, 10);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else if (model === 'resistor') {
    const ohms = comp.params.resistanceOhm ?? def.params.resistanceOhm ?? 220;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(def.pins[0].x, def.pins[0].y);
    ctx.lineTo(w - def.pins[0].x, def.pins[1].y);
    ctx.stroke();

    ctx.fillStyle = '#e7cfa0';
    roundRect(ctx, 10, 4, w - 20, h - 8, 5);
    ctx.fill();
    ctx.strokeStyle = '#854d0e';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Color bands (standard 4-band EIA code matching 3D resistor texture)
    const safeOhms = Math.max(1, Math.round(Number(ohms) || 220));
    const str = String(safeOhms);
    const d1 = Math.min(9, Math.max(0, Number(str[0] || 2)));
    const d2 = Math.min(9, Math.max(0, Number(str[1] || 0)));
    const mult = Math.max(0, Math.min(7, str.length - 2));
    const eiaColors = [
      '#111827',
      '#78350f',
      '#dc2626',
      '#f97316',
      '#facc15',
      '#16a34a',
      '#2563eb',
      '#9333ea',
      '#64748b',
      '#f8fafc',
    ];
    const bands = [eiaColors[d1], eiaColors[d2], eiaColors[mult]];
    bands.forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.fillRect(15 + idx * 7, 4.5, 3, h - 9);
    });
    ctx.fillStyle = '#eab308';
    ctx.fillRect(w - 17, 4.5, 2.5, h - 9);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const resistorLabel =
      ohms >= 1_000_000
        ? `${(ohms / 1_000_000).toFixed(ohms % 1_000_000 === 0 ? 0 : 1)}M`
        : ohms >= 1000
        ? `${(ohms / 1000).toFixed(ohms % 1000 === 0 ? 0 : 1)}k`
        : `${ohms}Ω`;
    ctx.fillText(resistorLabel, w / 2, h + 1);
  } else if (model === 'diode') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(def.pins[0].x, def.pins[0].y);
    ctx.lineTo(def.pins[1].x, def.pins[1].y);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 14, 5, w - 28, h - 10, 3);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Cathode silver band toward pin K
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(w - 20, 5.5, 4.5, h - 11);
  } else if (model === 'potentiometer') {
    drawBottomLeads(h - 10, 2.4);
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 2, 2, w - 4, h - 12, 6);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 4, 15, 0, Math.PI * 2);
    ctx.fill();
    const ang = ((-135 + (rt.knobPct / 100) * 270) * Math.PI) / 180;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2 - 4);
    ctx.lineTo(w / 2 + Math.sin(ang) * 12, h / 2 - 4 - Math.cos(ang) * 12);
    ctx.stroke();
  } else if (model === 'ldr') {
    drawBottomLeads(h - 10, 2);
    ctx.fillStyle = '#d97706';
    roundRect(ctx, 4, 2, w - 8, h - 12, 12);
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(12, 14);
    ctx.lineTo(w - 12, 14);
    ctx.lineTo(12, 20);
    ctx.lineTo(w - 12, 20);
    ctx.stroke();
  } else if (model === 'pushbutton') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.2;
    for (const p of def.pins) {
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#334155';
    roundRect(ctx, 4, 6, w - 8, h - 12, 4);
    ctx.fill();
    ctx.fillStyle = rt.pressed ? '#0f172a' : '#1e293b';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rt.pressed ? '#2dd4bf' : '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (model === 'toggleswitch') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 2, 4, w - 4, h - 14, 4);
    ctx.fill();
    ctx.fillStyle = rt.toggled ? '#2dd4bf' : '#94a3b8';
    roundRect(ctx, rt.toggled ? w / 2 : 8, 8, w / 2 - 8, h - 22, 3);
    ctx.fill();
  } else if (model === 'buzzer') {
    drawBottomLeads(h - 10, 2.2);
    const cx = w / 2;
    const cy = h / 2 - 4;
    if (rt.buzzerOn && rt.buzzerFreq > 0) {
      const pulse = (Math.sin(Date.now() * 0.025) + 1) * 0.5;
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.42 - pulse * 0.25})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 20 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + (1 - pulse) * 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rt.buzzerOn ? '#fbbf24' : '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = rt.buzzerOn ? '#fbbf24' : '#334155';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    if (rt.buzzerOn && rt.buzzerFreq > 0) {
      const note = freqToMusicalNote(rt.buzzerFreq);
      const label = note ? `${Math.round(rt.buzzerFreq)}Hz ${note}` : `${Math.round(rt.buzzerFreq)}Hz`;
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(label, cx, cy - 19);
    }
  } else if (model === 'servo') {
    drawBottomLeads(h - 12, 2.2);
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 2, 6, w - 4, h - 18, 5);
    ctx.fill();
    const hx = w / 2;
    const hy = h / 2 - 6;
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(hx, hy, 8, 0, Math.PI * 2);
    ctx.fill();
    const rad = ((rt.angleDeg - 90) * Math.PI) / 180;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + Math.cos(rad) * 20, hy + Math.sin(rad) * 20);
    ctx.stroke();
  } else if (model === 'dc_motor' || model === 'stepper') {
    drawBottomLeads(h - 12, 2.2);
    ctx.fillStyle = model === 'stepper' ? '#334155' : '#cbd5e1';
    roundRect(ctx, 4, 4, w - 8, h - 16, 8);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 4, 10, 0, Math.PI * 2);
    ctx.fill();
    const ang = ((rt.angleDeg || 0) * Math.PI) / 180;
    ctx.strokeStyle = rt.rpm > 0 ? '#34d399' : '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2 - 4);
    ctx.lineTo(w / 2 + Math.cos(ang) * 14, h / 2 - 4 + Math.sin(ang) * 14);
    ctx.stroke();
  } else if (model === 'relay') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    ctx.fillStyle = rt.relayClosed ? '#34d399' : '#ef4444';
    ctx.beginPath();
    ctx.arc(w - 10, 10, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(rt.relayClosed ? 'RELAY ON' : 'RELAY 5V', w / 2, (h - 10) / 2);
  } else if (model === 'ultrasonic') {
    drawBottomLeads(h - 12, 2.2);
    ctx.fillStyle = '#0369a1';
    roundRect(ctx, 2, 2, w - 4, h - 14, 5);
    ctx.fill();
    for (const tx of [w * 0.27, w * 0.73]) {
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(tx, (h - 12) / 2, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(tx, (h - 12) / 2, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (model === 'dht11') {
    drawBottomLeads(h - 12, 2.2);
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 3, 2, w - 6, h - 14, 4);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1;
    for (let gx = 9; gx < w - 9; gx += 6) {
      ctx.strokeRect(gx, 7, 4, 16);
    }
  } else if (model === 'pir') {
    drawBottomLeads(h - 12, 2.2);
    ctx.fillStyle = '#15803d';
    roundRect(ctx, 2, 2, w - 4, h - 14, 5);
    ctx.fill();
    ctx.fillStyle = rt.motionDetected ? '#fef08a' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(w / 2, (h - 12) / 2, 15, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'lcd_i2c' || model === 'lcd_parallel') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#065f46';
    roundRect(ctx, 0, 0, w, h - 10, 5);
    ctx.fill();
    renderLcdToCanvas(
      ctx,
      8,
      8,
      w - 16,
      h - 26,
      rt.lcdLines,
      rt.lcdBacklight,
      rt.lcdCustomChars
    );
  } else if (model === 'oled_ssd1306') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 0, 0, w, h - 10, 5);
    ctx.fill();
    renderOledFrameToCanvas(ctx, 6, 9, w - 12, h - 26, rt.oledFrame, rt.oledLines);
  } else if (model === 'tft_ili9341') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#be123c';
    roundRect(ctx, 0, 0, w, h - 10, 6);
    ctx.fill();
    renderTftFrameToCanvas(
      ctx,
      7,
      8,
      w - 14,
      h - 26,
      rt.tftFrame,
      rt.tftLines,
      rt.lcdBacklight !== false
    );
  } else if (model === 'seven_seg') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    for (const p of def.pins) {
      ctx.beginPath();
      ctx.moveTo(p.x, h / 2);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 2, 10, w - 4, h - 20, 4);
    ctx.fill();
    const bits = rt.sevenSegBits;
    const segColor = (bit: number) => ((bits & (1 << bit)) !== 0 ? '#ef4444' : '#334155');
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    const sx = 12;
    const ex = w - 12;
    const midY = h / 2;
    // a,b,c,d,e,f,g
    const segs: Array<[number, number, number, number, number]> = [
      [0, sx, 16, ex, 16],
      [1, ex, 18, ex, midY - 2],
      [2, ex, midY + 2, ex, h - 18],
      [3, sx, h - 16, ex, h - 16],
      [4, sx, midY + 2, sx, h - 18],
      [5, sx, 18, sx, midY - 2],
      [6, sx, midY, ex, midY],
    ];
    for (const [b, x1, y1, x2, y2] of segs) {
      ctx.strokeStyle = segColor(b);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } else if (model === 'keypad_4x4') {
    drawBottomLeads(h - 10, 2);
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 0, 0, w, h - 10, 6);
    ctx.fill();
    const keys = [
      ['1', '2', '3', 'A'],
      ['4', '5', '6', 'B'],
      ['7', '8', '9', 'C'],
      ['*', '0', '#', 'D'],
    ];
    const cw = (w - 16) / 4;
    const ch = (h - 24) / 4;
    keys.forEach((row, r) =>
      row.forEach((k, c) => {
        const kx = 8 + c * cw;
        const ky = 6 + r * ch;
        const active = rt.activeKey === k;
        ctx.fillStyle = active ? '#14b8a6' : '#334155';
        roundRect(ctx, kx + 1, ky + 1, cw - 2, ch - 2, 3);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(k, kx + cw / 2, ky + ch / 2);
      })
    );
  } else if (model === 'mic_sound') {
    // KY-037 / MAX4466 Sound Sensor Module (PCB, blue trimpot, comparator IC, LEDs & silver electret capsule)
    drawBottomLeads(h - 10, 2.2);
    const soundLevel = Math.max(
      0,
      Math.min(100, Number(rt.soundLevelPct ?? comp.params.soundLevelPct ?? def.params.soundLevelPct ?? 25))
    );
    const soundThreshold = Math.max(
      5,
      Math.min(95, Number(rt.soundThresholdPct ?? comp.params.soundThresholdPct ?? def.params.soundThresholdPct ?? 55))
    );
    const triggered = soundLevel >= soundThreshold;

    // Red KY-037 style PCB
    const pcbGrad = ctx.createLinearGradient(0, 4, 0, h - 10);
    pcbGrad.addColorStop(0, '#dc2626');
    pcbGrad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 2, 4, w - 4, h - 14, 5);
    ctx.fill();
    ctx.strokeStyle = '#450a0a';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Blue Bourns-style sensitivity potentiometer + brass adjustment screw
    ctx.fillStyle = '#2563eb';
    roundRect(ctx, 38, 12, 18, 18, 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(47, 21, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(44, 21);
    ctx.lineTo(50, 21);
    ctx.stroke();

    // LM393 comparator IC
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 40, 33, 14, 10, 1.5);
    ctx.fill();

    // Power LED (green) + Digital Out trigger LED (amber/bright green)
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(63, 14, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = triggered ? '#34d399' : '#1e293b';
    ctx.beginPath();
    ctx.arc(63, 25, 3, 0, Math.PI * 2);
    ctx.fill();
    if (triggered) {
      ctx.fillStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.beginPath();
      ctx.arc(63, 25, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Silver cylindrical electret microphone capsule on left
    const micCx = 19;
    const micCy = 24;
    const micGrad = ctx.createRadialGradient(micCx - 3, micCy - 3, 2, micCx, micCy, 13);
    micGrad.addColorStop(0, '#f8fafc');
    micGrad.addColorStop(0.7, '#94a3b8');
    micGrad.addColorStop(1, '#475569');
    ctx.fillStyle = micGrad;
    ctx.beginPath();
    ctx.arc(micCx, micCy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Dark acoustic grille
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(micCx, micCy, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#475569';
    for (const [dx, dy] of [
      [-3, -2],
      [0, -3],
      [3, -2],
      [-2, 1],
      [2, 1],
      [0, 3],
    ]) {
      ctx.beginPath();
      ctx.arc(micCx + dx, micCy + dy, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated sound wave arcs proportional to live sound level
    if (soundLevel > 15) {
      ctx.strokeStyle = triggered ? '#34d399' : '#fbbf24';
      ctx.lineWidth = 1.3;
      const waves = soundLevel >= 70 ? 2 : 1;
      for (let wi = 1; wi <= waves; wi++) {
        ctx.beginPath();
        ctx.arc(micCx, micCy, 12 + wi * 3.5, -Math.PI * 0.78, -Math.PI * 0.22);
        ctx.stroke();
      }
    }

    // Compact dB level bar across bottom silkscreen
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 7, 42, 26, 4, 1.5);
    ctx.fill();
    ctx.fillStyle = triggered ? '#34d399' : '#f59e0b';
    roundRect(ctx, 7, 42, Math.max(2, (26 * soundLevel) / 100), 4, 1.5);
    ctx.fill();
  } else if (model === 'rfid_rc522') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#1d4ed8';
    roundRect(ctx, 2, 2, w - 4, h - 12, 5);
    ctx.fill();
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Etched gold PCB spiral antenna coil on left
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    for (let r = 0; r < 3; r++) {
      roundRect(ctx, 8 + r * 4, 8 + r * 4, 48 - r * 8, h - 24 - r * 8, 4);
      ctx.stroke();
    }
    // MFRC522 QFN-32 chip
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 68, 18, 22, 22, 2);
    ctx.fill();
    // 27.12MHz silver quartz crystal
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 94, 22, 12, 14, 4);
    ctx.fill();
    // Status / Card detected LED
    ctx.fillStyle = rt.rfidPresent ? '#34d399' : '#ef4444';
    ctx.beginPath();
    ctx.arc(w - 10, 12, 3, 0, Math.PI * 2);
    ctx.fill();
    if (rt.rfidPresent) {
      ctx.fillStyle = 'rgba(52,211,153,0.4)';
      ctx.beginPath();
      ctx.arc(w - 10, 12, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (model === 'ir_receiver') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 8, 6, w - 16, h - 18, 4);
    ctx.fill();
    // Metal shield X-frame & dark IR photodiode dome
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 10, w - 24, h - 26);
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.arc(w / 2, (h - 12) / 2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rt.irCode ? '#f43f5e' : '#334155';
    ctx.beginPath();
    ctx.arc(w - 14, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'capacitor') {
    drawBottomLeads(h - 12, 2.2);
    const polarized = Boolean(comp.params.polarized ?? def.params.polarized);
    if (polarized) {
      // Blue/indigo electrolytic radial cylinder + gray cathode stripe
      ctx.fillStyle = '#1e40af';
      roundRect(ctx, 8, 4, w - 16, h - 18, 6);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(w - 17, 5, 7, h - 20);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('−', w - 13.5, (h - 10) / 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 7px "JetBrains Mono", monospace';
      ctx.fillText(`${comp.params.capacitanceUf ?? def.params.capacitanceUf ?? 100}µF`, w / 2 - 2, (h - 10) / 2);
    } else {
      // Burnt orange ceramic disc
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.ellipse(w / 2, (h - 12) / 2, 14, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 7px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('104', w / 2, (h - 12) / 2);
    }
  } else if (model === 'transistor' || model === 'transistor_pnp') {
    drawBottomLeads(h - 12, 2.2);
    // TO-92 D-shaped black epoxy package
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 11, 6, w - 22, h - 22, 8);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(model === 'transistor_pnp' ? '2N3906' : '2N2222', w / 2, 19);
    ctx.fillStyle = model === 'transistor_pnp' ? '#f472b6' : '#38bdf8';
    ctx.font = 'bold 6.5px "JetBrains Mono", monospace';
    ctx.fillText(model === 'transistor_pnp' ? 'PNP' : 'NPN', w / 2, 29);
  } else if (model === 'mosfet' || model === 'voltage_reg_7805') {
    drawBottomLeads(h - 12, 2.4);
    // Silver TO-220 heatsink tab with mounting hole
    ctx.fillStyle = '#94a3b8';
    roundRect(ctx, 10, 2, w - 20, 16, 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(w / 2, 9, 4, 0, Math.PI * 2);
    ctx.fill();
    // Black epoxy body
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 8, 17, w - 16, h - 30, 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(model === 'voltage_reg_7805' ? '7805' : 'IRLZ44', w / 2, 31);
  } else if (model === 'battery') {
    drawBottomLeads(h - 10, 2.4);
    // 9V PP3 battery body (gold top / dark slate lower)
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 4, 4, w - 8, h - 16, 5);
    ctx.fill();
    ctx.fillStyle = '#eab308';
    roundRect(ctx, 4, 4, (w - 8) * 0.42, h - 16, 5);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(w - 14, 16, 4, 0, Math.PI * 2);
    ctx.arc(w - 14, 34, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Number(comp.params.voltage ?? def.params.voltage ?? 9)}V`, 20, (h - 10) / 2);
  } else if (model === 'power_supply') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 2, 2, w - 4, h - 14, 5);
    ctx.fill();
    // DC barrel jack on left, AMS1117 regs + green power LED
    ctx.fillStyle = '#334155';
    roundRect(ctx, 6, 12, 18, 22, 2);
    ctx.fill();
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 30, 14, 16, 18, 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(w - 14, 14, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MB102 5V/3.3', w / 2 + 8, 38);
  } else if (model === 'bluetooth_hc05') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#1d4ed8';
    roundRect(ctx, 4, 2, w - 8, h - 14, 4);
    ctx.fill();
    ctx.fillStyle = '#15803d';
    roundRect(ctx, 10, 6, w - 20, h - 22, 3);
    ctx.fill();
    // Gold meander PCB antenna + state LED
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(14, 9, 18, h - 28);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 38, 12, 28, 20, 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(w - 14, 14, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HC-05', 52, 22);
  } else if (model === 'wifi_esp01') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#090d16';
    roundRect(ctx, 4, 2, w - 8, h - 14, 4);
    ctx.fill();
    // Meander gold Wi-Fi trace antenna at top
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const x = 14 + i * 13;
      ctx.moveTo(x, 14);
      ctx.lineTo(x, 6);
      ctx.lineTo(x + 7, 6);
      ctx.lineTo(x + 7, 14);
    }
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 18, 19, 18, 18, 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(w - 14, 24, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ESP-01', w / 2 + 8, 41);
  } else if (model === 'bme280' || model === 'bh1750') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = model === 'bme280' ? '#7e22ce' : '#0369a1';
    roundRect(ctx, 2, 2, w - 4, h - 14, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (model === 'bme280') {
      // Silver Bosch metal lid with port hole
      ctx.fillStyle = '#cbd5e1';
      roundRect(ctx, w / 2 - 10, 11, 20, 18, 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(w / 2, 20, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 7px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BME280', w / 2, 37);
    } else {
      // Clear optical photodiode + translucent lux dome
      const lux = Number(rt.lux ?? comp.params.lux ?? 450);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(w / 2, 19, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lux > 300 ? '#fef08a' : '#38bdf8';
      roundRect(ctx, w / 2 - 5, 15, 10, 8, 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 7px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(lux)} lx`, w / 2, 37);
    }
  } else if (model === 'dht22') {
    drawBottomLeads(h - 12, 2.2);
    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, 3, 2, w - 6, h - 14, 4);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = '#64748b';
    for (let gx = 10; gx < w - 10; gx += 7) {
      ctx.strokeRect(gx, 9, 4.5, 22);
    }
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DHT22', w / 2, 42);
  } else if (model === 'neopixel') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 4, 2, w - 8, h - 14, 5);
    ctx.fill();
    const [r, g, b] = rt.rgb;
    const lit = r > 8 || g > 8 || b > 8;
    if (lit) {
      const grad = ctx.createRadialGradient(w / 2, 21, 2, w / 2, 21, 22);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.85)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w / 2, 21, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, w / 2 - 11, 10, 22, 22, 3);
    ctx.fill();
    ctx.fillStyle = lit ? `rgb(${r},${g},${b})` : '#cbd5e1';
    ctx.beginPath();
    ctx.arc(w / 2, 21, 7.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'touch_ttp223') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#dc2626';
    roundRect(ctx, 2, 2, w - 4, h - 14, 5);
    ctx.fill();
    // Capacitive touch concentric copper/silkscreen pad
    ctx.strokeStyle = rt.pressed ? '#fef08a' : '#fca5a5';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(w / 2, 22, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = rt.pressed ? 'rgba(250, 204, 21, 0.35)' : 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(w / 2, 22, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TOUCH', w / 2, 41);
  } else if (model === 'soil_moisture') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 6, 2, w - 12, h - 14, 4);
    ctx.fill();
    const moist = Math.max(0, Math.min(100, Number(rt.moisturePct ?? comp.params.moisturePct ?? 55)));
    // Copper trace probe fingers at top
    ctx.fillStyle = '#eab308';
    roundRect(ctx, 14, 6, 12, 26, 2);
    ctx.fill();
    roundRect(ctx, w - 26, 6, 12, 26, 2);
    ctx.fill();
    // Moisture fill indicator bar
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 10, 38, w - 20, 6, 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    roundRect(ctx, 10, 38, Math.max(2, ((w - 20) * moist) / 100), 6, 2);
    ctx.fill();
  } else if (model === 'mpu6050') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#1d4ed8';
    roundRect(ctx, 2, 2, w - 4, h - 14, 4);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, w / 2 - 9, 12, 18, 18, 2);
    ctx.fill();
    // X/Y axis arrows silkscreen
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(10, 28);
    ctx.lineTo(10, 12);
    ctx.moveTo(10, 28);
    ctx.lineTo(24, 28);
    ctx.stroke();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(w - 11, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MPU6050', w / 2, 38);
  } else if (model === 'neopixel_strip') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 2, 4, w - 4, h - 16, 4);
    ctx.fill();
    const pixels = rt.stripRgbs ?? [];
    for (let i = 0; i < 8; i++) {
      const px = 8 + i * 15.5;
      const [r, g, b] = pixels[i] ?? [0, 0, 0];
      const lit = r > 8 || g > 8 || b > 8;
      if (lit) {
        const grad = ctx.createRadialGradient(px + 6, 17, 1, px + 6, 17, 11);
        grad.addColorStop(0, `rgba(${r},${g},${b},0.85)`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px + 6, 17, 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#e2e8f0';
      roundRect(ctx, px, 11, 12, 12, 2);
      ctx.fill();
      ctx.fillStyle = lit ? `rgb(${r},${g},${b})` : '#64748b';
      ctx.beginPath();
      ctx.arc(px + 6, 17, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (model === 'led_matrix_8x8') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#15803d';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 6, 5, w - 12, h - 22, 3);
    ctx.fill();
    const rows = rt.matrixRows ?? [0, 0, 0, 0, 0, 0, 0, 0];
    const cellW = (w - 20) / 8;
    const cellH = (h - 30) / 8;
    for (let r = 0; r < 8; r++) {
      const rowMask = rows[r] ?? 0;
      for (let c = 0; c < 8; c++) {
        const on = (rowMask & (1 << (7 - c))) !== 0;
        const cx = 10 + c * cellW + cellW / 2;
        const cy = 9 + r * cellH + cellH / 2;
        ctx.fillStyle = on ? '#ef4444' : '#334155';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (model === 'tm1637_4digit') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0369a1';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 7, 6, w - 14, h - 22, 3);
    ctx.fill();
    const digits = rt.tm1637Digits ?? [0, 0, 0, 0];
    const colon = (digits[1] & 0x80) !== 0;
    const segColor = (on: boolean) => (on ? '#ef4444' : '#334155');
    for (let d = 0; d < 4; d++) {
      const bits = digits[d] & 0x7f;
      const dx = 14 + d * 22 + (d >= 2 ? 4 : 0);
      const dw = 14;
      const topY = 12;
      const midY = 26;
      const botY = 40;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      const segs: Array<[number, number, number, number, number]> = [
        [0, dx + 2, topY, dx + dw - 2, topY],
        [1, dx + dw, topY + 2, dx + dw, midY - 2],
        [2, dx + dw, midY + 2, dx + dw, botY - 2],
        [3, dx + 2, botY, dx + dw - 2, botY],
        [4, dx, midY + 2, dx, botY - 2],
        [5, dx, topY + 2, dx, midY - 2],
        [6, dx + 2, midY, dx + dw - 2, midY],
      ];
      for (const [b, x1, y1, x2, y2] of segs) {
        ctx.strokeStyle = segColor((bits & (1 << b)) !== 0);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
    // Colon dots between digit 1 and 2
    ctx.fillStyle = segColor(colon);
    ctx.beginPath();
    ctx.arc(w / 2, 20, 1.8, 0, Math.PI * 2);
    ctx.arc(w / 2, 32, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'laser_ky008') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 2, 4, w - 4, h - 16, 4);
    ctx.fill();
    // Brass laser housing cylinder
    ctx.fillStyle = '#d9a05b';
    roundRect(ctx, 10, 10, w - 20, 20, 4);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(w - 14, 20, 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (rt.laserOn) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(w - 14, 20, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(239,68,68,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w - 10, 20);
      ctx.lineTo(w + 18, 20);
      ctx.stroke();
    }
  } else if (model === 'joystick_ky023') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 2, 2, w - 4, h - 12, 5);
    ctx.fill();
    // Gimbal box
    ctx.fillStyle = '#334155';
    roundRect(ctx, 16, 12, w - 32, h - 32, 4);
    ctx.fill();
    const jx = ((rt.joyX ?? 50) - 50) / 50;
    const jy = ((rt.joyY ?? 50) - 50) / 50;
    const cx = w / 2 + jx * 12;
    const cy = (h - 10) / 2 + jy * 12;
    ctx.fillStyle = rt.pressed ? '#2dd4bf' : '#1e293b';
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rt.pressed ? '#5eead4' : '#64748b';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (model === 'rotary_encoder') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    // Silver bushing + D-shaft indicator rotating by rotaryPos
    const cx = w / 2;
    const cy = (h - 12) / 2;
    ctx.fillStyle = '#94a3b8';
    roundRect(ctx, cx - 18, cy - 16, 36, 32, 3);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
    const ang = ((rt.rotaryPos ?? 0) * Math.PI) / 10;
    ctx.strokeStyle = rt.pressed ? '#0d9488' : '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * 11, cy + Math.sin(ang) * 11);
    ctx.stroke();
  } else if (model === 'dip_switch_4') {
    // Red 4-way DIP body with pins top and bottom
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    for (const p of def.pins) {
      ctx.beginPath();
      ctx.moveTo(p.x, h / 2);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#dc2626';
    roundRect(ctx, 4, 14, w - 8, h - 28, 3);
    ctx.fill();
    const dips = rt.dipStates ?? [false, false, false, false];
    for (let i = 0; i < 4; i++) {
      const sx = 9 + i * 16;
      ctx.fillStyle = '#0f172a';
      roundRect(ctx, sx, 19, 8, h - 38, 1.5);
      ctx.fill();
      const on = Boolean(dips[i]);
      ctx.fillStyle = on ? '#2dd4bf' : '#f8fafc';
      roundRect(ctx, sx + 0.5, on ? 20 : h - 31, 7, 11, 1.5);
      ctx.fill();
    }
  } else if (model === 'tilt_switch') {
    drawBottomLeads(h - 14, 2.2);
    // Gold/brass SW-520D ball tilt cylinder
    ctx.fillStyle = '#d9a05b';
    roundRect(ctx, 10, 6, w - 20, h - 22, 6);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = rt.toggled ? '#2dd4bf' : '#334155';
    ctx.beginPath();
    ctx.arc(w / 2, rt.toggled ? 14 : 26, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'ir_obstacle' || model === 'flame_sensor') {
    drawBottomLeads(h - 10, 2.2);
    const isFlame = model === 'flame_sensor';
    ctx.fillStyle = isFlame ? '#b91c1c' : '#0284c7';
    roundRect(ctx, 2, 4, w - 4, h - 14, 4);
    ctx.fill();
    // Front IR LEDs
    if (isFlame) {
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(18, 22, 6.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(16, 17, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(16, 32, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Blue trimpot + trigger LED
    ctx.fillStyle = '#1d4ed8';
    roundRect(ctx, 32, 14, 16, 16, 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(40, 22, 4, 0, Math.PI * 2);
    ctx.fill();
    const active = isFlame ? rt.flameDetected : rt.obstacleDetected;
    ctx.fillStyle = active ? '#34d399' : '#1e293b';
    ctx.beginPath();
    ctx.arc(w - 12, 16, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'gas_mq2') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#1d4ed8';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    // Silver stainless steel mesh cap
    const ppm = Number(rt.gasPpm ?? comp.params.gasPpm ?? 180);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(w / 2, 25, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ppm > 500 ? 'rgba(249,115,22,0.55)' : '#64748b';
    ctx.beginPath();
    ctx.arc(w / 2, 25, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MQ-2', w / 2, 48);
  } else if (model === 'water_level') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#b91c1c';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    // Exposed copper trace stripes
    ctx.fillStyle = '#eab308';
    for (let x = 10; x <= w - 12; x += 7) {
      ctx.fillRect(x, 8, 2.5, h - 24);
    }
    const pct = Math.max(0, Math.min(100, Number(rt.waterLevelPct ?? comp.params.waterLevelPct ?? 0)));
    if (pct > 0) {
      const fillH = ((h - 24) * pct) / 100;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fillRect(6, 8 + (h - 24 - fillH), w - 12, fillH);
    }
  } else if (model === 'ds18b20' || model === 'hall_sensor') {
    drawBottomLeads(h - 12, 2.2);
    if (model === 'hall_sensor') {
      ctx.fillStyle = '#0f172a';
      roundRect(ctx, 4, 4, w - 8, h - 16, 4);
      ctx.fill();
      ctx.fillStyle = rt.magneticDetected ? '#34d399' : '#334155';
      ctx.beginPath();
      ctx.arc(w - 11, 13, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 13, 8, w - 26, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 6.8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(model === 'ds18b20' ? 'DS18B20' : 'HALL', w / 2, 22);
  } else if (model === 'rtc_ds3231') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#1d4ed8';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    // Silver CR2032 coin battery holder
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 8, 9, 34, 34, 4);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(25, 26, 13, 0, Math.PI * 2);
    ctx.fill();
    // DS3231 SOIC-16 chip
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 48, 14, 24, 18, 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 6.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DS3231', 60, 42);
  } else if (model === 'gps_neo6m') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0369a1';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    // Beige ceramic GPS patch antenna
    ctx.fillStyle = '#f5e6c8';
    roundRect(ctx, 8, 8, 36, 36, 3);
    ctx.fill();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(26, 26, 3, 0, Math.PI * 2);
    ctx.fill();
    // u-blox RF shield
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 48, 12, 30, 24, 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(74, 42, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 6.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NEO-6M', 63, 45);
  } else if (model === 'inductor') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(def.pins[0].x, def.pins[0].y);
    ctx.lineTo(def.pins[1].x, def.pins[1].y);
    ctx.stroke();
    ctx.fillStyle = '#15803d';
    roundRect(ctx, 11, 4, w - 22, h - 8, 5);
    ctx.fill();
    for (const [idx, c] of ['#78350f', '#111827', '#78350f', '#eab308'].entries()) {
      ctx.fillStyle = c;
      ctx.fillRect(16 + idx * 8, 4.5, 3, h - 9);
    }
  } else if (model === 'diode_zener') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(def.pins[0].x, def.pins[0].y);
    ctx.lineTo(def.pins[1].x, def.pins[1].y);
    ctx.stroke();
    ctx.fillStyle = '#f97316';
    roundRect(ctx, 14, 5, w - 28, h - 10, 3);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(w - 20, 5.5, 4.5, h - 11);
  } else if (model === 'ic_74hc595') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    for (const p of def.pins) {
      ctx.beginPath();
      ctx.moveTo(p.x, h / 2);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 4, 18, w - 8, h - 36, 3);
    ctx.fill();
    // Pin 1 notch on left
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(4, h / 2, 5, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('74HC595N', w / 2, h / 2 - 4);
    const bits = rt.shiftRegByte ?? 0;
    for (let b = 0; b < 8; b++) {
      ctx.fillStyle = (bits & (1 << b)) !== 0 ? '#2dd4bf' : '#334155';
      ctx.beginPath();
      ctx.arc(24 + b * 11, h / 2 + 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (model === 'sd_card_module') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0369a1';
    roundRect(ctx, 2, 2, w - 4, h - 12, 4);
    ctx.fill();
    // Silver MicroSD slot cage
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 18, 6, w - 36, h - 22, 3);
    ctx.fill();
    // Black MicroSD card inserted inside
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 26, 2, w - 52, 16, 2);
    ctx.fill();
    ctx.fillStyle = rt.sdActive ? '#34d399' : '#334155';
    ctx.beginPath();
    ctx.arc(10, 14, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'gsm_sim800l') {
    drawBottomLeads(h - 10, 2.4);
    // Red SIM800L breakout PCB
    ctx.fillStyle = '#b91c1c';
    roundRect(ctx, 2, 2, w - 4, h - 12, 5);
    ctx.fill();
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Silver GSM RF shield
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 14, 10, w - 34, h - 32, 3);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SIM800L', (w - 6) / 2, (h - 12) / 2);
    // Brass IPEX antenna & spring coil
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(w - 11, 14, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(w - 11, 10);
    ctx.lineTo(w - 11, 2);
    ctx.stroke();
    // Network status LED
    ctx.fillStyle = rt.gsmRegistered ? '#22c55e' : '#ef4444';
    ctx.beginPath();
    ctx.arc(10, 12, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'lora_sx1278') {
    drawBottomLeads(h - 10, 2.4);
    // Deep blue Ra-02 / SX1278 LoRa module PCB
    ctx.fillStyle = '#1e3a8a';
    roundRect(ctx, 2, 2, w - 4, h - 12, 5);
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Aluminum RF shield can
    ctx.fillStyle = '#e2e8f0';
    roundRect(ctx, 12, 10, w - 32, h - 30, 3);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SX1278', (w - 8) / 2, (h - 14) / 2);
    // IPEX antenna port
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(w - 10, 13, 3.8, 0, Math.PI * 2);
    ctx.fill();
    // TX activity LED
    ctx.fillStyle = (rt.loraTxCount ?? 0) > 0 ? '#38bdf8' : '#334155';
    ctx.beginPath();
    ctx.arc(9, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (model === 'battery_lipo') {
    drawBottomLeads(h - 10, 2.4);
    // Metallic silver-grey Li-Po pouch cell
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 4, 4, w - 8, h - 16, 6);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Yellow Kapton protection tape strip at top
    ctx.fillStyle = '#d97706';
    roundRect(ctx, 5, 4, w - 10, 12, 3);
    ctx.fill();
    const pct = Math.max(0, Math.min(100, Number(rt.batteryPct ?? comp.params.batteryPct ?? 100)));
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Number(comp.params.voltage ?? 3.7).toFixed(1)}V ${Math.round(pct)}%`, w / 2, (h - 6) / 2);
    // Charge bar
    ctx.fillStyle = '#334155';
    roundRect(ctx, 10, h - 22, w - 20, 4, 2);
    ctx.fill();
    ctx.fillStyle = pct > 35 ? '#10b981' : pct > 15 ? '#f59e0b' : '#ef4444';
    roundRect(ctx, 10, h - 22, ((w - 20) * pct) / 100, 4, 2);
    ctx.fill();
  } else {
    drawBottomLeads(h - 10, 2.2);
    const isHwOnly = def.simCapability === 'HARDWARE_ONLY';
    const isVisualOnly = def.simCapability === 'VISUAL_ONLY';
    // Module PCB body
    ctx.fillStyle = isHwOnly ? '#272038' : '#13314a';
    roundRect(ctx, 2, 2, w - 4, h - 12, 5);
    ctx.fill();
    ctx.strokeStyle = isHwOnly
      ? 'rgba(245, 158, 11, 0.55)'
      : isVisualOnly
        ? 'rgba(148, 163, 184, 0.5)'
        : 'rgba(45, 212, 191, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Corner mounting holes
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(8, 8, 2, 0, Math.PI * 2);
    ctx.arc(w - 8, 8, 2, 0, Math.PI * 2);
    ctx.fill();

    // Central IC chip package
    const icW = Math.min(26, Math.max(14, w * 0.34));
    const icH = Math.min(18, Math.max(11, (h - 22) * 0.45));
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, (w - icW) / 2, 14, icW, icH, 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Short title silkscreen
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const shortTitle = def.name
      .replace(/\s*\([^)]*\)/g, '')
      .slice(0, 12);
    ctx.fillText(shortTitle, w / 2, 8.5);

    // Live telemetry readout on simulated auto modules
    let readout = '';
    if (model === 'bmp280') {
      readout = `${Number(rt.temperatureC ?? 27.2).toFixed(1)}C ${Math.round(Number(rt.pressureHpa ?? 1013))}hPa`;
    } else if (model === 'sht31') {
      readout = `${Number(rt.temperatureC ?? 26.8).toFixed(1)}C ${Math.round(Number(rt.humidityPct ?? 62))}%`;
    } else if (model === 'vl53l0x') {
      readout = `${Math.round(Number(rt.distanceCm ?? 35) * 10)}mm`;
    } else if (model === 'hx711') {
      readout = `${Number(rt.weightGrams ?? 125.4).toFixed(1)}g`;
    } else if (model === 'ads1115') {
      readout = `${Number(rt.adcVolts ?? 1.65).toFixed(2)}V`;
    } else if (model === 'ina219') {
      readout = `${Number(rt.busVoltageV ?? 12.1).toFixed(1)}V ${Math.round(Number(rt.currentSensorMa ?? 420))}mA`;
    } else if (isHwOnly) {
      readout = 'HW ONLY';
    } else if (isVisualOnly) {
      readout = 'VISUAL';
    }

    if (readout) {
      ctx.fillStyle = isHwOnly ? '#fbbf24' : '#5eead4';
      ctx.font = '600 6.8px "JetBrains Mono", monospace';
      ctx.fillText(readout.slice(0, 14), w / 2, h - 18);
    }
  }
}

export function drawComponentPreview(
  ctx: CanvasRenderingContext2D,
  def: ComponentDefinition,
  canvasWidth: number,
  canvasHeight: number,
  onPluginImageLoaded?: () => void,
  overrideParams?: ComponentParams
): void {
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  const pad = 6;
  const availW = Math.max(16, canvasWidth - pad * 2);
  const availH = Math.max(16, canvasHeight - pad * 2);
  const scale = Math.min(availW / Math.max(1, def.width), availH / Math.max(1, def.height));
  const drawW = def.width * scale;
  const drawH = def.height * scale;
  const offsetX = (canvasWidth - drawW) / 2;
  const offsetY = (canvasHeight - drawH) / 2;

  const mergedParams = overrideParams ? { ...def.params, ...overrideParams } : { ...def.params };
  const previewComp: PlacedComponent = {
    instanceId: '_preview',
    defId: def.id,
    x: 0,
    y: 0,
    rotation: 0,
    params: mergedParams,
    runtimeState: {
      brightness: def.model === 'led' ? 0.65 : 0,
      rgb:
        def.model === 'led_rgb' || def.model === 'neopixel'
          ? [45, 212, 191]
          : [0, 0, 0],
      pressed: false,
      toggled: false,
      knobPct: 50,
      lightPct: 60,
      distanceCm: 25,
      temperatureC: Number(mergedParams.temperatureC ?? 28),
      humidityPct: Number(mergedParams.humidityPct ?? 60),
      soundLevelPct: Number(mergedParams.soundLevelPct ?? 45),
      soundThresholdPct: Number(mergedParams.soundThresholdPct ?? 55),
      motionDetected: false,
      rfidPresent: false,
      rfidUid: 'A3 B4 19 0F',
      irCode: null,
      activeKey: null,
      angleDeg: 45,
      rpm: 0,
      relayClosed: false,
      buzzerOn: false,
      buzzerFreq: 0,
      lcdLines: ['MicroControlSim', 'I2C Ready!'],
      lcdBacklight: true,
      oledLines: ['SSD1306', '128x64 I2C'],
      tftLines: ['ILI9341 TFT'],
      sevenSegBits: 0b0111111,
      currentMa: 0,
      voltageDrop: 0,
      joyX: 50,
      joyY: 50,
      rotaryPos: 0,
      rotaryPhaseA: true,
      rotaryPhaseB: true,
      dipStates: [true, false, true, false],
      obstacleDetected: false,
      flameDetected: false,
      gasPpm: Number(mergedParams.gasPpm ?? 180),
      waterLevelPct: 35,
      lux: Number(mergedParams.lux ?? 450),
      magneticDetected: false,
      tm1637Digits: [0b0111111, 0b10000110, 0b1011011, 0b1001111],
      matrixRows: [0x3c, 0x42, 0xa5, 0x81, 0xa5, 0x99, 0x42, 0x3c],
      stripRgbs: [
        [239, 68, 68],
        [245, 158, 11],
        [34, 197, 94],
        [45, 212, 191],
        [59, 130, 246],
        [168, 85, 247],
        [236, 72, 153],
        [248, 250, 252],
      ],
      shiftRegByte: 0b10101010,
      sdActive: false,
      laserOn: true,
      regulatedVolts: 5.0,
    },
  };

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  if (def.isCustomPlugin && def.svg) {
    const img = getSvgPluginImage(def.id, def.svg, def.width, def.height, onPluginImageLoaded);
    if (img) {
      ctx.drawImage(img, 0, 0, def.width, def.height);
    } else {
      ctx.fillStyle = '#1e293b';
      roundRect(ctx, 2, 2, def.width - 4, def.height - 4, 6);
      ctx.fill();
    }
  } else {
    drawComponentBody(ctx, previewComp, def, previewComp.runtimeState);
  }
  ctx.restore();
}

export function drawComponentDesignatorLabel(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  def: ComponentDefinition,
  label: string,
  selected: boolean,
  isDark: boolean
): void {
  if (!label) return;
  const scale = comp.scale ?? 1;
  const rad = ((comp.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = comp.x + def.width / 2;
  const cy = comp.y + def.height / 2;
  const hw = (def.width * scale) / 2;
  const hh = (def.height * scale) / 2;

  const corners = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([lx, ly]) => [cx + lx * cos - ly * sin, cy + lx * sin + ly * cos] as const);

  let minY = Infinity;
  for (const [, wy] of corners) {
    if (wy < minY) minY = wy;
  }

  ctx.save();
  ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width;
  const padX = 4.5;
  const bw = tw + padX * 2;
  const bh = 13;
  const bx = cx - bw / 2;
  const by = minY - bh - 4;

  ctx.fillStyle = selected
    ? 'rgba(13, 148, 136, 0.92)'
    : isDark
    ? 'rgba(15, 23, 42, 0.86)'
    : 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = selected
    ? '#5eead4'
    : isDark
    ? 'rgba(148, 163, 184, 0.48)'
    : 'rgba(100, 116, 139, 0.45)';
  ctx.lineWidth = 0.9;
  roundRect(ctx, bx, by, bw, bh, 3.5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = selected ? '#ffffff' : isDark ? '#e2e8f0' : '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, by + bh / 2 + 0.3);
  ctx.restore();
}

function wrapNoteLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const rawParagraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of rawParagraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const token of words) {
      const test = current + token;
      if (ctx.measureText(test).width <= maxWidth || current.length === 0) {
        if (ctx.measureText(test).width > maxWidth && current.length === 0) {
          // Break single very long word by character
          let chunk = '';
          for (const ch of token) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk.length > 0) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = test;
        }
      } else {
        lines.push(current.trimEnd());
        current = token.trimStart();
      }
    }
    if (current.length > 0) {
      lines.push(current.trimEnd());
    }
  }
  return lines.length > 0 ? lines : [''];
}

export function drawStickyNotes(
  ctx: CanvasRenderingContext2D,
  notes: CircuitNote[],
  selectedNoteId: string | null,
  zoom: number,
  emptyPlaceholder: string
): void {
  if (!notes.length) return;
  const invZ = 1 / Math.max(0.5, zoom);

  for (const note of notes) {
    const pal =
      STICKY_NOTE_COLOR_OPTIONS.find((o) => o.id === note.color) ??
      STICKY_NOTE_COLOR_OPTIONS[0];
    const selected = note.id === selectedNoteId;
    const headerH = 14;

    ctx.save();
    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    roundRect(ctx, note.x + 2, note.y + 3, note.width, note.height, 6);
    ctx.fill();

    // Note paper body
    ctx.fillStyle = pal.bgHex;
    roundRect(ctx, note.x, note.y, note.width, note.height, 6);
    ctx.fill();

    // Header bar clipped to rounded top
    ctx.save();
    roundRect(ctx, note.x, note.y, note.width, note.height, 6);
    ctx.clip();

    ctx.fillStyle = pal.headerHex;
    ctx.fillRect(note.x, note.y, note.width, headerH);

    // Subtle drag handle dots in header
    ctx.fillStyle = withAlpha(pal.borderHex, 0.6);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(note.x + 9 + i * 5, note.y + headerH / 2, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Body text
    const padX = 7;
    const padTop = headerH + 5;
    const maxTextW = Math.max(24, note.width - padX * 2);
    const hasText = note.text.trim().length > 0;
    ctx.font = hasText
      ? '500 10px "Plus Jakarta Sans", sans-serif'
      : 'italic 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = hasText ? pal.textHex : withAlpha(pal.textHex, 0.55);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const lines = wrapNoteLines(ctx, hasText ? note.text : emptyPlaceholder, maxTextW);
    const lineH = 13;
    const maxLines = Math.max(1, Math.floor((note.height - padTop - 5) / lineH));
    for (let i = 0; i < Math.min(lines.length, maxLines); i++) {
      let line = lines[i];
      if (i === maxLines - 1 && lines.length > maxLines) {
        line = line.length > 3 ? `${line.slice(0, -1)}…` : `${line}…`;
      }
      ctx.fillText(line, note.x + padX, note.y + padTop + i * lineH);
    }

    ctx.restore();

    // Border & selection ring
    ctx.strokeStyle = selected ? '#14b8a6' : pal.borderHex;
    ctx.lineWidth = selected ? Math.max(1.8, 2 * invZ) : 1.1;
    roundRect(ctx, note.x, note.y, note.width, note.height, 6);
    ctx.stroke();

    // Bottom-right resize handle when selected
    if (selected) {
      const hs = Math.max(7, Math.min(11, 8.5 * invZ));
      const hx = note.x + note.width;
      const hy = note.y + note.height;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0d9488';
      ctx.lineWidth = Math.max(1.3, 1.6 * invZ);
      roundRect(ctx, hx - hs / 2, hy - hs / 2, hs, hs, 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }
}
