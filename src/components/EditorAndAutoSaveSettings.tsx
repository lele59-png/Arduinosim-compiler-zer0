import React from 'react';
import { Check, Clock, Eye, Palette, Save } from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import { SYNTAX_THEME_OPTIONS } from '../types/models';

const AUTOSAVE_INTERVAL_CHOICES = [5, 15, 30, 60] as const;

export const EditorAndAutoSaveSettings: React.FC = () => {
  const {
    state,
    setSyntaxTheme,
    setShowThemeCustomizer,
    setShowSyntaxThemePreview,
    setAutoSaveEnabled,
    setAutoSaveIntervalSec,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
  } = useIde();

  const isMs = state.lang === 'ms';

  const activeTargetLabel =
    state.currentSaveLocation === 'STORAGE_ARDUINOSIM'
      ? isMs
        ? 'Folder Storan (Android / PC) + localStorage'
        : 'Storage Folder (Android / PC) + localStorage'
      : isMs
      ? 'Storan Aplikasi (localStorage)'
      : 'App Storage (localStorage)';

  const lastSavedText = state.lastSavedAt
    ? new Date(state.lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : isMs
    ? 'Belum lagi'
    : 'Not yet';

  return (
    <div className="space-y-4">
      {/* Syntax Highlighting Color Scheme Selector */}
      <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-teal-500 shrink-0" />
            <span className="text-xs font-semibold">
              {isMs
                ? 'Tema Warna Sintaks Editor Kod'
                : 'Code Editor Syntax Highlighting Theme'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono-code text-slate-500">
              {SYNTAX_THEME_OPTIONS.find((opt) => opt.id === state.syntaxTheme)?.[
                isMs ? 'labelMs' : 'labelEn'
              ] ?? state.syntaxTheme}
            </span>
            <button
              type="button"
              onClick={() => setShowSyntaxThemePreview(true)}
              className="min-h-7 py-1 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500/60 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-teal-500" />
              <span>{isMs ? 'Pratonton & Uji' : 'Preview & Test'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowThemeCustomizer(true)}
              className="min-h-7 py-1 px-2.5 rounded-lg border border-teal-500/45 bg-teal-500/12 hover:bg-teal-500/20 text-teal-500 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{isMs ? 'Sesuaikan Warna' : 'Customize Colors'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {SYNTAX_THEME_OPTIONS.map((opt) => {
            const active = state.syntaxTheme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSyntaxTheme(opt.id)}
                className={`text-left rounded-xl border p-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-500 ring-1 ring-teal-500/40 bg-teal-500/10'
                    : 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold truncate">
                    {isMs ? opt.labelMs : opt.labelEn}
                  </span>
                  {active && (
                    <span className="w-4 h-4 rounded-full bg-teal-600 text-white flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>

                <div
                  data-syntax-theme={opt.id}
                  className="rounded-lg border border-slate-500/25 bg-[var(--syntax-editor-bg)] text-[var(--syntax-editor-text)] px-2 py-1.5 font-mono-code text-[10px] leading-relaxed overflow-hidden"
                >
                  <div className="truncate">
                    <span className="text-[var(--prism-keyword)] font-semibold">void </span>
                    <span className="text-[var(--prism-function)]">setup</span>
                    <span className="text-[var(--prism-operator)]">() {'{'} </span>
                    <span className="text-[var(--prism-function)]">pinMode</span>
                    <span className="text-[var(--prism-operator)]">(</span>
                    <span className="text-[var(--prism-number)]">13</span>
                    <span className="text-[var(--prism-operator)]">, </span>
                    <span className="text-[var(--prism-constant)]">OUTPUT</span>
                    <span className="text-[var(--prism-operator)]">); {'}'}</span>
                  </div>
                  <div className="truncate">
                    <span className="text-[var(--prism-function)]">Serial</span>
                    <span className="text-[var(--prism-operator)]">.</span>
                    <span className="text-[var(--prism-function)]">println</span>
                    <span className="text-[var(--prism-operator)]">(</span>
                    <span className="text-[var(--prism-string)]">&quot;OK&quot;</span>
                    <span className="text-[var(--prism-operator)]">); </span>
                    <span className="text-[var(--prism-comment)] italic">// LED</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Periodic Auto-Save Settings */}
      <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-teal-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold">
                {isMs
                  ? 'Auto-Simpan Berkala (cegah kehilangan kod)'
                  : 'Periodic Auto-Save (prevent data loss)'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {activeTargetLabel}
              </div>
            </div>
          </div>

          <input
            type="checkbox"
            aria-label={isMs ? 'Aktifkan Auto-Simpan Berkala' : 'Enable Periodic Auto-Save'}
            checked={state.autoSaveEnabled}
            onChange={(e) => setAutoSaveEnabled(e.target.checked)}
            className="w-4 h-4 accent-teal-500 cursor-pointer shrink-0"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-slate-500 mr-1">
              {isMs ? 'Selang masa:' : 'Interval:'}
            </span>
            {AUTOSAVE_INTERVAL_CHOICES.map((sec) => {
              const selected = state.autoSaveIntervalSec === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  disabled={!state.autoSaveEnabled}
                  onClick={() => setAutoSaveIntervalSec(sec)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-code font-semibold cursor-pointer disabled:opacity-40 ${
                    selected
                      ? 'bg-teal-600 text-white'
                      : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500'
                  }`}
                >
                  {sec}s
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              if (state.currentSaveLocation === 'STORAGE_ARDUINOSIM') {
                saveSimulatorToStorageFolder();
              } else {
                saveSimulatorToApk();
              }
            }}
            className="min-h-7 py-1 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isMs ? 'Simpan Sekarang' : 'Save Now'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono-code text-slate-500 pt-1 border-t border-[var(--ide-border-subtle)]">
          <span>
            {isMs ? 'Simpanan terakhir:' : 'Last saved:'} {lastSavedText}
          </span>
          <span className={state.hasUnsaved ? 'text-amber-500 font-semibold' : 'text-emerald-500'}>
            {state.hasUnsaved
              ? isMs
                ? 'Perubahan menunggu simpanan'
                : 'Pending changes'
              : isMs
              ? 'Semua disegerakkan'
              : 'All synced'}
          </span>
        </div>
      </div>
    </div>
  );
};
