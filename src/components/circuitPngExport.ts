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

export interface ExportCircuitPngOptions {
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
  } = options;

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
  const headerH = 44;
  const totalLogicalW = worldW;
  const totalLogicalH = worldH + headerH;
  const exportScale = Math.min(2, 4096 / Math.max(totalLogicalW, totalLogicalH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalLogicalW * exportScale);
  canvas.height = Math.round(totalLogicalH * exportScale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.scale(exportScale, exportScale);

  // Background
  ctx.fillStyle = isDark ? '#060b18' : '#f1f5f9';
  ctx.fillRect(0, 0, totalLogicalW, totalLogicalH);

  // Documentation header bar
  ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
  ctx.fillRect(0, 0, totalLogicalW, headerH);
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, headerH);
  ctx.lineTo(totalLogicalW, headerH);
  ctx.stroke();

  // Accent pill indicator
  ctx.fillStyle = '#0d9488';
  ctx.fillRect(16, 12, 4, headerH - 24);

  ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
  ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(sketchName || 'ArduinoSim Sketch', 28, headerH / 2 - 6);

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
  ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  ctx.fillText(summaryText, 28, headerH / 2 + 9);

  // Right-aligned timestamp
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  ctx.fillStyle = isDark ? '#64748b' : '#64748b';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(dateStr, totalLogicalW - 18, headerH / 2);

  // Clip & render circuit world below header
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, headerH, totalLogicalW, worldH);
  ctx.clip();
  ctx.translate(-bounds.minX, headerH - bounds.minY);

  // Subtle background alignment grid
  const minorStartX =
    GRID_ORIGIN_X + Math.floor((bounds.minX - GRID_ORIGIN_X) / BB_PITCH) * BB_PITCH;
  const minorStartY =
    GRID_ORIGIN_Y + Math.floor((bounds.minY - GRID_ORIGIN_Y) / BB_PITCH) * BB_PITCH;
  ctx.lineWidth = 0.75;
  for (let gx = minorStartX; gx <= bounds.maxX; gx += BB_PITCH) {
    const isMajor = Math.round((gx - GRID_ORIGIN_X) / BB_PITCH) % 5 === 0;
    ctx.strokeStyle = isMajor
      ? isDark
        ? 'rgba(45, 212, 191, 0.08)'
        : 'rgba(13, 148, 136, 0.09)'
      : isDark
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
      ? isDark
        ? 'rgba(45, 212, 191, 0.08)'
        : 'rgba(13, 148, 136, 0.09)'
      : isDark
      ? 'rgba(148, 163, 184, 0.04)'
      : 'rgba(15, 23, 42, 0.035)';
    ctx.beginPath();
    ctx.moveTo(bounds.minX, gy);
    ctx.lineTo(bounds.maxX, gy);
    ctx.stroke();
  }

  // Circuit layers (no hover/selection UI chrome)
  drawBreadboardSurface(ctx, isDark, null, null, netlist, breadboardColor);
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
        isDark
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

  const fileName = `${sanitizeSketchSlug(options.sketchName || 'circuit')}-circuit.png`;
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );

  if (blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
