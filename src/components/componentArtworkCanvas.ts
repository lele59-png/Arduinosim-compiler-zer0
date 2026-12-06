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
import type {
  BoardDefinition,
  ComponentDefinition,
  PlacedComponent,
  WireConnection,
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

export function drawBreadboardSurface(
  ctx: CanvasRenderingContext2D,
  isDark: boolean,
  hoveredHoleRef: string | null,
  activeWireFromRef: string | null,
  netlist: NetlistResult
): void {
  const bx = BB_ORIGIN_X;
  const by = BB_ORIGIN_Y;
  const bw = BB_WIDTH;
  const bh = BB_HEIGHT;

  // Drop shadow + board body
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.14)';
  roundRect(ctx, bx + 3, by + 5, bw, bh, 12);
  ctx.fill();

  ctx.fillStyle = isDark ? '#e6e8ec' : '#f8fafc';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();

  ctx.strokeStyle = isDark ? '#94a3b8' : '#cbd5e1';
  ctx.lineWidth = 1.5;
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.stroke();

  // Power rail stripes (+ red, - blue)
  const topRedY = by + 7;
  const topBlueY = by + 36;
  const botRedY = by + 227;
  const botBlueY = by + 256;

  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(bx + 14, topRedY);
  ctx.lineTo(bx + bw - 14, topRedY);
  ctx.moveTo(bx + 14, botRedY);
  ctx.lineTo(bx + bw - 14, botRedY);
  ctx.stroke();

  ctx.strokeStyle = '#3b82f6';
  ctx.beginPath();
  ctx.moveTo(bx + 14, topBlueY);
  ctx.lineTo(bx + bw - 14, topBlueY);
  ctx.moveTo(bx + 14, botBlueY);
  ctx.lineTo(bx + bw - 14, botBlueY);
  ctx.stroke();

  // + / - labels on rails
  ctx.font = 'bold 9px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ef4444';
  ctx.fillText('+', bx + 5, by + 14);
  ctx.fillText('+', bx + 5, by + 234);
  ctx.fillStyle = '#2563eb';
  ctx.fillText('-', bx + 6, by + 30);
  ctx.fillText('-', bx + 6, by + 250);

  // Center DIP ravine channel
  ctx.fillStyle = '#cbd5e1';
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
  ctx.fillStyle = '#64748b';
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

    ctx.fillStyle = '#1e293b';
    roundRect(ctx, h.x - 3, h.y - 3, 6, 6, 1.4);
    ctx.fill();

    if (energized) {
      ctx.strokeStyle = net?.isGnd ? '#64748b' : '#2dd4bf';
      ctx.lineWidth = 0.8;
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

  // Wires fully in the lower breadboard half bow downward to avoid crossing upper components
  if (y1 > BB_ORIGIN_Y + 132 && y2 > BB_ORIGIN_Y + 132) {
    const archDown = Math.min(44, Math.max(14, dist * 0.2));
    return [mx, my + archDown];
  }

  const arch = Math.min(68, Math.max(18, dist * 0.22));
  return [mx, my - arch];
}

export function drawBezierWires(
  ctx: CanvasRenderingContext2D,
  wires: WireConnection[],
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  netlist: NetlistResult,
  selectedWireId: string | null,
  pulsePhase: number
): void {
  for (const w of wires) {
    const p1 = resolvePinWorldPos(w.fromRef, board, components, definitions);
    const p2 = resolvePinWorldPos(w.toRef, board, components, definitions);
    if (!p1 || !p2) continue;

    const [cx, cy] = getWireBezierControlPoint(p1[0], p1[1], p2[0], p2[1]);
    const color = parseHexColor(w.color, '#22c55e');
    const isSelected = w.id === selectedWireId;
    const fromInfo = netlist.getRefInfo(w.fromRef);
    const energized = fromInfo.voltage !== null && fromInfo.voltage > 0.4;

    ctx.save();
    // Outer shadow / selection halo
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.quadraticCurveTo(cx, cy, p2[0], p2[1]);
    ctx.strokeStyle = isSelected
      ? 'rgba(250, 204, 21, 0.7)'
      : fromInfo.shortCircuit
      ? 'rgba(244, 63, 94, 0.55)'
      : 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = isSelected ? 7.5 : 5;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Main wire body
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.quadraticCurveTo(cx, cy, p2[0], p2[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Animated signal flow dot on energized wire
    if (energized) {
      const t = (pulsePhase % 1 + 1) % 1;
      const omt = 1 - t;
      const px = omt * omt * p1[0] + 2 * omt * t * cx + t * t * p2[0];
      const py = omt * omt * p1[1] + 2 * omt * t * cy + t * t * p2[1];
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Endpoint insulation boots
    for (const [ex, ey] of [p1, p2]) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ex, ey, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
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
  const rt = comp.runtimeState;

  ctx.save();
  ctx.translate(comp.x + cx, comp.y + cy);
  ctx.rotate(((comp.rotation ?? 0) * Math.PI) / 180);
  ctx.translate(-cx, -cy);

  if (selected) {
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    roundRect(ctx, -5, -5, def.width + 10, def.height + 10, 6);
    ctx.stroke();
    ctx.setLineDash([]);
  }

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

    // Color bands
    const bands = ohms >= 10000 ? ['#92400e', '#0f172a', '#f97316'] : ohms >= 1000 ? ['#92400e', '#0f172a', '#ef4444'] : ['#ef4444', '#ef4444', '#92400e'];
    bands.forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.fillRect(15 + idx * 7, 4.5, 3, h - 9);
    });
    ctx.fillStyle = '#b45309';
    ctx.fillRect(w - 17, 4.5, 2.5, h - 9);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(ohms >= 1000 ? `${(ohms / 1000).toFixed(ohms % 1000 === 0 ? 0 : 1)}k` : `${ohms}Ω`, w / 2, h + 1);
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
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 4, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rt.buzzerOn ? '#fbbf24' : '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 4, 4, 0, Math.PI * 2);
    ctx.fill();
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
    ctx.fillStyle = rt.lcdBacklight ? '#65a30d' : '#1e293b';
    roundRect(ctx, 8, 8, w - 16, h - 26, 3);
    ctx.fill();
    ctx.fillStyle = rt.lcdBacklight ? '#0f172a' : '#94a3b8';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText((rt.lcdLines[0] || '').slice(0, 16), 13, 13);
    ctx.fillText((rt.lcdLines[1] || '').slice(0, 16), 13, 28);
  } else if (model === 'oled_ssd1306') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 0, 0, w, h - 10, 5);
    ctx.fill();
    ctx.fillStyle = '#020617';
    roundRect(ctx, 6, 9, w - 12, h - 26, 3);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.font = '8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = rt.oledLines.length > 0 ? rt.oledLines : ['SSD1306 128x64'];
    lines.slice(0, 4).forEach((ln, idx) => {
      ctx.fillText(ln.slice(0, 18), 10, 12 + idx * 10);
    });
  } else if (model === 'tft_ili9341') {
    drawBottomLeads(h - 10, 2.2);
    ctx.fillStyle = '#be123c';
    roundRect(ctx, 0, 0, w, h - 10, 6);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 7, 8, w - 14, h - 26, 3);
    ctx.fill();
    ctx.fillStyle = '#34d399';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    (rt.tftLines.length ? rt.tftLines : ['ILI9341 TFT']).slice(0, 5).forEach((ln, idx) => {
      ctx.fillText(ln.slice(0, 18), 11, 14 + idx * 12);
    });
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
  } else {
    // Generic module box (rfid, ir_receiver, capacitor, transistor, mosfet, battery, power_supply, bt, wifi)
    drawBottomLeads(h - 10, 2.2);
    const palette: Record<string, string> = {
      rfid_rc522: '#1d4ed8',
      ir_receiver: '#1e293b',
      capacitor: '#0284c7',
      diode: '#0f172a',
      transistor: '#1e293b',
      mosfet: '#334155',
      battery: '#ca8a04',
      power_supply: '#0f766e',
      bluetooth_hc05: '#2563eb',
      wifi_esp01: '#0f172a',
    };
    ctx.fillStyle = palette[model] || '#334155';
    roundRect(ctx, 2, 2, w - 4, h - 12, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.name.slice(0, 12), w / 2, (h - 10) / 2);
  }
}
