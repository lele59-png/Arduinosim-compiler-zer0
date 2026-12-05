import type { BoardDefinition, PinFunctionTag } from '../boards/types';
import type { ComponentDefinition, PlacedComponent } from '../comp/types';

export const BB_ORIGIN_X = 280;
export const BB_ORIGIN_Y = 330;
export const BB_COLS = 30;
export const BB_PITCH = 16;
export const BB_WIDTH = BB_COLS * BB_PITCH + 32; // 512
export const BB_HEIGHT = 266;

export interface BreadboardHole {
  ref: string; // e.g. "bb:A_5", "bb:TP_3"
  stripId: string; // internal electrical strip id
  x: number;
  y: number;
  rowLabel: string;
  col: number;
}

export function getBreadboardHoles(): BreadboardHole[] {
  const holes: BreadboardHole[] = [];
  const rowDefs: { key: string; y: number; isRail?: boolean }[] = [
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

  for (let c = 1; c <= BB_COLS; c++) {
    const x = BB_ORIGIN_X + 16 + (c - 1) * BB_PITCH;
    for (const r of rowDefs) {
      let stripId = '';
      if (r.isRail) {
        stripId = `bb_rail_${r.key}`;
      } else if (['A', 'B', 'C', 'D', 'E'].includes(r.key)) {
        stripId = `bb_top_${c}`;
      } else {
        stripId = `bb_bot_${c}`;
      }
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

export const BREADBOARD_HOLES: BreadboardHole[] = getBreadboardHoles();

export interface BoardPinPos {
  pinName: string; // e.g. "13", "A0", "GND", "5V", "3.3V"
  ref: string; // "board:13"
  x: number;
  y: number;
  side: 'top' | 'bottom';
  functions: PinFunctionTag[];
}

export const BOARD_X = 36;
export const BOARD_Y = 230;
export const BOARD_W = 212;
export const BOARD_H = 148;

export function getBoardPinCapabilities(
  board: BoardDefinition,
  pinName: string
): PinFunctionTag[] {
  const tags: PinFunctionTag[] = [];
  if (pinName === 'GND' || pinName === 'GND2') return ['GND'];
  if (pinName === '5V' || pinName === '3.3V' || pinName === 'VIN') return ['POWER'];

  const isDigital = board.digitalPins.some((p) => String(p) === pinName);
  const isAnalog = board.analogPins.includes(pinName);
  const isPwm = board.pwmPins.some((p) => String(p) === pinName);
  const isDac = (board.dacPins || []).some((p) => String(p) === pinName);

  if (isDigital) tags.push('GPIO');
  if (isPwm) tags.push('PWM');
  if (isAnalog) tags.push('ADC');
  if (isDac) tags.push('DAC');

  if (String(board.i2c.sda) === pinName || String(board.i2c.scl) === pinName) {
    tags.push('I2C');
  }
  if (
    String(board.spi.mosi) === pinName ||
    String(board.spi.miso) === pinName ||
    String(board.spi.sck) === pinName ||
    String(board.spi.ss) === pinName
  ) {
    tags.push('SPI');
  }
  if (board.uart.some((u) => String(u.tx) === pinName || String(u.rx) === pinName)) {
    tags.push('UART');
  }

  return tags.length > 0 ? tags : ['GPIO'];
}

export function getBoardPins(board: BoardDefinition): BoardPinPos[] {
  const pins: BoardPinPos[] = [];
  const topList = board.digitalPins.slice(0, 14).map((p) => String(p));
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

  // Bottom header: Power + Analog + DAC pins
  const analogList = board.analogPins.slice(0, 6);
  const extraDac = (board.dacPins || [])
    .map((d) => String(d))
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
): { x: number; y: number } {
  const pin = def.pins.find((p) => p.name === pinName);
  if (!pin) return { x: comp.x, y: comp.y };
  const cx = def.width / 2;
  const cy = def.height / 2;
  const dx = pin.x - cx;
  const dy = pin.y - cy;
  const rad = (comp.rotation * Math.PI) / 180;
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
  return {
    x: comp.x + cx + rx,
    y: comp.y + cy + ry,
  };
}

export function findNearestBreadboardHole(x: number, y: number, maxDist = 9): BreadboardHole | null {
  let best: BreadboardHole | null = null;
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

export function getHoleByRef(ref: string): BreadboardHole | undefined {
  return BREADBOARD_HOLES.find((h) => h.ref === ref);
}

export function isComponentOnBreadboard(
  comp: PlacedComponent,
  def: ComponentDefinition
): boolean {
  for (const p of def.pins) {
    const pos = getRotatedComponentPinPos(comp, def, p.name);
    if (findNearestBreadboardHole(pos.x, pos.y, 11)) {
      return true;
    }
  }
  const cx = comp.x + def.width / 2;
  const cy = comp.y + def.height / 2;
  return (
    cx >= BB_ORIGIN_X &&
    cx <= BB_ORIGIN_X + BB_WIDTH &&
    cy >= BB_ORIGIN_Y &&
    cy <= BB_ORIGIN_Y + BB_HEIGHT
  );
}

export function findFreeBreadboardPlacement(
  def: ComponentDefinition,
  existing: PlacedComponent[],
  definitions: ComponentDefinition[]
): { x: number; y: number } {
  const pin0 = def.pins[0];
  if (!pin0) {
    return { x: BB_ORIGIN_X + 40, y: BB_ORIGIN_Y + 60 };
  }

  const occupiedTopCols = new Set<number>();
  const occupiedBotCols = new Set<number>();
  for (const c of existing) {
    const cDef = definitions.find((d) => d.id === c.defId);
    if (!cDef) continue;
    for (const p of cDef.pins) {
      const pos = getRotatedComponentPinPos(c, cDef, p.name);
      const h = findNearestBreadboardHole(pos.x, pos.y, 10);
      if (h) {
        if (['A', 'B', 'C', 'D', 'E'].includes(h.rowLabel)) {
          occupiedTopCols.add(h.col);
        } else if (['F', 'G', 'H', 'I', 'J'].includes(h.rowLabel)) {
          occupiedBotCols.add(h.col);
        }
      }
    }
  }

  const minPx = Math.min(...def.pins.map((p) => p.x));
  const maxPx = Math.max(...def.pins.map((p) => p.x));
  const spanCols = Math.max(1, Math.round((maxPx - minPx) / BB_PITCH) + 1);

  const candidateRows =
    def.model === 'pushbutton'
      ? ['E']
      : def.model === 'seven_seg'
        ? ['C', 'D', 'B', 'E']
        : ['D', 'E', 'C', 'J', 'I'];

  const straddlesRavine = def.model === 'pushbutton' || def.model === 'seven_seg';

  for (const rowKey of candidateRows) {
    const isTopRow = ['A', 'B', 'C', 'D', 'E'].includes(rowKey);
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
        if (hole) {
          return {
            x: hole.x - pin0.x,
            y: hole.y - pin0.y,
          };
        }
      }
    }
  }

  const fallbackRow = def.model === 'seven_seg' ? 'C' : 'E';
  const fallbackHole = getHoleByRef(`bb:${fallbackRow}_10`)!;
  return {
    x: fallbackHole.x - pin0.x,
    y: fallbackHole.y - pin0.y,
  };
}
