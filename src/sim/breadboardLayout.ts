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
  const cx = def.width / 2;
  const cy = def.height / 2;
  const dx = pin.x - cx;
  const dy = pin.y - cy;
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

export function findFreeBreadboardPlacement(
  def: ComponentDefinition,
  existing: PlacedComponent[],
  definitions: ComponentDefinition[]
): [number, number] {
  const pin0 = def.pins[0];
  if (!pin0) return [BB_ORIGIN_X + 40, BB_ORIGIN_Y + 60];

  const occupiedTopCols = new Set<number>();
  const occupiedBotCols = new Set<number>();
  const topRows = new Set(['A', 'B', 'C', 'D', 'E']);
  const botRows = new Set(['F', 'G', 'H', 'I', 'J']);

  for (const c of existing) {
    const cDef = definitions.find((d) => d.id === c.defId);
    if (!cDef) continue;
    for (const p of cDef.pins) {
      const [px, py] = getRotatedComponentPinPos(c, cDef, p.name);
      const h = findNearestBreadboardHole(px, py, 10);
      if (h) {
        if (topRows.has(h.rowLabel)) occupiedTopCols.add(h.col);
        else if (botRows.has(h.rowLabel)) occupiedBotCols.add(h.col);
      }
    }
  }

  const minPx = def.pins.length > 0 ? Math.min(...def.pins.map((p) => p.x)) : 0;
  const maxPx = def.pins.length > 0 ? Math.max(...def.pins.map((p) => p.x)) : 0;
  const spanCols = Math.max(1, Math.round((maxPx - minPx) / BB_PITCH) + 1);

  const candidateRows =
    def.model === 'pushbutton'
      ? ['E']
      : def.model === 'seven_seg'
      ? ['C', 'D', 'B', 'E']
      : ['D', 'E', 'C', 'J', 'I'];
  const straddlesRavine = def.model === 'pushbutton' || def.model === 'seven_seg';

  for (const rowKey of candidateRows) {
    const isTopRow = topRows.has(rowKey);
    for (let col = 4; col <= BB_COLS - spanCols; col++) {
      let clash = false;
      for (let dc = 0; dc < spanCols; dc++) {
        const c = col + dc;
        if (straddlesRavine) {
          if (occupiedTopCols.has(c) || occupiedBotCols.has(c)) {
            clash = true;
            break;
          }
        } else if (isTopRow ? occupiedTopCols.has(c) : occupiedBotCols.has(c)) {
          clash = true;
          break;
        }
      }
      if (!clash) {
        const hole = getHoleByRef(`bb:${rowKey}_${col}`);
        if (hole) return [hole.x - pin0.x, hole.y - pin0.y];
      }
    }
  }

  const fallbackRow = def.model === 'seven_seg' ? 'C' : 'E';
  const fallbackHole = getHoleByRef(`bb:${fallbackRow}_10`);
  if (fallbackHole) return [fallbackHole.x - pin0.x, fallbackHole.y - pin0.y];
  return [BB_ORIGIN_X + 40, BB_ORIGIN_Y + 60];
}
