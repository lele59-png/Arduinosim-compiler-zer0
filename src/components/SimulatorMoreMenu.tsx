import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bluetooth,
  BookOpen,
  Camera,
  Check,
  CopyPlus,
  Download,
  FileJson,
  Folder,
  GraduationCap,
  Home,
  Keyboard,
  LayoutGrid,
  MoreVertical,
  Palette,
  Puzzle,
  Settings,
  SlidersHorizontal,
  Smartphone,
  StickyNote,
  Tag,
  Trash2,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import { BREADBOARD_COLOR_OPTIONS } from '../types/models';
import { exportCircuitToPngFile, exportWiringDiagramJsonFile } from './circuitPngExport';

interface SimulatorMoreMenuProps {
  buttonClassName?: string;
  onExportPng?: () => Promise<void> | void;
}

export const SimulatorMoreMenu: React.FC<SimulatorMoreMenuProps> = ({
  buttonClassName,
  onExportPng,
}) => {
  const {
    state,
    selectedBoard,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
    exportSketchToDeviceStorage,
    duplicateSimulator,
    deleteSimulator,
    openMainMenuSection,
    returnToMainWorkspace,
    setActiveModal,
    setSerialTab,
    setShowTeaching,
    setShowKeyboardShortcuts,
    setShowThemeCustomizer,
    setShowExportConfig,
    setShowBluetoothRemote,
    setBreadboardColor,
    toggleComponentLabels,
    clearNotes,
  } = useIde();

  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isMs = state.lang === 'ms';

  useEffect(() => {
    if (!open) {
      setConfirmDelete(false);
      return;
    }
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={isMs ? 'Menu Fail Simulator (Simpan, Duplicate, Padam)' : 'Simulator Menu (Save, Duplicate, Delete)'}
        aria-label={isMs ? 'Menu Fail Simulator' : 'Simulator Menu'}
        className={
          buttonClassName ??
          'h-9 w-9 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-800/80 cursor-pointer'
        }
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-72 max-w-[calc(100vw-1rem)] max-h-[75dvh] overflow-y-auto rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl py-1.5 text-xs">
          <div className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 border-b border-[var(--ide-border-subtle)]">
            {state.sketchName}
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              saveSimulatorToStorageFolder();
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Folder className="w-4 h-4 text-sky-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="font-semibold">
                {isMs ? 'Simpan di Storan Telefon' : 'Save in Storage Folder'}
              </div>
              <div className="text-[10px] font-mono-code text-slate-400 truncate">
                Android/MicroControlSim
              </div>
            </div>
            {state.currentSaveLocation === 'STORAGE_ARDUINOSIM' && (
              <Check className="w-3.5 h-3.5 text-teal-500 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void exportSketchToDeviceStorage();
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="font-medium">
              {isMs ? 'Eksport ke Folder Peranti' : 'Export to Device Folder'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              if (onExportPng) {
                void onExportPng();
              } else {
                void exportCircuitToPngFile({
                  sketchName: state.sketchName,
                  board: selectedBoard,
                  components: state.components,
                  definitions: state.definitions,
                  wires: state.wires,
                  notes: state.notes,
                  pinStates: state.pinStates,
                  netlist: state.netlist,
                  breadboardColor: state.breadboardColor,
                  showComponentLabels: state.showComponentLabels,
                  isDark: state.theme !== 'LIGHT',
                  lang: state.lang,
                });
              }
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Camera className="w-4 h-4 text-teal-500 shrink-0" />
            <span className="font-medium">
              {isMs ? 'Eksport Rajah Litar (PNG HD)' : 'Export Wiring Diagram (HD PNG)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              exportWiringDiagramJsonFile({
                sketchName: state.sketchName,
                viewMode: state.simViewMode,
                board: selectedBoard,
                components: state.components,
                definitions: state.definitions,
                wires: state.wires,
                notes: state.notes,
                netlist: state.netlist,
                breadboardColor: state.breadboardColor,
              });
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <FileJson className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="font-medium">
              {isMs ? 'Eksport Rajah Pendawaian (JSON)' : 'Export Wiring Diagram (JSON)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setShowExportConfig(true);
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-sky-500 shrink-0" />
            <span className="font-medium">
              {isMs ? 'Tetapan Eksport Lanjutan (DPI / JSON)...' : 'Advanced Export Settings (DPI / JSON)...'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              saveSimulatorToApk();
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Smartphone className="w-4 h-4 text-teal-500 shrink-0" />
            <span className="flex-1 font-medium">{isMs ? 'Simpan di App' : 'Save in App'}</span>
            {state.currentSaveLocation === 'APK' && <Check className="w-3.5 h-3.5 text-teal-500" />}
          </button>

          <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

          <div className="px-3 py-2 space-y-1.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              {isMs ? 'Warna Breadboard' : 'Breadboard Color'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {BREADBOARD_COLOR_OPTIONS.map((opt) => {
                const active = state.breadboardColor === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBreadboardColor(opt.id)}
                    className={`py-1.5 px-2 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1.5 text-center leading-tight cursor-pointer transition-colors ${
                      active
                        ? 'border-teal-500 bg-teal-500/15 text-teal-600 dark:text-teal-300 font-semibold'
                        : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-500/40 shrink-0"
                      style={{ backgroundColor: opt.swatchHex }}
                    />
                    <span>{isMs ? opt.labelMs : opt.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={toggleComponentLabels}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Tag className="w-4 h-4 text-teal-500 shrink-0" />
            <span className="flex-1 font-medium">
              {isMs ? 'Tunjuk Label Komponen' : 'Show Component Labels'}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                state.showComponentLabels
                  ? 'bg-teal-500/20 text-teal-600 dark:text-teal-300'
                  : 'bg-slate-500/15 text-slate-400'
              }`}
            >
              {state.showComponentLabels ? (isMs ? 'ON' : 'ON') : 'OFF'}
            </span>
          </button>

          {state.notes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                clearNotes();
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer text-amber-600 dark:text-amber-300"
            >
              <StickyNote className="w-4 h-4 shrink-0" />
              <span className="font-medium">
                {isMs
                  ? `Kosongkan Nota (${state.notes.length})`
                  : `Clear Sticky Notes (${state.notes.length})`}
              </span>
            </button>
          )}

          <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {isMs ? 'Alat & Pengurus IDE' : 'IDE Tools & Managers'}
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              returnToMainWorkspace();
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <LayoutGrid className="w-4 h-4 shrink-0 text-teal-500" />
            <span>{isMs ? 'Paparan Utama (Kod + Simulator)' : 'Main Split View'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setActiveModal('LIBRARIES');
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <BookOpen className="w-4 h-4 shrink-0 text-sky-500" />
            <span>{isMs ? 'Pengurus Library' : 'Libraries'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setActiveModal('PLUGINS');
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <Puzzle className="w-4 h-4 shrink-0 text-violet-500" />
            <span>{isMs ? 'Pengurus Plugin' : 'Plugins'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setShowTeaching(true);
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <GraduationCap className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{isMs ? 'Panduan & Pinout' : 'Teaching & Pinout'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setShowKeyboardShortcuts(true);
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <Keyboard className="w-4 h-4 shrink-0 text-amber-500" />
            <span>{isMs ? 'Pintasan Papan Kekunci' : 'Keyboard Shortcuts'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              returnToMainWorkspace();
              setSerialTab('STATS');
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <BarChart3 className="w-4 h-4 shrink-0 text-teal-500" />
            <span>{isMs ? 'Statistik Projek' : 'Project Statistics'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setShowThemeCustomizer(true);
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <Palette className="w-4 h-4 shrink-0 text-pink-500" />
            <span>{isMs ? 'Penyesuai Tema Warna' : 'Color Theme Customizer'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setShowBluetoothRemote(true);
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <Bluetooth className="w-4 h-4 shrink-0 text-sky-400" />
            <span>{isMs ? 'Bluetooth Remote (APK ↔ EXE)' : 'Bluetooth Remote (APK ↔ EXE)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setActiveModal('SETTINGS');
            }}
            className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <Settings className="w-4 h-4 shrink-0 text-slate-400" />
            <span>{isMs ? 'Tetapan IDE' : 'Settings'}</span>
          </button>

          <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              duplicateSimulator();
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <CopyPlus className="w-4 h-4 text-teal-500 shrink-0" />
            <span>{isMs ? 'Duplicate Fail Simulator' : 'Duplicate Simulator'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openMainMenuSection('FILES');
            }}
            className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer font-medium"
          >
            <Home className="w-4 h-4 shrink-0 text-[var(--ide-accent)]" />
            <span>{isMs ? 'Menu Utama (Fail Simulator)' : 'Main Menu (Simulator Files)'}</span>
          </button>

          <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-rose-500/15 text-rose-500 text-left cursor-pointer font-semibold"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>{isMs ? 'Padam Fail Simulator' : 'Delete Simulator'}</span>
            </button>
          ) : (
            <div className="px-3 py-2 bg-rose-500/10 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-rose-500">
                {isMs ? 'Pastikan padam?' : 'Confirm delete?'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-1 rounded-md bg-slate-200/80 dark:bg-slate-800 text-[11px] cursor-pointer"
                >
                  {isMs ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    deleteSimulator();
                  }}
                  className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {isMs ? 'Padam' : 'Delete'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
