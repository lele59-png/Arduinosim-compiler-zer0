import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, GripVertical, Minimize2 } from 'lucide-react';
import { CodeEditorPane } from './components/CodeEditorPane';
import { HardwareUploadDialog } from './components/HardwareUploadDialog';
import { IdeTopBar } from './components/IdeTopBar';
import { ManagersSheet } from './components/ManagersSheet';
import { SerialConsolePane } from './components/SerialConsolePane';
import { Simulator2DCanvas } from './components/Simulator2DCanvas';
import { Simulator3DCanvas } from './components/Simulator3DCanvas';
import { TeachingDialog } from './components/TeachingDialog';
import { useIde } from './state/useIdeStore';

export const App: React.FC = () => {
  const {
    state,
    toggleFullscreenLandscape,
    clearStatusMessage,
    dismissPendingUnsavedAction,
    resolvePendingUnsaved,
  } = useIde();

  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  });
  const [splitRatio, setSplitRatio] = useState(0.5);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isPortraitOrPhone =
    state.layoutMode === 'PHONE' || (viewport.w < 760 && viewport.h > viewport.w);
  const isSideBySideSplit = !isPortraitOrPhone;

  const startSplitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = workspaceRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const onMove = (mv: PointerEvent) => {
      if (isSideBySideSplit) {
        const raw = (mv.clientX - rect.left) / Math.max(1, rect.width);
        setSplitRatio(Math.min(0.75, Math.max(0.25, raw)));
      } else {
        const raw = (mv.clientY - rect.top) / Math.max(1, rect.height);
        setSplitRatio(Math.min(0.75, Math.max(0.25, raw)));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const isMs = state.lang === 'ms';

  const simulatorView =
    state.simViewMode === 'VIEW_3D' ? <Simulator3DCanvas /> : <Simulator2DCanvas />;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--ide-app-bg)] text-slate-900 dark:text-slate-100">
      {!state.isFullscreenLandscape && <IdeTopBar />}

      <main
        ref={workspaceRef}
        className={`relative flex-1 min-h-0 flex ${
          state.paneView === 'SPLIT' && !state.isFullscreenLandscape
            ? isSideBySideSplit
              ? 'flex-row'
              : 'flex-col'
            : 'flex-col'
        } overflow-hidden`}
      >
        {state.isFullscreenLandscape ? (
          <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            {simulatorView}
            <button
              type="button"
              onClick={toggleFullscreenLandscape}
              className="absolute top-3 right-3 z-30 px-3 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>{isMs ? 'Keluar Skrin Penuh' : 'Exit Fullscreen'}</span>
            </button>
          </div>
        ) : state.paneView === 'CODE' ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <CodeEditorPane />
            <SerialConsolePane />
          </div>
        ) : state.paneView === 'CIRCUIT' ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {simulatorView}
          </div>
        ) : (
          /* SPLIT MODE WITH DRAGGABLE RESIZER */
          <>
            <div
              style={
                isSideBySideSplit
                  ? { width: `${splitRatio * 100}%` }
                  : { height: `${splitRatio * 100}%` }
              }
              className="min-w-0 min-h-0 flex flex-col overflow-hidden shrink-0"
            >
              <CodeEditorPane />
              <SerialConsolePane />
            </div>

            <div
              onPointerDown={startSplitDrag}
              title={isMs ? 'Seret untuk ubah saiz panel' : 'Drag to resize panels'}
              className={`shrink-0 flex items-center justify-center bg-[var(--ide-border-subtle)] hover:bg-teal-500/40 transition-colors select-none ${
                isSideBySideSplit ? 'w-2 h-full cursor-ew-resize' : 'h-2 w-full cursor-ns-resize'
              }`}
            >
              {isSideBySideSplit ? (
                <GripVertical className="w-3 h-4 text-slate-500" />
              ) : (
                <GripHorizontal className="w-4 h-3 text-slate-500" />
              )}
            </div>

            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              {simulatorView}
            </div>
          </>
        )}

        {/* Status Toast */}
        {state.statusMessage && (
          <button
            type="button"
            onClick={clearStatusMessage}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-slate-900/90 dark:bg-slate-800/95 text-teal-300 border border-teal-500/40 text-xs font-semibold shadow-xl cursor-pointer"
          >
            {state.statusMessage}
          </button>
        )}
      </main>

      {/* Modals */}
      <ManagersSheet />
      <TeachingDialog />
      <HardwareUploadDialog />

      {/* Unsaved Changes Prompt */}
      {state.pendingUnsavedAction && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-5 shadow-2xl space-y-4">
            <h3 className="font-bold text-base">
              {isMs ? 'Simpan Perubahan Simulator?' : 'Save Simulator Changes?'}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              {isMs
                ? `Projek '${state.sketchName}' mempunyai perubahan yang belum disimpan. Pilih tempat untuk menyimpan sebelum meneruskan.`
                : `Sketch '${state.sketchName}' has unsaved changes. Choose where to save before continuing.`}
            </p>
            <div className="flex flex-col gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => resolvePendingUnsaved(true, 'APK')}
                className="w-full py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white cursor-pointer"
              >
                {isMs ? 'Simpan dalam APK' : 'Save in APK'}
              </button>
              <button
                type="button"
                onClick={() => resolvePendingUnsaved(true, 'STORAGE_ARDUINOSIM')}
                className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
              >
                {isMs ? 'Simpan dalam Storan (arduinosim/)' : 'Save in Storage (arduinosim/)'}
              </button>
              <button
                type="button"
                onClick={() => resolvePendingUnsaved(false)}
                className="w-full py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 cursor-pointer"
              >
                {isMs ? 'Buang Perubahan' : "Don't Save Changes"}
              </button>
              <button
                type="button"
                onClick={dismissPendingUnsavedAction}
                className="w-full py-2 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 cursor-pointer"
              >
                {isMs ? 'Batal' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
