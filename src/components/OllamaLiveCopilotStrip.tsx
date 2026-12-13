import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Loader2,
  Play,
  Power,
  Sparkles,
  Square,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_OLLAMA_7B_MODEL,
  DEFAULT_OLLAMA_MODEL,
  extractCppCodeBlocks,
  getElectronOllama,
  loadSavedOllamaRamGpuConfig,
  pickPreferredOllamaModel,
  PREBUNDLED_OLLAMA_MODELS,
  setManualOllamaModelPinned,
  type OllamaStatus,
} from '../hardware/ollamaClient';
import { useIde } from '../state/useIdeStore';

interface Props {
  code: string;
  fileName: string;
  activeFileIndex: number;
  cursorLine: number;
  fileErrors: Array<{ line: number; message: string }>;
  onApplyFixedCode: (nextCode: string) => void;
}

const STORAGE_AUTO_COPILOT_KEY = 'arduinosim_ollama_live_copilot_v1';
const STORAGE_OLLAMA_MODEL_KEY = 'arduinosim_ollama_selected_model_v1';

export const OllamaLiveCopilotStrip: React.FC<Props> = ({
  code,
  fileName,
  activeFileIndex,
  cursorLine,
  fileErrors,
  onApplyFixedCode,
}) => {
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
    verifyCode,
    createCodeBackupSnapshot,
  } = useIde();
  const isMs = state.lang === 'ms';

  const [localStatus, setLocalStatus] = useState<OllamaStatus | null>(null);
  const status = ollamaStatus ?? localStatus;
  const setStatus = setLocalStatus;
  const [activeModel, setActiveModel] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_OLLAMA_MODEL_KEY) || DEFAULT_OLLAMA_MODEL;
    } catch {
      return DEFAULT_OLLAMA_MODEL;
    }
  });
  const [autoWatch, setAutoWatch] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_AUTO_COPILOT_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [expanded, setExpanded] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);
  const [setupPct, setSetupPct] = useState<number | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [thinking, setThinking] = useState(false);
  const [adviceText, setAdviceText] = useState('');
  const [appliedBadge, setAppliedBadge] = useState(false);
  const [pendingConfirmCode, setPendingConfirmCode] = useState<string | null>(null);

  const activeReqIdRef = useRef<string | null>(null);
  const lastAnalyzedSignatureRef = useRef<string>('');
  const debounceTimerRef = useRef<number | null>(null);
  const statusRef = useRef<OllamaStatus | null>(null);
  statusRef.current = status;

  const refreshStatus = useCallback(async () => {
    if (!bridge) return;
    try {
      const st = (await refreshOllamaStatus()) || (await bridge.getStatus());
      setStatus(st);
      if (st.models.length > 0) {
        setActiveModel((cur) => pickPreferredOllamaModel(st, cur));
      }
    } catch {
      // ignore background status probe glitch
    }
  }, [bridge, refreshOllamaStatus]);

  const [bgPullState, setBgPullState] = useState<{ model: string; pct: number | null } | null>(null);

  useEffect(() => {
    if (!status) return;
    if (status.models.length > 0) {
      setActiveModel((cur) => pickPreferredOllamaModel(status, cur));
    }
    if (status.autoInstallingModel) {
      setBgPullState({
        model: status.autoInstallingModel,
        pct: typeof status.autoInstallPct === 'number' ? status.autoInstallPct : null,
      });
    } else {
      setBgPullState(null);
    }
  }, [status]);

  useEffect(() => {
    if (!bridge) return;
    void refreshStatus();

    const unsubInstall = bridge.onInstallProgress((ev) => {
      setSetupMessage(ev.message);
      setSetupPct(typeof ev.pct === 'number' ? ev.pct : null);
    });
    const unsubPull = bridge.onPullProgress((ev) => {
      setSetupMessage(`[${ev.model}] ${ev.status}`);
      setSetupPct(typeof ev.pct === 'number' ? ev.pct : null);
      if (ev.error || ev.status === 'completed' || ev.status === 'success' || ev.pct === 100) {
        setBgPullState(null);
        if (ev.status === 'completed' || ev.status === 'success' || ev.pct === 100) {
          void refreshStatus();
        }
      } else if (ev.model) {
        setBgPullState({
          model: ev.model,
          pct: typeof ev.pct === 'number' ? ev.pct : null,
        });
      }
    });
    const unsubChunk = bridge.onChatChunk((ev) => {
      if (ev.requestId !== activeReqIdRef.current) return;
      if (ev.delta) {
        setAdviceText((prev) => prev + ev.delta);
      }
      if (ev.done) {
        setThinking(false);
        activeReqIdRef.current = null;
      }
    });

    const pollTimer = window.setInterval(() => {
      if (state.ollamaEnabled && (!statusRef.current?.running || (statusRef.current?.models?.length ?? 0) === 0)) {
        void refreshStatus();
      }
    }, 8000);

    return () => {
      unsubInstall();
      unsubPull();
      unsubChunk();
      window.clearInterval(pollTimer);
    };
  }, [bridge, refreshStatus, state.ollamaEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUTO_COPILOT_KEY, String(autoWatch));
    } catch {
      // ignore storage errors
    }
  }, [autoWatch]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_OLLAMA_MODEL_KEY, activeModel);
    } catch {
      // ignore storage errors
    }
  }, [activeModel]);

  const stopActiveRequest = useCallback(() => {
    if (!bridge || !activeReqIdRef.current) return;
    const reqId = activeReqIdRef.current;
    activeReqIdRef.current = null;
    void bridge.stopChat(reqId);
    setThinking(false);
  }, [bridge]);

  const runAdvisorAnalysis = useCallback(
    async (mode: 'next' | 'fix' | 'auto') => {
      if (!bridge || !state.ollamaEnabled || !status?.running || status.models.length === 0) return;

      stopActiveRequest();
      const modelToUse = pickPreferredOllamaModel(status, activeModel);
      const reqId = `copilot_${Date.now()}`;
      activeReqIdRef.current = reqId;
      setThinking(true);
      setAdviceText('');
      setExpanded(true);

      const errSummary =
        fileErrors.length > 0
          ? fileErrors
              .slice(0, 5)
              .map((e) => `Baris ${e.line}: ${e.message}`)
              .join('\n')
          : 'Tiada ralat kompil';

      const sysPrompt = isMs
        ? 'Anda ialah pembantu kod Arduino/ESP32 C++ secara langsung (model tempatan offline). Jawab SANGAT RINGKAS dan padat dalam Bahasa Melayu: (1) Beritahu apa yang perlu dicode seterusnya di baris kursor, dan (2) Jika ada ralat atau pepijat (if/else, pinMode, Serial.printf, kurungan), terangkan pembetulannya dan sertakan blok kod ```cpp``` lengkap yang sedia diguna.'
        : 'You are a live local offline Arduino/ESP32 C++ coding advisor. Be VERY concise: (1) State what to code next around the cursor line, and (2) If there are errors or bugs (if/else, pinMode, Serial.printf, braces), explain the fix and provide a complete ready-to-apply ```cpp``` block.';

      const taskInstruction =
        mode === 'fix'
          ? isMs
            ? 'Semak kod ini, nyatakan kesilapan atau penambahbaikan penting, dan berikan kod lengkap yang diperbaiki dalam blok ```cpp```.'
            : 'Inspect this sketch, explain bugs/improvements, and provide the fixed complete sketch in a ```cpp``` block.'
          : mode === 'next'
          ? isMs
            ? `Pengguna sedang menaip berhampiran baris ${cursorLine}. Cadangkan apa yang patut dicode seterusnya dan contoh kod ringkas.`
            : `User is editing near line ${cursorLine}. Suggest what to code next with a concise code snippet.`
          : fileErrors.length > 0
          ? isMs
            ? 'Terdapat ralat kompil di atas. Terangkan punca secara ringkas dan berikan pembetulan kod lengkap dalam blok ```cpp```.'
            : 'There are compile errors above. Briefly explain the cause and give the complete fixed sketch in a ```cpp``` block.'
          : isMs
          ? `Analisis ringkas kod pada baris ${cursorLine}: nyatakan jika ada bahagian yang belum lengkap atau cadangan kod seterusnya.`
          : `Briefly review code around line ${cursorLine}: mention anything incomplete or what to code next.`;

      const userPrompt = `Board: ${selectedBoard.name} (${selectedBoard.mcu}, FQBN: ${selectedBoard.fqbn})
Fail: ${fileName} (Baris kursor: ${cursorLine})
Ralat:
${errSummary}

Kod Semasa:
\`\`\`cpp
${code.slice(0, 5000)}
\`\`\`

Tugas: ${taskInstruction}`;

      try {
        const res = await bridge.chat({
          requestId: reqId,
          model: modelToUse,
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userPrompt },
          ],
          options: loadSavedOllamaRamGpuConfig(),
        });
        if (activeReqIdRef.current === reqId) {
          activeReqIdRef.current = null;
          setThinking(false);
          if (!res.ok && res.error) {
            setAdviceText(`Ralat Ollama: ${res.error}`);
          } else if (res.content) {
            setAdviceText((cur) => cur || res.content || '');
          }
        }
      } catch (err) {
        if (activeReqIdRef.current === reqId) {
          activeReqIdRef.current = null;
          setThinking(false);
          setAdviceText(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [
      activeModel,
      bridge,
      code,
      cursorLine,
      fileErrors,
      fileName,
      isMs,
      selectedBoard.fqbn,
      selectedBoard.mcu,
      selectedBoard.name,
      status,
      stopActiveRequest,
    ]
  );

  // Automatic debounced live review while coding in .exe when Ollama is ON & model is ready
  useEffect(() => {
    if (!bridge || !state.ollamaEnabled || !autoWatch || !status?.running || (status.models?.length ?? 0) === 0) {
      return;
    }
    const trimmed = code.trim();
    if (trimmed.length < 25) return;

    const sig = `${activeFileIndex}::${selectedBoard.id}::${fileErrors
      .map((e) => `${e.line}:${e.message}`)
      .join('|')}::${trimmed}`;
    if (sig === lastAnalyzedSignatureRef.current) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    // Trigger faster if there are compiler errors; otherwise wait 2.4s after user pauses typing
    const delayMs = fileErrors.length > 0 ? 900 : 2400;
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      lastAnalyzedSignatureRef.current = sig;
      void runAdvisorAnalysis('auto');
    }, delayMs);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    activeFileIndex,
    autoWatch,
    bridge,
    code,
    fileErrors,
    runAdvisorAnalysis,
    selectedBoard.id,
    state.ollamaEnabled,
    status?.models?.length,
    status?.running,
  ]);

  const handleToggleOllamaPower = async () => {
    if (!bridge || settingUp || ollamaPowerBusy) return;
    if (state.ollamaEnabled) {
      stopActiveRequest();
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    }
    setSetupError(null);
    const res = await toggleOllamaEnabled();
    await refreshStatus();
    if (!res.ok && res.error) {
      setSetupError(res.error);
    }
  };

  const handleOneClickSetupOffline = async () => {
    if (!bridge || settingUp) return;
    setSettingUp(true);
    setSetupError(null);
    setSetupMessage(
      isMs
        ? `Menjalankan model terpasang (${DEFAULT_OLLAMA_MODEL}) secara offline...`
        : `Starting bundled offline model (${DEFAULT_OLLAMA_MODEL})...`
    );
    setSetupPct(10);
    try {
      const res = await bridge.ensureReady({ model: DEFAULT_OLLAMA_MODEL });
      if (res.status) setStatus(res.status);
      if (!res.ok) {
        setSetupError(res.error || (isMs ? 'Gagal memulakan model.' : 'Setup failed.'));
      } else {
        setSetupMessage(null);
        setSetupPct(null);
        setActiveModel(DEFAULT_OLLAMA_MODEL);
        await refreshStatus();
      }
    } finally {
      setSettingUp(false);
    }
  };

  const suggestedCodeBlocks = useMemo(() => extractCppCodeBlocks(adviceText), [adviceText]);

  // Strict .exe-only guard: never render in Web or Android APK
  if (!bridge) return null;

  const isModelReady = Boolean(state.ollamaEnabled && status?.running && (status?.models?.length ?? 0) > 0);
  const displayModel = pickPreferredOllamaModel(status, activeModel);

  return (
    <div className="shrink-0 bg-[var(--ide-panel-surface)] border-t border-[var(--ide-border-subtle)] text-xs">
      {/* Compact Header Strip */}
      <div className="px-2.5 py-1 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            disabled={settingUp || ollamaPowerBusy}
            onClick={() => void handleToggleOllamaPower()}
            aria-pressed={state.ollamaEnabled}
            title={
              state.ollamaEnabled
                ? isMs
                  ? 'Ollama ON — Klik untuk matikan (OFF)'
                  : 'Ollama ON — Click to turn OFF'
                : isMs
                ? 'Ollama OFF — Klik untuk hidupkan (ON) model sedia ada'
                : 'Ollama OFF — Click to turn ON pre-installed model'
            }
            className={`h-6 px-2 rounded border text-[10.5px] font-mono-code font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-55 transition-colors ${
              state.ollamaEnabled
                ? status?.running
                  ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                  : 'bg-amber-600 hover:bg-amber-500 border-amber-500 text-white'
                : 'bg-slate-200/80 dark:bg-slate-800 hover:border-emerald-500 border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300'
            }`}
          >
            {settingUp || ollamaPowerBusy ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Power className="w-3 h-3" />
            )}
            <span>{state.ollamaEnabled ? 'Ollama ON' : 'Ollama OFF'}</span>
          </button>

          {!state.ollamaEnabled ? (
            <span className="text-[11px] text-slate-400 truncate">
              {isMs
                ? `${PREBUNDLED_OLLAMA_MODELS.length} model siap dalam .exe — klik Ollama ON bila mahu guna`
                : `${PREBUNDLED_OLLAMA_MODELS.length} models pre-installed in .exe — click Ollama ON anytime`}
            </span>
          ) : isModelReady ? (
            <>
              <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-mono-code font-semibold shrink-0">
                <Bot className="w-3 h-3 shrink-0" />
                <select
                  value={displayModel}
                  onChange={(e) => {
                    setManualOllamaModelPinned(true);
                    setActiveModel(e.target.value);
                  }}
                  aria-label={isMs ? 'Tukar Model Copilot' : 'Switch Copilot Model'}
                  className="bg-transparent text-emerald-400 font-mono-code text-[10px] font-semibold focus:outline-none cursor-pointer max-w-[165px]"
                >
                  {(status?.models ?? []).map((m) => (
                    <option key={m.name} value={m.name} className="bg-slate-900 text-slate-100">
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              {bgPullState && bgPullState.model === DEFAULT_OLLAMA_7B_MODEL && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 font-mono-code text-[10px] shrink-0">
                  {isMs
                    ? `Pasang ${DEFAULT_OLLAMA_7B_MODEL}${bgPullState.pct !== null ? ` ${bgPullState.pct}%` : '...'}`
                    : `Installing ${DEFAULT_OLLAMA_7B_MODEL}${bgPullState.pct !== null ? ` ${bgPullState.pct}%` : '...'}`}
                </span>
              )}

              <label
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none shrink-0"
                title={
                  isMs
                    ? 'Analisis & cadang kod secara automatik semasa anda menaip'
                    : 'Automatically analyze & suggest fixes while you code'
                }
              >
                <input
                  type="checkbox"
                  checked={autoWatch}
                  onChange={(e) => setAutoWatch(e.target.checked)}
                  className="accent-violet-500"
                />
                <span>{isMs ? 'Auto-Bantu' : 'Auto-Assist'}</span>
              </label>
            </>
          ) : (
            <span className="text-[11px] text-amber-400 font-medium truncate">
              {settingUp && setupMessage
                ? `${setupMessage}${setupPct !== null ? ` (${setupPct}%)` : ''}`
                : status?.bundledModelReady
                ? isMs
                  ? `${PREBUNDLED_OLLAMA_MODELS.length} model terpasang (.exe) — sedia dijalankan`
                  : `${PREBUNDLED_OLLAMA_MODELS.length} models pre-installed (.exe) — ready`
                : !status?.installed
                ? isMs
                  ? 'Enjin Ollama belum ditemui pada PC ini'
                  : 'Ollama not installed on this PC yet'
                : !status?.running
                ? isMs
                  ? 'Pelayan Ollama sedang dimulakan...'
                  : 'Starting Ollama server...'
                : isMs
                ? `Model ${DEFAULT_OLLAMA_MODEL} belum sedia`
                : `Model ${DEFAULT_OLLAMA_MODEL} not ready yet`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!state.ollamaEnabled ? null : !isModelReady ? (
            <button
              type="button"
              disabled={settingUp || ollamaPowerBusy}
              onClick={() => void handleOneClickSetupOffline()}
              className="h-6 px-2 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-55 text-white text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
            >
              {settingUp ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Play className="w-3 h-3 fill-current" />
              )}
              <span>
                {isMs ? 'Jalankan Model' : 'Start Model'}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void runAdvisorAnalysis('next')}
                className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-violet-500 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Sparkles className="w-3 h-3 text-violet-400" />
                <span>{isMs ? 'Apa Perlu Dicode?' : 'Next Step'}</span>
              </button>

              <button
                type="button"
                onClick={() => void runAdvisorAnalysis('fix')}
                className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[#00979D] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Wrench className="w-3 h-3 text-[#00979D]" />
                <span>{isMs ? 'Baiki Kod' : 'Fix Code'}</span>
              </button>

              {thinking && (
                <button
                  type="button"
                  onClick={stopActiveRequest}
                  className="h-6 px-2 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                  <span>{isMs ? 'Henti' : 'Stop'}</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setActiveScreen('AI_CHATBOT')}
            className="h-6 px-2 rounded bg-violet-500/15 border border-violet-500/35 hover:border-violet-500 text-violet-400 text-[10.5px] font-semibold cursor-pointer shrink-0"
          >
            {isMs ? 'Halaman Chatbot' : 'Chatbot Page'}
          </button>

          <button
            type="button"
            onClick={() => setShowOllamaAssistant(true)}
            className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] hover:border-violet-500 text-[10.5px] font-medium cursor-pointer shrink-0"
          >
            {isMs ? 'Urus Model' : 'Models'}
          </button>

          {adviceText && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Collapse' : 'Expand'}
              className="h-6 w-6 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800/60 flex items-center justify-center cursor-pointer shrink-0"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Setup Error Banner */}
      {setupError && (
        <div className="px-3 py-1 bg-rose-500/15 border-t border-rose-500/30 text-rose-400 text-[11px] font-mono-code">
          {setupError}
        </div>
      )}

      {/* Expandable Live 7B Advice Drawer */}
      {expanded && (thinking || adviceText) && (
        <div className="px-3 py-2 border-t border-[var(--ide-border-subtle)] bg-slate-950/35 max-h-44 overflow-auto space-y-2">
          <div className="flex items-center justify-between gap-2 text-[10.5px] text-violet-300 font-semibold">
            <span className="flex items-center gap-1.5">
              {thinking ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Bot className="w-3 h-3" />
              )}
              <span>
                {thinking
                  ? isMs
                    ? `${displayModel} sedang menganalisis kod anda...`
                    : `${displayModel} analyzing your code...`
                  : isMs
                  ? `Cadangan & Pembetulan (${displayModel})`
                  : `Suggestions & Fixes (${displayModel})`}
              </span>
            </span>

            {!thinking && suggestedCodeBlocks.length > 0 && (
              pendingConfirmCode ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10.5px] text-amber-300 font-medium">
                    {isMs ? 'Simpan backup & ganti?' : 'Backup & apply?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      createCodeBackupSnapshot(
                        `Backup automatik sebelum Live Copilot mengubah ${fileName}`,
                        `Auto-backup before Live Copilot updated ${fileName}`
                      );
                      onApplyFixedCode(pendingConfirmCode);
                      setPendingConfirmCode(null);
                      setAppliedBadge(true);
                      window.setTimeout(() => setAppliedBadge(false), 1600);
                      window.setTimeout(() => verifyCode(), 50);
                    }}
                    className="h-6 px-2.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>{isMs ? 'Sahkan' : 'Confirm'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingConfirmCode(null)}
                    className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10.5px] cursor-pointer"
                  >
                    {isMs ? 'Batal' : 'Cancel'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const fixed = suggestedCodeBlocks[suggestedCodeBlocks.length - 1];
                    setPendingConfirmCode(fixed);
                  }}
                  className="h-6 px-2.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {appliedBadge ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Code2 className="w-3 h-3" />
                  )}
                  <span>
                    {appliedBadge
                      ? isMs
                        ? 'Kod Digunakan!'
                        : 'Applied!'
                      : isMs
                      ? 'Guna Pembetulan ke Editor'
                      : 'Apply Fix to Editor'}
                  </span>
                </button>
              )
            )}
          </div>

          <div className="text-[11.5px] leading-relaxed text-slate-200 whitespace-pre-wrap select-text font-sans">
            {adviceText || (isMs ? `Menunggu respons model ${displayModel}...` : `Waiting for ${displayModel}...`)}
          </div>
        </div>
      )}
    </div>
  );
};
