import React from 'react';
import {
  BookOpen,
  Check,
  Code2,
  Columns2,
  Cpu,
  FolderOpen,
  GraduationCap,
  Home,
  Maximize2,
  Pause,
  Play,
  Puzzle,
  Save,
  Settings,
  Sparkles,
  Square,
  Usb,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import { SimulatorMoreMenu } from './SimulatorMoreMenu';

export const IdeTopBar: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    openMainMenuSection,
    setActiveModal,
    setShowTeaching,
    setShowHardwareUpload,
    setPaneView,
    verifyCode,
    toggleAutoSyncCircuit,
    runSimulator,
    pauseSimulation,
    stopSimulation,
    toggleFullscreenLandscape,
    saveSimulatorToApk,
  } = useIde();

  const isActivelyRunning = state.simRunning && !state.simPaused;
  const isMs = state.lang === 'ms';

  return (
    <header className="shrink-0 w-full bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] px-2.5 py-1.5 flex items-center justify-between gap-2 select-none relative z-30">
      <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar">
      {/* Main Menu Button */}
      <button
        type="button"
        onClick={() => openMainMenuSection('FILES')}
        title={isMs ? 'Menu Utama (Fail, Example, GitHub, Settings)' : 'Main Menu'}
        className="h-8 px-2.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 hover:bg-slate-300/70 dark:hover:bg-slate-700/80 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
      >
        <Home className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
        <span className="hidden lg:inline">{isMs ? 'Menu' : 'Menu'}</span>
      </button>

      {/* Brand */}
      <div className="flex items-center gap-2 shrink-0 pr-1">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-500 to-sky-500 flex items-center justify-center text-white shadow-sm">
          <Cpu className="w-4 h-4" />
        </div>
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

      {/* Verify */}
      <button
        type="button"
        onClick={() => verifyCode()}
        className={`h-8 px-2.5 rounded-lg text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer border ${
          state.compileResult?.success
            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
            : 'bg-slate-200/70 dark:bg-slate-800/80 border-transparent hover:border-teal-500/40'
        }`}
      >
        <Check className="w-3.5 h-3.5" />
        <span>{t.verify}</span>
      </button>

      {/* Auto-Circuit Sync */}
      <button
        type="button"
        onClick={toggleAutoSyncCircuit}
        className={`h-8 px-2.5 rounded-lg text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${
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
        className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
      >
        <Usb className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{t.uploadBoard}</span>
      </button>

      {/* Run / Pause / Stop */}
      <button
        type="button"
        onClick={() => (isActivelyRunning ? pauseSimulation() : runSimulator())}
        className={`h-8 px-3 rounded-lg text-white text-xs font-mono-code font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${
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
        className="h-8 px-2.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 hover:bg-slate-300/70 dark:hover:bg-slate-700/80 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
      >
        <Maximize2 className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">{t.fullscreenLandscape}</span>
      </button>

      </div>

      <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--ide-border-subtle)]/70">
        <button
          type="button"
          onClick={saveSimulatorToApk}
          title={t.save}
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

        <button
          type="button"
          onClick={() => setActiveModal('SETTINGS')}
          title={t.navSettings}
          className={`h-8 w-8 rounded-lg hidden sm:flex items-center justify-center cursor-pointer ${
            state.activeModal === 'SETTINGS'
              ? 'text-teal-500 bg-teal-500/15'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Pinned Top-Right Three-Dot Menu (Save to Storage, Duplicate, Delete) */}
        <SimulatorMoreMenu />
      </div>
    </header>
  );
};
