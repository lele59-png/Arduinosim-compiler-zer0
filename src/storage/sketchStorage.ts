import JSZip from 'jszip';
import type { SketchFileTab, CircuitPreset } from './examples';

export interface SavedSketch {
  id: string;
  name: string;
  boardId: string;
  updatedAt: number;
  files: SketchFileTab[];
  circuit: CircuitPreset;
}

const RECENT_KEY = 'arduinosim_recent_sketches_v1';

export function loadRecentSketches(): SavedSketch[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSketchToRecent(sketch: SavedSketch): SavedSketch[] {
  const existing = loadRecentSketches().filter((s) => s.id !== sketch.id);
  const updated = [{ ...sketch, updatedAt: Date.now() }, ...existing].slice(0, 12);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  } catch {
    // ignore quota errors
  }
  return updated;
}

export async function exportSketchAsZip(
  sketchName: string,
  boardId: string,
  files: SketchFileTab[],
  circuit: CircuitPreset
): Promise<void> {
  const zip = new JSZip();
  const safeName = sketchName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'ArduinoSketch';
  const folder = zip.folder(safeName);
  if (!folder) return;

  for (const f of files) {
    folder.file(f.name, f.content);
  }
  folder.file(
    'circuit.arduinosim.json',
    JSON.stringify({ boardId, circuit }, null, 2)
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
