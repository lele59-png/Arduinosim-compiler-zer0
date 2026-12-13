import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, Plus, RotateCcw, Search, X } from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import { getComponentSimCapability } from '../sim/autoComponentFactory';
import type { ComponentDefinition } from '../types/models';
import { drawComponentPreview } from './componentArtworkCanvas';

export const ESP32_KIT_IDS = new Set([
  'bme280',
  'dht22',
  'dht11',
  'neopixel_ws2812',
  'touch_ttp223',
  'soil_moisture',
  'mpu6050',
  'oled_ssd1306',
  'pir',
  'relay',
  'servo_sg90',
  'hcsr04',
  'led_rgb',
  'buzzer_passive',
]);

export type ComponentCategoryFilter =
  | 'ALL'
  | 'ESP32_KIT'
  | 'sensor'
  | 'display'
  | 'output'
  | 'actuator'
  | 'input'
  | 'passive'
  | 'power'
  | 'comms';

export const ComponentArtworkPreview: React.FC<{
  def: ComponentDefinition;
  width: number;
  height: number;
  className?: string;
}> = ({ def, width, height, className }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    drawComponentPreview(ctx, def, width, height, () => setImgTick((v) => v + 1));
    ctx.restore();
  }, [def, width, height, imgTick]);

  return <canvas ref={canvasRef} className={className} />;
};

interface ComponentLibraryPaneProps {
  onClose: () => void;
  onDragComponentChange?: (defId: string | null) => void;
  onTouchDragMove?: (defId: string, clientX: number, clientY: number) => void;
  onTouchDragDrop?: (defId: string, clientX: number, clientY: number) => void;
}

const STORAGE_PALETTE_SEARCH_KEY = 'microcontrolsim_palette_search_v1';
const STORAGE_PALETTE_CATEGORY_KEY = 'microcontrolsim_palette_category_v1';
const STORAGE_PALETTE_SIM_ONLY_KEY = 'microcontrolsim_palette_sim_only_v1';

const MODULE_CATEGORY_SET = new Set(['comms', 'display', 'actuator']);

function getSearchableKeywords(d: ComponentDefinition): string {
  const extras: string[] = [];
  if (ESP32_KIT_IDS.has(d.id)) extras.push('esp32 kit');
  if (d.category === 'sensor') extras.push('sensor penderia');
  if (MODULE_CATEGORY_SET.has(d.category) || d.pins.length >= 3) extras.push('module modul');
  if (d.category === 'comms') extras.push('wireless iot communication');
  if (d.category === 'display') extras.push('screen lcd oled tft');
  const pinNames = d.pins.map((p) => p.name.toLowerCase());
  if (pinNames.some((n) => n === 'sda' || n === 'scl')) extras.push('i2c wire twi');
  if (pinNames.some((n) => n === 'mosi' || n === 'miso' || n === 'sck' || n === 'cs')) extras.push('spi');
  if (pinNames.some((n) => n === 'tx' || n === 'rx')) extras.push('uart serial');
  const cap = getComponentSimCapability(d).capability;
  extras.push(cap.toLowerCase());
  return extras.join(' ');
}

export const ComponentLibraryPane: React.FC<ComponentLibraryPaneProps> = ({
  onClose,
  onDragComponentChange,
  onTouchDragMove,
  onTouchDragDrop,
}) => {
  const { state, selectedBoard, t, addComponent } = useIde();
  const isMs = state.lang === 'ms';

  const [paletteSearch, setPaletteSearch] = useState<string>(() => {
    try {
      return sessionStorage.getItem(STORAGE_PALETTE_SEARCH_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [paletteCategory, setPaletteCategory] = useState<ComponentCategoryFilter>(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_PALETTE_CATEGORY_KEY);
      return (saved as ComponentCategoryFilter) || 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const [simulatedOnly, setSimulatedOnly] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(STORAGE_PALETTE_SIM_ONLY_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [previewDefId, setPreviewDefId] = useState<string>('bme280');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const onGlobalKeyDown = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'f') {
        ev.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener('keydown', onGlobalKeyDown);
    };
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_PALETTE_SEARCH_KEY, paletteSearch);
      sessionStorage.setItem(STORAGE_PALETTE_CATEGORY_KEY, paletteCategory);
      sessionStorage.setItem(STORAGE_PALETTE_SIM_ONLY_KEY, String(simulatedOnly));
    } catch {
      // ignore storage errors
    }
  }, [paletteSearch, paletteCategory, simulatedOnly]);

  const normalizedQuery = paletteSearch.trim().toLowerCase();

  const matchesSearchAndSim = useMemo(() => {
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    return (d: ComponentDefinition) => {
      if (simulatedOnly && getComponentSimCapability(d).capability !== 'SIMULATED') {
        return false;
      }
      if (tokens.length === 0) return true;
      const pinHaystack = d.pins
        .map((p) => `${p.name} ${(p.functions ?? []).join(' ')}`)
        .join(' ');
      const paramKeys = Object.keys(d.params ?? {}).join(' ');
      const searchableText = [
        d.name,
        d.nameMs,
        d.id,
        d.model,
        d.category,
        getSearchableKeywords(d),
        pinHaystack,
        paramKeys,
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => searchableText.includes(tok));
    };
  }, [normalizedQuery, simulatedOnly]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: 0,
      ESP32_KIT: 0,
      sensor: 0,
      display: 0,
      output: 0,
      actuator: 0,
      input: 0,
      passive: 0,
      power: 0,
      comms: 0,
    };
    for (const d of state.definitions) {
      if (!matchesSearchAndSim(d)) continue;
      counts.ALL += 1;
      if (ESP32_KIT_IDS.has(d.id)) counts.ESP32_KIT += 1;
      const cat = d.category.toLowerCase();
      if (cat in counts) counts[cat] += 1;
    }
    return counts;
  }, [matchesSearchAndSim, state.definitions]);

  const filteredDefs = useMemo(() => {
    return state.definitions.filter((d) => {
      if (paletteCategory === 'ESP32_KIT' && !ESP32_KIT_IDS.has(d.id)) return false;
      if (
        paletteCategory !== 'ALL' &&
        paletteCategory !== 'ESP32_KIT' &&
        d.category.toLowerCase() !== paletteCategory
      ) {
        return false;
      }
      return matchesSearchAndSim(d);
    });
  }, [matchesSearchAndSim, paletteCategory, state.definitions]);

  const previewDef = useMemo(
    () =>
      filteredDefs.find((d) => d.id === previewDefId) ??
      filteredDefs[0] ??
      null,
    [filteredDefs, previewDefId]
  );

  const renderHighlightedName = (label: string) => {
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return label;
    const lower = label.toLowerCase();
    const firstTok = tokens.find((tok) => lower.includes(tok));
    if (!firstTok) return label;
    const hit = lower.indexOf(firstTok);
    if (hit === -1) return label;
    return (
      <>
        <span>{label.slice(0, hit)}</span>
        <mark className="bg-teal-500/25 text-teal-600 dark:text-teal-300 rounded px-0.5">
          {label.slice(hit, hit + firstTok.length)}
        </mark>
        <span>{label.slice(hit + firstTok.length)}</span>
      </>
    );
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (paletteSearch) {
        setPaletteSearch('');
      } else {
        onClose();
      }
      return;
    }
    if (e.key === 'ArrowDown' && filteredDefs.length > 0) {
      e.preventDefault();
      const idx = previewDef ? filteredDefs.findIndex((d) => d.id === previewDef.id) : -1;
      const next = filteredDefs[(idx + 1) % filteredDefs.length];
      if (next) setPreviewDefId(next.id);
      return;
    }
    if (e.key === 'ArrowUp' && filteredDefs.length > 0) {
      e.preventDefault();
      const idx = previewDef ? filteredDefs.findIndex((d) => d.id === previewDef.id) : 0;
      const prev = filteredDefs[(idx - 1 + filteredDefs.length) % filteredDefs.length];
      if (prev) setPreviewDefId(prev.id);
      return;
    }
    if (e.key === 'Enter' && previewDef) {
      e.preventDefault();
      addComponent(previewDef.id);
    }
  };

  const handleComponentDragStart = (e: React.DragEvent, def: ComponentDefinition) => {
    e.dataTransfer.setData('application/x-arduinosim-component', def.id);
    e.dataTransfer.setData('text/plain', def.id);
    e.dataTransfer.effectAllowed = 'copy';
    window.requestAnimationFrame(() => {
      setPreviewDefId(def.id);
      onDragComponentChange?.(def.id);
    });
  };

  const handleComponentDragEnd = () => {
    onDragComponentChange?.(null);
  };

  const handleTouchHandlePointerDown = (
    e: React.PointerEvent<HTMLSpanElement>,
    def: ComponentDefinition
  ) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    setPreviewDefId(def.id);
    onDragComponentChange?.(def.id);
    onTouchDragMove?.(def.id, e.clientX, e.clientY);

    const onMove = (mv: PointerEvent) => {
      onTouchDragMove?.(def.id, mv.clientX, mv.clientY);
    };
    const finish = (up: PointerEvent, commit: boolean) => {
      try {
        if (el.hasPointerCapture(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (commit) {
        onTouchDragDrop?.(def.id, up.clientX, up.clientY);
      } else {
        onDragComponentChange?.(null);
      }
    };
    const onUp = (up: PointerEvent) => finish(up, true);
    const onCancel = (up: PointerEvent) => finish(up, false);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  return (
    <div className="absolute top-2 left-2 bottom-2 w-76 max-w-[88vw] z-20 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold truncate">{t.paletteTitle}</span>
          <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 font-mono-code text-[10px] font-semibold shrink-0">
            {filteredDefs.length}/{state.definitions.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title={t.close}
          aria-label={t.close}
          className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Real-Time Search Bar + Quick Capability & Category Filter Tabs */}
      <div className="p-2 border-b border-[var(--ide-border-subtle)] space-y-1.5">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={paletteSearch}
            onChange={(e) => setPaletteSearch(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={
              isMs
                ? 'Cari sensor, modul, pin (cth. DHT22, I2C)...'
                : 'Filter sensors, modules, pins (e.g. DHT22, I2C)...'
            }
            aria-label={isMs ? 'Cari pustaka komponen' : 'Search component library'}
            className="w-full h-8 pl-8 pr-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
          />
          {paletteSearch && (
            <button
              type="button"
              onClick={() => {
                setPaletteSearch('');
                searchInputRef.current?.focus();
              }}
              title={isMs ? 'Kosongkan carian' : 'Clear search'}
              aria-label={isMs ? 'Kosongkan carian' : 'Clear search'}
              className="absolute right-1.5 p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between px-0.5 text-[10px] text-slate-400">
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={simulatedOnly}
              onChange={(e) => setSimulatedOnly(e.target.checked)}
              className="accent-teal-500"
            />
            <span>{isMs ? 'Simulasi aktif sahaja' : 'Simulated only'}</span>
          </label>
          <span className="font-mono-code">
            {normalizedQuery
              ? `${filteredDefs.length} ${isMs ? 'sepadan' : 'match'} · Enter`
              : '↑↓ · Enter'}
          </span>
        </div>

        <div className="flex gap-1 overflow-x-auto no-scrollbar text-[10px]">
          {(
            [
              ['ALL', isMs ? 'Semua' : 'All'],
              ['ESP32_KIT', 'ESP32 Kit'],
              ['sensor', isMs ? 'Sensor' : 'Sensors'],
              ['comms', isMs ? 'Modul IoT' : 'Modules'],
              ['display', 'Display'],
              ['output', 'Output'],
              ['actuator', isMs ? 'Penggerak' : 'Actuators'],
              ['input', 'Input'],
              ['passive', isMs ? 'Pasif' : 'Passive'],
              ['power', isMs ? 'Kuasa' : 'Power'],
            ] as const
          ).map(([cat, lbl]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setPaletteCategory(cat)}
              className={`px-2 py-0.5 rounded font-semibold shrink-0 cursor-pointer flex items-center gap-1 ${
                paletteCategory === cat
                  ? 'bg-teal-600 text-white'
                  : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] text-slate-500 dark:text-slate-300 hover:border-teal-500/50'
              }`}
            >
              <span>{lbl}</span>
              <span className="opacity-75 font-mono-code text-[9px]">
                {categoryCounts[cat] ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Large Selected Component Artwork Preview Card */}
      {previewDef && (
        <div className="p-2.5 border-b border-[var(--ide-border-subtle)] bg-slate-950/35 space-y-2">
          <div
            draggable
            onDragStart={(e) => handleComponentDragStart(e, previewDef)}
            onDragEnd={handleComponentDragEnd}
            title={
              isMs
                ? 'Seret komponen ini ke breadboard untuk letak'
                : 'Drag this component onto the breadboard to place'
            }
            className="flex items-center gap-2.5 cursor-grab active:cursor-grabbing"
          >
            <div className="w-28 h-20 rounded-lg border border-slate-700/60 bg-slate-900/75 flex items-center justify-center shrink-0 overflow-hidden">
              <ComponentArtworkPreview
                def={previewDef}
                width={112}
                height={80}
                className="w-28 h-20"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-bold leading-tight text-slate-900 dark:text-slate-100">
                {isMs ? previewDef.nameMs : previewDef.name}
              </div>
              <div className="flex flex-wrap gap-1">
                {previewDef.pins.slice(0, 6).map((p) => (
                  <span
                    key={p.name}
                    className="px-1.5 py-0.5 rounded bg-slate-800/80 text-teal-300 font-mono-code text-[9.5px]"
                  >
                    {p.name}
                  </span>
                ))}
                {previewDef.pins.length > 6 && (
                  <span className="text-[9.5px] text-slate-400 font-mono-code">
                    +{previewDef.pins.length - 6}
                  </span>
                )}
              </div>
              {selectedBoard.family === 'esp32' && (
                <div className="text-[9.5px] text-sky-400 leading-tight">
                  {isMs
                    ? `Sesuai untuk ESP32 (VCC 3.3V · I2C GPIO ${selectedBoard.i2c.sda}/${selectedBoard.i2c.scl})`
                    : `ESP32 Ready (3.3V · I2C GPIO ${selectedBoard.i2c.sda}/${selectedBoard.i2c.scl})`}
                </div>
              )}
              {(() => {
                const { capability: cap } = getComponentSimCapability(previewDef);
                return (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono-code text-[9px] font-semibold ${
                        cap === 'SIMULATED'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : cap === 'VISUAL_ONLY'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {cap === 'SIMULATED'
                        ? isMs
                          ? 'SIMULASI'
                          : 'SIMULATED'
                        : cap === 'VISUAL_ONLY'
                        ? 'VISUAL'
                        : 'HW ONLY'}
                    </span>
                    {previewDef.isAutoGenerated && (
                      <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300 font-mono-code text-[9px] font-semibold">
                        AUTO
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
          <button
            type="button"
            onClick={() => addComponent(previewDef.id)}
            className="w-full py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isMs ? 'Tambah Komponen Ini' : 'Add This Component'}</span>
          </button>
        </div>
      )}

      {/* Component List with Thumbnails or Empty State */}
      <div className="flex-1 min-h-0 overflow-auto p-1.5 space-y-1">
        {filteredDefs.length === 0 ? (
          <div className="h-full min-h-36 flex flex-col items-center justify-center text-center px-4 py-6 gap-2">
            <Search className="w-6 h-6 text-slate-400" />
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isMs ? 'Tiada komponen sepadan ditemui' : 'No matching components found'}
            </div>
            <p className="text-[11px] text-slate-500">
              {isMs
                ? 'Cuba kata kunci lain seperti LED, BME280, Servo, atau pin I2C.'
                : 'Try another keyword like LED, BME280, Servo, or I2C pin.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setPaletteSearch('');
                setPaletteCategory('ALL');
                searchInputRef.current?.focus();
              }}
              className="mt-1 px-2.5 py-1 rounded-md bg-teal-600/15 hover:bg-teal-600/25 text-teal-600 dark:text-teal-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isMs ? 'Set Semula Penapis' : 'Reset Filters'}</span>
            </button>
          </div>
        ) : (
          filteredDefs.map((def) => {
            const isSelectedPreview = previewDef?.id === def.id;
            const displayName = isMs ? def.nameMs : def.name;
            return (
              <div
                key={def.id}
                draggable
                onDragStart={(e) => handleComponentDragStart(e, def)}
                onDragEnd={handleComponentDragEnd}
                onClick={() => setPreviewDefId(def.id)}
                title={
                  isMs
                    ? 'Seret ke breadboard atau klik + untuk tambah'
                    : 'Drag onto breadboard or click + to add'
                }
                className={`w-full text-left px-2 py-1.5 rounded-lg border flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition-colors ${
                  isSelectedPreview
                    ? 'bg-teal-500/15 border-teal-500/50'
                    : 'border-transparent hover:bg-teal-500/10 hover:border-teal-500/25'
                }`}
              >
                <span
                  onPointerDown={(e) => handleTouchHandlePointerDown(e, def)}
                  className="text-slate-400 hover:text-teal-400 touch-none shrink-0 flex items-center"
                  aria-hidden="true"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </span>
                <div className="w-11 h-8 rounded bg-slate-900/60 border border-slate-700/50 flex items-center justify-center shrink-0 overflow-hidden">
                  <ComponentArtworkPreview
                    def={def}
                    width={44}
                    height={32}
                    className="w-11 h-8"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate flex items-center gap-1">
                    <span className="truncate">{renderHighlightedName(displayName)}</span>
                    {getComponentSimCapability(def).capability === 'HARDWARE_ONLY' && (
                      <span className="px-1 py-0.2 rounded bg-amber-500/20 text-amber-400 font-mono-code text-[8.5px] font-bold shrink-0">
                        HW
                      </span>
                    )}
                    {getComponentSimCapability(def).capability === 'VISUAL_ONLY' && (
                      <span className="px-1 py-0.2 rounded bg-sky-500/20 text-sky-400 font-mono-code text-[8.5px] font-bold shrink-0">
                        VIS
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono-code">
                    {def.category} · {def.pins.length} pins
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreviewDefId(def.id);
                    addComponent(def.id);
                  }}
                  title={isMs ? 'Tambah ke litar' : 'Add to circuit'}
                  className="p-1.5 rounded-md bg-teal-600/20 hover:bg-teal-600 text-teal-500 hover:text-white shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
