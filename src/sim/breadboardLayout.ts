import type { BoardDefinition } from '../boards/types';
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
}

export const BOARD_X = 36;
export const BOARD_Y = 230;
export const BOARD_W = 212;
export const BOARD_H = 148;

export function getBoardPins(board: BoardDefinition): BoardPinPos[] {
  const pins: BoardPinPos[] = [];
  // Top header: up to 14 digital pins (or subset cleanly spaced)
  const topList = board.digitalPins.slice(0, 14).map((p) => String(p));
  const topPins = ['GND', ...topList];
  topPins.forEach((p, idx) => {
    const x = BOARD_X + 20 + idx * 12.2;
    pins.push({
      pinName: p,
      ref: `board:${p}`,
      x,
      y: BOARD_Y + 12,
      side: 'top',
    });
  });

  // Bottom header: Power + Analog pins
  const analogList = board.analogPins.slice(0, 6);
  const botPins = ['3.3V', '5V', 'GND2', 'VIN', ...analogList];
  botPins.forEach((p, idx) => {
    const x = BOARD_X + 24 + idx * 17;
    const normalized = p === 'GND2' ? 'GND' : p;
    pins.push({
      pinName: normalized,
      ref: `board:${p}`,
      x,
      y: BOARD_Y + BOARD_H - 12,
      side: 'bottom',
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
