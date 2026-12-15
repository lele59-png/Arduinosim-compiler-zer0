import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, GripVertical, Minimize2 } from 'lucide-react';
import { CodeEditorPane } from './components/CodeEditorPane';
import { HardwareUploadDialog } from './components/HardwareUploadDialog';
import { HexInspectorModal } from './components/HexInspectorModal';
import { ExportConfigModal } from './components/ExportConfigModal';
import { BluetoothRemoteModal } from './components/BluetoothRemoteModal';
import { IdeTopBar } from './components/IdeTopBar';
import { MainMenuScreen } from './components/MainMenuScreen';
import { ManagersSheet } from './components/ManagersSheet';
import { SerialConsolePane } from './components/SerialConsolePane';
import { Simulator2DCanvas } from './components/Simulator2DCanvas';
import { Simulator3DCanvas } from './components/Simulator3DCanvas';
import { SimulatorMoreMenu } from './components/SimulatorMoreMenu';
import { KeyboardShortcutsDialog } from './components/KeyboardShortcutsDialog';
import { ThemeCustomizerDialog } from './components/ThemeCustomizerDialog';
import { SyntaxThemePreviewModal } from './components/SyntaxThemePreviewModal';
import { TeachingDialog } from './components/TeachingDialog';
import { OllamaAssistantModal } from './components/OllamaAssistantModal';
import { OllamaChatbotPage } from './components/OllamaChatbotPage';
import { getElectronOllama } from './hardware/ollamaClient';
import { tactileAudioEngine } from './sim/tactileAudioEngine';
import { useIde } from './state/useIdeStore';

export const App: React.FC = () => {
  const {
    state,
    toggleFullscreenLandscape,
    clearStatusMessage,
    dismissPendingUnsavedAction,
    resolvePendingUnsaved,
    verifyCode,
    runSimulator,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
    setShowHardwareUpload,
    runHardwareUpload,
  } = useIde();

  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  });
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [renderedToast, setRenderedToast] = useState<string | null>(null);
  const [toastPhase, setToastPhase] = useState<'entering' | 'visible' | 'exiting'>('exiting');

  useEffect(() => {
    let rafId = 0;
    let rafId2 = 0;
    let exitTimer = 0;
    let autoDismissTimer = 0;

    if (state.statusMessage) {
      setRenderedToast(state.statusMessage);
      setToastPhase('entering');
      rafId = window.requestAnimationFrame(() => {
        rafId2 = window.requestAnimationFrame(() => {
          setToastPhase('visible');
        });
      });
      autoDismissTimer = window.setTimeout(() => {
        clearStatusMessage();
      }, 4500);
    } else {
      setToastPhase('exiting');
      exitTimer = window.setTimeout(() => {
        setRenderedToast(null);
      }, 280);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (rafId2) window.cancelAnimationFrame(rafId2);
      if (exitTimer) window.clearTimeout(exitTimer);
      if (autoDismissTimer) window.clearTimeout(autoDismissTimer);
    };
  }, [state.statusMessage, clearStatusMessage]);

  useEffect(() => {
    const onResize = () => {
      const vv = window.visualViewport;
      setViewport({
        w: Math.round(vv ? vv.width : window.innerWidth),
        h: Math.round(vv ? vv.height : window.innerHeight),
      });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  // Tactile audio feedback on interactive button/tab/checkbox clicks
  useEffect(() => {
    const onGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button, [role="button"], [role="tab"], input[type="checkbox"], input[type="radio"], summary'
      ) as HTMLElement | null;
      if (!interactive) return;
      if (interactive.hasAttribute('disabled') || interactive.getAttribute('aria-disabled') === 'true') {
        return;
      }
      if (interactive.dataset.noClickSfx === 'true' || target.closest('[data-no-click-sfx="true"]')) {
        return;
      }
      tactileAudioEngine.playClick();
    };
    document.addEventListener('click', onGlobalClick, true);
    return () => document.removeEventListener('click', onGlobalClick, true);
  }, []);

  // Desktop (.exe) & web IDE keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (state.pendingUnsavedAction) {
        if (e.key === 'Escape') {
          e.preventDefault();
          dismissPendingUnsavedAction();
        }
        return;
      }

      if (state.activeScreen !== 'IDE') return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return;

      const key = e.key.toLowerCase();

      if (key === 's') {
        e.preventDefault();
        if (e.shiftKey || state.currentSaveLocation === 'STORAGE_ARDUINOSIM') {
          saveSimulatorToStorageFolder();
        } else {
          saveSimulatorToApk();
        }
        return;
      }

      if (key === 'r' || (key === 'b' && !e.shiftKey)) {
        e.preventDefault();
        if (key === 'r' && e.shiftKey) {
          runSimulator();
        } else {
          verifyCode();
        }
        return;
      }

      if (key === 'u') {
        e.preventDefault();
        if (state.showHardwareUpload) {
          if (!state.hardware.isBusy) {
            void runHardwareUpload('normal');
          }
        } else {
          const res = verifyCode();
          if (res.success) {
            if (e.shiftKey && !state.hardware.isBusy) {
              void runHardwareUpload('normal');
            } else {
              setShowHardwareUpload(true);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    state.activeScreen,
    state.pendingUnsavedAction,
    state.currentSaveLocation,
    state.showHardwareUpload,
    state.hardware.isBusy,
    dismissPendingUnsavedAction,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
    verifyCode,
    runSimulator,
    setShowHardwareUpload,
    runHardwareUpload,
  ]);

  // Orientation rules:
  // Portrait (h > w) -> Code on TOP, Simulator on BOTTOM
  // Landscape (w >= h) -> Code on LEFT, Simulator on RIGHT
  const isSideBySideSplit =
    state.layoutMode === 'TABLET'
      ? true
      : state.layoutMode === 'PHONE'
      ? false
      : viewport.w >= viewport.h;

  const startSplitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dividerEl = e.currentTarget;
    const el = workspaceRef.current;
    if (!el) return;
    dividerEl.setPointerCapture(e.pointerId);
    setIsDraggingSplit(true);

    const updateFromPointer = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (isSideBySideSplit) {
        const raw = (clientX - rect.left) / Math.max(1, rect.width);
        setSplitRatio(Math.min(0.82, Math.max(0.18, raw)));
      } else {
        const raw = (clientY - rect.top) / Math.max(1, rect.height);
        setSplitRatio(Math.min(0.82, Math.max(0.18, raw)));
      }
    };

    updateFromPointer(e.clientX, e.clientY);

    const onMove = (mv: PointerEvent) => {
      updateFromPointer(mv.clientX, mv.clientY);
    };
    const onUp = () => {
      setIsDraggingSplit(false);
      if (dividerEl.hasPointerCapture(e.pointerId)) {
        dividerEl.releasePointerCapture(e.pointerId);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleDividerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 0.04;
    if (isSideBySideSplit) {
      if (e.key === 'ArrowLeft') setSplitRatio((r) => Math.max(0.18, r - step));
      else if (e.key === 'ArrowRight') setSplitRatio((r) => Math.min(0.82, r + step));
    } else {
      if (e.key === 'ArrowUp') setSplitRatio((r) => Math.max(0.18, r - step));
      else if (e.key === 'ArrowDown') setSplitRatio((r) => Math.min(0.82, r + step));
    }
  };

  const isMs = state.lang === 'ms';

  const simulatorView =
    state.simViewMode === 'VIEW_3D' ? <Simulator3DCanvas /> : <Simulator2DCanvas />;

  const isElectronExe = Boolean(getElectronOllama());

  return (
    <div className="relative app-viewport flex flex-col overflow-hidden bg-[var(--ide-app-bg)] text-[var(--ide-fg)]">
      {state.activeScreen === 'AI_CHATBOT' && isElectronExe ? (
        <OllamaChatbotPage />
      ) : state.activeScreen === 'MAIN_MENU' ? (
        <MainMenuScreen />
      ) : (
        <>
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
                <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleFullscreenLandscape}
                    className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Keluar Skrin Penuh' : 'Exit Fullscreen'}</span>
                  </button>
                  <SimulatorMoreMenu buttonClassName="h-8 w-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-white flex items-center justify-center shadow-lg cursor-pointer" />
                </div>
              </div>
            ) : state.paneView === 'CODE' ? (
              <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
                <CodeEditorPane />
                <SerialConsolePane />
              </div>
            ) : state.paneView === 'CIRCUIT' ? (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {simulatorView}
              </div>
            ) : (
              /* SPLIT MODE WITH VISIBLE, RESIZABLE DIVIDER BORDER */
              <>
                <div
                  style={
                    isSideBySideSplit
                      ? { width: `calc(${splitRatio * 100}% - 5px)` }
                      : { height: `calc(${splitRatio * 100}% - 5px)` }
                  }
                  className="relative min-w-0 min-h-0 flex flex-col overflow-hidden shrink-0"
                >
                  <CodeEditorPane />
                  <SerialConsolePane />
                </div>

                <div
                  role="separator"
                  tabIndex={0}
                  aria-orientation={isSideBySideSplit ? 'vertical' : 'horizontal'}
                  aria-valuenow={Math.round(splitRatio * 100)}
                  aria-valuemin={18}
                  aria-valuemax={82}
                  onPointerDown={startSplitDrag}
                  onDoubleClick={() => setSplitRatio(0.5)}
                  onKeyDown={handleDividerKeyDown}
                  title={
                    isMs
                      ? 'Seret garis perbatasan untuk ubah saiz (Klik dua kali untuk 50/50)'
                      : 'Drag divider border to resize (Double-click for 50/50)'
                  }
                  className={`relative shrink-0 z-20 flex items-center justify-center touch-none select-none transition-colors focus:outline-none ${
                    isSideBySideSplit
                      ? 'w-2.5 h-full cursor-ew-resize border-x'
                      : 'h-2.5 w-full cursor-ns-resize border-y'
                  } ${
                    isDraggingSplit
                      ? 'bg-[var(--ide-accent)]/35 border-[var(--ide-accent)]'
                      : 'bg-[var(--ide-header-surface)] border-[var(--ide-border-subtle)] hover:bg-[var(--ide-accent)]/20 hover:border-[var(--ide-accent)]/60'
                  }`}
                >
                  <div
                    className={`rounded-full flex items-center justify-center ${
                      isSideBySideSplit ? 'w-1.5 h-10 flex-col' : 'h-1.5 w-10 flex-row'
                    } ${
                      isDraggingSplit
                        ? 'bg-[var(--ide-accent)] text-white shadow-md'
                        : 'bg-slate-400/50 dark:bg-slate-600/80 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {isSideBySideSplit ? (
                      <GripVertical className="w-3 h-4" />
                    ) : (
                      <GripHorizontal className="w-4 h-3" />
                    )}
                  </div>

                  {isDraggingSplit && (
                    <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-40 px-2.5 py-1 rounded-md bg-slate-950 text-white border border-[var(--ide-accent)] text-[11px] font-mono-code font-semibold whitespace-nowrap shadow-xl">
                      {Math.round(splitRatio * 100)}% / {Math.round((1 - splitRatio) * 100)}%
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
                  {simulatorView}
                </div>
              </>
            )}
          </main>
        </>
      )}

      {/* Status Toast */}
      {renderedToast && (
        <button
          type="button"
          onClick={clearStatusMessage}
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/95 dark:bg-slate-800/95 text-teal-300 border border-teal-500/40 text-xs font-semibold shadow-xl cursor-pointer transition-[opacity,transform] duration-300 ease-out will-change-[opacity,transform] ${
            toastPhase === 'visible'
              ? 'opacity-100 translate-y-0 scale-100'
              : toastPhase === 'entering'
              ? 'opacity-0 -translate-y-4 scale-95'
              : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
          }`}
        >
          {renderedToast}
        </button>
      )}

      {/* Modals */}
      <ManagersSheet />
      <TeachingDialog />
      <KeyboardShortcutsDialog />
      <ThemeCustomizerDialog />
      <SyntaxThemePreviewModal />
      <HardwareUploadDialog />
      <HexInspectorModal />
      <ExportConfigModal />
      <BluetoothRemoteModal />
      {isElectronExe && <OllamaAssistantModal />}

      {/* Unsaved Changes Prompt */}
      {state.pendingUnsavedAction && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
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
                {isMs ? 'Simpan dalam Storan (Android/MicroControlSim)' : 'Save in Storage (Android/MicroControlSim)'}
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
