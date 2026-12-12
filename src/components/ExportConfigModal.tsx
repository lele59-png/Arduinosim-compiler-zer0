import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  FileJson,
  Image as ImageIcon,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import {
  buildWiringDiagramJsonString,
  estimate2dExportDimensions,
  exportCircuitToPngFile,
  exportWiringDiagramJsonFile,
  type ExportBackgroundMode,
} from './circuitPngExport';

const DPI_OPTIONS = [72, 96, 150, 300, 600] as const;
const SCALE_OPTIONS = [
  { scale: 1, label: '1x', descEn: 'Standard', descMs: 'Standard' },
  { scale: 2, label: '2x', descEn: 'HD', descMs: 'HD' },
  { scale: 3, label: '3x', descEn: 'Print', descMs: 'Cetak' },
  { scale: 4, label: '4x', descEn: 'Ultra HD', descMs: 'Ultra HD' },
] as const;

export interface Export3dConfiguredDetail {
  scaleMultiplier: number;
  dpi: number;
  includeHeader: boolean;
  backgroundMode: ExportBackgroundMode;
  onDone?: (fileName: string) => void;
}

export const ExportConfigModal: React.FC = () => {
  const { state, selectedBoard, setShowExportConfig } = useIde();
  const isMs = state.lang === 'ms';

  const [activeTab, setActiveTab] = useState<'PNG' | 'JSON'>('PNG');

  // PNG Configuration
  const [scaleMultiplier, setScaleMultiplier] = useState<number>(3);
  const [dpi, setDpi] = useState<number>(300);
  const [backgroundMode, setBackgroundMode] = useState<ExportBackgroundMode>('THEME');
  const [includeHeader, setIncludeHeader] = useState<boolean>(true);
  const [includeGrid, setIncludeGrid] = useState<boolean>(true);
  const [includeLabels, setIncludeLabels] = useState<boolean>(true);
  const [pngBusy, setPngBusy] = useState<boolean>(false);
  const [pngTargetView, setPngTargetView] = useState<'VIEW_2D' | 'VIEW_3D'>('VIEW_2D');

  // JSON Configuration
  const [jsonFormat, setJsonFormat] = useState<'PRETTY_2' | 'PRETTY_4' | 'COMPACT'>('PRETTY_2');
  const [includeNetlistVoltages, setIncludeNetlistVoltages] = useState<boolean>(true);
  const [includeWireWaypoints, setIncludeWireWaypoints] = useState<boolean>(true);
  const [includeStickyNotes, setIncludeStickyNotes] = useState<boolean>(true);
  const [includeRawCircuitSnapshot, setIncludeRawCircuitSnapshot] = useState<boolean>(true);

  const [copiedJson, setCopiedJson] = useState<boolean>(false);
  const [exportedFeedback, setExportedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!state.showExportConfig) return;
    setPngTargetView(state.simViewMode);
    setIncludeLabels(state.showComponentLabels);
    setExportedFeedback(null);
  }, [state.showExportConfig, state.simViewMode, state.showComponentLabels]);

  useEffect(() => {
    if (!state.showExportConfig) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowExportConfig(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.showExportConfig, setShowExportConfig]);

  const estimated2dDims = useMemo(() => {
    if (!state.showExportConfig) {
      return { width: 1920, height: 1080, exportScale: 2 };
    }
    return estimate2dExportDimensions({
      board: selectedBoard,
      components: state.components,
      definitions: state.definitions,
      wires: state.wires,
      notes: state.notes,
      showComponentLabels: includeLabels,
      includeHeader,
      scaleMultiplier,
    });
  }, [
    state.showExportConfig,
    selectedBoard,
    state.components,
    state.definitions,
    state.wires,
    state.notes,
    includeLabels,
    includeHeader,
    scaleMultiplier,
  ]);

  const jsonPreviewResult = useMemo(() => {
    if (!state.showExportConfig) {
      return { json: '', byteSize: 0 };
    }
    return buildWiringDiagramJsonString({
      sketchName: state.sketchName,
      viewMode: state.simViewMode,
      board: selectedBoard,
      components: state.components,
      definitions: state.definitions,
      wires: state.wires,
      notes: state.notes,
      netlist: state.netlist,
      breadboardColor: state.breadboardColor,
      prettyPrint: jsonFormat !== 'COMPACT',
      indentSpaces: jsonFormat === 'PRETTY_4' ? 4 : 2,
      includeNetlistVoltages,
      includeWireWaypoints,
      includeStickyNotes,
      includeRawCircuitSnapshot,
    });
  }, [
    state.showExportConfig,
    state.sketchName,
    state.simViewMode,
    selectedBoard,
    state.components,
    state.definitions,
    state.wires,
    state.notes,
    state.netlist,
    state.breadboardColor,
    jsonFormat,
    includeNetlistVoltages,
    includeWireWaypoints,
    includeStickyNotes,
    includeRawCircuitSnapshot,
  ]);

  if (!state.showExportConfig) return null;

  const physWidthIn = estimated2dDims.width / dpi;
  const physHeightIn = estimated2dDims.height / dpi;
  const physWidthCm = physWidthIn * 2.54;
  const physHeightCm = physHeightIn * 2.54;

  const formattedJsonBytes =
    jsonPreviewResult.byteSize >= 1024
      ? `${(jsonPreviewResult.byteSize / 1024).toFixed(1)} KB`
      : `${jsonPreviewResult.byteSize} B`;

  const previewLines = jsonPreviewResult.json.split('\n');
  const previewText =
    previewLines.length > 48
      ? `${previewLines.slice(0, 48).join('\n')}\n... (${previewLines.length - 48} more lines)`
      : jsonPreviewResult.json;

  const handleExportPng = async () => {
    if (pngBusy) return;
    setPngBusy(true);
    try {
      if (pngTargetView === 'VIEW_3D' && state.simViewMode === 'VIEW_3D') {
        const donePromise = new Promise<string>((resolve) => {
          let resolved = false;
          const detail: Export3dConfiguredDetail = {
            scaleMultiplier,
            dpi,
            includeHeader,
            backgroundMode,
            onDone: (file) => {
              if (!resolved) {
                resolved = true;
                resolve(file);
              }
            },
          };
          window.dispatchEvent(new CustomEvent('arduinosim:export-3d-png', { detail }));
          window.setTimeout(() => {
            if (!resolved) {
              resolved = true;
              resolve('3d-wiring.png');
            }
          }, 1500);
        });
        const fName = await donePromise;
        setExportedFeedback(isMs ? `PNG 3D dieksport: ${fName}` : `Exported 3D PNG: ${fName}`);
      } else {
        const fName = await exportCircuitToPngFile({
          sketchName: state.sketchName,
          board: selectedBoard,
          components: state.components,
          definitions: state.definitions,
          wires: state.wires,
          notes: state.notes,
          pinStates: state.pinStates,
          netlist: state.netlist,
          breadboardColor: state.breadboardColor,
          showComponentLabels: includeLabels,
          isDark: state.theme !== 'LIGHT',
          lang: state.lang,
          scaleMultiplier,
          dpi,
          includeHeader,
          includeGrid,
          backgroundMode,
        });
        setExportedFeedback(isMs ? `PNG dieksport: ${fName}` : `Exported PNG: ${fName}`);
      }
    } finally {
      setPngBusy(false);
    }
  };

  const handleExportJson = () => {
    const fName = exportWiringDiagramJsonFile({
      sketchName: state.sketchName,
      viewMode: state.simViewMode,
      board: selectedBoard,
      components: state.components,
      definitions: state.definitions,
      wires: state.wires,
      notes: state.notes,
      netlist: state.netlist,
      breadboardColor: state.breadboardColor,
      prettyPrint: jsonFormat !== 'COMPACT',
      indentSpaces: jsonFormat === 'PRETTY_4' ? 4 : 2,
      includeNetlistVoltages,
      includeWireWaypoints,
      includeStickyNotes,
      includeRawCircuitSnapshot,
    });
    setExportedFeedback(isMs ? `JSON dieksport: ${fName}` : `Exported JSON: ${fName}`);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonPreviewResult.json);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={() => setShowExportConfig(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-teal-500 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                {isMs ? 'Konfigurasi Eksport Rajah Litar' : 'Advanced Diagram Export Settings'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isMs
                  ? 'Sesuaikan resolusi PNG, metadata DPI, dan format muatan JSON sebelum mengeksport.'
                  : 'Customize PNG output resolution, embedded DPI metadata, and JSON payload formatting.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowExportConfig(false)}
            aria-label={isMs ? 'Tutup' : 'Close'}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-2 px-4 pt-3 border-b border-[var(--ide-border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('PNG')}
            className={`pb-2 px-2 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'PNG'
                ? 'border-teal-500 text-teal-600 dark:text-teal-300'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{isMs ? 'Tetapan Imej PNG' : 'PNG Image & DPI'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('JSON')}
            className={`pb-2 px-2 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'JSON'
                ? 'border-amber-500 text-amber-600 dark:text-amber-300'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>{isMs ? 'Format Muatan JSON' : 'JSON Payload Format'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeTab === 'PNG' ? (
            <>
              {/* Source Canvas View */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {isMs ? 'Sumber Paparan Eksport' : 'Export Source View'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPngTargetView('VIEW_2D')}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      pngTargetView === 'VIEW_2D'
                        ? 'border-teal-500 bg-teal-500/12 text-teal-600 dark:text-teal-300'
                        : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold">2D Breadboard Schematic</div>
                    <div className="text-[10.5px] opacity-75">
                      {isMs ? 'Vektor tepat resolusi boleh skala' : 'Crisp scalable 2D wiring render'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPngTargetView('VIEW_3D')}
                    disabled={state.simViewMode !== 'VIEW_3D'}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      pngTargetView === 'VIEW_3D'
                        ? 'border-teal-500 bg-teal-500/12 text-teal-600 dark:text-teal-300'
                        : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold">3D WebGL Snapshot</div>
                    <div className="text-[10.5px] opacity-75">
                      {state.simViewMode === 'VIEW_3D'
                        ? isMs
                          ? 'Tangkap kamera 3D aktif'
                          : 'Captures active 3D camera angle'
                        : isMs
                        ? 'Tukar ke mod 3D untuk aktifkan'
                        : 'Switch to 3D mode to capture'}
                    </div>
                  </button>
                </div>
              </div>

              {/* Resolution Multiplier */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {isMs ? 'Skala Resolusi Output' : 'Output Resolution Scale'}
                  </span>
                  <span className="font-mono-code text-[11px] text-teal-500 font-semibold">
                    {pngTargetView === 'VIEW_2D'
                      ? `${estimated2dDims.width} × ${estimated2dDims.height} px`
                      : `${scaleMultiplier}x Supersampled`}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SCALE_OPTIONS.map((opt) => (
                    <button
                      key={opt.scale}
                      type="button"
                      onClick={() => setScaleMultiplier(opt.scale)}
                      className={`py-2 px-2 rounded-lg border text-center cursor-pointer transition-colors ${
                        scaleMultiplier === opt.scale
                          ? 'border-teal-500 bg-teal-500/15 text-teal-600 dark:text-teal-300'
                          : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-slate-400'
                      }`}
                    >
                      <div className="font-mono-code font-bold text-sm">{opt.label}</div>
                      <div className="text-[10px] opacity-80">{isMs ? opt.descMs : opt.descEn}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Embedded DPI Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {isMs ? 'Ketumpatan Cetakan (PNG DPI)' : 'Print Density Metadata (PNG DPI)'}
                  </span>
                  {pngTargetView === 'VIEW_2D' && (
                    <span className="font-mono-code text-[10.5px] text-slate-400">
                      {physWidthCm.toFixed(1)} × {physHeightCm.toFixed(1)} cm ({physWidthIn.toFixed(1)} ×{' '}
                      {physHeightIn.toFixed(1)} in)
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {DPI_OPTIONS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDpi(val)}
                      className={`py-1.5 px-2 rounded-lg border font-mono-code text-[11px] font-semibold cursor-pointer transition-colors ${
                        dpi === val
                          ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                          : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-slate-400'
                      }`}
                    >
                      {val} DPI
                    </button>
                  ))}
                </div>
              </div>

              {/* Background & Layer Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {isMs ? 'Latar Belakang' : 'Background Theme'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'THEME', en: 'Match App', ms: 'Ikut Tema' },
                        { id: 'DARK', en: 'Dark Blueprint', ms: 'Gelap' },
                        { id: 'LIGHT', en: 'Clean Light', ms: 'Cerah' },
                        { id: 'TRANSPARENT', en: 'Transparent', ms: 'Lutsinar' },
                      ] as const
                    ).map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        disabled={pngTargetView === 'VIEW_3D' && bg.id === 'TRANSPARENT'}
                        onClick={() => setBackgroundMode(bg.id)}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-40 ${
                          backgroundMode === bg.id
                            ? 'border-teal-500 bg-teal-500/15 text-teal-600 dark:text-teal-300 font-semibold'
                            : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]'
                        }`}
                      >
                        {isMs ? bg.ms : bg.en}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {isMs ? 'Lapisan Rajah' : 'Diagram Layers'}
                  </div>
                  <div className="space-y-1.5 p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span>{isMs ? 'Sertakan Bar Tajuk & Info' : 'Include Title Header Bar'}</span>
                      <input
                        type="checkbox"
                        checked={includeHeader}
                        onChange={(e) => setIncludeHeader(e.target.checked)}
                        className="accent-teal-500"
                      />
                    </label>
                    {pngTargetView === 'VIEW_2D' && (
                      <>
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span>{isMs ? 'Sertakan Grid Penjajaran' : 'Include Alignment Grid'}</span>
                          <input
                            type="checkbox"
                            checked={includeGrid}
                            onChange={(e) => setIncludeGrid(e.target.checked)}
                            className="accent-teal-500"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span>{isMs ? 'Sertakan Label Komponen' : 'Include Component Labels'}</span>
                          <input
                            type="checkbox"
                            checked={includeLabels}
                            onChange={(e) => setIncludeLabels(e.target.checked)}
                            className="accent-teal-500"
                          />
                        </label>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* JSON Formatting Style */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {isMs ? 'Gaya Pemformatan JSON' : 'JSON Formatting Style'}
                  </span>
                  <span className="font-mono-code text-[11px] text-amber-500 font-semibold">
                    {formattedJsonBytes}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'PRETTY_2', en: 'Pretty (2 spaces)', ms: 'Cantik (2 ruang)' },
                      { id: 'PRETTY_4', en: 'Pretty (4 spaces)', ms: 'Cantik (4 ruang)' },
                      { id: 'COMPACT', en: 'Minified Compact', ms: 'Padat (Minified)' },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setJsonFormat(fmt.id)}
                      className={`py-2 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        jsonFormat === fmt.id
                          ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                          : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]'
                      }`}
                    >
                      {isMs ? fmt.ms : fmt.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* JSON Payload Sections */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>{isMs ? 'Voltan Pin & ID Netlist' : 'Pin Voltages & Net IDs'}</span>
                  <input
                    type="checkbox"
                    checked={includeNetlistVoltages}
                    onChange={(e) => setIncludeNetlistVoltages(e.target.checked)}
                    className="accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>{isMs ? 'Titik Laluan Wayar Terkira' : 'Routed Wire Waypoints'}</span>
                  <input
                    type="checkbox"
                    checked={includeWireWaypoints}
                    onChange={(e) => setIncludeWireWaypoints(e.target.checked)}
                    className="accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>{isMs ? 'Nota Lekat Breadboard' : 'Breadboard Sticky Notes'}</span>
                  <input
                    type="checkbox"
                    checked={includeStickyNotes}
                    onChange={(e) => setIncludeStickyNotes(e.target.checked)}
                    className="accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>{isMs ? 'Petikan Litar Editor Mentah' : 'Raw Editor Circuit Snapshot'}</span>
                  <input
                    type="checkbox"
                    checked={includeRawCircuitSnapshot}
                    onChange={(e) => setIncludeRawCircuitSnapshot(e.target.checked)}
                    className="accent-amber-500"
                  />
                </label>
              </div>

              {/* Live JSON Payload Preview */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {isMs ? 'Pratonton Muatan JSON' : 'JSON Payload Preview'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyJson()}
                    className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] hover:border-amber-500 text-[10.5px] font-mono-code flex items-center gap-1 cursor-pointer"
                  >
                    {copiedJson ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedJson ? (isMs ? 'Disalin' : 'Copied') : isMs ? 'Salin JSON' : 'Copy JSON'}</span>
                  </button>
                </div>
                <pre className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-950 text-slate-200 font-mono-code text-[10.5px] max-h-44 overflow-auto whitespace-pre">
                  {previewText}
                </pre>
              </div>
            </>
          )}

          {exportedFeedback && (
            <div className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{exportedFeedback}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] shrink-0">
          <button
            type="button"
            onClick={() => setShowExportConfig(false)}
            className="min-h-8 py-1 px-3 rounded-lg border border-[var(--ide-border-subtle)] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 whitespace-nowrap cursor-pointer"
          >
            {isMs ? 'Tutup' : 'Close'}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-8 py-1 px-3 rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isMs ? 'Eksport JSON' : 'Export JSON'}</span>
            </button>
            <button
              type="button"
              disabled={pngBusy}
              onClick={() => void handleExportPng()}
              className="min-h-8 py-1 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>
                {pngBusy
                  ? isMs
                    ? 'Menjana...'
                    : 'Rendering...'
                  : isMs
                  ? `Eksport PNG (${dpi} DPI)`
                  : `Export PNG (${dpi} DPI)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
