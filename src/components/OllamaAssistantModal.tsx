import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  Download,
  Loader2,
  Play,
  Plus,
  Power,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  DEFAULT_OLLAMA_7B_MODEL,
  DEFAULT_OLLAMA_MODEL,
  extractCppCodeBlocks,
  formatBytesCompact,
  getElectronOllama,
  isPrebundledOllamaModel,
  pickPreferredOllamaModel,
  PREBUNDLED_OLLAMA_MODELS,
  RECOMMENDED_OLLAMA_MODELS,
  setManualOllamaModelPinned,
  type OllamaChatMessage,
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

export const OllamaAssistantModal: React.FC = () => {
  const bridge = getElectronOllama();
  const {
    state,
    selectedBoard,
    ollamaStatus,
    ollamaPowerBusy,
    refreshOllamaStatus,
    toggleOllamaEnabled,
    setShowOllamaAssistant,
    setActiveScreen,
    updateFileCode,
    verifyCode,
  } = useIde();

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
  const [customModelTag, setCustomModelTag] = useState('');
  const [showModelCatalog, setShowModelCatalog] = useState(false);

  const [installing, setInstalling] = useState(false);
  const [installProgress, setInstallProgress] = useState<{ message: string; pct?: number } | null>(null);
  const [startingServer, setStartingServer] = useState(false);
  const [pullingModel, setPullingModel] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState<{ status: string; pct: number | null } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [includeContext, setIncludeContext] = useState(true);
  const [promptInput, setPromptInput] = useState('');
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedId, setAppliedId] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const isMs = state.lang === 'ms';

  const activeFile = state.files[state.activeFileIndex] ?? state.files[0];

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
    if (!state.showOllamaAssistant || !bridge) return;
    void refreshStatus();

    const unsubInstall = bridge.onInstallProgress((ev) => {
      setInstallProgress({ message: ev.message, pct: ev.pct });
    });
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
      unsubInstall();
      unsubPull();
      unsubChunk();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.showOllamaAssistant]);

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

  // Strict .exe-only guard: never render anything outside Electron .exe
  if (!bridge || !state.showOllamaAssistant) return null;

  const handleEnsureBundledReady = async () => {
    setInstalling(true);
    setPullingModel(DEFAULT_OLLAMA_MODEL);
    setStatusError(null);
    setInstallProgress({
      message: isMs
        ? `Menyediakan Ollama + model terpasang (${DEFAULT_OLLAMA_MODEL})...`
        : `Starting Ollama + bundled model (${DEFAULT_OLLAMA_MODEL})...`,
      pct: 10,
    });
    try {
      const res = await bridge.ensureReady({ model: DEFAULT_OLLAMA_MODEL });
      if (res.status) setStatus(res.status);
      if (!res.ok) {
        setStatusError(res.error || (isMs ? 'Gagal memulakan model.' : 'Setup failed.'));
      } else {
        setSelectedModel(DEFAULT_OLLAMA_MODEL);
        setInstallProgress(null);
        setPullProgress(null);
        setShowModelCatalog(false);
        await refreshStatus();
      }
    } finally {
      setInstalling(false);
      setPullingModel(null);
    }
  };

  const handleStartServer = async () => {
    setStartingServer(true);
    setStatusError(null);
    try {
      const res = await toggleOllamaEnabled(true);
      await refreshStatus();
      if (!res.ok) {
        setStatusError(res.error || (isMs ? 'Gagal memulakan Ollama.' : 'Failed to start Ollama.'));
      }
    } finally {
      setStartingServer(false);
    }
  };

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
    const base = isMs
      ? 'Anda ialah pembantu pengaturcaraan Arduino / ESP32 C++ tempatan (offline) di dalam ArduinoSim Droid. Berikan kod C++ Arduino yang bersih, lengkap dengan pendakap {}, mudah dibaca, dan serasi dengan Serial Monitor (gunakan Serial.printf("%...", ...) atau Serial.println). Jawab secara padat dalam Bahasa Melayu (atau bahasa pengguna).'
      : 'You are an offline local Arduino / ESP32 C++ coding assistant inside ArduinoSim Droid. Provide clean, well-formatted Arduino C++ code compatible with Serial Monitor (including Serial.printf format specifiers). Keep explanations concise.';

    if (!includeContext || !activeFile) return base;

    const errorsText =
      state.compileResult && state.compileResult.errors.length > 0
        ? state.compileResult.errors
            .map((e) => `Line ${e.line}: ${e.message}`)
            .join('\n')
        : 'None';

    return `${base}

Board: ${selectedBoard.name} (${selectedBoard.mcu}, ${selectedBoard.voltage}V, FQBN: ${selectedBoard.fqbn})
Active File: ${activeFile.name}
Current Compile Errors:
${errorsText}

Active Code:
\`\`\`cpp
${activeFile.content.slice(0, 6000)}
\`\`\``;
  };

  const sendPrompt = async (customPrompt?: string) => {
    const text = (customPrompt ?? promptInput).trim();
    if (!text || activeRequestId) return;

    if (!status?.installed) {
      setStatusError(
        isMs
          ? 'Sila pasang Ollama terlebih dahulu pada komputer Windows ini.'
          : 'Please install Ollama on this Windows PC first.'
      );
      return;
    }

    if (status.models.length === 0) {
      setStatusError(
        isMs
          ? `Tiada model dimuat turun lagi. Muat turun model (cth. ${DEFAULT_OLLAMA_MODEL}) di atas terlebih dahulu.`
          : `No offline models downloaded yet. Download a model (e.g. ${DEFAULT_OLLAMA_MODEL}) above first.`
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
        setStatusError(started.error || (isMs ? 'Gagal memulakan Ollama.' : 'Failed to start Ollama.'));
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
    const reqId = `req_${Date.now()}`;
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

  const applyCodeToEditor = (code: string, mode: 'replace' | 'append', blockKey: string) => {
    if (!activeFile) return;
    const nextCode =
      mode === 'replace'
        ? code
        : `${activeFile.content.replace(/\s+$/, '')}\n\n${code}\n`;
    updateFileCode(state.activeFileIndex, nextCode);
    setAppliedId(blockKey);
    window.setTimeout(() => setAppliedId(null), 1600);
    window.setTimeout(() => verifyCode(), 50);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl h-[90dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bot className="w-5 h-5 text-teal-500 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-sm sm:text-base truncate">
                  {isMs ? 'Pembantu Kod Ollama (Offline .exe)' : 'Offline Ollama Coding Assistant (.exe)'}
                </h2>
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
                    ? `Aktif${status.version ? ` v${status.version}` : ''}`
                    : status?.bundledModelReady
                    ? isMs
                      ? 'Terpasang dalam .exe — Sedia'
                      : 'Pre-Installed (.exe) — Ready'
                    : status?.installed
                    ? isMs
                      ? 'Terhenti'
                      : 'Stopped'
                    : isMs
                    ? 'Belum Dipasang'
                    : 'Not Installed'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {isMs
                  ? `Utama: ${DEFAULT_OLLAMA_7B_MODEL} (auto-pasang ke AppData); ${PREBUNDLED_OLLAMA_MODELS.join(', ')} siap dlm .exe (100% offline).`
                  : `Primary: ${DEFAULT_OLLAMA_7B_MODEL} (auto-installed to AppData); ${PREBUNDLED_OLLAMA_MODELS.join(', ')} bundled in .exe (100% offline).`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={startingServer || ollamaPowerBusy}
              onClick={() => void handleTogglePower()}
              aria-pressed={state.ollamaEnabled}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-mono-code font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-55 ${
                state.ollamaEnabled && status?.running
                  ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                  : state.ollamaEnabled
                  ? 'bg-amber-600 hover:bg-amber-500 border-amber-500 text-white'
                  : 'bg-slate-200/80 dark:bg-slate-800 hover:border-emerald-500 border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200'
              }`}
            >
              {startingServer || ollamaPowerBusy ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Power className="w-3 h-3" />
              )}
              <span>{state.ollamaEnabled ? 'Ollama ON' : 'Ollama OFF'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowOllamaAssistant(false);
                setActiveScreen('AI_CHATBOT');
              }}
              className="h-7 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold cursor-pointer"
            >
              {isMs ? 'Buka Halaman Chatbot' : 'Full Chatbot Page'}
            </button>
            <button
              type="button"
              onClick={() => void refreshStatus()}
              title={isMs ? 'Semak semula status Ollama' : 'Refresh Ollama status'}
              className="h-7 w-7 rounded-lg border border-[var(--ide-border-subtle)] hover:border-teal-500 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowOllamaAssistant(false)}
              aria-label="Close"
              className="h-7 w-7 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Setup & Model Management Strip */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {(!status?.installed || (status?.models?.length ?? 0) === 0) && (
              <button
                type="button"
                disabled={installing || Boolean(pullingModel)}
                onClick={() => void handleEnsureBundledReady()}
                className="h-8 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {installing || pullingModel ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {isMs
                    ? `Sediakan Model Offline (${DEFAULT_OLLAMA_MODEL})`
                    : `Prepare Offline Model (${DEFAULT_OLLAMA_MODEL})`}
                </span>
              </button>
            )}

            {state.ollamaEnabled && status?.installed && !status.running && (
              <button
                type="button"
                disabled={startingServer || ollamaPowerBusy}
                onClick={() => void handleStartServer()}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {startingServer ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>{isMs ? 'Mulakan Pelayan Ollama' : 'Start Ollama Server'}</span>
              </button>
            )}

            {state.ollamaEnabled && !installedModelNames.has(DEFAULT_OLLAMA_7B_MODEL) && !pullingModel && !bgPullModel && (
              <button
                type="button"
                onClick={() => void handlePullModel(DEFAULT_OLLAMA_7B_MODEL)}
                className="h-8 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                title={
                  isMs
                    ? `Pasang model utama ${DEFAULT_OLLAMA_7B_MODEL} sekarang`
                    : `Install primary model ${DEFAULT_OLLAMA_7B_MODEL} now`
                }
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isMs ? 'Pasang 7B Utama' : 'Install 7B Primary'}</span>
              </button>
            )}

            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="text-[11px] text-slate-500 shrink-0">
                {isMs ? 'Model Aktif:' : 'Model:'}
              </span>
              <select
                value={selectedModel}
                onChange={(e) => {
                  setManualOllamaModelPinned(true);
                  setSelectedModel(e.target.value);
                }}
                className="h-8 max-w-[230px] px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs cursor-pointer"
              >
                {(status?.models ?? []).length === 0 ? (
                  <>
                    {PREBUNDLED_OLLAMA_MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m} ({isMs ? 'terpasang dlm .exe' : 'pre-installed'})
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

              <button
                type="button"
                onClick={() => setShowModelCatalog((v) => !v)}
                className={`h-8 px-2.5 rounded-lg border font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                  showModelCatalog
                    ? 'bg-teal-600 text-white border-teal-500'
                    : 'bg-[var(--ide-header-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isMs ? 'Pasang / Urus Model' : 'Install / Manage Models'}</span>
              </button>
            </div>

            <label className="flex items-center gap-1.5 cursor-pointer select-none ml-auto shrink-0">
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
                className="accent-teal-500"
              />
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                {isMs ? 'Sertakan kod & ralat aktif' : 'Include active sketch & errors'}
              </span>
            </label>
          </div>

          {/* Install or Pull Progress */}
          {installProgress && (
            <div className="p-2 rounded-lg bg-teal-500/10 border border-teal-500/30 space-y-1">
              <div className="flex justify-between text-[11px] font-mono-code text-teal-600 dark:text-teal-300">
                <span className="truncate">{installProgress.message}</span>
                {typeof installProgress.pct === 'number' && <span>{installProgress.pct}%</span>}
              </div>
              {typeof installProgress.pct === 'number' && (
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-teal-500 transition-all"
                    style={{ width: `${installProgress.pct}%` }}
                  />
                </div>
              )}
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

          {statusError && (
            <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-500 text-[11px] font-mono-code">
              {statusError}
            </div>
          )}

          {/* Collapsible Model Installer Catalog */}
          {(showModelCatalog || (status?.installed && (status.models?.length ?? 0) === 0)) && (
            <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2 max-h-52 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[11.5px]">
                  {isMs
                    ? 'Model Terbaik Bawah 12 GB RAM — Terpasang Dalam .exe & Pilihan Tambahan'
                    : 'Best Models Under 12 GB RAM — Pre-Installed (.exe) & Optional'}
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customModelTag}
                    onChange={(e) => setCustomModelTag(e.target.value)}
                    placeholder="cth: qwen3:4b"
                    className="h-7 w-36 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-[11px]"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {RECOMMENDED_OLLAMA_MODELS.map((m) => {
                  const isInstalled = installedModelNames.has(m.id);
                  const isBundled = Boolean(m.bundledInExe || isPrebundledOllamaModel(m.id));
                  const isPulling = pullingModel === m.id;
                  return (
                    <div
                      key={m.id}
                      className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between gap-2"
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
                              }}
                              className="h-7 px-2 rounded bg-emerald-500/20 text-emerald-500 font-semibold cursor-pointer"
                            >
                              {selectedModel === m.id ? (isMs ? 'Aktif' : 'Active') : isMs ? 'Guna' : 'Use'}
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
                            <span>{isMs ? 'Pasang' : 'Pull'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="shrink-0 px-4 py-1.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            {
              label: isMs ? 'Betulkan Ralat Kod' : 'Fix Code Errors',
              icon: Wrench,
              prompt: isMs
                ? 'Semak kod aktif saya untuk ralat sintaks, if/else, atau pin board, dan berikan kod pembetulan yang lengkap.'
                : 'Check my active sketch for syntax, if/else, or pin errors and provide the complete fixed code.',
            },
            {
              label: isMs ? 'Terangkan Kod' : 'Explain Code',
              icon: Sparkles,
              prompt: isMs
                ? 'Terangkan secara ringkas bagaimana kod aktif ini berfungsi baris demi baris dan sambungan pinnya.'
                : 'Briefly explain how this sketch works and its pin connections.',
            },
            {
              label: isMs ? 'Tambah Serial.printf (%)' : 'Add Serial.printf (%)',
              icon: Code2,
              prompt: isMs
                ? 'Kemaskini kod ini untuk mencetak bacaan sensor dan status menggunakan Serial.printf dengan format %d, %.2f, dan %s.'
                : 'Update this sketch to log sensor values and state cleanly using Serial.printf format specifiers.',
            },
            {
              label: isMs ? `Contoh ${selectedBoard.name}` : `${selectedBoard.name} Starter`,
              icon: Bot,
              prompt: isMs
                ? `Tuliskan contoh kod lengkap dan berfungsi untuk board ${selectedBoard.name} menggunakan LED dan butang dengan if/else serta Serial Monitor.`
                : `Write a complete starter sketch for ${selectedBoard.name} using an LED, button with if/else logic, and Serial Monitor output.`,
            },
          ].map((act) => (
            <button
              key={act.label}
              type="button"
              disabled={Boolean(activeRequestId)}
              onClick={() => void sendPrompt(act.prompt)}
              className="h-7 px-2.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 text-[11px] font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <act.icon className="w-3 h-3 text-teal-500" />
              <span>{act.label}</span>
            </button>
          ))}
        </div>

        {/* Chat Messages */}
        <div ref={chatScrollRef} className="flex-1 min-h-0 overflow-auto p-4 space-y-3">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2 text-slate-500">
              <Bot className="w-10 h-10 text-teal-500/80" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {isMs ? 'Pembantu Kod Tempatan (Ollama)' : 'Local Coding Assistant (Ollama)'}
              </div>
              <p className="text-xs leading-relaxed">
                {isMs
                  ? 'Pilih tindakan pantas di atas atau tanya apa sahaja tentang kod C++ Arduino/ESP32 anda. Anda boleh terus menyisip atau menggantikan kod ke dalam editor.'
                  : 'Choose a quick prompt above or ask anything about your Arduino/ESP32 sketch. Generated code blocks can be applied straight to the editor.'}
              </p>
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
                    className={`max-w-[92%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap select-text ${
                      msg.role === 'user'
                        ? 'bg-teal-600 text-white'
                        : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.content || (msg.streaming ? (isMs ? 'Sedang menjana jawapan...' : 'Thinking...') : '')}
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
                                  ? `Ganti Kod Editor${labelSuffix}`
                                  : `Replace Active Code${labelSuffix}`}
                              </span>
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

        {/* Prompt Input */}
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
                ? 'Tanya Ollama tentang kod Arduino / ESP32 anda (Enter untuk hantar, Shift+Enter baris baharu)...'
                : 'Ask Ollama about your Arduino / ESP32 code (Enter to send, Shift+Enter newline)...'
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
      </div>
    </div>
  );
};
