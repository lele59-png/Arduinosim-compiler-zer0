import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CopyPlus,
  Download,
  Folder,
  Home,
  MoreVertical,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';

export const SimulatorMoreMenu: React.FC = () => {
  const {
    state,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
    exportSketchToDeviceStorage,
    duplicateSimulator,
    deleteSimulator,
    openMainMenuSection,
  } = useIde();

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isMs = state.lang === 'ms';

  useEffect(() => {
    if (!open) return;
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
        title={isMs ? 'Menu Simulator' : 'Simulator Menu'}
        className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-40 w-64 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-xl py-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              saveSimulatorToApk();
            }}
            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Smartphone className="w-4 h-4 text-teal-500 shrink-0" />
            <span className="flex-1">{isMs ? 'Simpan di App' : 'Save in App'}</span>
            {state.currentSaveLocation === 'APK' && <Check className="w-3.5 h-3.5 text-teal-500" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              saveSimulatorToStorageFolder();
            }}
            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Folder className="w-4 h-4 text-sky-500 shrink-0" />
            <span className="flex-1">
              {isMs ? 'Simpan di Storan (Android/ArduinoSim Droid)' : 'Save in Storage (Android/ArduinoSim Droid)'}
            </span>
            {state.currentSaveLocation === 'STORAGE_ARDUINOSIM' && (
              <Check className="w-3.5 h-3.5 text-teal-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void exportSketchToDeviceStorage();
            }}
            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{isMs ? 'Muat Turun Fail Storan' : 'Save File to Disk'}</span>
          </button>

          <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              duplicateSimulator();
            }}
            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <CopyPlus className="w-4 h-4 shrink-0" />
            <span>Duplicate Simulator</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openMainMenuSection('FILES');
            }}
            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Home className="w-4 h-4 shrink-0 text-[var(--ide-accent)]" />
            <span>{isMs ? 'Menu Utama (Fail Simulator)' : 'Main Menu (Simulator Files)'}</span>
          </button>

          <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              deleteSimulator();
            }}
            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-rose-500/15 text-rose-500 text-left cursor-pointer"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Delete Simulator</span>
          </button>
        </div>
      )}
    </div>
  );
};
