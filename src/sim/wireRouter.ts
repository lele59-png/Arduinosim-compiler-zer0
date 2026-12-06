import {
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_WIDTH,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  getBoardPins,
  getComponentBodyRect,
  getComponentOrientedBounds,
  getHoleByRef,
  getRotatedComponentPinPos,
  isPointInsideOrientedBounds,
  type OrientedBodyBounds,
} from './breadboardLayout';
import type {
  BoardDefinition,
  ComponentDefinition,
  PlacedComponent,
  WireConnection,
} from '../types/models';

export type Point2D = [number, number];

const BASE_STEP = 8;
const DIRS: ReadonlyArray<[number, number]> = [
  [1, 0], // 0: right
  [0, 1], // 1: down
  [-1, 0], // 2: left
  [0, -1], // 3: up
];

interface MinHeapItem {
  stateIdx: number;
  f: number;
}

class MinHeap {
  private data: MinHeapItem[] = [];

  get size(): number {
    return this.data.length;
  }

  push(item: MinHeapItem): void {
    const arr = this.data;
    arr.push(item);
    let i = arr.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (arr[parent].f <= arr[i].f) break;
      const tmp = arr[parent];
      arr[parent] = arr[i];
      arr[i] = tmp;
      i = parent;
    }
  }

  pop(): MinHeapItem | undefined {
    const arr = this.data;
    if (arr.length === 0) return undefined;
    const top = arr[0];
    const last = arr.pop()!;
    if (arr.length > 0) {
      arr[0] = last;
      let i = 0;
      const n = arr.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && arr[l].f < arr[smallest].f) smallest = l;
        if (r < n && arr[r].f < arr[smallest].f) smallest = r;
        if (smallest === i) break;
        const tmp = arr[i];
        arr[i] = arr[smallest];
        arr[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

export function resolveRouterPinPos(
  ref: string,
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[]
): Point2D | null {
  if (ref.startsWith('board:')) {
    const bp = getBoardPins(board).find((p) => p.ref === ref);
    if (bp) return [bp.x, bp.y];
    const normalized = ref === 'board:GND2' ? 'board:GND' : ref;
    const bp2 = getBoardPins(board).find(
      (p) => p.ref === normalized || `board:${p.pinName}` === normalized
    );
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

interface ComponentObstacle {
  instanceId: string;
  bounds: OrientedBodyBounds;
}

interface RoutingGrid {
  originX: number;
  originY: number;
  step: number;
  cols: number;
  rows: number;
  obstacles: ComponentObstacle[];
  // 0 = free, 1 = near component buffer, 2 = inside MCU interior, 3 = blocked component body
  baseCostMap: Uint8Array;
  wireUsage: Uint16Array;
}

function createRoutingGrid(
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  extraPoints: Point2D[] = []
): RoutingGrid {
  const defById = new Map(definitions.map((d) => [d.id, d]));
  const obstacles: ComponentObstacle[] = [];

  let minX = Math.min(BOARD_X, BB_ORIGIN_X);
  let minY = Math.min(BOARD_Y, BB_ORIGIN_Y);
  let maxX = Math.max(BOARD_X + BOARD_W, BB_ORIGIN_X + BB_WIDTH);
  let maxY = Math.max(BOARD_Y + BOARD_H, BB_ORIGIN_Y + BB_HEIGHT);

  for (const comp of components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    obstacles.push({
      instanceId: comp.instanceId,
      bounds: getComponentOrientedBounds(comp, def),
    });
    const rect = getComponentBodyRect(comp, def);
    if (rect.x < minX) minX = rect.x;
    if (rect.y < minY) minY = rect.y;
    if (rect.x + rect.w > maxX) maxX = rect.x + rect.w;
    if (rect.y + rect.h > maxY) maxY = rect.y + rect.h;
  }

  for (const [px, py] of extraPoints) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }

  const pad = 96;
  const rawW = maxX - minX + pad * 2;
  const rawH = maxY - minY + pad * 2;
  let step = BASE_STEP;
  while ((rawW / step) * (rawH / step) > 26000) {
    step += 2;
  }

  const originX = Math.floor((minX - pad) / step) * step;
  const originY = Math.floor((minY - pad) / step) * step;
  const cols = Math.max(12, Math.ceil((maxX + pad - originX) / step) + 1);
  const rows = Math.max(12, Math.ceil((maxY + pad - originY) / step) + 1);

  const baseCostMap = new Uint8Array(cols * rows);
  const wireUsage = new Uint16Array(cols * rows);

  // MCU board interior obstacle (leave top/bottom pin rows outside)
  const mcuLeft = BOARD_X + 10;
  const mcuRight = BOARD_X + BOARD_W - 10;
  const mcuTop = BOARD_Y + 22;
  const mcuBot = BOARD_Y + BOARD_H - 22;

  for (let r = 0; r < rows; r++) {
    const wy = originY + r * step;
    for (let c = 0; c < cols; c++) {
      const wx = originX + c * step;
      const idx = r * cols + c;

      let blocked = false;
      let near = false;

      for (const obs of obstacles) {
        if (isPointInsideOrientedBounds(wx, wy, obs.bounds, 7)) {
          blocked = true;
          break;
        }
        if (!near && isPointInsideOrientedBounds(wx, wy, obs.bounds, 15)) {
          near = true;
        }
      }

      if (blocked) {
        baseCostMap[idx] = 3;
      } else if (wx >= mcuLeft && wx <= mcuRight && wy >= mcuTop && wy <= mcuBot) {
        baseCostMap[idx] = 2;
      } else if (near) {
        baseCostMap[idx] = 1;
      }
    }
  }

  // Ensure board pin references are registered cleanly
  void board;

  return {
    originX,
    originY,
    step,
    cols,
    rows,
    obstacles,
    baseCostMap,
    wireUsage,
  };
}

function getPreferredPinAnchor(
  ref: string,
  pos: Point2D,
  grid: RoutingGrid
): { gx: number; gy: number; exitDir: number } {
  let targetX = pos[0];
  let targetY = pos[1];
  let exitDir = -1;

  if (ref.startsWith('board:')) {
    // Board top pins exit upwards, bottom pins exit downwards
    if (Math.abs(pos[1] - (BOARD_Y + 12)) < 8) {
      targetY = pos[1] - grid.step * 1.5;
      exitDir = 3;
    } else if (Math.abs(pos[1] - (BOARD_Y + BOARD_H - 12)) < 8) {
      targetY = pos[1] + grid.step * 1.5;
      exitDir = 1;
    }
  } else {
    // If the pin sits near or inside its own component's obstacle box, nudge outward from center
    const colon = ref.indexOf(':');
    const compId = colon > 0 && !ref.startsWith('bb:') ? ref.slice(0, colon) : null;
    const ownObs = compId ? grid.obstacles.find((o) => o.instanceId === compId) : undefined;
    if (ownObs && isPointInsideOrientedBounds(pos[0], pos[1], ownObs.bounds, 8)) {
      const dx = pos[0] - ownObs.bounds.cx;
      const dy = pos[1] - ownObs.bounds.cy;
      if (Math.abs(dy) >= Math.abs(dx)) {
        const sign = dy >= 0 ? 1 : -1;
        targetY = pos[1] + sign * grid.step * 1.25;
        exitDir = sign > 0 ? 1 : 3;
      } else {
        const sign = dx >= 0 ? 1 : -1;
        targetX = pos[0] + sign * grid.step * 1.25;
        exitDir = sign > 0 ? 0 : 2;
      }
    }
  }

  const gx = Math.max(0, Math.min(grid.cols - 1, Math.round((targetX - grid.originX) / grid.step)));
  const gy = Math.max(0, Math.min(grid.rows - 1, Math.round((targetY - grid.originY) / grid.step)));
  return { gx, gy, exitDir };
}

function simplifyOrthogonalPath(pts: Point2D[]): Point2D[] {
  if (pts.length <= 2) return pts;
  const dedup: Point2D[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = dedup[dedup.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) > 0.5) {
      dedup.push(pts[i]);
    }
  }
  if (dedup.length <= 2) return dedup;

  const out: Point2D[] = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const dx1 = b[0] - a[0];
    const dy1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dy2 = c[1] - b[1];
    const cross = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(cross) < 0.1 && dx1 * dx2 + dy1 * dy2 >= 0) {
      continue; // collinear
    }
    out.push(b);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

function routeOnGrid(
  grid: RoutingGrid,
  fromRef: string,
  toRef: string,
  p1: Point2D,
  p2: Point2D
): Point2D[] {
  const start = getPreferredPinAnchor(fromRef, p1, grid);
  const goal = getPreferredPinAnchor(toRef, p2, grid);

  if (start.gx === goal.gx && start.gy === goal.gy) {
    return [p1, p2];
  }

  const { cols, rows, baseCostMap, wireUsage } = grid;
  const totalCells = cols * rows;
  const stateCount = totalCells * 4;
  const gScore = new Float32Array(stateCount);
  gScore.fill(Infinity);
  const parent = new Int32Array(stateCount);
  parent.fill(-1);
  const closed = new Uint8Array(stateCount);

  const heap = new MinHeap();
  const h = (gx: number, gy: number) => (Math.abs(goal.gx - gx) + Math.abs(goal.gy - gy)) * 10;

  // Local pin escape zones: allow traversing cells very close to p1 or p2 so pinned leads never deadlock
  const startRawGx = Math.max(0, Math.min(cols - 1, Math.round((p1[0] - grid.originX) / grid.step)));
  const startRawGy = Math.max(0, Math.min(rows - 1, Math.round((p1[1] - grid.originY) / grid.step)));
  const goalRawGx = Math.max(0, Math.min(cols - 1, Math.round((p2[0] - grid.originX) / grid.step)));
  const goalRawGy = Math.max(0, Math.min(rows - 1, Math.round((p2[1] - grid.originY) / grid.step)));

  const isEndpointEscape = (gx: number, gy: number) =>
    (Math.abs(gx - start.gx) <= 1 && Math.abs(gy - start.gy) <= 1) ||
    (Math.abs(gx - startRawGx) <= 1 && Math.abs(gy - startRawGy) <= 1) ||
    (Math.abs(gx - goal.gx) <= 1 && Math.abs(gy - goal.gy) <= 1) ||
    (Math.abs(gx - goalRawGx) <= 1 && Math.abs(gy - goalRawGy) <= 1);

  const initDirs = start.exitDir >= 0 ? [start.exitDir] : [0, 1, 2, 3];
  for (const d of initDirs) {
    const sIdx = (start.gy * cols + start.gx) * 4 + d;
    gScore[sIdx] = 0;
    heap.push({ stateIdx: sIdx, f: h(start.gx, start.gy) });
  }

  let bestGoalState = -1;
  let iterations = 0;
  const maxIterations = Math.min(90000, stateCount);

  while (heap.size > 0 && iterations++ < maxIterations) {
    const cur = heap.pop()!;
    const sIdx = cur.stateIdx;
    if (closed[sIdx]) continue;
    closed[sIdx] = 1;

    const dir = sIdx & 3;
    const cellIdx = sIdx >> 2;
    const cx = cellIdx % cols;
    const cy = (cellIdx / cols) | 0;

    if (cx === goal.gx && cy === goal.gy) {
      bestGoalState = sIdx;
      break;
    }

    const curG = gScore[sIdx];

    for (let nd = 0; nd < 4; nd++) {
      // Disallow immediate 180-degree reversal
      if ((nd ^ 2) === dir) continue;
      const nx = cx + DIRS[nd][0];
      const ny = cy + DIRS[nd][1];
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;

      const nCell = ny * cols + nx;
      const cellCode = baseCostMap[nCell];
      const escape = isEndpointEscape(nx, ny);

      // Component bodies (code 3) are hard obstacles unless escaping the endpoint pin itself
      if (cellCode === 3 && !escape) continue;

      const nsIdx = nCell * 4 + nd;
      if (closed[nsIdx]) continue;

      let stepCost = 10;
      if (nd !== dir) stepCost += 18; // Prefer long straight segments
      if (cellCode === 1) stepCost += 9; // Buffer around components
      else if (cellCode === 2 && !escape) stepCost += 160; // Strongly avoid crossing MCU body
      else if (cellCode === 3 && escape) stepCost += 28; // Escape straight out of pin lead

      const used = wireUsage[nCell];
      if (used > 0) {
        stepCost += Math.min(48, used * 14); // Spread parallel wires into neat lanes
      }

      const nextG = curG + stepCost;
      if (nextG < gScore[nsIdx]) {
        gScore[nsIdx] = nextG;
        parent[nsIdx] = sIdx;
        heap.push({ stateIdx: nsIdx, f: nextG + h(nx, ny) });
      }
    }
  }

  // Fallback if completely boxed in: route allowing component cells with high penalty
  if (bestGoalState === -1) {
    return buildFallbackAvoidPath(p1, p2, grid);
  }

  const gridPts: Point2D[] = [];
  let trace = bestGoalState;
  while (trace !== -1) {
    const cellIdx = trace >> 2;
    const gx = cellIdx % cols;
    const gy = (cellIdx / cols) | 0;
    wireUsage[cellIdx] = Math.min(255, wireUsage[cellIdx] + 1);
    gridPts.push([grid.originX + gx * grid.step, grid.originY + gy * grid.step]);
    trace = parent[trace];
  }
  gridPts.reverse();

  const fullPts: Point2D[] = [p1, ...gridPts, p2];
  return simplifyOrthogonalPath(fullPts);
}

function buildFallbackAvoidPath(p1: Point2D, p2: Point2D, grid: RoutingGrid): Point2D[] {
  // Simple L-shaped or U-shaped detour above/below obstacles if boxed in
  const midX = (p1[0] + p2[0]) / 2;
  const aboveY = Math.min(p1[1], p2[1]) - 36;
  const belowY = Math.max(p1[1], p2[1]) + 36;
  const testY = aboveY > grid.originY + 16 ? aboveY : belowY;
  return simplifyOrthogonalPath([p1, [p1[0], testY], [midX, testY], [p2[0], testY], p2]);
}

export function computeSingleAutoWireRoute(
  fromRef: string,
  toRef: string,
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  existingWires: WireConnection[] = []
): Point2D[] | null {
  const p1 = resolveRouterPinPos(fromRef, board, components, definitions);
  const p2 = resolveRouterPinPos(toRef, board, components, definitions);
  if (!p1 || !p2) return null;

  const extra: Point2D[] = [p1, p2];
  for (const w of existingWires) {
    const wp1 = resolveRouterPinPos(w.fromRef, board, components, definitions);
    const wp2 = resolveRouterPinPos(w.toRef, board, components, definitions);
    if (wp1) extra.push(wp1);
    if (wp2) extra.push(wp2);
  }

  const grid = createRoutingGrid(board, components, definitions, extra);

  // Seed wireUsage with existing auto-routed wires so live preview steers into an open lane
  for (const w of existingWires) {
    if (!w.autoRoute) continue;
    const wp1 = resolveRouterPinPos(w.fromRef, board, components, definitions);
    const wp2 = resolveRouterPinPos(w.toRef, board, components, definitions);
    if (wp1 && wp2) {
      routeOnGrid(grid, w.fromRef, w.toRef, wp1, wp2);
    }
  }

  return routeOnGrid(grid, fromRef, toRef, p1, p2);
}

export function computeAllAutoWireRoutes(
  wires: WireConnection[],
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[]
): Map<string, Point2D[]> {
  const result = new Map<string, Point2D[]>();
  const autoWires = wires.filter((w) => w.autoRoute);
  if (autoWires.length === 0) return result;

  const endpoints: Array<{ wire: WireConnection; p1: Point2D; p2: Point2D; dist: number }> = [];
  const extra: Point2D[] = [];

  for (const w of autoWires) {
    const p1 = resolveRouterPinPos(w.fromRef, board, components, definitions);
    const p2 = resolveRouterPinPos(w.toRef, board, components, definitions);
    if (!p1 || !p2) continue;
    extra.push(p1, p2);
    endpoints.push({
      wire: w,
      p1,
      p2,
      dist: Math.hypot(p2[0] - p1[0], p2[1] - p1[1]),
    });
  }

  if (endpoints.length === 0) return result;

  const grid = createRoutingGrid(board, components, definitions, extra);

  // Route shorter wires first so long jumpers detour cleanly around tight local connections
  endpoints.sort((a, b) => a.dist - b.dist);

  for (const item of endpoints) {
    const path = routeOnGrid(grid, item.wire.fromRef, item.wire.toRef, item.p1, item.p2);
    result.set(item.wire.id, path);
  }

  return result;
}

export function distPointToPolyline(px: number, py: number, pts: Point2D[]): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(px - pts[0][0], py - pts[0][1]);
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    }
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    const d = Math.hypot(px - projX, py - projY);
    if (d < minD) minD = d;
  }
  return minD;
}

export function samplePointAlongPolyline(pts: Point2D[], tNorm: number): Point2D | null {
  if (pts.length === 0) return null;
  if (pts.length === 1) return pts[0];
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen < 0.001) return pts[0];
  const target = Math.max(0, Math.min(1, tNorm)) * totalLen;
  let accum = 0;
  for (let i = 0; i < segLens.length; i++) {
    const segLen = segLens[i];
    if (accum + segLen >= target || i === segLens.length - 1) {
      const localT = segLen > 0.001 ? (target - accum) / segLen : 0;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * localT,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * localT,
      ];
    }
    accum += segLen;
  }
  return pts[pts.length - 1];
}
