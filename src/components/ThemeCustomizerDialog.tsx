import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Layout,
  Palette,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import {
  CUSTOM_THEME_PRESETS,
  CUSTOM_THEME_TOKENS,
  resolveBaseThemeColors,
  SYNTAX_THEME_OPTIONS,
  type CustomThemeColors,
  type CustomThemeGroup,
  type CustomThemeTokenKey,
} from '../types/models';

export const ThemeCustomizerDialog: React.FC = () => {
  const {
    state,
    t,
    setShowThemeCustomizer,
    setTheme,
    setSyntaxTheme,
    updateCustomThemeColors,
    resetCustomThemeColors,
  } = useIde();

  const isMs = state.lang === 'ms';
  const [activeGroup, setActiveGroup] = useState<CustomThemeGroup>('SYNTAX');
  const [hexDrafts, setHexDrafts] = useState<Partial<Record<CustomThemeTokenKey, string>>>({});
  const [copiedJson, setCopiedJson] = useState(false);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.showThemeCustomizer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowThemeCustomizer(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.showThemeCustomizer, setShowThemeCustomizer]);

  const baseColors = useMemo(
    () => resolveBaseThemeColors(state.theme, state.syntaxTheme),
    [state.theme, state.syntaxTheme]
  );

  const effectiveColors = useMemo(() => {
    const merged: Record<CustomThemeTokenKey, string> = { ...baseColors };
    for (const meta of CUSTOM_THEME_TOKENS) {
      const override = state.customThemeColors[meta.key];
      if (override && /^#[0-9a-fA-F]{6}$/.test(override)) {
        merged[meta.key] = override;
      }
    }
    return merged;
  }, [baseColors, state.customThemeColors]);

  const overrideCount = useMemo(
    () =>
      CUSTOM_THEME_TOKENS.filter((m) => Boolean(state.customThemeColors[m.key])).length,
    [state.customThemeColors]
  );

  const groupOverrideCount = useMemo(
    () =>
      CUSTOM_THEME_TOKENS.filter(
        (m) => m.group === activeGroup && Boolean(state.customThemeColors[m.key])
      ).length,
    [activeGroup, state.customThemeColors]
  );

  const visibleTokens = useMemo(
    () => CUSTOM_THEME_TOKENS.filter((m) => m.group === activeGroup),
    [activeGroup]
  );

  if (!state.showThemeCustomizer) return null;

  const handleColorPick = (key: CustomThemeTokenKey, value: string) => {
    setHexDrafts((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    updateCustomThemeColors({ [key]: value.toLowerCase() });
  };

  const handleHexInput = (key: CustomThemeTokenKey, raw: string) => {
    setHexDrafts((prev) => ({ ...prev, [key]: raw }));
    const normalized = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`;
    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      updateCustomThemeColors({ [key]: normalized.toLowerCase() });
    }
  };

  const handleHexBlur = (key: CustomThemeTokenKey) => {
    setHexDrafts((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleResetSingle = (key: CustomThemeTokenKey) => {
    setHexDrafts((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    updateCustomThemeColors({ [key]: undefined });
  };

  const handleApplyPreset = (presetColors: Record<CustomThemeTokenKey, string>) => {
    setHexDrafts({});
    updateCustomThemeColors(presetColors);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(effectiveColors, null, 2));
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleExportJsonFile = () => {
    const blob = new Blob([JSON.stringify(effectiveColors, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arduinosim-theme.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(importText) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON object.');
      }
      const patch: CustomThemeColors = {};
      let validCount = 0;
      for (const meta of CUSTOM_THEME_TOKENS) {
        const val = parsed[meta.key];
        if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
          patch[meta.key] = val.trim().toLowerCase();
          validCount += 1;
        }
      }
      if (validCount === 0) {
        setImportError(
          isMs
            ? 'Tiada token warna hex (#RRGGBB) sah ditemui dalam JSON.'
            : 'No valid #RRGGBB theme tokens found in JSON.'
        );
        return;
      }
      setHexDrafts({});
      updateCustomThemeColors(patch);
      setImportError(null);
      setShowImportBox(false);
      setImportText('');
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : isMs
          ? 'Format JSON tidak sah.'
          : 'Invalid JSON format.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
      onClick={() => setShowThemeCustomizer(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-customizer-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className="w-5 h-5 text-[var(--ide-accent)] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 id="theme-customizer-title" className="font-bold text-base truncate">
                  {isMs ? 'Penyesuai Tema Warna & Sintaks' : 'Color Theme Customizer'}
                </h2>
                {overrideCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-teal-500/15 border border-teal-500/30 text-teal-500 text-[10.5px] font-mono-code font-semibold shrink-0">
                    {overrideCount} {isMs ? 'diubah suai' : 'customized'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {isMs
                  ? 'Laraskan warna sintaks editor kod dan palet ruang kerja secara langsung.'
                  : 'Fine-tune editor syntax colors and workspace palettes with live preview.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={overrideCount === 0}
              onClick={() => {
                setHexDrafts({});
                resetCustomThemeColors();
              }}
              className="min-h-8 py-1 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] hover:border-rose-500/50 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isMs ? 'Set Semula Semua' : 'Reset All'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowThemeCustomizer(false)}
              title={t.close}
              aria-label={t.close}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Base Theme + Curated Presets Strip */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500">
              {isMs ? 'Asas:' : 'Base:'}
            </span>
            <select
              value={state.theme}
              onChange={(e) => setTheme(e.target.value as typeof state.theme)}
              aria-label={t.theme}
              className="min-h-7 py-0.5 px-2 max-w-full min-w-0 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-semibold cursor-pointer"
            >
              <option value="DARK">{t.dark}</option>
              <option value="BLACK_RED">{t.blackRed}</option>
              <option value="LIGHT">{t.light}</option>
            </select>
            <select
              value={state.syntaxTheme}
              onChange={(e) => setSyntaxTheme(e.target.value as typeof state.syntaxTheme)}
              aria-label={isMs ? 'Tema Sintaks Asas' : 'Base Syntax Theme'}
              className="min-h-7 py-0.5 px-2 max-w-full min-w-0 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-semibold cursor-pointer"
            >
              {SYNTAX_THEME_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {isMs ? opt.labelMs : opt.labelEn}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 mr-0.5">
              <Sparkles className="w-3 h-3 text-teal-500" />
              <span>{isMs ? 'Praset:' : 'Presets:'}</span>
            </span>
            {CUSTOM_THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset.colors)}
                className="min-h-7 py-1 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                {isMs ? preset.labelMs : preset.labelEn}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          {/* Left Column: Token Color Pickers */}
          <div className="lg:col-span-7 flex flex-col gap-3 min-h-0">
            {/* Group Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
                <button
                  type="button"
                  onClick={() => setActiveGroup('SYNTAX')}
                  className={`min-h-7 py-1 px-3 rounded-lg font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    activeGroup === 'SYNTAX'
                      ? 'bg-[var(--ide-accent)] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Warna Sintaks Editor' : 'Editor Syntax Colors'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveGroup('WORKSPACE')}
                  className={`min-h-7 py-1 px-3 rounded-lg font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    activeGroup === 'WORKSPACE'
                      ? 'bg-[var(--ide-accent)] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Layout className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Palet Ruang Kerja' : 'Workspace Palette'}</span>
                </button>
              </div>

              {groupOverrideCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setHexDrafts({});
                    resetCustomThemeColors(activeGroup);
                  }}
                  className="min-h-7 py-1 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] hover:border-amber-500/60 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap text-amber-500 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>
                    {activeGroup === 'SYNTAX'
                      ? isMs
                        ? 'Set Semula Sintaks'
                        : 'Reset Syntax'
                      : isMs
                      ? 'Set Semula Ruang Kerja'
                      : 'Reset Workspace'}
                  </span>
                </button>
              )}
            </div>

            {/* Token Rows */}
            <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] divide-y divide-[var(--ide-border-subtle)]/70">
              {visibleTokens.map((meta) => {
                const currentHex = effectiveColors[meta.key];
                const isCustom = Boolean(state.customThemeColors[meta.key]);
                const inputVal = hexDrafts[meta.key] ?? currentHex;
                return (
                  <div
                    key={meta.key}
                    className="px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs truncate">
                          {isMs ? meta.labelMs : meta.labelEn}
                        </span>
                        {isCustom && (
                          <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" />
                        )}
                      </div>
                      <div className="text-[10.5px] text-slate-500 truncate">
                        {isMs ? meta.descMs : meta.descEn}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="color"
                        value={currentHex}
                        onChange={(e) => handleColorPick(meta.key, e.target.value)}
                        aria-label={isMs ? meta.labelMs : meta.labelEn}
                        className="w-8 h-7 rounded-md border border-[var(--ide-border-subtle)] bg-transparent p-0.5 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={inputVal}
                        maxLength={7}
                        spellCheck={false}
                        onChange={(e) => handleHexInput(meta.key, e.target.value)}
                        onBlur={() => handleHexBlur(meta.key)}
                        aria-label={`${isMs ? meta.labelMs : meta.labelEn} hex`}
                        className="w-20 h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[11px] uppercase focus:outline-none focus:border-[var(--ide-accent)]"
                      />
                      <button
                        type="button"
                        disabled={!isCustom}
                        onClick={() => handleResetSingle(meta.key)}
                        title={
                          isMs
                            ? `Kembalikan asal (${baseColors[meta.key]})`
                            : `Reset to preset (${baseColors[meta.key]})`
                        }
                        aria-label={`Reset ${meta.key}`}
                        className="h-7 w-7 rounded-md border border-[var(--ide-border-subtle)] flex items-center justify-center text-slate-500 hover:text-amber-500 disabled:opacity-25 cursor-pointer disabled:cursor-default"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Live Previews & Share/Import */}
          <div className="lg:col-span-5 space-y-3">
            {/* Live Syntax Preview */}
            <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
              <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between text-[11px] font-semibold">
                <span>{isMs ? 'Pratonton Kod Langsung' : 'Live Code Preview'}</span>
                <span className="font-mono-code text-[10px] text-slate-500">sketch.ino</span>
              </div>
              <div className="flex font-mono-code text-[11.5px] leading-relaxed bg-[var(--syntax-editor-bg)] text-[var(--syntax-editor-text)] overflow-x-auto">
                <div className="py-2.5 px-2.5 bg-[var(--syntax-gutter-bg)] border-r border-[var(--ide-border-subtle)] text-slate-500 select-none text-right">
                  <div>1</div>
                  <div>2</div>
                  <div>3</div>
                  <div>4</div>
                  <div>5</div>
                  <div>6</div>
                  <div>7</div>
                  <div>8</div>
                </div>
                <div className="py-2.5 px-3 whitespace-pre flex-1">
                  <div>
                    <span className="text-[var(--prism-macro)]">#include &lt;Servo.h&gt;</span>
                  </div>
                  <div>
                    <span className="text-[var(--prism-macro)]">#define LED_PIN </span>
                    <span className="text-[var(--prism-number)]">13</span>
                  </div>
                  <div>
                    <span className="text-[var(--prism-comment)] italic">
                      // {isMs ? 'Kelipan LED & Serial' : 'Status blink & telemetry'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--prism-type)]">int</span>
                    <span> count </span>
                    <span className="text-[var(--prism-operator)]">=</span>{' '}
                    <span className="text-[var(--prism-number)]">0</span>
                    <span className="text-[var(--prism-operator)]">;</span>
                  </div>
                  <div>
                    <span className="text-[var(--prism-keyword)] font-semibold">void</span>{' '}
                    <span className="text-[var(--prism-function)]">setup</span>
                    <span className="text-[var(--prism-operator)]">() {'{'}</span>
                  </div>
                  <div>
                    <span>  </span>
                    <span className="text-[var(--prism-function)]">pinMode</span>
                    <span className="text-[var(--prism-operator)]">(</span>
                    <span className="text-[var(--prism-macro)]">LED_PIN</span>
                    <span className="text-[var(--prism-operator)]">, </span>
                    <span className="text-[var(--prism-constant)]">OUTPUT</span>
                    <span className="text-[var(--prism-operator)]">);</span>
                  </div>
                  <div>
                    <span>  </span>
                    <span className="text-[var(--prism-function)]">Serial</span>
                    <span className="text-[var(--prism-operator)]">.</span>
                    <span className="text-[var(--prism-function)]">println</span>
                    <span className="text-[var(--prism-operator)]">(</span>
                    <span className="text-[var(--prism-string)]">&quot;Ready&quot;</span>
                    <span className="text-[var(--prism-operator)]">);</span>
                    <span className="inline-block w-0.5 h-3.5 align-middle ml-0.5 bg-[var(--syntax-editor-caret)]" />
                  </div>
                  <div>
                    <span className="text-[var(--prism-operator)]">{'}'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Workspace Chrome Preview */}
            <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
              <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] text-[11px] font-semibold">
                {isMs ? 'Pratonton Palet Ruang Kerja' : 'Live Workspace Preview'}
              </div>
              <div className="p-2.5 bg-[var(--ide-app-bg)] space-y-2">
                <div className="px-2.5 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--ide-accent)]" />
                    <span className="text-[11px] font-bold">MicroControlSim IDE</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[var(--ide-accent)] text-white text-[10px] font-semibold">
                    {isMs ? 'Aksen' : 'Accent'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-1">
                    <div className="text-[10px] font-semibold">
                      {isMs ? 'Panel & Konsol' : 'Panel Surface'}
                    </div>
                    <div className="h-5 rounded border border-[var(--ide-border-subtle)] bg-[var(--syntax-editor-bg)]" />
                  </div>
                  <div className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)] space-y-1">
                    <div className="text-[10px] font-semibold">
                      {isMs ? 'Meja Simulator' : 'Sim Bench'}
                    </div>
                    <div className="h-5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]/40" />
                  </div>
                </div>
              </div>
            </div>

            {/* Export / Import Palette JSON */}
            <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] p-3 space-y-2">
              <div className="text-[11px] font-semibold">
                {isMs ? 'Eksport & Import Palet JSON' : 'Export & Import Palette JSON'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyJson()}
                  className="h-7 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {copiedJson ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-teal-500" />
                  )}
                  <span>
                    {copiedJson
                      ? isMs
                        ? 'Disalin!'
                        : 'Copied!'
                      : isMs
                      ? 'Salin JSON'
                      : 'Copy JSON'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExportJsonFile}
                  className="h-7 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-sky-500" />
                  <span>{isMs ? 'Muat Turun .json' : 'Save .json'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowImportBox((v) => !v);
                    setImportError(null);
                  }}
                  className="h-7 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-violet-500" />
                  <span>{isMs ? 'Import JSON' : 'Import JSON'}</span>
                </button>
              </div>

              {showImportBox && (
                <div className="space-y-1.5 pt-1">
                  <textarea
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder='{"--ide-accent": "#14b8a6", "--prism-keyword": "#c084fc"}'
                    rows={3}
                    className="w-full p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] font-mono-code text-[10.5px] focus:outline-none focus:border-[var(--ide-accent)]"
                  />
                  {importError && <p className="text-[10.5px] text-rose-500">{importError}</p>}
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowImportBox(false)}
                      className="h-7 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] text-[11px] cursor-pointer"
                    >
                      {isMs ? 'Batal' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={handleImportJson}
                      className="h-7 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {t.apply}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
