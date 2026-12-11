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
  GRID_ORIGIN_X,
  GRID_ORIGIN_Y,
} from '../sim/breadboardLayout';
import { resolveComponentLabels } from '../sim/componentLabels';
import { computeAllAutoWireRoutes } from '../sim/wireRouter';
import { sanitizeSketchSlug } from '../data/deviceStorageFolder';
import type { BoardPinElectricalState, NetlistResult } from '../sim/netlistSolver';
import type {
  BoardDefinition,
  BreadboardColor,
  CircuitNote,
  ComponentDefinition,
  PlacedComponent,
  WireConnection,
} from '../types/models';
import {
  drawBezierWires,
  drawBreadboardSurface,
  drawComponentDesignatorLabel,
  drawMcuBoard,
  drawPlacedComponent,
  drawStickyNotes,
} from './componentArtworkCanvas';

export type ExportBackgroundMode = 'THEME' | 'DARK' | 'LIGHT' | 'TRANSPARENT';

export interface PngExportConfig {
  scaleMultiplier?: number; // 1 | 2 | 3 | 4
  maxDimension?: number; // fallback cap if scaleMultiplier omitted (e.g. 1920, 2560, 4096)
  dpi?: number; // 72 | 96 | 150 | 300 | 600
  includeHeader?: boolean;
  includeGrid?: boolean;
  backgroundMode?: ExportBackgroundMode;
  showComponentLabels?: boolean;
}

export interface JsonExportConfig {
  prettyPrint?: boolean;
  indentSpaces?: 2 | 4;
  includeNetlistVoltages?: boolean;
  includeWireWaypoints?: boolean;
  includeRawCircuitSnapshot?: boolean;
  includeStickyNotes?: boolean;
}

export interface ExportCircuitPngOptions extends PngExportConfig {
  sketchName: string;
  board: BoardDefinition;
  components: PlacedComponent[];
  definitions: ComponentDefinition[];
  wires: WireConnection[];
  notes: CircuitNote[];
  pinStates: Record<string, BoardPinElectricalState>;
  netlist: NetlistResult;
  breadboardColor: BreadboardColor;
  showComponentLabels: boolean;
  isDark: boolean;
  lang: 'en' | 'ms';
}

// IEEE 802.3 CRC32 table for valid PNG pHYs chunk injection
const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeUInt32BE(buf: Uint8Array, offset: number, value: number) {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

/**
 * Inserts or replaces a standard PNG `pHYs` chunk directly after `IHDR`
 * so image viewers / print tools read the exact configured DPI.
 */
async function encodeCanvasWithDpiPngBlob(
  canvas: HTMLCanvasElement,
  dpi = 96
): Promise<Blob | null> {
  const rawBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!rawBlob) return null;

  const cleanDpi = Math.max(72, Math.min(1200, Math.round(dpi)));
  const ppu = Math.round(cleanDpi / 0.0254); // pixels per meter (unit = 1)
  const buf = new Uint8Array(await rawBlob.arrayBuffer());

  // Verify PNG signature (8 bytes) + IHDR length/type (min 33 bytes)
  if (
    buf.length < 41 ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47
  ) {
    return rawBlob;
  }

  // Strip any pre-existing pHYs chunk if present
  const chunks: Uint8Array[] = [buf.slice(0, 8)];
  let pos = 8;
  let insertedPhys = false;

  const makePhysChunk = (): Uint8Array => {
    const chunk = new Uint8Array(4 + 4 + 9 + 4);
    writeUInt32BE(chunk, 0, 9); // length
    chunk[4] = 0x70; // 'p'
    chunk[5] = 0x48; // 'H'
    chunk[6] = 0x59; // 'Y'
    chunk[7] = 0x73; // 's'
    writeUInt32BE(chunk, 8, ppu);
    writeUInt32BE(chunk, 12, ppu);
    chunk[16] = 1; // unit specifier: meter
    const sum = crc32(chunk.subarray(4, 17));
    writeUInt32BE(chunk, 17, sum);
    return chunk;
  };

  while (pos + 12 <= buf.length) {
    const len =
      ((buf[pos] << 24) |
        (buf[pos + 1] << 16) |
        (buf[pos + 2] << 8) |
        buf[pos + 3]) >>>
      0;
    const total = 12 + len;
    if (pos + total > buf.length) {
      chunks.push(buf.slice(pos));
      break;
    }
    const type = String.fromCharCode(
      buf[pos + 4],
      buf[pos + 5],
      buf[pos + 6],
      buf[pos + 7]
    );
    if (type !== 'pHYs') {
      chunks.push(buf.slice(pos, pos + total));
    }
    if (type === 'IHDR' && !insertedPhys) {
      chunks.push(makePhysChunk());
      insertedPhys = true;
    }
    pos += total;
  }

  const totalBytes = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return new Blob([out], { type: 'image/png' });
}

function computeCircuitWorldBounds(
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  notes: CircuitNote[],
  routedWirePaths: Map<string, Array<[number, number]>>,
  wires: WireConnection[],
  showComponentLabels: boolean
) {
  let minX = Math.min(BOARD_X, BB_ORIGIN_X);
  let minY = Math.min(BOARD_Y, BB_ORIGIN_Y);
  let maxX = Math.max(BOARD_X + BOARD_W, BB_ORIGIN_X + BB_WIDTH);
  let maxY = Math.max(BOARD_Y + BOARD_H, BB_ORIGIN_Y + BB_HEIGHT);

  const expand = (x0: number, y0: number, x1: number, y1: number) => {
    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
  };

  for (const comp of components) {
    const def = definitions.find((d) => d.id === comp.defId);
    if (!def) continue;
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

    let cMinX = Infinity;
    let cMinY = Infinity;
    let cMaxX = -Infinity;
    let cMaxY = -Infinity;
    for (const [wx, wy] of corners) {
      if (wx < cMinX) cMinX = wx;
      if (wy < cMinY) cMinY = wy;
      if (wx > cMaxX) cMaxX = wx;
      if (wy > cMaxY) cMaxY = wy;
    }
    expand(cMinX - 8, cMinY - (showComponentLabels ? 24 : 8), cMaxX + 8, cMaxY + 8);
  }

  for (const note of notes) {
    expand(note.x - 4, note.y - 4, note.x + note.width + 6, note.y + note.height + 6);
  }

  for (const wire of wires) {
    const pts = routedWirePaths.get(wire.id) ?? wire.waypoints;
    if (!pts) continue;
    for (const [px, py] of pts) {
      expand(px - 14, py - 14, px + 14, py + 14);
    }
  }

  const pad = 28;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

export function estimate2dExportDimensions(
  options: Pick<
    ExportCircuitPngOptions,
    | 'board'
    | 'components'
    | 'definitions'
    | 'wires'
    | 'notes'
    | 'showComponentLabels'
    | 'includeHeader'
    | 'scaleMultiplier'
    | 'maxDimension'
  >
): { width: number; height: number; exportScale: number } {
  const docNotes = options.notes.filter((n) => n.text.trim().length > 0);
  const routedWirePaths = computeAllAutoWireRoutes(
    options.wires,
    options.board,
    options.components,
    options.definitions
  );
  const bounds = computeCircuitWorldBounds(
    options.components,
    options.definitions,
    docNotes,
    routedWirePaths,
    options.wires,
    options.showComponentLabels
  );
  const worldW = Math.max(320, bounds.maxX - bounds.minX);
  const worldH = Math.max(240, bounds.maxY - bounds.minY);
  const headerH = options.includeHeader !== false ? 44 : 0;
  const totalLogicalW = worldW;
  const totalLogicalH = worldH + headerH;

  let exportScale: number;
  if (typeof options.scaleMultiplier === 'number' && options.scaleMultiplier > 0) {
    exportScale = Math.min(6, Math.max(0.5, options.scaleMultiplier));
  } else {
    const cap = options.maxDimension ?? 4096;
    exportScale = Math.min(4, cap / Math.max(totalLogicalW, totalLogicalH));
  }

  return {
    width: Math.round(totalLogicalW * exportScale),
    height: Math.round(totalLogicalH * exportScale),
    exportScale,
  };
}

function renderSceneToCanvas(
  options: ExportCircuitPngOptions,
  onImageLoad?: () => void
): HTMLCanvasElement {
  const {
    sketchName,
    board,
    components,
    definitions,
    wires,
    notes,
    pinStates,
    netlist,
    breadboardColor,
    showComponentLabels,
    isDark,
    lang,
    includeHeader = true,
    includeGrid = true,
    backgroundMode = 'THEME',
    scaleMultiplier,
    maxDimension = 4096,
  } = options;

  const effectiveDark =
    backgroundMode === 'DARK'
      ? true
      : backgroundMode === 'LIGHT'
      ? false
      : isDark;
  const isTransparent = backgroundMode === 'TRANSPARENT';

  const docNotes = notes.filter((n) => n.text.trim().length > 0);
  const routedWirePaths = computeAllAutoWireRoutes(wires, board, components, definitions);
  const bounds = computeCircuitWorldBounds(
    components,
    definitions,
    docNotes,
    routedWirePaths,
    wires,
    showComponentLabels
  );

  const worldW = Math.max(320, bounds.maxX - bounds.minX);
  const worldH = Math.max(240, bounds.maxY - bounds.minY);
  const headerH = includeHeader ? 44 : 0;
  const totalLogicalW = worldW;
  const totalLogicalH = worldH + headerH;

  const exportScale =
    typeof scaleMultiplier === 'number' && scaleMultiplier > 0
      ? Math.min(6, Math.max(0.5, scaleMultiplier))
      : Math.min(4, maxDimension / Math.max(totalLogicalW, totalLogicalH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalLogicalW * exportScale);
  canvas.height = Math.round(totalLogicalH * exportScale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(exportScale, exportScale);

  // Background
  if (!isTransparent) {
    ctx.fillStyle = effectiveDark ? '#060b18' : '#f1f5f9';
    ctx.fillRect(0, 0, totalLogicalW, totalLogicalH);
  } else {
    ctx.clearRect(0, 0, totalLogicalW, totalLogicalH);
  }

  // Documentation header bar
  if (includeHeader) {
    ctx.fillStyle = effectiveDark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, totalLogicalW, headerH);
    ctx.strokeStyle = effectiveDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, headerH);
    ctx.lineTo(totalLogicalW, headerH);
    ctx.stroke();

    // Accent bar indicator
    ctx.fillStyle = '#0d9488';
    ctx.fillRect(16, 12, 4, headerH - 24);

    ctx.fillStyle = effectiveDark ? '#f8fafc' : '#0f172a';
    ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(sketchName || 'MicroControlSim Sketch', 28, headerH / 2 - 6);

    const isMs = lang === 'ms';
    const summaryText = isMs
      ? `${board.name}  ·  ${components.length} komponen  ·  ${wires.length} wayar${
          docNotes.length > 0 ? `  ·  ${docNotes.length} nota` : ''
        }`
      : `${board.name}  ·  ${components.length} component${components.length === 1 ? '' : 's'}  ·  ${
          wires.length
        } wire${wires.length === 1 ? '' : 's'}${
          docNotes.length > 0 ? `  ·  ${docNotes.length} note${docNotes.length === 1 ? '' : 's'}` : ''
        }`;
    ctx.fillStyle = effectiveDark ? '#94a3b8' : '#475569';
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.fillText(summaryText, 28, headerH / 2 + 9);

    // Right-aligned timestamp & DPI badge
    const dateStr = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const dpiSuffix = options.dpi ? ` · ${options.dpi} DPI` : '';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${dateStr}${dpiSuffix}`, totalLogicalW - 18, headerH / 2);
  }

  // Clip & render circuit world below header
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, headerH, totalLogicalW, worldH);
  ctx.clip();
  ctx.translate(-bounds.minX, headerH - bounds.minY);

  // Subtle background alignment grid
  if (includeGrid) {
    const minorStartX =
      GRID_ORIGIN_X + Math.floor((bounds.minX - GRID_ORIGIN_X) / BB_PITCH) * BB_PITCH;
    const minorStartY =
      GRID_ORIGIN_Y + Math.floor((bounds.minY - GRID_ORIGIN_Y) / BB_PITCH) * BB_PITCH;
    ctx.lineWidth = 0.75;
    for (let gx = minorStartX; gx <= bounds.maxX; gx += BB_PITCH) {
      const isMajor = Math.round((gx - GRID_ORIGIN_X) / BB_PITCH) % 5 === 0;
      ctx.strokeStyle = isMajor
        ? effectiveDark
          ? 'rgba(45, 212, 191, 0.08)'
          : 'rgba(13, 148, 136, 0.09)'
        : effectiveDark
        ? 'rgba(148, 163, 184, 0.04)'
        : 'rgba(15, 23, 42, 0.035)';
      ctx.beginPath();
      ctx.moveTo(gx, bounds.minY);
      ctx.lineTo(gx, bounds.maxY);
      ctx.stroke();
    }
    for (let gy = minorStartY; gy <= bounds.maxY; gy += BB_PITCH) {
      const isMajor = Math.round((gy - GRID_ORIGIN_Y) / BB_PITCH) % 5 === 0;
      ctx.strokeStyle = isMajor
        ? effectiveDark
          ? 'rgba(45, 212, 191, 0.08)'
          : 'rgba(13, 148, 136, 0.09)'
        : effectiveDark
        ? 'rgba(148, 163, 184, 0.04)'
        : 'rgba(15, 23, 42, 0.035)';
      ctx.beginPath();
      ctx.moveTo(bounds.minX, gy);
      ctx.lineTo(bounds.maxX, gy);
      ctx.stroke();
    }
  }

  // Circuit layers (no hover/selection UI chrome)
  drawBreadboardSurface(ctx, effectiveDark, null, null, netlist, breadboardColor);
  drawMcuBoard(ctx, board, pinStates, netlist, null, null);

  for (const comp of components) {
    const def = definitions.find((d) => d.id === comp.defId);
    if (!def) continue;
    drawPlacedComponent(ctx, comp, def, false, netlist, null, null, onImageLoad);
  }

  drawBezierWires(ctx, wires, board, components, definitions, netlist, null, 0, routedWirePaths);

  if (showComponentLabels) {
    const labelMap = resolveComponentLabels(components, definitions);
    for (const comp of components) {
      const def = definitions.find((d) => d.id === comp.defId);
      if (!def) continue;
      drawComponentDesignatorLabel(
        ctx,
        comp,
        def,
        labelMap.get(comp.instanceId) ?? '',
        false,
        effectiveDark
      );
    }
  }

  if (docNotes.length > 0) {
    drawStickyNotes(ctx, docNotes, null, 1, '');
  }

  ctx.restore();
  ctx.restore();
  return canvas;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportCircuitToPngFile(
  options: ExportCircuitPngOptions
): Promise<string> {
  let pendingImageLoads = 0;
  let canvas = renderSceneToCanvas(options, () => {
    pendingImageLoads += 1;
  });

  // If any SVG/PNG artwork was still decoding on first pass, wait briefly and re-render once
  if (pendingImageLoads > 0) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 120));
    canvas = renderSceneToCanvas(options);
  }

  const fileName = `${sanitizeSketchSlug(options.sketchName || 'circuit')}-2d-wiring.png`;
  const blob = await encodeCanvasWithDpiPngBlob(canvas, options.dpi ?? 96);

  if (blob) {
    downloadBlob(blob, fileName);
  } else {
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return fileName;
}

export interface Export3dPngOptions extends PngExportConfig {
  sketchName: string;
  boardName: string;
  componentCount: number;
  wireCount: number;
  isDark: boolean;
  lang: 'en' | 'ms';
}

export async function export3dCanvasToPngFile(
  webglCanvas: HTMLCanvasElement,
  options: Export3dPngOptions
): Promise<string> {
  const {
    includeHeader = true,
    backgroundMode = 'THEME',
    dpi = 96,
    isDark,
  } = options;
  const effectiveDark =
    backgroundMode === 'DARK'
      ? true
      : backgroundMode === 'LIGHT'
      ? false
      : isDark;

  const srcW = Math.max(1, webglCanvas.width);
  const srcH = Math.max(1, webglCanvas.height);
  const headerH = includeHeader ? Math.max(64, Math.round(srcH * 0.065)) : 0;

  const out = document.createElement('canvas');
  out.width = srcW;
  out.height = srcH + headerH;
  const ctx = out.getContext('2d');

  if (ctx) {
    if (includeHeader) {
      ctx.fillStyle = effectiveDark ? '#0f172a' : '#ffffff';
      ctx.fillRect(0, 0, srcW, headerH);
      ctx.strokeStyle = effectiveDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.12)';
      ctx.lineWidth = Math.max(1, Math.round(headerH / 44));
      ctx.beginPath();
      ctx.moveTo(0, headerH);
      ctx.lineTo(srcW, headerH);
      ctx.stroke();

      const scale = Math.max(1, headerH / 44);
      ctx.fillStyle = '#0d9488';
      ctx.fillRect(16 * scale, 12 * scale, 4 * scale, headerH - 24 * scale);

      ctx.fillStyle = effectiveDark ? '#f8fafc' : '#0f172a';
      ctx.font = `bold ${Math.round(14 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(options.sketchName || 'MicroControlSim Sketch', 28 * scale, headerH / 2 - 6 * scale);

      const isMs = options.lang === 'ms';
      const summaryText = isMs
        ? `${options.boardName} (3D)  ·  ${options.componentCount} komponen  ·  ${options.wireCount} wayar`
        : `${options.boardName} (3D)  ·  ${options.componentCount} component${
            options.componentCount === 1 ? '' : 's'
          }  ·  ${options.wireCount} wire${options.wireCount === 1 ? '' : 's'}`;
      ctx.fillStyle = effectiveDark ? '#94a3b8' : '#475569';
      ctx.font = `500 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(summaryText, 28 * scale, headerH / 2 + 9 * scale);

      const dateStr = new Date().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      ctx.fillStyle = '#64748b';
      ctx.font = `500 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(`${dateStr} · ${dpi} DPI`, srcW - 18 * scale, headerH / 2);
    }

    ctx.drawImage(webglCanvas, 0, headerH, srcW, srcH);
  }

  const fileName = `${sanitizeSketchSlug(options.sketchName || 'circuit')}-3d-wiring.png`;
  const blob = await encodeCanvasWithDpiPngBlob(out, dpi);
  if (blob) {
    downloadBlob(blob, fileName);
  }
  return fileName;
}

export interface ExportWiringJsonOptions extends JsonExportConfig {
  sketchName: string;
  viewMode: 'VIEW_2D' | 'VIEW_3D';
  board: BoardDefinition;
  components: PlacedComponent[];
  definitions: ComponentDefinition[];
  wires: WireConnection[];
  notes: CircuitNote[];
  netlist: NetlistResult;
  breadboardColor: BreadboardColor;
}

export function buildWiringDiagramJsonString(options: ExportWiringJsonOptions): {
  json: string;
  byteSize: number;
} {
  const {
    sketchName,
    viewMode,
    board,
    components,
    definitions,
    wires,
    notes,
    netlist,
    breadboardColor,
    prettyPrint = true,
    indentSpaces = 2,
    includeNetlistVoltages = true,
    includeWireWaypoints = true,
    includeRawCircuitSnapshot = true,
    includeStickyNotes = true,
  } = options;

  const labelMap = resolveComponentLabels(components, definitions);
  const routedWirePaths = includeWireWaypoints
    ? computeAllAutoWireRoutes(wires, board, components, definitions)
    : new Map<string, Array<[number, number]>>();

  const payload: Record<string, unknown> = {
    format: 'arduinosim-wiring-diagram',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    sketchName,
    viewMode,
    breadboardColor,
    board: {
      id: board.id,
      name: board.name,
      mcu: board.mcu,
      fqbn: board.fqbn,
      voltage: board.voltage,
    },
    components: components.map((comp) => {
      const def = definitions.find((d) => d.id === comp.defId);
      return {
        instanceId: comp.instanceId,
        designator: labelMap.get(comp.instanceId) ?? comp.label ?? comp.defId,
        defId: comp.defId,
        name: def?.name ?? comp.defId,
        category: def?.category ?? 'other',
        x: comp.x,
        y: comp.y,
        rotation: comp.rotation,
        scale: comp.scale ?? 1,
        params: comp.params,
        pins: (def?.pins ?? []).map((p) => {
          const ref = `${comp.instanceId}:${p.name}`;
          const basePin: Record<string, unknown> = {
            name: p.name,
            type: p.type,
            ref,
          };
          if (includeNetlistVoltages) {
            const refInfo = netlist.getRefInfo(ref);
            basePin.netId = refInfo.netId;
            basePin.voltage = refInfo.voltage;
          }
          return basePin;
        }),
      };
    }),
    wires: wires.map((w) => {
      const wireObj: Record<string, unknown> = {
        id: w.id,
        fromRef: w.fromRef,
        toRef: w.toRef,
        color: w.color,
        autoRoute: Boolean(w.autoRoute),
      };
      if (includeWireWaypoints) {
        wireObj.waypoints = routedWirePaths.get(w.id) ?? w.waypoints ?? null;
      }
      if (includeNetlistVoltages) {
        const fromInfo = netlist.getRefInfo(w.fromRef);
        const toInfo = netlist.getRefInfo(w.toRef);
        wireObj.netId = fromInfo.netId ?? toInfo.netId ?? null;
        wireObj.voltage = fromInfo.voltage ?? toInfo.voltage ?? null;
      }
      return wireObj;
    }),
  };

  if (includeStickyNotes) {
    payload.notes = notes;
  }

  if (includeRawCircuitSnapshot) {
    payload.circuit = includeStickyNotes
      ? { components, wires, notes }
      : { components, wires };
  }

  const json = prettyPrint ? JSON.stringify(payload, null, indentSpaces) : JSON.stringify(payload);
  return {
    json,
    byteSize: new TextEncoder().encode(json).length,
  };
}

export function exportWiringDiagramJsonFile(options: ExportWiringJsonOptions): string {
  const { json } = buildWiringDiagramJsonString(options);
  const fileName = `${sanitizeSketchSlug(options.sketchName || 'circuit')}-wiring-diagram.json`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, fileName);
  return fileName;
}
