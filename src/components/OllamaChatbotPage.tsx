import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FolderTree,
  History,
  Home,
  Layers,
  Loader2,
  Play,
  Plus,
  Power,
  RefreshCw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  analyzeLocalProjectStructure,
  buildChatbotProjectContextBlock,
  buildCircuitAdvisorPrompt,
  DEFAULT_OLLAMA_7B_MODEL,
  DEFAULT_OLLAMA_MODEL,
  extractCppCodeBlocks,
  formatBytesCompact,
  getElectronOllama,
  isPrebundledOllamaModel,
  loadSavedOllamaRamGpuConfig,
  OLLAMA_RAM_GPU_PRESETS,
  pickPreferredOllamaModel,
  PREBUNDLED_OLLAMA_MODELS,
  RECOMMENDED_OLLAMA_MODELS,
  saveOllamaRamGpuConfigLocal,
  setManualOllamaModelPinned,
  type OllamaChatMessage,
  type OllamaRamGpuConfig,
  type OllamaStatus,
} from '../hardware/ollamaClient';
import { useIde } from '../state/useIdeStore';

interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
}

const STORAGE_OLLAMA_MODEL_KEY = 'arduinosim_ollama_selected_model_v1';

export const OllamaChatbotPage: React.FC = () => {
  const bridge = getElectronOllama();
  const {
    state,
    selectedBoard,
    ollamaStatus,
    ollamaPowerBusy,
    codeBackups,
    refreshOllamaStatus,
    toggleOllamaEnabled,
    setActiveScreen,
    updateFileCode,
    verifyCode,
    selectFileTab,
    createCodeBackupSnapshot,
    restoreCodeBackup,
  } = useIde();

  const isMs = state.lang === 'ms';
  const activeFile = state.files[state.activeFileIndex] ?? state.files[0];

  const [localStatus, setLocalStatus] = useState<OllamaStatus | null>(null);
  const status = ollamaStatus ?? localStatus;
  const setStatus = setLocalStatus;
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_OLLAMA_MODEL_KEY) || DEFAULT_OLLAMA_MODEL;
    } catch {
      return DEFAULT_OLLAMA_MODEL;
    }
  });
  const [showModelCatalog, setShowModelCatalog] = useState(false);
  const [showRamGpuPanel, setShowRamGpuPanel] = useState(false);
  const [ramGpuConfig, setRamGpuConfig] = useState<OllamaRamGpuConfig>(() =>
    loadSavedOllamaRamGpuConfig()
  );
  const [savingRamGpu, setSavingRamGpu] = useState(false);
  const [showInspector, setShowInspector] = useState(true);
  const [customModelTag, setCustomModelTag] = useState('');

  const [startingServer, setStartingServer] = useState(false);
  const [pullingModel, setPullingModel] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState<{ status: string; pct: number | null } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [includeCode, setIncludeCode] = useState(true);
  const [includeCircuit, setIncludeCircuit] = useState(true);
  const [includeSerial, setIncludeSerial] = useState(true);

  const [promptInput, setPromptInput] = useState('');
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [pendingCodeApply, setPendingCodeApply] = useState<{
    code: string;
    mode: 'replace' | 'append';
    blockKey: string;
  } | null>(null);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);

  const projectStructure = useMemo(
    () =>
      analyzeLocalProjectStructure({
        files: state.files,
        components: state.components,
        wires: state.wires,
        board: selectedBoard,
        compileResult: state.compileResult,
      }),
    [state.files, state.components, state.wires, selectedBoard, state.compileResult]
  );

  const refreshStatus = async () => {
    if (!bridge) return;
    try {
      const st = (await refreshOllamaStatus()) || (await bridge.getStatus());
      setStatus(st);
      setStatusError(null);
      if (st.models.length > 0) {
        setSelectedModel((cur) => pickPreferredOllamaModel(st, cur));
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    }
  };

  const [bgPullModel, setBgPullModel] = useState<string | null>(null);

  useEffect(() => {
    if (!status) return;
    if (status.models.length > 0) {
      setSelectedModel((cur) => pickPreferredOllamaModel(status, cur));
    }
    if (status.autoInstallingModel) {
      setBgPullModel(status.autoInstallingModel);
      if (typeof status.autoInstallPct === 'number') {
        setPullProgress({ status: isMs ? 'Auto-pasang...' : 'Auto-installing...', pct: status.autoInstallPct });
      }
    }
  }, [status, isMs]);

  useEffect(() => {
    if (!bridge) return;
    void refreshStatus();
    if (typeof bridge.getSettings === 'function') {
      void bridge.getSettings().then((res) => {
        if (res?.ok && res.ramGpu) {
          setRamGpuConfig(res.ramGpu);
          saveOllamaRamGpuConfigLocal(res.ramGpu);
        }
      });
    }

    const unsubPull = bridge.onPullProgress((ev) => {
      if (ev.error || ev.status === 'completed' || ev.status === 'success' || ev.pct === 100) {
        setBgPullModel(null);
        setPullProgress(null);
        if (ev.status === 'completed' || ev.status === 'success' || ev.pct === 100) {
          void refreshStatus();
        }
        return;
      }
      setBgPullModel(ev.model || DEFAULT_OLLAMA_7B_MODEL);
      setPullProgress({
        status: ev.status,
        pct: typeof ev.pct === 'number' ? ev.pct : null,
      });
    });
    const unsubChunk = bridge.onChatChunk((ev) => {
      if (ev.requestId !== activeRequestIdRef.current) return;
      if (ev.delta) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === ev.requestId ? { ...m, content: m.content + ev.delta } : m
          )
        );
      }
      if (ev.done) {
        setMessages((prev) =>
          prev.map((m) => (m.id === ev.requestId ? { ...m, streaming: false } : m))
        );
      }
    });

    return () => {
      unsubPull();
      unsubChunk();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_OLLAMA_MODEL_KEY, selectedModel);
    } catch {
      // ignore storage quota errors
    }
  }, [selectedModel]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const installedModelNames = useMemo(
    () => new Set((status?.models ?? []).map((m) => m.name)),
    [status?.models]
  );

  // Strict .exe-only guard: never render on web or Android APK
  if (!bridge) return null;

  const handleTogglePower = async () => {
    setStartingServer(true);
    setStatusError(null);
    try {
      if (state.ollamaEnabled && activeRequestId) {
        stopGenerating();
      }
      const res = await toggleOllamaEnabled();
      await refreshStatus();
      if (!res.ok && res.error) {
        setStatusError(res.error);
      }
    } finally {
      setStartingServer(false);
    }
  };

  const handleRunSelectedOfflineModel = async () => {
    setStartingServer(true);
    setStatusError(null);
    try {
      const res = await toggleOllamaEnabled(true);
      await refreshStatus();
      if (!res.ok) {
        setStatusError(
          res.error ||
            (isMs ? 'Gagal memulakan pelayan Ollama offline.' : 'Failed to start offline Ollama server.')
        );
      }
    } finally {
      setStartingServer(false);
    }
  };

  const handlePullModel = async (modelTag: string) => {
    const clean = modelTag.trim();
    if (!clean) return;
    setPullingModel(clean);
    setStatusError(null);
    setPullProgress({ status: isMs ? 'Menghubung...' : 'Connecting...', pct: 0 });
    try {
      const res = await bridge.pullModel({ model: clean });
      if (res.status) setStatus(res.status);
      if (!res.ok) {
        setStatusError(res.error || `Gagal memuat turun ${clean}.`);
      } else {
        setManualOllamaModelPinned(clean !== DEFAULT_OLLAMA_MODEL);
        setSelectedModel(clean);
        setShowModelCatalog(false);
        await refreshStatus();
      }
    } finally {
      setPullingModel(null);
      setPullProgress(null);
    }
  };

  const handleDeleteModel = async (modelTag: string) => {
    setStatusError(null);
    const res = await bridge.deleteModel({ model: modelTag });
    if (res.status) setStatus(res.status);
    if (!res.ok) {
      setStatusError(res.error || `Gagal memadam ${modelTag}.`);
    }
  };

  const buildSystemPrompt = (): string => {
    const projectCtx = buildChatbotProjectContextBlock({
      sketchName: state.sketchName,
      board: selectedBoard,
      files: state.files,
      components: state.components,
      wires: state.wires,
      compileResult: state.compileResult,
      serialLines: state.serialLines,
      includeCode,
      includeCircuit,
      includeSerial,
    });

    const roleGuide = isMs
      ? 'Anda ialah Chatbot Pembantu Koding Offline di dalam MicroControlSim (.exe). Tugas utama anda: (1) Menganalisis data & maklumat projek (fail kod, fungsi, logik if/else if/else, komponen breadboard, sambungan pin, ralat kompil, dan log Serial Monitor), dan (2) Memberitahu cara pembahagian yang bersih dan praktikal — termasuk cara membahagikan kod kepada fungsi & fail (.ino / .h / .cpp), pembahagian pin GPIO/PWM/ADC, serta pembahagian tugasan logik. Berikan jawapan yang tersusun, jelas, dan kod ```cpp``` lengkap jika perlu.'
      : 'You are the Offline Coding Assistant Chatbot inside MicroControlSim (.exe). Your core role: (1) Analyze all project data & telemetry (source files, functions, if/else if/else logic, breadboard components, pin wiring, compile errors, and Serial Monitor logs), and (2) Clearly explain how to partition the project cleanly — splitting code into functions and .h/.cpp modules, assigning GPIO/PWM/ADC pin groups, and organizing logic layers. Respond concisely and include complete ```cpp``` snippets when helpful.';

    return `${roleGuide}\n\n=== PROJECT DATA SNAPSHOT ===\n${projectCtx}`;
  };

  const sendPrompt = async (customPrompt?: string) => {
    const text = (customPrompt ?? promptInput).trim();
    if (!text || activeRequestId) return;

    if (!status?.installed) {
      setStatusError(
        isMs
          ? 'Enjin Ollama tidak ditemui dalam pemasangan .exe ini.'
          : 'Ollama runtime was not found in this .exe installation.'
      );
      return;
    }

    if ((status.models?.length ?? 0) === 0) {
      setStatusError(
        isMs
          ? 'Tiada model ditemui lagi. Pilih atau tarik model dalam panel Urus Model.'
          : 'No offline models found yet. Select or pull a model in Model Manager.'
      );
      setShowModelCatalog(true);
      return;
    }

    if (!state.ollamaEnabled || !status.running) {
      setStartingServer(true);
      const started = await toggleOllamaEnabled(true);
      setStartingServer(false);
      await refreshStatus();
      if (!started.ok) {
        setStatusError(started.error || (isMs ? 'Gagal memulakan model offline.' : 'Failed to start offline model.'));
        return;
      }
    }

    if (!customPrompt) setPromptInput('');
    setStatusError(null);

    const userMsg: UiChatMessage = {
      id: `usr_${Date.now()}`,
      role: 'user',
      content: text,
    };
    const reqId = `chat_${Date.now()}`;
    const assistantMsg: UiChatMessage = {
      id: reqId,
      role: 'assistant',
      content: '',
      streaming: true,
    };

    const historyForApi: OllamaChatMessage[] = [
      { role: 'system', content: buildSystemPrompt() },
      ...messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: text },
    ];

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    activeRequestIdRef.current = reqId;
    setActiveRequestId(reqId);

    try {
      const res = await bridge.chat({
        requestId: reqId,
        model: selectedModel,
        messages: historyForApi,
        options: ramGpuConfig,
      });
      if (!res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === reqId
              ? {
                  ...m,
                  streaming: false,
                  content:
                    m.content ||
                    `Ralat Ollama: ${res.error || (isMs ? 'Gagal menjana jawapan.' : 'Failed to generate.')}`,
                }
              : m
          )
        );
      } else if (res.content) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === reqId
              ? { ...m, streaming: false, content: m.content || res.content || '' }
              : m
          )
        );
      }
    } finally {
      activeRequestIdRef.current = null;
      setActiveRequestId(null);
      setMessages((prev) => prev.map((m) => (m.id === reqId ? { ...m, streaming: false } : m)));
    }
  };

  const stopGenerating = () => {
    if (!activeRequestId) return;
    void bridge.stopChat(activeRequestId);
    activeRequestIdRef.current = null;
    setActiveRequestId(null);
    setMessages((prev) => prev.map((m) => ({ ...m, streaming: false })));
  };

  const handleSaveRamGpu = async (nextCfg: OllamaRamGpuConfig) => {
    setRamGpuConfig(nextCfg);
    saveOllamaRamGpuConfigLocal(nextCfg);
    if (!bridge?.saveSettings) return;
    setSavingRamGpu(true);
    try {
      const res = await bridge.saveSettings({ ramGpu: nextCfg, restartIfRunning: true });
      if (res?.status) setStatus(res.status);
    } finally {
      setSavingRamGpu(false);
    }
  };

  const applyCodeToEditor = (code: string, mode: 'replace' | 'append', blockKey: string) => {
    if (!activeFile) return;
    setPendingCodeApply({ code, mode, blockKey });
  };

  const confirmApplyCodeToEditor = () => {
    if (!activeFile || !pendingCodeApply) return;
    const { code, mode, blockKey } = pendingCodeApply;
    createCodeBackupSnapshot(
      `Backup automatik sebelum Ollama AI mengubah ${activeFile.name}`,
      `Auto-backup before Ollama AI modified ${activeFile.name}`
    );
    const nextCode =
      mode === 'replace'
        ? code
        : `${activeFile.content.replace(/\s+$/, '')}\n\n${code}\n`;
    updateFileCode(state.activeFileIndex, nextCode);
    setPendingCodeApply(null);
    setAppliedId(blockKey);
    window.setTimeout(() => setAppliedId(null), 1600);
    window.setTimeout(() => verifyCode(), 60);
  };

  const quickActions = [
    {
      label: isMs ? 'Analisis Data & Maklumat Projek' : 'Analyze Project Data & Info',
      icon: Layers,
      prompt: isMs
        ? 'Analisis semua data dan maklumat projek ini secara tersusun: tujuan kod, fungsi yang ada, logik if/else, penggunaan pin serta komponen litar, dan sebarang risiko atau ralat.'
        : 'Analyze all project data and telemetry in a structured summary: sketch goal, functions, if/else logic, component & pin usage, and any issues.',
    },
    {
      label: isMs ? 'Bantu Bina Litar & Pin' : 'Circuit & Pin Advisor',
      icon: Cpu,
      prompt: buildCircuitAdvisorPrompt({
        board: selectedBoard,
        components: state.components,
        wires: state.wires,
        isMs,
      }),
    },
    {
      label: isMs ? 'Cara Pembahagian Kod & Modul' : 'How to Partition Code & Modules',
      icon: FolderTree,
      prompt: isMs
        ? 'Berdasarkan kod dan fail projek ini, cadangkan cara pembahagian yang terbaik (pembahagian fail .ino / .h / .cpp, pemisahan fungsi baca sensor, proses logik, dan output) berserta contoh struktur.'
        : 'Based on this project, recommend the best way to partition code into files (.ino / .h / .cpp) and logical functions (sensor input, processing, output) with concrete structure.',
    },
    {
      label: isMs ? 'Pembahagian Pin & Litar' : 'Pin & Circuit Partitioning',
      icon: Cpu,
      prompt: isMs
        ? 'Semak pembahagian pin board, kumpulan kuasa/GND, komponen yang belum bersambung, dan cadangkan susunan pembahagian pin digital/analog/PWM yang kemas tanpa konflik.'
        : 'Inspect board pin assignments, power/GND groups, and unwired parts, and suggest a clean conflict-free digital/analog/PWM pin partitioning plan.',
    },
    {
      label: isMs ? 'Semak if / else & Serial %' : 'Check if / else & Serial %',
      icon: Code2,
      prompt: isMs
        ? 'Semak semua syarat if / else if / else dan format Serial Monitor (%) dalam projek ini. Adakah ada syarat tertinggal, pembahagian julat salah, atau ralat sintaks?'
        : 'Review all if / else if / else branches and Serial Monitor (%) formatting in this project for missing cases, range splits, or syntax bugs.',
    },
    {
      label: isMs ? 'Baiki Ralat Kompil' : 'Fix Compile Errors',
      icon: Wrench,
      prompt: isMs
        ? 'Semak ralat kompil aktif atau amaran dalam projek ini dan berikan pembetulan kod lengkap dalam blok ```cpp```.'
        : 'Inspect active compile errors or warnings and provide the complete fixed code inside a ```cpp``` block.',
    },
  ];

  const errCount = state.compileResult?.errors.length ?? 0;

  return (
    <div className="app-viewport flex flex-col overflow-hidden bg-[var(--ide-app-bg)] text-slate-900 dark:text-slate-100 text-xs">
      {/* Top Bar */}
      <header className="shrink-0 px-3 py-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] flex items-center gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveScreen('IDE')}
          className="h-8 px-2.5 rounded-lg bg-teal-600/15 hover:bg-teal-600/25 border border-teal-500/35 text-teal-600 dark:text-teal-300 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isMs ? 'Ruang Kerja IDE' : 'IDE Workspace'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveScreen('MAIN_MENU')}
          title={isMs ? 'Menu Utama' : 'Main Menu'}
          className="h-8 w-8 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Home className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-2 min-w-0 shrink-0 pl-1">
          <Bot className="w-5 h-5 text-violet-500 shrink-0" />
          <div className="min-w-0">
            <div className="font-bold text-xs sm:text-sm truncate flex items-center gap-2">
              <span>
                {isMs
                  ? 'Chatbot AI & Penganalisis Projek (Offline .exe)'
                  : 'Offline AI Chatbot & Project Analyzer (.exe)'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono-code font-semibold shrink-0 ${
                  !state.ollamaEnabled
                    ? 'bg-slate-500/20 text-slate-400'
                    : status?.running
                    ? 'bg-emerald-500/20 text-emerald-500'
                    : status?.bundledModelReady || status?.installed
                    ? 'bg-amber-500/20 text-amber-500'
                    : 'bg-rose-500/20 text-rose-500'
                }`}
              >
                {!state.ollamaEnabled
                  ? isMs
                    ? 'Dimatikan (OFF)'
                    : 'Turned OFF'
                  : status?.running
                  ? isMs
                    ? `Aktif Offline${status.version ? ` v${status.version}` : ''}`
                    : `Running Offline${status.version ? ` v${status.version}` : ''}`
                  : status?.bundledModelReady
                  ? isMs
                    ? `Model Offline Sedia (.exe)`
                    : `Offline Model Ready (.exe)`
                  : status?.installed
                  ? isMs
                    ? 'Terhenti'
                    : 'Stopped'
                  : isMs
                  ? 'Enjin Tiada'
                  : 'No Engine'}
              </span>
            </div>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={startingServer || ollamaPowerBusy}
            onClick={() => void handleTogglePower()}
            aria-pressed={state.ollamaEnabled}
            className={`h-8 px-3 rounded-lg font-mono-code font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-55 border transition-colors ${
              state.ollamaEnabled && status?.running
                ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                : state.ollamaEnabled
                ? 'bg-amber-600 hover:bg-amber-500 border-amber-500 text-white'
                : 'bg-slate-200/80 dark:bg-slate-800 hover:border-emerald-500 border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200'
            }`}
            title={
              state.ollamaEnabled
                ? isMs
                  ? 'Klik untuk matikan pelayan Ollama (OFF)'
                  : 'Click to turn Ollama OFF'
                : isMs
                ? 'Klik untuk hidupkan Ollama guna model terpasang dalam .exe (ON)'
                : 'Click to turn Ollama ON using pre-installed .exe model'
            }
          >
            {startingServer || ollamaPowerBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Power className="w-3.5 h-3.5" />
            )}
            <span>{state.ollamaEnabled ? 'Ollama ON' : 'Ollama OFF'}</span>
          </button>

          <select
            value={selectedModel}
            onChange={(e) => {
              setManualOllamaModelPinned(true);
              setSelectedModel(e.target.value);
            }}
            aria-label={isMs ? 'Pilih Model Offline' : 'Select Offline Model'}
            className="h-8 max-w-[230px] px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-xs cursor-pointer"
          >
            {(status?.models ?? []).length === 0 ? (
              <>
                {PREBUNDLED_OLLAMA_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m} ({isMs ? 'terpasang dlm .exe' : 'pre-installed in .exe'})
                  </option>
                ))}
                {!isPrebundledOllamaModel(selectedModel) && (
                  <option value={selectedModel}>{selectedModel}</option>
                )}
              </>
            ) : (
              status!.models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} {m.size > 0 ? `(${formatBytesCompact(m.size)})` : ''}
                </option>
              ))
            )}
          </select>

          {state.ollamaEnabled && !status?.running && (
            <button
              type="button"
              disabled={startingServer || ollamaPowerBusy}
              onClick={() => void handleRunSelectedOfflineModel()}
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {startingServer ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>{isMs ? 'Jalankan Model' : 'Start Model'}</span>
            </button>
          )}

          {state.ollamaEnabled && !installedModelNames.has(DEFAULT_OLLAMA_7B_MODEL) && !pullingModel && !bgPullModel && (
            <button
              type="button"
              onClick={() => void handlePullModel(DEFAULT_OLLAMA_7B_MODEL)}
              className="h-8 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
              title={
                isMs
                  ? `Pasang model utama ${DEFAULT_OLLAMA_7B_MODEL} sekarang`
                  : `Install primary model ${DEFAULT_OLLAMA_7B_MODEL} now`
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isMs ? 'Pasang 7B Utama' : 'Install 7B'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowModelCatalog((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border font-semibold flex items-center gap-1 shrink-0 cursor-pointer ${
              showModelCatalog
                ? 'bg-violet-600 text-white border-violet-500'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-violet-500'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isMs ? 'Urus Model' : 'Models'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRamGpuPanel((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border font-semibold flex items-center gap-1 shrink-0 cursor-pointer ${
              showRamGpuPanel
                ? 'bg-sky-600 text-white border-sky-500'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-sky-500'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>RAM / GPU</span>
          </button>

          {codeBackups.length > 0 && (
            <button
              type="button"
              onClick={() => restoreCodeBackup()}
              title={isMs ? 'Pulihkan kod sebelum perubahan AI' : 'Restore previous code backup'}
              className="h-8 px-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{isMs ? 'Pulih Backup' : 'Undo AI'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            title={isMs ? 'Tunjuk / Sembunyi Panel Analisis Data' : 'Toggle Data Analysis Sidebar'}
            className="h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-teal-500" />
            <span className="hidden md:inline">{isMs ? 'Data Projek' : 'Project Data'}</span>
            {showInspector ? <ChevronUp className="w-3 h-3 lg:hidden" /> : <ChevronDown className="w-3 h-3 lg:hidden" />}
          </button>

          <button
            type="button"
            onClick={() => void refreshStatus()}
            title={isMs ? 'Segar semula status' : 'Refresh status'}
            className="h-8 w-8 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title={isMs ? 'Kosongkan perbualan' : 'Clear chat'}
              className="h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] hover:border-rose-500 hover:text-rose-500 flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isMs ? 'Padam Chat' : 'Clear'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Status / Error / Model Catalog Drawer */}
      {(statusError || pullingModel || bgPullModel || showModelCatalog || showRamGpuPanel) && (
        <div className="shrink-0 px-3 py-2 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2 max-h-68 overflow-y-auto">
          {statusError && (
            <div className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-500 font-mono-code text-[11px]">
              {statusError}
            </div>
          )}

          {(pullingModel || bgPullModel) && pullProgress && (
            <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/30 space-y-1">
              <div className="flex justify-between text-[11px] font-mono-code text-sky-600 dark:text-sky-300">
                <span className="truncate">
                  [{pullingModel || bgPullModel}] {pullProgress.status}
                </span>
                {pullProgress.pct !== null && <span>{pullProgress.pct}%</span>}
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all"
                  style={{ width: `${pullProgress.pct ?? 35}%` }}
                />
              </div>
            </div>
          )}

          {showModelCatalog && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">
                  {isMs
                    ? `Model Utama: ${DEFAULT_OLLAMA_7B_MODEL} (Auto-Pasang) + ${DEFAULT_OLLAMA_MODEL} Terpasang dlm .exe`
                    : `Primary Model: ${DEFAULT_OLLAMA_7B_MODEL} (Auto-Install) + ${DEFAULT_OLLAMA_MODEL} Pre-Installed in .exe`}
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customModelTag}
                    onChange={(e) => setCustomModelTag(e.target.value)}
                    placeholder="cth: qwen2.5-coder:7b"
                    className="h-7 w-40 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-[11px]"
                  />
                  <button
                    type="button"
                    disabled={Boolean(pullingModel) || !customModelTag.trim()}
                    onClick={() => void handlePullModel(customModelTag)}
                    className="h-7 px-2.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isMs ? 'Tarik Model' : 'Pull'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                {RECOMMENDED_OLLAMA_MODELS.map((m) => {
                  const isInstalled = installedModelNames.has(m.id);
                  const isBundled = Boolean(m.bundledInExe || isPrebundledOllamaModel(m.id));
                  const isPulling = pullingModel === m.id;
                  return (
                    <div
                      key={m.id}
                      className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="font-bold truncate">{m.label}</span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-200/70 dark:bg-slate-800 font-mono-code text-[9.5px] shrink-0">
                            {m.sizeLabel}
                          </span>
                          <span className="px-1.5 py-0.2 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 font-mono-code text-[9.5px] shrink-0">
                            {m.ramLabel}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 truncate">
                          {isMs ? m.noteMs : m.noteEn}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isInstalled ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setManualOllamaModelPinned(true);
                                setSelectedModel(m.id);
                                setShowModelCatalog(false);
                                if (!status?.running) {
                                  void handleRunSelectedOfflineModel();
                                }
                              }}
                              className="h-7 px-2 rounded bg-emerald-500/20 text-emerald-500 font-semibold cursor-pointer"
                            >
                              {selectedModel === m.id ? (isMs ? 'Aktif' : 'Active') : isMs ? 'Pilih' : 'Use'}
                            </button>
                            {!isBundled && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteModel(m.id)}
                                title={isMs ? 'Padam model' : 'Delete model'}
                                className="h-7 w-7 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(pullingModel)}
                            onClick={() => void handlePullModel(m.id)}
                            className="h-7 px-2.5 rounded bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            {isPulling ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Download className="w-3 h-3" />
                            )}
                            <span>{isMs ? 'Muat Turun' : 'Pull'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {showRamGpuPanel && (
            <div className="p-2.5 rounded-xl border border-sky-500/35 bg-[var(--ide-header-surface)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <Cpu className="w-4 h-4 text-sky-500" />
                  <span>
                    {isMs
                      ? 'Kawalan Konfigurasi RAM / GPU Ollama (Windows .exe)'
                      : 'Ollama RAM / GPU Configuration (Windows .exe)'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OLLAMA_RAM_GPU_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={savingRamGpu}
                      onClick={() => void handleSaveRamGpu({ ...preset.config })}
                      title={isMs ? preset.descMs : preset.descEn}
                      className="h-7 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-sky-500 text-[11px] font-medium cursor-pointer"
                    >
                      {isMs ? preset.labelMs : preset.labelEn}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
                <label className="space-y-1">
                  <span className="text-slate-500 block">{isMs ? 'Konteks (num_ctx)' : 'Context (num_ctx)'}</span>
                  <select
                    value={ramGpuConfig.numCtx}
                    onChange={(e) =>
                      setRamGpuConfig((c) => ({ ...c, numCtx: Number(e.target.value) }))
                    }
                    className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
                  >
                    {[1024, 2048, 4096, 8192, 16384].map((ctx) => (
                      <option key={ctx} value={ctx}>
                        {ctx} tokens
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500 block">{isMs ? 'Lapisan GPU (num_gpu)' : 'GPU Layers (num_gpu)'}</span>
                  <select
                    value={ramGpuConfig.numGpu}
                    onChange={(e) =>
                      setRamGpuConfig((c) => ({ ...c, numGpu: Number(e.target.value) }))
                    }
                    className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
                  >
                    <option value={-1}>Auto GPU/CPU</option>
                    <option value={0}>{isMs ? '0 (CPU Sahaja)' : '0 (CPU Only)'}</option>
                    <option value={12}>12 layers</option>
                    <option value={24}>24 layers</option>
                    <option value={99}>{isMs ? '99 (Semua GPU)' : '99 (Full GPU)'}</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500 block">{isMs ? 'Thread CPU' : 'CPU Threads'}</span>
                  <input
                    type="number"
                    min={0}
                    max={64}
                    value={ramGpuConfig.numThread}
                    onChange={(e) =>
                      setRamGpuConfig((c) => ({
                        ...c,
                        numThread: Math.max(0, Math.min(64, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
                  />
                </label>

                <div className="flex flex-col justify-end gap-1.5">
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={ramGpuConfig.lowVram}
                      onChange={(e) =>
                        setRamGpuConfig((c) => ({ ...c, lowVram: e.target.checked }))
                      }
                      className="accent-sky-500"
                    />
                    <span>{isMs ? 'Mod Low VRAM' : 'Low VRAM Mode'}</span>
                  </label>
                  <button
                    type="button"
                    disabled={savingRamGpu}
                    onClick={() => void handleSaveRamGpu(ramGpuConfig)}
                    className="h-7 px-2.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold cursor-pointer flex items-center justify-center gap-1"
                  >
                    {savingRamGpu && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{isMs ? 'Simpan & Guna' : 'Save & Apply'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Sidebar: Offline Project Data & Partitioning Inspector */}
        {showInspector && (
          <aside className="lg:w-88 xl:w-96 shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] overflow-y-auto max-h-[42dvh] lg:max-h-none p-3 space-y-3">
            {/* Project Overview Metrics */}
            <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs truncate">
                  {state.sketchName} · {selectedBoard.name}
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code font-semibold shrink-0 ${
                    errCount > 0 ? 'bg-rose-500/20 text-rose-500' : 'bg-emerald-500/20 text-emerald-500'
                  }`}
                >
                  {errCount > 0
                    ? `${errCount} ${isMs ? 'ralat' : 'err'}`
                    : isMs
                    ? 'Bersih'
                    : 'Clean'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center font-mono-code text-[10.5px]">
                <div className="p-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                  <div className="text-slate-400">{isMs ? 'Fail / Baris' : 'Files / LOC'}</div>
                  <div className="font-bold">
                    {projectStructure.files.length} / {projectStructure.totalLines}
                  </div>
                </div>
                <div className="p-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                  <div className="text-slate-400">{isMs ? 'Komponen' : 'Parts'}</div>
                  <div className="font-bold">{state.components.length}</div>
                </div>
                <div className="p-1.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                  <div className="text-slate-400">{isMs ? 'Wayar / Serial' : 'Wires / Log'}</div>
                  <div className="font-bold">
                    {state.wires.length} / {state.serialLines.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Code Files & Functions Breakdown */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FileCode2 className="w-3.5 h-3.5 text-sky-500" />
                <span>{isMs ? 'Analisis Fail & Logik Kod' : 'File & Logic Breakdown'}</span>
              </div>
              <div className="space-y-1.5">
                {projectStructure.files.map((f, idx) => (
                  <button
                    key={f.name}
                    type="button"
                    onClick={() => selectFileTab(idx)}
                    className={`w-full text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                      idx === state.activeFileIndex
                        ? 'border-teal-500/60 bg-teal-500/10'
                        : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-teal-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono-code font-bold text-[11px]">
                      <span className="truncate">{f.name}</span>
                      <span className="text-slate-400 shrink-0">{f.lineCount}L</span>
                    </div>
                    <div className="mt-1 text-[10.5px] text-slate-500 space-y-0.5">
                      <div className="truncate">
                        {isMs ? 'Fungsi:' : 'Funcs:'}{' '}
                        <span className="font-mono-code text-slate-700 dark:text-slate-300">
                          {f.functions.join(', ') || '-'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2 font-mono-code text-[10px]">
                        <span>
                          if/elif/else: {f.ifCount}/{f.elseIfCount}/{f.elseCount}
                        </span>
                        <span>Serial: {f.serialCalls}</span>
                        {f.pinsUsed.length > 0 && <span>Pin: {f.pinsUsed.join(', ')}</span>}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Pin & Wiring Partitioning */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-teal-500" />
                <span>{isMs ? 'Pembahagian Pin & Litar' : 'Pin & Circuit Partitioning'}</span>
              </div>
              <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5 text-[11px]">
                {projectStructure.pinPartitions.length === 0 ? (
                  <div className="text-slate-400">
                    {isMs
                      ? 'Belum ada sambungan wayar terus antara pin board dan komponen.'
                      : 'No direct board-pin-to-component wires detected yet.'}
                  </div>
                ) : (
                  <div className="space-y-1 font-mono-code text-[10.5px]">
                    {projectStructure.pinPartitions.map((entry) => (
                      <div key={entry.boardPin} className="flex items-start justify-between gap-2">
                        <span className="px-1.5 py-0.2 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 font-bold shrink-0">
                          {entry.boardPin}
                        </span>
                        <span className="text-right text-slate-600 dark:text-slate-300 break-words">
                          {entry.targets.join(', ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {projectStructure.unwiredComponents.length > 0 && (
                  <div className="pt-1 border-t border-[var(--ide-border-subtle)] text-amber-500 text-[10.5px]">
                    {isMs ? 'Belum disambung:' : 'Unwired:'}{' '}
                    {projectStructure.unwiredComponents.join(', ')}
                  </div>
                )}
              </div>
            </div>

            {/* Offline Deterministic Partitioning Guidance */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FolderTree className="w-3.5 h-3.5 text-violet-500" />
                <span>{isMs ? 'Cara Pembahagian Disyorkan' : 'Partitioning Recommendations'}</span>
              </div>
              <div className="p-2.5 rounded-lg border border-violet-500/30 bg-violet-500/8 space-y-1.5 text-[11px]">
                {(isMs ? projectStructure.partitionSuggestionsMs : projectStructure.partitionSuggestionsEn).map(
                  (tip, i) => (
                    <div key={i} className="flex items-start gap-1.5 leading-snug">
                      <span className="text-violet-400 font-bold">•</span>
                      <span>{tip}</span>
                    </div>
                  )
                )}
                <button
                  type="button"
                  disabled={Boolean(activeRequestId)}
                  onClick={() =>
                    void sendPrompt(
                      isMs
                        ? 'Terangkan secara terperinci cara pembahagian kod, fungsi, fail (.h/.cpp), dan pembahagian pin perkakasan untuk projek semasa ini.'
                        : 'Explain in detail how to partition the code, functions, .h/.cpp files, and hardware pins for this project.'
                    )
                  }
                  className="w-full mt-1 h-7 rounded-md bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isMs ? 'Tanya AI Cara Pembahagian Penuh' : 'Ask AI Full Partitioning Guide'}</span>
                </button>
              </div>
            </div>

            {/* Context Inclusion Controls */}
            <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                {isMs ? 'Data Dihantar ke Chatbot' : 'Context Sent to Chatbot'}
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCode}
                  onChange={(e) => setIncludeCode(e.target.checked)}
                  className="accent-teal-500"
                />
                <span>{isMs ? 'Kod semua fail & ralat kompil' : 'All source files & compile errors'}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCircuit}
                  onChange={(e) => setIncludeCircuit(e.target.checked)}
                  className="accent-teal-500"
                />
                <span>{isMs ? 'Data komponen & sambungan pin' : 'Breadboard components & pin map'}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSerial}
                  onChange={(e) => setIncludeSerial(e.target.checked)}
                  className="accent-teal-500"
                />
                <span>{isMs ? 'Log data Serial Monitor terkini' : 'Recent Serial Monitor output'}</span>
              </label>
            </div>
          </aside>
        )}

        {/* Right Pane: Offline AI Chatbot */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col">
          {/* Quick Actions Bar */}
          <div className="shrink-0 px-3 py-2 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center gap-1.5 overflow-x-auto">
            {quickActions.map((act) => (
              <button
                key={act.label}
                type="button"
                disabled={Boolean(activeRequestId)}
                onClick={() => void sendPrompt(act.prompt)}
                className="h-7 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 disabled:opacity-50 text-[11px] font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <act.icon className="w-3.5 h-3.5 text-teal-500" />
                <span>{act.label}</span>
              </button>
            ))}
          </div>

          {/* Messages */}
          <div ref={chatScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="max-w-2xl mx-auto py-6 space-y-4">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/30 text-violet-400 flex items-center justify-center mx-auto">
                    <Bot className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-bold">
                    {isMs
                      ? 'Chatbot Pembantu Kod & Pembahagian Projek (100% Offline)'
                      : 'Offline Coding & Project Partitioning Chatbot'}
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-lg mx-auto">
                    {isMs
                      ? `Model "${selectedModel}" terpasang sedia dalam installer .exe. Anda boleh terus bertanya untuk menganalisis data litar, log Serial, logik if/else, atau cara pembahagian kod dan pin tanpa sambungan internet.`
                      : `Model "${selectedModel}" is pre-bundled inside this .exe. Ask anything to analyze your circuit telemetry, Serial logs, if/else logic, or how to partition code & pins offline.`}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {quickActions.slice(0, 4).map((act) => (
                    <button
                      key={act.label}
                      type="button"
                      onClick={() => void sendPrompt(act.prompt)}
                      className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 text-left space-y-1 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 font-bold text-xs">
                        <act.icon className="w-4 h-4 text-teal-500 shrink-0" />
                        <span>{act.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 line-clamp-2">{act.prompt}</div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const codeBlocks = msg.role === 'assistant' ? extractCppCodeBlocks(msg.content) : [];
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[82%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap select-text ${
                        msg.role === 'user'
                          ? 'bg-teal-600 text-white'
                          : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {msg.content || (msg.streaming ? (isMs ? 'Sedang menganalisis...' : 'Thinking...') : '')}
                      {msg.streaming && (
                        <span className="inline-block w-1.5 h-3.5 ml-1 bg-teal-400 animate-pulse align-middle" />
                      )}
                    </div>

                    {!msg.streaming && codeBlocks.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {codeBlocks.map((code, bIdx) => {
                          const key = `${msg.id}_${bIdx}`;
                          const labelSuffix = codeBlocks.length > 1 ? ` #${bIdx + 1}` : '';
                          return (
                            <div key={key} className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => applyCodeToEditor(code, 'replace', key)}
                                className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                {appliedId === key ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Code2 className="w-3 h-3" />
                                )}
                                <span>
                                  {appliedId === key
                                    ? isMs
                                      ? 'Digunakan!'
                                      : 'Applied!'
                                    : isMs
                                    ? `Ganti Fail Aktif (${activeFile?.name || 'sketch'})${labelSuffix}`
                                    : `Replace Active File${labelSuffix}`}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => applyCodeToEditor(code, 'append', `${key}_add`)}
                                className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>{isMs ? 'Sisip Bawah' : 'Append'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(code);
                                  setCopiedId(key);
                                  window.setTimeout(() => setCopiedId(null), 1500);
                                }}
                                className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 text-[11px] flex items-center gap-1 cursor-pointer"
                              >
                                {copiedId === key ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedId === key ? (isMs ? 'Disalin' : 'Copied') : isMs ? 'Salin' : 'Copy'}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Explicit Confirmation Banner Before AI Modifies Code */}
          {pendingCodeApply && activeFile && (
            <div className="shrink-0 px-3 py-2.5 border-t border-amber-500/40 bg-amber-500/12 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-bold text-amber-600 dark:text-amber-300">
                    {isMs
                      ? `Sahkan Perubahan Kod AI pada "${activeFile.name}"`
                      : `Confirm AI Code Change to "${activeFile.name}"`}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    {isMs
                      ? `Mod: ${pendingCodeApply.mode === 'replace' ? 'Ganti penuh' : 'Sisip bawah'} (${pendingCodeApply.code.split('\n').length} baris). Backup automatik kod asal akan disimpan dahulu.`
                      : `Mode: ${pendingCodeApply.mode} (${pendingCodeApply.code.split('\n').length} lines). An automatic code snapshot backup will be saved first.`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingCodeApply(null)}
                  className="h-8 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-medium cursor-pointer"
                >
                  {isMs ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={confirmApplyCodeToEditor}
                  className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Sahkan & Simpan Backup' : 'Confirm & Backup'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt();
            }}
            className="shrink-0 p-3 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-end gap-2"
          >
            <textarea
              rows={2}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt();
                }
              }}
              placeholder={
                isMs
                  ? 'Tanya chatbot offline tentang data projek, pembahagian kod/pin, if/else, atau Serial Monitor...'
                  : 'Ask offline chatbot about project data, code/pin partitioning, if/else logic, or Serial Monitor...'
              }
              className="flex-1 min-w-0 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:border-teal-500"
            />
            {activeRequestId ? (
              <button
                type="button"
                onClick={stopGenerating}
                className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{isMs ? 'Henti' : 'Stop'}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!promptInput.trim()}
                className="h-10 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isMs ? 'Hantar' : 'Send'}</span>
              </button>
            )}
          </form>
        </section>
      </div>
    </div>
  );
};
