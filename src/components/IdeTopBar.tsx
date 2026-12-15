import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Columns2,
  Cpu,
  FileCode2,
  FolderOpen,
  GraduationCap,
  HardDrive,
  Home,
  Keyboard,
  LayoutGrid,
  Maximize2,
  MonitorSmartphone,
  Pause,
  Play,
  Power,
  Puzzle,
  Save,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Tablet,
  Trash2,
  Usb,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getElectronOllama } from '../hardware/ollamaClient';
import { useIde } from '../state/useIdeStore';
import { SimulatorMoreMenu } from './SimulatorMoreMenu';

interface ProjectSearchMatch {
  fileIndex: number;
  fileName: string;
  line: number;
  lineText: string;
  firstMatchIdx: number;
}

const MAX_RENDERED_MATCHES = 80;

export const IdeTopBar: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    openMainMenuSection,
    returnToMainWorkspace,
    setActiveModal,
    setSerialTab,
    setShowTeaching,
    setShowKeyboardShortcuts,
    setShowHardwareUpload,
    setShowOllamaAssistant,
    ollamaStatus,
    ollamaPowerBusy,
    toggleOllamaEnabled,
    setActiveScreen,
    setPaneView,
    setLayoutMode,
    applyHeaderZoom,
    selectFileTab,
    jumpToCodeLine,
    verifyCode,
    toggleAutoSyncCircuit,
    runSimulator,
    pauseSimulation,
    stopSimulation,
    toggleFullscreenLandscape,
    saveSimulatorToApk,
    clearBuildCache,
    toggleSoundEffects,
  } = useIde();

  const isElectronExe = Boolean(getElectronOllama());

  const isActivelyRunning = state.simRunning && !state.simPaused;
  const isMs = state.lang === 'ms';

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [selectedMatchIdx, setSelectedMatchIdx] = useState(0);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const toolbarScrollRef = useRef<HTMLDivElement | null>(null);
  const dragScrollStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const overviewContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const updateToolbarScrollButtons = useCallback(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    updateToolbarScrollButtons();
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta !== 0) {
        el.scrollLeft += delta;
        e.preventDefault();
        updateToolbarScrollButtons();
      }
    };
    const onScroll = () => updateToolbarScrollButtons();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateToolbarScrollButtons) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
    };
  }, [updateToolbarScrollButtons]);

  const scrollToolbarBy = useCallback((dx: number) => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dx, behavior: 'smooth' });
  }, []);

  const projectOverview = useMemo(() => {
    let totalLines = 0;
    let nonEmptyLines = 0;
    let totalChars = 0;
    let includeCount = 0;
    let varDeclCount = 0;

    for (const file of state.files) {
      totalChars += file.content.length;
      const fileLines = file.content.split('\n');
      totalLines += fileLines.length;
      for (const ln of fileLines) {
        const trimmed = ln.trim();
        if (trimmed) nonEmptyLines += 1;
        if (/^#\s*include\b/.test(trimmed) || /^(import|from)\b/.test(trimmed)) {
          includeCount += 1;
        }
        if (
          /^(?:const\s+|static\s+|volatile\s+|unsigned\s+)?(?:int|long|short|float|double|bool|boolean|char|byte|word|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t)\s+[A-Za-z_]/.test(
            trimmed
          )
        ) {
          varDeclCount += 1;
        }
      }
    }

    const isMicroPython = state.files.some((f) => f.name.toLowerCase().endsWith('.py'));
    const baseOverhead = isMicroPython
      ? 3200
      : selectedBoard.family === 'esp32'
      ? 245760
      : selectedBoard.family === 'other'
      ? 14200
      : 1080;
    const flashMaxBytes = Math.max(1024, selectedBoard.flashKB * 1024);
    const estCodeBytes = Math.round(totalChars * 2.4 + Math.max(1, totalLines) * 14);
    const flashBytes = Math.min(flashMaxBytes, baseOverhead + estCodeBytes);
    const flashPct = Math.min(100, Math.round((flashBytes / flashMaxBytes) * 100));

    const baseSram = selectedBoard.family === 'esp32' ? 28400 : 188;
    const sramMaxBytes = Math.max(256, selectedBoard.sramKB * 1024);
    const sramBytes = Math.min(sramMaxBytes, baseSram + varDeclCount * 18 + includeCount * 24);
    const sramPct = Math.min(100, Math.round((sramBytes / sramMaxBytes) * 100));

    const partCounts = new Map<string, { label: string; count: number }>();
    let totalCurrentMa = 0;
    for (const comp of state.components) {
      totalCurrentMa += comp.runtimeState.currentMa || 0;
      const def = state.definitions.find((d) => d.id === comp.defId);
      const label = def ? (isMs ? def.nameMs : def.name) : comp.defId;
      const existing = partCounts.get(comp.defId);
      if (existing) existing.count += 1;
      else partCounts.set(comp.defId, { label, count: 1 });
    }

    return {
      totalLines,
      nonEmptyLines,
      fileCount: state.files.length,
      componentCount: state.components.length,
      wireCount: state.wires.length,
      flashBytes,
      flashMaxBytes,
      flashPct,
      sramBytes,
      sramMaxBytes,
      sramPct,
      totalCurrentMa,
      breakdown: Array.from(partCounts.values()).slice(0, 6),
    };
  }, [state.files, state.components, state.wires, state.definitions, selectedBoard, isMs]);

  const trimmedQuery = searchQuery.trim();

  const searchResults = useMemo(() => {
    if (!trimmedQuery) {
      return {
        matches: [] as ProjectSearchMatch[],
        totalMatches: 0,
        matchedFilesCount: 0,
      };
    }

    const needle = caseSensitive ? trimmedQuery : trimmedQuery.toLowerCase();
    const matches: ProjectSearchMatch[] = [];
    let totalMatches = 0;
    let matchedFilesCount = 0;

    state.files.forEach((file, fileIndex) => {
      const lines = file.content.split('\n');
      let fileHasMatch = false;

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const lineText = lines[lineIdx];
        const haystack = caseSensitive ? lineText : lineText.toLowerCase();
        const firstIdx = haystack.indexOf(needle);
        if (firstIdx !== -1) {
          fileHasMatch = true;
          totalMatches += 1;
          if (matches.length < MAX_RENDERED_MATCHES) {
            matches.push({
              fileIndex,
              fileName: file.name,
              line: lineIdx + 1,
              lineText,
              firstMatchIdx: firstIdx,
            });
          }
        }
      }

      if (fileHasMatch) {
        matchedFilesCount += 1;
      }
    });

    return { matches, totalMatches, matchedFilesCount };
  }, [state.files, trimmedQuery, caseSensitive]);

  useEffect(() => {
    setSelectedMatchIdx(0);
  }, [trimmedQuery, caseSensitive, state.sketchId]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
      if (
        overviewContainerRef.current &&
        !overviewContainerRef.current.contains(e.target as Node)
      ) {
        setOverviewOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOverviewOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onEscape);
    };
  }, []);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        window.requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const handleSelectMatch = (match: ProjectSearchMatch) => {
    selectFileTab(match.fileIndex);
    jumpToCodeLine(match.line);
    setSearchOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setSearchOpen(false);
      e.currentTarget.blur();
      return;
    }
    if (!searchResults.matches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSearchOpen(true);
      setSelectedMatchIdx((idx) => (idx + 1) % searchResults.matches.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSearchOpen(true);
      setSelectedMatchIdx(
        (idx) => (idx - 1 + searchResults.matches.length) % searchResults.matches.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen =
        searchResults.matches[selectedMatchIdx] ?? searchResults.matches[0];
      if (chosen) {
        handleSelectMatch(chosen);
      }
    }
  };

  const renderHighlightedSnippet = (lineText: string, firstMatchIdx: number) => {
    if (!trimmedQuery) return lineText.trim();
    const maxLen = 84;
    let start = 0;
    let prefix = '';
    if (firstMatchIdx > 28) {
      start = Math.max(0, firstMatchIdx - 20);
      prefix = '…';
    }
    const sliced = lineText.slice(start, start + maxLen);
    const suffix = start + maxLen < lineText.length ? '…' : '';
    const display = `${prefix}${sliced}${suffix}`;

    const needle = caseSensitive ? trimmedQuery : trimmedQuery.toLowerCase();
    const hay = caseSensitive ? display : display.toLowerCase();
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let hit = hay.indexOf(needle, cursor);
    let keyIdx = 0;

    while (hit !== -1) {
      if (hit > cursor) {
        parts.push(<span key={`t-${keyIdx++}`}>{display.slice(cursor, hit)}</span>);
      }
      parts.push(
        <mark
          key={`m-${keyIdx++}`}
          className="bg-teal-500/25 text-teal-700 dark:text-teal-200 rounded px-0.5 font-semibold"
        >
          {display.slice(hit, hit + trimmedQuery.length)}
        </mark>
      );
      cursor = hit + trimmedQuery.length;
      hit = hay.indexOf(needle, cursor);
    }
    if (cursor < display.length) {
      parts.push(<span key={`t-${keyIdx++}`}>{display.slice(cursor)}</span>);
    }
    return parts;
  };

  return (
    <header className="shrink-0 w-full min-w-0 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] px-2 py-1.5 flex items-center justify-between gap-1.5 select-none relative z-30">
      <div className="flex-1 min-w-0 flex items-center gap-1 relative">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollToolbarBy(-220)}
            title={isMs ? 'Tatal bar alat ke kiri' : 'Scroll toolbar left'}
            aria-label="Scroll toolbar left"
            className="h-7 w-6 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}
        <div
          ref={toolbarScrollRef}
          tabIndex={0}
          aria-label={isMs ? 'Bar alat IDE (tatal tetikus / anak panah kiri-kanan)' : 'IDE Toolbar (scroll with wheel, drag, or arrow keys)'}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            const el = toolbarScrollRef.current;
            if (!el) return;
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              scrollToolbarBy(140);
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              scrollToolbarBy(-140);
            } else if (e.key === 'Home') {
              e.preventDefault();
              el.scrollTo({ left: 0, behavior: 'smooth' });
            } else if (e.key === 'End') {
              e.preventDefault();
              el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('button,input,select')) return;
            const el = toolbarScrollRef.current;
            if (!el) return;
            dragScrollStateRef.current = {
              active: true,
              startX: e.clientX,
              startScrollLeft: el.scrollLeft,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const st = dragScrollStateRef.current;
            if (!st.active) return;
            const dx = e.clientX - st.startX;
            if (Math.abs(dx) > 4) st.moved = true;
            if (st.moved && toolbarScrollRef.current) {
              toolbarScrollRef.current.scrollLeft = st.startScrollLeft - dx;
              updateToolbarScrollButtons();
            }
          }}
          onPointerUp={() => {
            dragScrollStateRef.current.active = false;
          }}
          onPointerCancel={() => {
            dragScrollStateRef.current.active = false;
          }}
          className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto pb-0.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-teal-500 rounded-lg"
        >
      {/* Main Menu Button */}
      <button
        type="button"
        onClick={() => openMainMenuSection(state.updateInfo?.hasUpdate ? 'UPDATES' : 'FILES')}
        title={
          state.updateInfo?.hasUpdate
            ? isMs
              ? `Kemas kini baharu ${state.updateInfo.latestTag} tersedia — klik untuk lihat`
              : `New update ${state.updateInfo.latestTag} available — click to view`
            : isMs
            ? 'Menu Utama (Fail, Example, GitHub, Settings)'
            : 'Main Menu'
        }
        className="relative h-8 px-2.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 hover:bg-slate-300/70 dark:hover:bg-slate-700/80 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
      >
        <Home className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
        <span className="hidden lg:inline">{isMs ? 'Menu' : 'Menu'}</span>
        {state.updateInfo?.hasUpdate && (
          <span
            className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"
            aria-label="Update available"
          />
        )}
      </button>

      {/* Brand */}
      <div className="flex items-center gap-2 shrink-0 pr-1">
        <img
          src="./favicon.svg"
          alt="MicroControlSim"
          className="w-8 h-8 rounded-lg shadow-sm shrink-0"
          referrerPolicy="no-referrer"
        />
        <span className="font-bold text-sm tracking-tight hidden sm:inline">
          {t.appName}
        </span>
      </div>

      {/* Sketch Pill */}
      <button
        type="button"
        onClick={() => setActiveModal('SKETCHES')}
        className="h-8 px-2.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 hover:bg-slate-300/70 dark:hover:bg-slate-700/80 text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
      >
        <FolderOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
        <span className="max-w-32 truncate">
          {state.sketchName}
          {state.hasUnsaved ? '*' : ''}
        </span>
      </button>

      {/* Active Board Pill */}
      <button
        type="button"
        onClick={() => setActiveModal('BOARDS')}
        className="h-8 px-2.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/30 text-teal-600 dark:text-teal-300 text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
      >
        <Cpu className="w-3.5 h-3.5" />
        <span className="max-w-36 truncate">{selectedBoard.name}</span>
      </button>

      {/* Pane Mode Switcher */}
      <div className="h-8 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 border border-[var(--ide-border-subtle)] flex items-center gap-0.5 shrink-0">
        {(
          [
            ['CODE', t.navEditor, Code2],
            ['SPLIT', 'Split', Columns2],
            ['CIRCUIT', t.navSimulator, Cpu],
          ] as const
        ).map(([mode, label, Icon]) => {
          const selected = state.paneView === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => setPaneView(mode)}
              className={`h-7 px-2 rounded-md text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                selected
                  ? 'bg-teal-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Quick Action Toolbar: Layout Modes & Zoom Levels */}
      <div
        role="toolbar"
        aria-label={isMs ? 'Bar Tindakan Pantas Susun Atur & Zum' : 'Quick Layout & Zoom Toolbar'}
        className="h-8 px-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 border border-[var(--ide-border-subtle)] flex items-center gap-1 shrink-0"
      >
        {/* Layout Mode Switcher (Auto / Tablet Side-by-Side / Phone Stacked) */}
        <div className="flex items-center gap-0.5">
          {(
            [
              [
                'AUTO',
                isMs ? 'Auto' : 'Auto',
                isMs ? 'Susun Atur Auto Responsif' : 'Auto Responsive Layout',
                MonitorSmartphone,
              ],
              [
                'TABLET',
                isMs ? 'Tablet' : 'Tablet',
                isMs ? 'Susun Atur Tablet (Bersebelahan)' : 'Tablet Side-by-Side Layout',
                Tablet,
              ],
              [
                'PHONE',
                isMs ? 'Telefon' : 'Phone',
                isMs ? 'Susun Atur Telefon (Atas/Bawah)' : 'Phone Stacked Layout',
                Smartphone,
              ],
            ] as const
          ).map(([mode, shortLabel, tooltip, Icon]) => {
            const active = state.layoutMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setLayoutMode(mode);
                  if (mode !== 'AUTO' && state.paneView !== 'SPLIT') {
                    setPaneView('SPLIT');
                  }
                }}
                title={tooltip}
                aria-label={tooltip}
                aria-pressed={active}
                className={`h-6 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                  active
                    ? 'bg-teal-600 text-white font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">{shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="h-4 w-px bg-[var(--ide-border-subtle)]" />

        {/* Zoom Level Quick Controls */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => applyHeaderZoom('OUT')}
            title={
              state.paneView === 'CODE'
                ? isMs
                  ? 'Kecilkan saiz teks editor'
                  : 'Zoom out code editor'
                : isMs
                ? 'Zum keluar kanvas simulator'
                : 'Zoom out simulator canvas'
            }
            aria-label={isMs ? 'Zum keluar' : 'Zoom out'}
            className="h-6 w-6 rounded-md flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/60 hover:text-teal-500 cursor-pointer transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          {(() => {
            const displayZoomPct =
              state.paneView === 'CODE'
                ? Math.round((state.fontSize / 14) * 100)
                : state.simZoomPct;
            const presets = [50, 75, 100, 125, 150, 200];
            const hasExact = presets.includes(displayZoomPct);
            return (
              <select
                value={String(displayZoomPct)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val === 100) {
                    applyHeaderZoom('RESET');
                  } else {
                    applyHeaderZoom('SET', val);
                  }
                }}
                title={
                  state.paneView === 'CODE'
                    ? isMs
                      ? 'Tahap zum editor kod'
                      : 'Code editor zoom level'
                    : isMs
                    ? 'Tahap zum litar simulator'
                    : 'Simulator zoom level'
                }
                aria-label={isMs ? 'Pilih tahap zum' : 'Select zoom level'}
                className="min-h-7 py-0.5 px-1.5 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-mono-code font-semibold text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus:border-teal-500"
              >
                {!hasExact && <option value={String(displayZoomPct)}>{displayZoomPct}%</option>}
                {presets.map((p) => (
                  <option key={p} value={String(p)}>
                    {p === 100 ? (isMs ? '100% (Muat)' : '100% (Fit)') : `${p}%`}
                  </option>
                ))}
              </select>
            );
          })()}

          <button
            type="button"
            onClick={() => applyHeaderZoom('IN')}
            title={
              state.paneView === 'CODE'
                ? isMs
                  ? 'Besarkan saiz teks editor'
                  : 'Zoom in code editor'
                : isMs
                ? 'Zum masuk kanvas simulator'
                : 'Zoom in simulator canvas'
            }
            aria-label={isMs ? 'Zum masuk' : 'Zoom in'}
            className="h-6 w-6 rounded-md flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/60 hover:text-teal-500 cursor-pointer transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Verify */}
      <button
        type="button"
        onClick={() => verifyCode()}
        title={`${t.verify} (Ctrl+R)`}
        className={`min-h-8 py-1 px-2.5 rounded-lg text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer border ${
          state.compileResult?.success
            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
            : 'bg-slate-200/70 dark:bg-slate-800/80 border-transparent hover:border-teal-500/40'
        }`}
      >
        <Check className="w-3.5 h-3.5" />
        <span>{t.verify}</span>
      </button>

      {/* Clear Build Cache */}
      <button
        type="button"
        onClick={() => void clearBuildCache()}
        disabled={state.hardware.isBusy}
        title={
          isMs
            ? 'Padam folder build-cache dan bersihkan cache kompilasi'
            : 'Delete build-cache folder and clear build cache'
        }
        className="min-h-8 py-1 px-2.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 hover:bg-rose-500/15 hover:text-rose-500 dark:hover:text-rose-300 border border-transparent hover:border-rose-500/35 disabled:opacity-50 text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>{isMs ? 'Bersihkan Cache Build' : 'Clear Build Cache'}</span>
      </button>

      {/* Auto-Circuit Sync */}
      <button
        type="button"
        onClick={toggleAutoSyncCircuit}
        className={`min-h-8 py-1 px-2.5 rounded-lg text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer ${
          state.autoSyncCircuit
            ? 'bg-teal-600 text-white'
            : 'bg-slate-200/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>
          {isMs
            ? state.autoSyncCircuit
              ? 'Auto-Litar ON'
              : 'Auto-Litar OFF'
            : state.autoSyncCircuit
            ? 'Auto-Circuit ON'
            : 'Auto-Circuit OFF'}
        </span>
      </button>

      {/* Hardware Upload */}
      <button
        type="button"
        onClick={() => setShowHardwareUpload(true)}
        title={`${t.uploadBoard} (Ctrl+U)`}
        className="min-h-8 py-1 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
      >
        <Usb className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{t.uploadBoard}</span>
      </button>

      {/* Run / Pause / Stop */}
      <button
        type="button"
        onClick={() => (isActivelyRunning ? pauseSimulation() : runSimulator())}
        title={`${isActivelyRunning ? t.pauseSim : t.runSim} (Ctrl+Shift+R)`}
        className={`min-h-8 py-1 px-3 rounded-lg text-white text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer ${
          isActivelyRunning
            ? 'bg-emerald-500 hover:bg-emerald-400'
            : 'bg-teal-600 hover:bg-teal-500'
        }`}
      >
        {isActivelyRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
        <span>{isActivelyRunning ? t.pauseSim : t.runSim}</span>
      </button>

      {state.simRunning && (
        <button
          type="button"
          onClick={stopSimulation}
          title={t.stopSim}
          className="h-8 w-8 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>
      )}

      {/* Fullscreen Landscape Simulator */}
      <button
        type="button"
        onClick={toggleFullscreenLandscape}
        title={t.fullscreenLandscape}
        className="min-h-8 py-1 px-2.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 hover:bg-slate-300/70 dark:hover:bg-slate-700/80 text-xs font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
      >
        <Maximize2 className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">{t.fullscreenLandscape}</span>
      </button>

      </div>
        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollToolbarBy(220)}
            title={isMs ? 'Tatal bar alat ke kanan' : 'Scroll toolbar right'}
            aria-label="Scroll toolbar right"
            className="h-7 w-6 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Find in Project (Global Sketch Search) */}
      <div ref={searchContainerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => {
            setOverviewOpen(false);
            setSearchOpen((prev) => {
              const next = !prev;
              if (next) {
                window.requestAnimationFrame(() => {
                  searchInputRef.current?.focus();
                  searchInputRef.current?.select();
                });
              }
              return next;
            });
          }}
          title={
            isMs
              ? 'Cari dalam Projek (Ctrl+Shift+F)'
              : 'Find in Project (Ctrl+Shift+F)'
          }
          aria-label={isMs ? 'Cari dalam Projek' : 'Find in Project'}
          className={`min-h-8 py-1 px-2 rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer border text-xs font-mono-code font-semibold transition-colors ${
            searchOpen || trimmedQuery
              ? 'bg-teal-500/15 border-teal-500/40 text-teal-600 dark:text-teal-300'
              : 'bg-slate-200/70 dark:bg-slate-800/80 border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200 hover:border-teal-500/40'
          }`}
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xl:inline">
            {isMs ? 'Cari' : 'Find'}
          </span>
          {trimmedQuery && (
            <span className="text-[10px] font-mono-code font-bold px-1.5 py-0.2 rounded bg-teal-600 text-white shrink-0">
              {searchResults.totalMatches}
            </span>
          )}
        </button>

        {/* Search Results Dropdown */}
        {searchOpen && (
          <div className="absolute right-0 top-full mt-1.5 w-[min(92vw,29rem)] max-h-[75vh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-[var(--ide-border-subtle)] shadow-2xl z-50">
            {/* Search input inside popover (all viewports) */}
            <div className="p-2 border-b border-[var(--ide-border-subtle)] flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950/60">
              <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder={isMs ? 'Cari dalam semua fail projek...' : 'Search across all project files...'}
                aria-label={isMs ? 'Cari dalam projek' : 'Find in project'}
                className="flex-1 min-w-0 bg-transparent text-xs font-mono-code text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none select-text"
              />
              <button
                type="button"
                onClick={() => setCaseSensitive((v) => !v)}
                title={isMs ? 'Peka huruf besar/kecil' : 'Match case'}
                className={`h-6 px-1.5 rounded text-[10px] font-mono-code font-bold cursor-pointer ${
                  caseSensitive
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                Aa
              </button>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  title={isMs ? 'Kosongkan carian' : 'Clear search'}
                  className="h-6 w-6 rounded flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Summary Header */}
            <div className="px-3 py-1.5 border-b border-[var(--ide-border-subtle)] bg-slate-100/70 dark:bg-slate-800/50 flex items-center justify-between text-[11px] font-mono-code text-slate-600 dark:text-slate-300">
              <span>
                {!trimmedQuery
                  ? isMs
                    ? `Cari merentasi ${state.files.length} fail projek`
                    : `Search across ${state.files.length} project files`
                  : searchResults.totalMatches === 0
                  ? isMs
                    ? 'Tiada padanan ditemui'
                    : 'No matches found'
                  : isMs
                  ? `${searchResults.totalMatches} baris padanan dalam ${searchResults.matchedFilesCount} fail`
                  : `${searchResults.totalMatches} matching line${
                      searchResults.totalMatches === 1 ? '' : 's'
                    } in ${searchResults.matchedFilesCount} file${
                      searchResults.matchedFilesCount === 1 ? '' : 's'
                    }`}
              </span>
              {searchResults.totalMatches > MAX_RENDERED_MATCHES && (
                <span className="text-amber-600 dark:text-amber-400">
                  {isMs
                    ? `${MAX_RENDERED_MATCHES} pertama`
                    : `First ${MAX_RENDERED_MATCHES}`}
                </span>
              )}
            </div>

            {/* Results List */}
            {!trimmedQuery ? (
              <div className="px-3 py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                {isMs
                  ? 'Taip teks kod, nama fungsi, atau pin (cth. digitalWrite, Serial, LED_BUILTIN).'
                  : 'Type code text, symbol, or pin name (e.g. digitalWrite, Serial, LED_BUILTIN).'}
              </div>
            ) : searchResults.matches.length === 0 ? (
              <div className="px-3 py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                {isMs
                  ? `Tiada padanan untuk "${trimmedQuery}".`
                  : `No results for "${trimmedQuery}".`}
              </div>
            ) : (
              <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--ide-border-subtle)]/60">
                {searchResults.matches.map((match, idx) => {
                  const isHighlighted = idx === selectedMatchIdx;
                  const isCurrentFile = match.fileIndex === state.activeFileIndex;
                  return (
                    <li key={`${match.fileIndex}-${match.line}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => handleSelectMatch(match)}
                        onMouseEnter={() => setSelectedMatchIdx(idx)}
                        className={`w-full text-left px-3 py-2 flex flex-col gap-0.5 cursor-pointer transition-colors ${
                          isHighlighted
                            ? 'bg-teal-500/12 dark:bg-teal-500/18'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-code font-semibold text-slate-700 dark:text-slate-200 truncate">
                            <FileCode2
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isCurrentFile ? 'text-teal-500' : 'text-slate-400'
                              }`}
                            />
                            <span className="truncate">{match.fileName}</span>
                          </span>
                          <span className="text-[10px] font-mono-code font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                            L{match.line}
                          </span>
                        </div>
                        <div className="text-xs font-mono-code text-slate-600 dark:text-slate-300 truncate pl-5">
                          {renderHighlightedSnippet(match.lineText, match.firstMatchIdx)}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Project Overview Dashboard */}
      <div ref={overviewContainerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => {
            setOverviewOpen((v) => !v);
            setSearchOpen(false);
          }}
          title={
            isMs
              ? 'Ringkasan Projek Masa Nyata (Baris Kod, Komponen, Memori)'
              : 'Real-Time Project Overview (LOC, Components, Memory)'
          }
          className={`min-h-8 py-1 px-2 rounded-lg border text-xs font-mono-code font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
            overviewOpen
              ? 'bg-teal-500/15 border-teal-500/50 text-teal-600 dark:text-teal-300'
              : 'bg-slate-200/70 dark:bg-slate-800/80 border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200 hover:border-teal-500/40'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 text-teal-500 shrink-0" />
          <span className="hidden lg:inline">
            {isMs ? 'Ringkasan' : 'Overview'}
          </span>
          <span className="hidden 2xl:inline text-[10px] px-1.5 py-0.5 rounded bg-slate-300/60 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300">
            {projectOverview.totalLines}L · {projectOverview.componentCount}P ·{' '}
            {projectOverview.flashPct}%
          </span>
        </button>

        {overviewOpen && (
          <div className="absolute right-0 top-full mt-1.5 w-[min(92vw,24rem)] max-h-[75vh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-[var(--ide-border-subtle)] shadow-2xl z-50">
            <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] bg-slate-100/80 dark:bg-slate-800/60 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <BarChart3 className="w-4 h-4 text-teal-500 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isMs ? 'Ringkasan Projek Masa Nyata' : 'Project Overview'}
                  </div>
                  <div className="text-[10px] font-mono-code text-slate-500 truncate">
                    {state.sketchName} · {selectedBoard.name}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOverviewOpen(false)}
                aria-label={t.close}
                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700/70 text-slate-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 space-y-3 text-xs">
              {/* Top 3 Real-Time Metrics */}
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-50 dark:bg-slate-950/50">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <FileCode2 className="w-3 h-3 text-sky-500" />
                    <span>{isMs ? 'Baris Kod' : 'Lines of Code'}</span>
                  </div>
                  <div className="mt-1 text-base font-bold font-mono-code text-slate-900 dark:text-slate-100">
                    {projectOverview.totalLines}
                  </div>
                  <div className="text-[10px] font-mono-code text-slate-500">
                    {projectOverview.fileCount} {isMs ? 'fail' : 'files'} ·{' '}
                    {projectOverview.nonEmptyLines} {isMs ? 'aktif' : 'active'}
                  </div>
                </div>

                <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-50 dark:bg-slate-950/50">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <Cpu className="w-3 h-3 text-teal-500" />
                    <span>{isMs ? 'Komponen' : 'Components'}</span>
                  </div>
                  <div className="mt-1 text-base font-bold font-mono-code text-slate-900 dark:text-slate-100">
                    {projectOverview.componentCount}
                  </div>
                  <div className="text-[10px] font-mono-code text-slate-500">
                    {projectOverview.wireCount} {isMs ? 'wayar' : 'wires'}
                  </div>
                </div>

                <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-50 dark:bg-slate-950/50">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <Zap className="w-3 h-3 text-amber-500" />
                    <span>{isMs ? 'Beban Arus' : 'Current Load'}</span>
                  </div>
                  <div className="mt-1 text-base font-bold font-mono-code text-slate-900 dark:text-slate-100">
                    {projectOverview.totalCurrentMa.toFixed(1)}
                    <span className="text-[10px] font-normal ml-0.5">mA</span>
                  </div>
                  <div className="text-[10px] font-mono-code text-slate-500">
                    {selectedBoard.voltage.toFixed(1)}V {selectedBoard.mcu}
                  </div>
                </div>
              </div>

              {/* Estimated Memory Usage */}
              <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-slate-50 dark:bg-slate-950/50 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  <HardDrive className="w-3.5 h-3.5 text-teal-500" />
                  <span>
                    {isMs
                      ? 'Anggaran Penggunaan Memori'
                      : 'Estimated Memory Usage'}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-code">
                    <span className="text-slate-500">Flash (Program)</span>
                    <span className="text-slate-700 dark:text-slate-200 font-semibold">
                      {(projectOverview.flashBytes / 1024).toFixed(1)} /{' '}
                      {selectedBoard.flashKB} KB ({projectOverview.flashPct}%)
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 100 4"
                    preserveAspectRatio="none"
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
                  >
                    <rect
                      x="0"
                      y="0"
                      width={projectOverview.flashPct}
                      height="4"
                      className={
                        projectOverview.flashPct > 85
                          ? 'fill-rose-500'
                          : projectOverview.flashPct > 65
                          ? 'fill-amber-500'
                          : 'fill-teal-500'
                      }
                    />
                  </svg>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-code">
                    <span className="text-slate-500">SRAM (Variables)</span>
                    <span className="text-slate-700 dark:text-slate-200 font-semibold">
                      {projectOverview.sramBytes} B / {selectedBoard.sramKB} KB (
                      {projectOverview.sramPct}%)
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 100 4"
                    preserveAspectRatio="none"
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
                  >
                    <rect
                      x="0"
                      y="0"
                      width={projectOverview.sramPct}
                      height="4"
                      className={
                        projectOverview.sramPct > 85
                          ? 'fill-rose-500'
                          : projectOverview.sramPct > 65
                          ? 'fill-amber-500'
                          : 'fill-sky-500'
                      }
                    />
                  </svg>
                </div>
              </div>

              {/* Active Simulator Parts Breakdown */}
              <div className="space-y-1">
                <div className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider">
                  {isMs ? 'Komponen Dalam Litar' : 'Circuit Parts Breakdown'}
                </div>
                {projectOverview.breakdown.length === 0 ? (
                  <div className="text-[11px] text-slate-400">
                    {isMs
                      ? 'Tiada komponen diletakkan pada breadboard lagi.'
                      : 'No components placed on breadboard yet.'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {projectOverview.breakdown.map((item) => (
                      <span
                        key={item.label}
                        className="px-2 py-0.5 rounded bg-teal-500/12 border border-teal-500/25 text-teal-600 dark:text-teal-300 text-[10.5px] font-mono-code"
                      >
                        {item.label}
                        {item.count > 1 ? ` ×${item.count}` : ''}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setOverviewOpen(false);
                  returnToMainWorkspace();
                  setSerialTab('STATS');
                }}
                className="w-full h-8 px-3 rounded-lg bg-teal-600/15 hover:bg-teal-600/25 border border-teal-500/35 text-teal-600 dark:text-teal-300 font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>
                  {isMs
                    ? 'Buka Papan Statistik & Kerumitan Penuh'
                    : 'Open Full Statistics & Complexity Tab'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--ide-border-subtle)]/70">
        <button
          type="button"
          onClick={returnToMainWorkspace}
          title={
            isMs
              ? 'Kembali ke Ruang Kerja Utama (Kod + Konsol + Simulator)'
              : 'Return to Main Split View (Code + Console + Simulator)'
          }
          aria-label={isMs ? 'Paparan Utama' : 'Main Workspace'}
          className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
            state.paneView === 'SPLIT' && !state.serialHidden && !state.isFullscreenLandscape
              ? 'text-teal-500 bg-teal-500/15'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={saveSimulatorToApk}
          title={`${t.save} (Ctrl+S)`}
          className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
            state.hasUnsaved
              ? 'text-amber-500 hover:bg-amber-500/15'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <Save className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowTeaching(true)}
          title={t.navTeaching}
          className="h-8 w-8 rounded-lg hidden sm:flex items-center justify-center text-teal-500 hover:bg-teal-500/15 cursor-pointer"
        >
          <GraduationCap className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowKeyboardShortcuts(true)}
          title={isMs ? 'Pintasan Papan Kekunci' : 'Keyboard Shortcuts'}
          aria-label={isMs ? 'Pintasan Papan Kekunci' : 'Keyboard Shortcuts'}
          className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
            state.showKeyboardShortcuts
              ? 'text-teal-500 bg-teal-500/15'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <Keyboard className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('LIBRARIES')}
          title={t.navLibraries}
          className={`h-8 w-8 rounded-lg hidden md:flex items-center justify-center cursor-pointer ${
            state.activeModal === 'LIBRARIES'
              ? 'text-teal-500 bg-teal-500/15'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <BookOpen className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('PLUGINS')}
          title={t.navPlugins}
          className={`h-8 w-8 rounded-lg hidden md:flex items-center justify-center cursor-pointer ${
            state.activeModal === 'PLUGINS'
              ? 'text-teal-500 bg-teal-500/15'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <Puzzle className="w-4 h-4" />
        </button>

        {isElectronExe && (
          <>
            <button
              type="button"
              disabled={ollamaPowerBusy}
              onClick={() => void toggleOllamaEnabled()}
              title={
                state.ollamaEnabled
                  ? isMs
                    ? 'Ollama ON — Klik untuk matikan (OFF) model Ollama tempatan'
                    : 'Ollama ON — Click to turn OFF local Ollama engine'
                  : isMs
                  ? 'Ollama OFF — Klik untuk hidupkan (ON) model pre-installed dalam .exe'
                  : 'Ollama OFF — Click to turn ON pre-installed .exe Ollama model'
              }
              aria-label={state.ollamaEnabled ? 'Ollama ON' : 'Ollama OFF'}
              aria-pressed={state.ollamaEnabled}
              className={`h-8 px-2 rounded-lg border text-xs font-mono-code font-semibold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-55 transition-colors ${
                state.ollamaEnabled
                  ? ollamaStatus?.running
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-500 dark:text-emerald-300'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-500 dark:text-amber-300'
                  : 'bg-slate-200/70 dark:bg-slate-800/80 hover:border-slate-500 border-[var(--ide-border-subtle)] text-slate-500 dark:text-slate-400'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">
                {state.ollamaEnabled ? 'Ollama ON' : 'Ollama OFF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('AI_CHATBOT')}
              title={
                isMs
                  ? 'Buka Halaman Chatbot AI Offline & Pembahagian Projek (.exe)'
                  : 'Open Offline AI Chatbot & Project Analyzer Page (.exe)'
              }
              aria-label="AI Chatbot Page"
              className="h-8 px-2 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-500 dark:text-violet-300 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{isMs ? 'Chatbot AI' : 'AI Chat'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowOllamaAssistant(true)}
              title={
                isMs
                  ? 'Tetingkap Pantas Pembantu Ollama Offline (.exe)'
                  : 'Quick Offline Ollama Assistant Modal (.exe)'
              }
              aria-label="Ollama AI Quick Modal"
              className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
                state.showOllamaAssistant
                  ? 'text-teal-500 bg-teal-500/15'
                  : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </button>
          </>
        )}

        <button
          type="button"
          data-no-click-sfx="true"
          onClick={toggleSoundEffects}
          title={
            state.soundEffectsEnabled
              ? isMs
                ? 'Kesan Bunyi Taktil: ON (Klik untuk bisu)'
                : 'Tactile Sound Effects: ON (Click to mute)'
              : isMs
              ? 'Kesan Bunyi Taktil: OFF (Klik untuk hidupkan)'
              : 'Tactile Sound Effects: OFF (Click to enable)'
          }
          aria-label={t.tactileSound}
          aria-pressed={state.soundEffectsEnabled}
          className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
            state.soundEffectsEnabled
              ? 'text-teal-500 hover:bg-teal-500/15'
              : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          {state.soundEffectsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('SETTINGS')}
          title={
            state.updateInfo?.hasUpdate
              ? `${t.navSettings} (${state.updateInfo.latestTag})`
              : t.navSettings
          }
          className={`relative h-8 w-8 rounded-lg hidden sm:flex items-center justify-center cursor-pointer ${
            state.activeModal === 'SETTINGS'
              ? 'text-teal-500 bg-teal-500/15'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <Settings className="w-4 h-4" />
          {state.updateInfo?.hasUpdate && (
            <span
              className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 animate-pulse"
              aria-label="Update available"
            />
          )}
        </button>

        {/* Pinned Top-Right Three-Dot Menu (Save to Storage, Duplicate, Delete) */}
        <SimulatorMoreMenu />
      </div>
    </header>
  );
};

