import type { BoardDefinition, ComponentDefinition, PlacedComponent } from '../types/models';

export const BB_ORIGIN_X = 280;
export const BB_ORIGIN_Y = 330;
export const BB_COLS = 30;
export const BB_PITCH = 16;
export const BB_WIDTH = BB_COLS * BB_PITCH + 32; // 512
export const BB_HEIGHT = 266;

export const BOARD_X = 36;
export const BOARD_Y = 230;
export const BOARD_W = 212;
export const BOARD_H = 148;

export interface BreadboardHole {
  ref: string;
  stripId: string;
  x: number;
  y: number;
  rowLabel: string;
  col: number;
}

export interface BoardPinPos {
  pinName: string;
  ref: string;
  x: number;
  y: number;
  side: 'top' | 'bottom';
  functions: string[];
}

interface RowDef {
  key: string;
  y: number;
  isRail?: boolean;
}

function buildBreadboardHoles(): BreadboardHole[] {
  const holes: BreadboardHole[] = [];
  const rowDefs: RowDef[] = [
    { key: 'TP', y: BB_ORIGIN_Y + 14, isRail: true },
    { key: 'TN', y: BB_ORIGIN_Y + 30, isRail: true },
    { key: 'A', y: BB_ORIGIN_Y + 54 },
    { key: 'B', y: BB_ORIGIN_Y + 70 },
    { key: 'C', y: BB_ORIGIN_Y + 86 },
    { key: 'D', y: BB_ORIGIN_Y + 102 },
    { key: 'E', y: BB_ORIGIN_Y + 118 },
    { key: 'F', y: BB_ORIGIN_Y + 146 },
    { key: 'G', y: BB_ORIGIN_Y + 162 },
    { key: 'H', y: BB_ORIGIN_Y + 178 },
    { key: 'I', y: BB_ORIGIN_Y + 194 },
    { key: 'J', y: BB_ORIGIN_Y + 210 },
    { key: 'BP', y: BB_ORIGIN_Y + 234, isRail: true },
    { key: 'BN', y: BB_ORIGIN_Y + 250, isRail: true },
  ];

  const topRows = new Set(['A', 'B', 'C', 'D', 'E']);
  for (let c = 1; c <= BB_COLS; c++) {
    const x = BB_ORIGIN_X + 16 + (c - 1) * BB_PITCH;
    for (const r of rowDefs) {
      const stripId = r.isRail
        ? `bb_rail_${r.key}`
        : topRows.has(r.key)
        ? `bb_top_${c}`
        : `bb_bot_${c}`;
      holes.push({
        ref: `bb:${r.key}_${c}`,
        stripId,
        x,
        y: r.y,
        rowLabel: r.key,
        col: c,
      });
    }
  }
  return holes;
}

export const BREADBOARD_HOLES: BreadboardHole[] = buildBreadboardHoles();

const holesByRef = new Map<string, BreadboardHole>(
  BREADBOARD_HOLES.map((h) => [h.ref, h])
);

export function getHoleByRef(ref: string): BreadboardHole | undefined {
  return holesByRef.get(ref);
}

export function getBoardPinCapabilities(board: BoardDefinition, pinName: string): string[] {
  if (pinName === 'GND' || pinName === 'GND2') return ['GND'];
  if (pinName === '5V' || pinName === '3.3V' || pinName === 'VIN') return ['POWER'];
  const tags: string[] = [];
  if (board.digitalPins.includes(pinName)) tags.push('GPIO');
  if (board.pwmPins.includes(pinName)) tags.push('PWM');
  if (board.analogPins.includes(pinName)) tags.push('ADC');
  if (board.dacPins.includes(pinName)) tags.push('DAC');
  if (board.i2c.sda === pinName || board.i2c.scl === pinName) tags.push('I2C');
  if (
    board.spi.mosi === pinName ||
    board.spi.miso === pinName ||
    board.spi.sck === pinName ||
    board.spi.ss === pinName
  ) {
    tags.push('SPI');
  }
  if (board.uart.some((u) => u.tx === pinName || u.rx === pinName)) tags.push('UART');
  return tags.length === 0 ? ['GPIO'] : tags;
}

export function getBoardPins(board: BoardDefinition): BoardPinPos[] {
  const pins: BoardPinPos[] = [];
  const topList = board.digitalPins.slice(0, 14);
  const topPins = ['GND', ...topList];
  const topStep = topPins.length > 1 ? Math.min(12.2, (BOARD_W - 28) / (topPins.length - 1)) : 12.2;

  topPins.forEach((p, idx) => {
    const x = BOARD_X + 18 + idx * topStep;
    pins.push({
      pinName: p,
      ref: `board:${p}`,
      x,
      y: BOARD_Y + 12,
      side: 'top',
      functions: getBoardPinCapabilities(board, p),
    });
  });

  const analogList = board.analogPins.slice(0, 6);
  const extraDac = board.dacPins
    .filter((d) => !topPins.includes(d) && !analogList.includes(d))
    .slice(0, 2);
  const botPins = ['3.3V', '5V', 'GND2', 'VIN', ...analogList, ...extraDac];
  const botStep = botPins.length > 1 ? Math.min(17, (BOARD_W - 32) / (botPins.length - 1)) : 17;

  botPins.forEach((p, idx) => {
    const x = BOARD_X + 20 + idx * botStep;
    const normalized = p === 'GND2' ? 'GND' : p;
    pins.push({
      pinName: normalized,
      ref: `board:${p}`,
      x,
      y: BOARD_Y + BOARD_H - 12,
      side: 'bottom',
      functions: getBoardPinCapabilities(board, normalized),
    });
  });

  return pins;
}

export function getRotatedComponentPinPos(
  comp: PlacedComponent,
  def: ComponentDefinition,
  pinName: string
): [number, number] {
  const pin = def.pins.find((p) => p.name === pinName);
  if (!pin) return [comp.x, comp.y];
  const scale = comp.scale ?? 1;
  const cx = def.width / 2;
  const cy = def.height / 2;
  const dx = (pin.x - cx) * scale;
  const dy = (pin.y - cy) * scale;
  const rad = ((comp.rotation ?? 0) * Math.PI) / 180;
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
  return [comp.x + cx + rx, comp.y + cy + ry];
}

export function findNearestBreadboardHole(
  x: number,
  y: number,
  maxDist = 9
): BreadboardHole | undefined {
  let best: BreadboardHole | undefined;
  let bestD = maxDist * maxDist;
  for (const h of BREADBOARD_HOLES) {
    const dx = h.x - x;
    const dy = h.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD) {
      bestD = d2;
      best = h;
    }
  }
  return best;
}

export interface BreadboardSnapResult {
  dx: number;
  dy: number;
  matchedCount: number;
}

const TOP_ROWS = new Set(['A', 'B', 'C', 'D', 'E']);
const BOT_ROWS = new Set(['F', 'G', 'H', 'I', 'J']);

export function findBestBreadboardSnap(
  comp: PlacedComponent,
  def: ComponentDefinition,
  maxDist = 18
): BreadboardSnapResult | null {
  if (def.pins.length === 0) return null;

  const pinWorld = def.pins.map((p) => getRotatedComponentPinPos(comp, def, p.name));
  const candidates: Array<{ dx: number; dy: number }> = [];
  const seenKey = new Set<string>();

  for (let i = 0; i < pinWorld.length; i++) {
    const [px, py] = pinWorld[i];
    for (const h of BREADBOARD_HOLES) {
      const dx = h.x - px;
      const dy = h.y - py;
      if (dx * dx + dy * dy <= maxDist * maxDist) {
        const key = `${Math.round(dx * 10)}_${Math.round(dy * 10)}`;
        if (!seenKey.has(key)) {
          seenKey.add(key);
          candidates.push({ dx, dy });
        }
      }
    }
  }

  let best: { dx: number; dy: number; matchedCount: number; score: number } | null = null;
  const straddlesRavine = def.model === 'pushbutton' || def.model === 'seven_seg';

  for (const cand of candidates) {
    let matchedCount = 0;
    const stripSet = new Set<string>();
    let hasTop = false;
    let hasBot = false;

    for (const [px, py] of pinWorld) {
      const h = findNearestBreadboardHole(px + cand.dx, py + cand.dy, 1.0);
      if (h) {
        matchedCount++;
        stripSet.add(h.stripId);
        if (TOP_ROWS.has(h.rowLabel)) hasTop = true;
        else if (BOT_ROWS.has(h.rowLabel)) hasBot = true;
      }
    }

    if (matchedCount < def.pins.length) continue;

    // All pins aligned: avoid same-strip shorts across distinct pins
    let score = matchedCount * 1000 + stripSet.size * 40;
    if (straddlesRavine && hasTop && hasBot) score += 250;
    const distSq = cand.dx * cand.dx + cand.dy * cand.dy;
    score -= distSq * 0.01;

    if (!best || score > best.score) {
      best = { dx: cand.dx, dy: cand.dy, matchedCount, score };
    }
  }

  return best ? { dx: best.dx, dy: best.dy, matchedCount: best.matchedCount } : null;
}

export const GRID_ORIGIN_X = BB_ORIGIN_X + 16;
export const GRID_ORIGIN_Y = BB_ORIGIN_Y + 54;

export interface PinAlignmentInfo {
  pinName: string;
  holeRef: string;
  holeLabel: string;
  x: number;
  y: number;
}

export interface ComponentGridSnapResult {
  x: number;
  y: number;
  snappedToHoles: boolean;
  matchedHoleRefs: string[];
  pinAlignments: PinAlignmentInfo[];
}

export const SNAP_GRID_PITCHES = [8, 16, 32] as const;
export type SnapGridPitch = (typeof SNAP_GRID_PITCHES)[number];

export function snapComponentToBreadboardGrid(
  comp: PlacedComponent,
  def: ComponentDefinition,
  maxHoleDist = 28,
  gridPitch: number = BB_PITCH
): ComponentGridSnapResult {
  const safePitch = Math.max(4, gridPitch || BB_PITCH);
  if (def.pins.length > 0) {
    // 1. Prefer full-component snap where every pin lands cleanly on a breadboard hole
    const fullSnap = findBestBreadboardSnap(comp, def, maxHoleDist);
    if (fullSnap) {
      const nx = comp.x + fullSnap.dx;
      const ny = comp.y + fullSnap.dy;
      const snappedComp: PlacedComponent = { ...comp, x: nx, y: ny };
      const pinAlignments: PinAlignmentInfo[] = [];
      const matchedHoleRefs: string[] = [];
      for (const p of def.pins) {
        const [px, py] = getRotatedComponentPinPos(snappedComp, def, p.name);
        const h = findNearestBreadboardHole(px, py, 2.0);
        if (h) {
          matchedHoleRefs.push(h.ref);
          pinAlignments.push({
            pinName: p.name,
            holeRef: h.ref,
            holeLabel: `${h.rowLabel}${h.col}`,
            x: h.x,
            y: h.y,
          });
        }
      }
      return {
        x: nx,
        y: ny,
        snappedToHoles: true,
        matchedHoleRefs,
        pinAlignments,
      };
    }

    // 2. Partial hole snap (e.g., scaled/angled or partially overlapping breadboard)
    let bestSingle: { dx: number; dy: number; d2: number } | null = null;
    for (const p of def.pins) {
      const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
      const h = findNearestBreadboardHole(px, py, maxHoleDist);
      if (h) {
        const dx = h.x - px;
        const dy = h.y - py;
        const d2 = dx * dx + dy * dy;
        if (!bestSingle || d2 < bestSingle.d2) {
          bestSingle = { dx, dy, d2 };
        }
      }
    }
    if (bestSingle) {
      const nx = comp.x + bestSingle.dx;
      const ny = comp.y + bestSingle.dy;
      const snappedComp: PlacedComponent = { ...comp, x: nx, y: ny };
      const pinAlignments: PinAlignmentInfo[] = [];
      const matchedHoleRefs: string[] = [];
      for (const p of def.pins) {
        const [px, py] = getRotatedComponentPinPos(snappedComp, def, p.name);
        const h = findNearestBreadboardHole(px, py, 2.0);
        if (h) {
          matchedHoleRefs.push(h.ref);
          pinAlignments.push({
            pinName: p.name,
            holeRef: h.ref,
            holeLabel: `${h.rowLabel}${h.col}`,
            x: h.x,
            y: h.y,
          });
        }
      }
      return {
        x: nx,
        y: ny,
        snappedToHoles: matchedHoleRefs.length > 0,
        matchedHoleRefs,
        pinAlignments,
      };
    }

    // 3. Off-breadboard fallback: snap pin 0 to the configured grid pitch aligned with breadboard origin
    const [p0x, p0y] = getRotatedComponentPinPos(comp, def, def.pins[0].name);
    const snappedX = GRID_ORIGIN_X + Math.round((p0x - GRID_ORIGIN_X) / safePitch) * safePitch;
    const snappedY = GRID_ORIGIN_Y + Math.round((p0y - GRID_ORIGIN_Y) / safePitch) * safePitch;
    return {
      x: comp.x + (snappedX - p0x),
      y: comp.y + (snappedY - p0y),
      snappedToHoles: false,
      matchedHoleRefs: [],
      pinAlignments: [],
    };
  }

  // Pinless components: snap center to configured grid pitch
  const cx = comp.x + def.width / 2;
  const cy = comp.y + def.height / 2;
  const gx = GRID_ORIGIN_X + Math.round((cx - GRID_ORIGIN_X) / safePitch) * safePitch;
  const gy = GRID_ORIGIN_Y + Math.round((cy - GRID_ORIGIN_Y) / safePitch) * safePitch;
  return {
    x: comp.x + (gx - cx),
    y: comp.y + (gy - cy),
    snappedToHoles: false,
    matchedHoleRefs: [],
    pinAlignments: [],
  };
}

export interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OrientedBodyBounds {
  cx: number;
  cy: number;
  cosNeg: number;
  sinNeg: number;
  localMinX: number;
  localMaxX: number;
  localMinY: number;
  localMaxY: number;
}

export function getComponentLocalBodyRect(
  def: ComponentDefinition
): { lx: number; ly: number; lw: number; lh: number } {
  const w = def.width;
  const h = def.height;
  let lx = 2;
  let ly = 2;
  let lw = Math.max(4, w - 4);
  let lh = Math.max(4, h - 4);

  if (def.model === 'resistor' || def.model === 'diode') {
    lx = 10;
    ly = 3;
    lw = Math.max(8, w - 20);
    lh = Math.max(8, h - 6);
  } else if (def.model === 'pushbutton' || def.model === 'seven_seg') {
    lx = 2;
    ly = 4;
    lw = Math.max(8, w - 4);
    lh = Math.max(8, h - 8);
  } else if (def.pins.length > 0 && def.pins.every((p) => p.y >= h * 0.65)) {
    // Upright breadboard component whose pin leads occupy the bottom ~10px
    lx = 1;
    ly = 1;
    lw = Math.max(6, w - 2);
    lh = Math.max(8, h - 11);
  }
  return { lx, ly, lw, lh };
}

export function getComponentOrientedBounds(
  comp: PlacedComponent,
  def: ComponentDefinition
): OrientedBodyBounds {
  const scale = comp.scale ?? 1;
  const { lx, ly, lw, lh } = getComponentLocalBodyRect(def);
  const halfOrigW = def.width / 2;
  const halfOrigH = def.height / 2;
  const rot = (((comp.rotation ?? 0) % 360) + 360) % 360;
  const rad = (rot * Math.PI) / 180;
  return {
    cx: comp.x + halfOrigW,
    cy: comp.y + halfOrigH,
    cosNeg: Math.cos(-rad),
    sinNeg: Math.sin(-rad),
    localMinX: (lx - halfOrigW) * scale,
    localMaxX: (lx + lw - halfOrigW) * scale,
    localMinY: (ly - halfOrigH) * scale,
    localMaxY: (ly + lh - halfOrigH) * scale,
  };
}

export function isPointInsideOrientedBounds(
  wx: number,
  wy: number,
  b: OrientedBodyBounds,
  margin = 0
): boolean {
  const dx = wx - b.cx;
  const dy = wy - b.cy;
  const rx = dx * b.cosNeg - dy * b.sinNeg;
  const ry = dx * b.sinNeg + dy * b.cosNeg;
  return (
    rx >= b.localMinX - margin &&
    rx <= b.localMaxX + margin &&
    ry >= b.localMinY - margin &&
    ry <= b.localMaxY + margin
  );
}

export function getComponentBodyRect(
  comp: PlacedComponent,
  def: ComponentDefinition
): Rect2D {
  const scale = comp.scale ?? 1;
  const { lx, ly, lw, lh } = getComponentLocalBodyRect(def);

  const rot = (((comp.rotation ?? 0) % 360) + 360) % 360;
  const cx = def.width / 2;
  const cy = def.height / 2;
  const corners: Array<[number, number]> = [
    [lx, ly],
    [lx + lw, ly],
    [lx + lw, ly + lh],
    [lx, ly + lh],
  ];
  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [px, py] of corners) {
    const dx = (px - cx) * scale;
    const dy = (py - cy) * scale;
    const wx = comp.x + cx + dx * cos - dy * sin;
    const wy = comp.y + cy + dx * sin + dy * cos;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wy < minY) minY = wy;
    if (wy > maxY) maxY = wy;
  }

  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function isPointInsideRect(
  px: number,
  py: number,
  r: Rect2D,
  margin = 0
): boolean {
  return (
    px >= r.x - margin &&
    px <= r.x + r.w + margin &&
    py >= r.y - margin &&
    py <= r.y + r.h + margin
  );
}

export function rectsOverlap(a: Rect2D, b: Rect2D, gap = 0): boolean {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

export function getBlockedHoleRefs(
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  margin = 4.5
): Set<string> {
  const blocked = new Set<string>();
  const bodyRects: Rect2D[] = [];
  for (const comp of components) {
    const def = definitions.find((d) => d.id === comp.defId);
    if (!def) continue;
    bodyRects.push(getComponentBodyRect(comp, def));
  }
  if (bodyRects.length === 0) return blocked;

  for (const h of BREADBOARD_HOLES) {
    for (const r of bodyRects) {
      if (isPointInsideRect(h.x, h.y, r, margin)) {
        blocked.add(h.ref);
        break;
      }
    }
  }
  return blocked;
}

export function findOpenHoleOnStrip(
  holeRef: string,
  occupiedHoleRefs: Set<string>,
  preferOuter = true,
  blockedHoleRefs?: Set<string>
): BreadboardHole | undefined {
  const baseHole = getHoleByRef(holeRef);
  if (!baseHole) return undefined;

  const isFreeAndClear = (h: BreadboardHole) =>
    !occupiedHoleRefs.has(h.ref) && !(blockedHoleRefs && blockedHoleRefs.has(h.ref));

  if (baseHole.stripId.startsWith('bb_rail_')) {
    const railKey = baseHole.rowLabel;
    const railHoles = BREADBOARD_HOLES.filter((h) => h.rowLabel === railKey).sort(
      (a, b) => Math.abs(a.col - baseHole.col) - Math.abs(b.col - baseHole.col)
    );
    return (
      railHoles.find(isFreeAndClear) ??
      railHoles.find((h) => !occupiedHoleRefs.has(h.ref))
    );
  }

  const isTop = TOP_ROWS.has(baseHole.rowLabel);
  const rowOrder = isTop
    ? preferOuter
      ? ['B', 'A', 'C', 'D', 'E']
      : ['D', 'E', 'C', 'B', 'A']
    : preferOuter
    ? ['I', 'H', 'J', 'G', 'F']
    : ['G', 'H', 'I', 'J', 'F'];

  // First pass: find an unblocked, unoccupied hole
  for (const rKey of rowOrder) {
    const candidate = getHoleByRef(`bb:${rKey}_${baseHole.col}`);
    if (candidate && isFreeAndClear(candidate)) {
      return candidate;
    }
  }
  // Second pass: if preferOuter order missed open rows on the other side of the component, scan all rows on the strip
  const allRows = isTop ? ['E', 'D', 'C', 'B', 'A'] : ['J', 'I', 'H', 'G', 'F'];
  for (const rKey of allRows) {
    const candidate = getHoleByRef(`bb:${rKey}_${baseHole.col}`);
    if (candidate && isFreeAndClear(candidate)) {
      return candidate;
    }
  }
  // Last-resort fallback (unoccupied only)
  for (const rKey of rowOrder) {
    const candidate = getHoleByRef(`bb:${rKey}_${baseHole.col}`);
    if (candidate && !occupiedHoleRefs.has(candidate.ref)) {
      return candidate;
    }
  }
  return undefined;
}

export function findFreeBreadboardPlacement(
  def: ComponentDefinition,
  existing: PlacedComponent[],
  definitions: ComponentDefinition[],
  rotation = 0
): [number, number] {
  const pin0 = def.pins[0];
  if (!pin0) return [BB_ORIGIN_X + 40, BB_ORIGIN_Y + 60];

  const occupiedTopCols = new Set<number>();
  const occupiedBotCols = new Set<number>();
  const existingRects: Rect2D[] = [];

  for (const c of existing) {
    const cDef = definitions.find((d) => d.id === c.defId);
    if (!cDef) continue;
    existingRects.push(getComponentBodyRect(c, cDef));
    for (const p of cDef.pins) {
      const [px, py] = getRotatedComponentPinPos(c, cDef, p.name);
      const h = findNearestBreadboardHole(px, py, 10);
      if (h) {
        if (TOP_ROWS.has(h.rowLabel)) occupiedTopCols.add(h.col);
        else if (BOT_ROWS.has(h.rowLabel)) occupiedBotCols.add(h.col);
      }
    }
  }

  const probeComp: PlacedComponent = {
    instanceId: '_probe',
    defId: def.id,
    x: 0,
    y: 0,
    rotation,
    params: def.params,
    runtimeState: {
      brightness: 0,
      rgb: [0, 0, 0],
      pressed: false,
      toggled: false,
      knobPct: 50,
      lightPct: 50,
      distanceCm: 40,
      temperatureC: 25,
      humidityPct: 50,
      motionDetected: false,
      rfidPresent: false,
      rfidUid: 'A1B2C3D4',
      irCode: null,
      activeKey: null,
      angleDeg: 0,
      rpm: 0,
      relayClosed: false,
      buzzerOn: false,
      buzzerFreq: 0,
      lcdLines: ['', ''],
      lcdBacklight: true,
      oledLines: [],
      tftLines: [],
      sevenSegBits: 0,
      currentMa: 0,
      voltageDrop: 0,
    },
  };
  const rotPin0 = getRotatedComponentPinPos(probeComp, def, pin0.name);
  const relPins = def.pins.map((p) => {
    const [rx, ry] = getRotatedComponentPinPos(probeComp, def, p.name);
    return { name: p.name, dx: rx - rotPin0[0], dy: ry - rotPin0[1] };
  });

  const isUprightBottomPins =
    def.pins.length > 0 && def.pins.every((p) => p.y >= def.height * 0.65);

  const candidateRows =
    def.model === 'pushbutton'
      ? ['E']
      : def.model === 'seven_seg'
      ? ['C', 'D', 'B', 'E']
      : isUprightBottomPins
      ? ['F', 'B', 'C']
      : ['D', 'E', 'C', 'G', 'H'];

  for (const rowKey of candidateRows) {
    for (let col = 4; col <= BB_COLS - 1; col++) {
      const anchorHole = getHoleByRef(`bb:${rowKey}_${col}`);
      if (!anchorHole) continue;
      const candX = anchorHole.x - rotPin0[0];
      const candY = anchorHole.y - rotPin0[1];

      const candComp: PlacedComponent = { ...probeComp, x: candX, y: candY };
      const candRect = getComponentBodyRect(candComp, def);

      // Ensure body does not overlap any existing component body
      if (existingRects.some((r) => rectsOverlap(candRect, r, 6))) {
        continue;
      }

      let valid = true;
      for (const rp of relPins) {
        const px = candX + rotPin0[0] + rp.dx;
        const py = candY + rotPin0[1] + rp.dy;
        const h = findNearestBreadboardHole(px, py, 1.0);
        if (!h || h.rowLabel === 'TP' || h.rowLabel === 'TN' || h.rowLabel === 'BP' || h.rowLabel === 'BN') {
          valid = false;
          break;
        }
        if (TOP_ROWS.has(h.rowLabel) && occupiedTopCols.has(h.col)) {
          valid = false;
          break;
        }
        if (BOT_ROWS.has(h.rowLabel) && occupiedBotCols.has(h.col)) {
          valid = false;
          break;
        }
        // Ensure at least 1 other hole on the same strip is NOT covered by this component's body
        const stripRows = TOP_ROWS.has(h.rowLabel)
          ? ['A', 'B', 'C', 'D', 'E']
          : ['F', 'G', 'H', 'I', 'J'];
        const hasOpenClearHole = stripRows.some((rk) => {
          if (rk === h.rowLabel) return false;
          const sh = getHoleByRef(`bb:${rk}_${h.col}`);
          return sh ? !isPointInsideRect(sh.x, sh.y, candRect, 4.5) : false;
        });
        if (!hasOpenClearHole) {
          valid = false;
          break;
        }
      }
      if (valid) {
        return [candX, candY];
      }
    }
  }

  const fallbackRow = def.model === 'seven_seg' ? 'C' : isUprightBottomPins ? 'F' : 'E';
  const fallbackHole = getHoleByRef(`bb:${fallbackRow}_10`);
  if (fallbackHole) return [fallbackHole.x - rotPin0[0], fallbackHole.y - rotPin0[1]];
  return [BB_ORIGIN_X + 40, BB_ORIGIN_Y + 60];
}
