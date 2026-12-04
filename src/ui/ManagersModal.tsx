import React, { useMemo, useState } from 'react';
import {
  Check,
  Cpu,
  Download,
  FolderOpen,
  PackagePlus,
  Plus,
  Puzzle,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BoardDefinition } from '../boards/types';
import { parseCustomComponentPlugin } from '../comp/models';
import type { ComponentDefinition } from '../comp/types';
import type { LanguageCode, TranslationDictionary } from '../i18n';
import {
  detectIncludesInCode,
  findLibrariesForIncludes,
  parseLibraryZip,
  type ArduinoLibrary,
} from '../libs/libraries';
import type { BuiltInExample } from '../storage/examples';
import type { SavedSketch } from '../storage/sketchStorage';

export type ActiveModalType =
  | null
  | 'boards'
  | 'libraries'
  | 'sketches'
  | 'plugins'
  | 'settings';

interface ManagersModalProps {
  modal: ActiveModalType;
  onClose: () => void;
  boards: BoardDefinition[];
  selectedBoard: BoardDefinition;
  onSelectBoard: (boardId: string) => void;
  libraries: ArduinoLibrary[];
  onToggleInstallLib: (libId: string) => void;
  onUpdateLib: (libId: string) => void;
  onAddZipLib: (lib: ArduinoLibrary) => void;
  activeSketchCode: string;
  examples: BuiltInExample[];
  recentSketches: SavedSketch[];
  sketchName: string;
  onLoadExample: (example: BuiltInExample) => void;
  onLoadRecent: (sketch: SavedSketch) => void;
  onCreateNewSketch: (name: string) => void;
  onSaveAsSketch: (name: string) => void;
  onExportZip: () => void;
  onRegisterPlugin: (def: ComponentDefinition) => void;
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  theme: 'dark' | 'light';
  onChangeTheme: (theme: 'dark' | 'light') => void;
  fontSize: number;
  onChangeFontSize: (size: number) => void;
  layoutMode: 'tablet' | 'phone';
  onChangeLayoutMode: (mode: 'tablet' | 'phone') => void;
  buzzerAudio: boolean;
  onChangeBuzzerAudio: (val: boolean) => void;
  t: TranslationDictionary;
}

const DEFAULT_PLUGIN_JSON = `{
  "id": "custom_led_amber",
  "name": "Amber Status LED",
  "nameMs": "LED Ambar Plugin",
  "width": 44,
  "height": 54,
  "pins": [
    { "name": "A", "type": "input", "x": 14, "y": 50 },
    { "name": "K", "type": "ground", "x": 30, "y": 50 }
  ],
  "model": "custom_led",
  "params": { "color": "#f59e0b", "forwardVoltage": 2.0 }
}`;

const DEFAULT_PLUGIN_SVG = `<g>
  <rect x="10" y="10" width="24" height="28" rx="12" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5" />
  <line x1="14" y1="38" x2="14" y2="50" stroke="#94a3b8" stroke-width="2" />
  <line x1="30" y1="38" x2="30" y2="50" stroke="#94a3b8" stroke-width="2" />
</g>`;

export const ManagersModal: React.FC<ManagersModalProps> = ({
  modal,
  onClose,
  boards,
  selectedBoard,
  onSelectBoard,
  libraries,
  onToggleInstallLib,
  onUpdateLib,
  onAddZipLib,
  activeSketchCode,
  examples,
  recentSketches,
  sketchName,
  onLoadExample,
  onLoadRecent,
  onCreateNewSketch,
  onSaveAsSketch,
  onExportZip,
  onRegisterPlugin,
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  fontSize,
  onChangeFontSize,
  layoutMode,
  onChangeLayoutMode,
  buzzerAudio,
  onChangeBuzzerAudio,
  t,
}) => {
  const [inspectBoardId, setInspectBoardId] = useState(selectedBoard.id);
  const [libSearch, setLibSearch] = useState('');
  const [libFilter, setLibFilter] = useState<'all' | 'simulated' | 'stub' | 'unsupported'>('all');
  const [zipMsg, setZipMsg] = useState<string | null>(null);
  const [newNameInput, setNewNameInput] = useState('');
  const [saveAsInput, setSaveAsInput] = useState(sketchName);
  const [pluginJson, setPluginJson] = useState(DEFAULT_PLUGIN_JSON);
  const [pluginSvg, setPluginSvg] = useState(DEFAULT_PLUGIN_SVG);
  const [pluginFeedback, setPluginFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const detectedIncludes = useMemo(
    () => findLibrariesForIncludes(detectIncludesInCode(activeSketchCode), libraries),
    [activeSketchCode, libraries]
  );

  const filteredLibraries = useMemo(() => {
    return libraries.filter((lib) => {
      if (libFilter !== 'all' && lib.status !== libFilter) return false;
      if (
        libSearch.trim() &&
        !lib.name.toLowerCase().includes(libSearch.toLowerCase()) &&
        !lib.headers.some((h) => h.toLowerCase().includes(libSearch.toLowerCase()))
      ) {
        return false;
      }
      return true;
    });
  }, [libraries, libFilter, libSearch]);

  if (!modal) return null;

  const inspectedBoard = boards.find((b) => b.id === inspectBoardId) || selectedBoard;

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lib = await parseLibraryZip(file);
      onAddZipLib(lib);
      setZipMsg(`${t.libs.zipInstalled} (${lib.name} v${lib.version})`);
    } catch {
      setZipMsg(t.libs.zipInvalid);
    }
    e.target.value = '';
  };

  const handleRegisterPlugin = () => {
    try {
      const def = parseCustomComponentPlugin(pluginJson, pluginSvg);
      onRegisterPlugin(def);
      setPluginFeedback({ ok: true, msg: t.plugins.pluginAdded });
    } catch {
      setPluginFeedback({ ok: false, msg: t.plugins.pluginError });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            {modal === 'boards' && <Cpu className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
            {modal === 'libraries' && <PackagePlus className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
            {modal === 'sketches' && <FolderOpen className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
            {modal === 'plugins' && <Puzzle className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
            {modal === 'settings' && <Settings className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {modal === 'boards' && t.boards.title}
                {modal === 'libraries' && t.libs.title}
                {modal === 'sketches' && t.sketches.title}
                {modal === 'plugins' && t.plugins.title}
                {modal === 'settings' && t.settings.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {modal === 'boards' && t.boards.subtitle}
                {modal === 'libraries' && t.libs.subtitle}
                {modal === 'sketches' && t.sketches.subtitle}
                {modal === 'plugins' && t.plugins.subtitle}
                {modal === 'settings' && t.settings.archTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* BOARD MANAGER */}
          {modal === 'boards' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2">
                {boards.map((b) => {
                  const isActive = b.id === selectedBoard.id;
                  const isInspected = b.id === inspectedBoard.id;
                  return (
                    <div
                      key={b.id}
                      onClick={() => setInspectBoardId(b.id)}
                      className={`p-3.5 rounded-lg border cursor-pointer transition-colors ${
                        isInspected
                          ? 'border-teal-500 bg-teal-500/5'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {b.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {b.mcu} · {(b.clockHz / 1_000_000).toFixed(0)} MHz · {b.flashKB} KB Flash · {b.sramKB} KB SRAM · {b.voltage}V
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBoard(b.id);
                          }}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                            isActive
                              ? 'bg-teal-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 hover:bg-teal-600 hover:text-white'
                          }`}
                        >
                          {isActive ? t.boards.selected : t.boards.selectBoard}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.boards.jsonSpec} — {inspectedBoard.fqbn}
                </div>
                <pre className="p-3.5 rounded-lg bg-slate-950 text-teal-300 font-mono text-xs overflow-x-auto max-h-96 border border-slate-800">
                  {JSON.stringify(inspectedBoard, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {/* LIBRARY MANAGER */}
          {modal === 'libraries' && (
            <div className="space-y-4">
              {/* Auto-detected #includes */}
              {detectedIncludes.length > 0 && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t.libs.detectedIncludes}
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs font-mono">
                    {detectedIncludes.map(({ header, library }) => (
                      <div key={header} className="flex items-center gap-2">
                        <span className="text-slate-800 dark:text-slate-200">#include &lt;{header}&gt;</span>
                        {library ? (
                          library.installed ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              · {t.libs.installed} ({library.status})
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onToggleInstallLib(library.id)}
                              className="text-teal-600 dark:text-teal-400 underline"
                            >
                              {t.actions.install}
                            </button>
                          )
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">· {t.libs.notInstalled}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search, Filters & .zip Upload */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    placeholder={t.libs.searchPlaceholder}
                    className="px-3 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs w-52 outline-none focus:border-teal-500"
                  />
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
                    {(['all', 'simulated', 'stub', 'unsupported'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setLibFilter(f)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          libFilter === f
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {f === 'all' && t.libs.filterAll}
                        {f === 'simulated' && t.libs.filterSimulated}
                        {f === 'stub' && t.libs.filterStub}
                        {f === 'unsupported' && t.libs.filterUnsupported}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t.libs.uploadZip}</span>
                  <input
                    type="file"
                    accept=".zip"
                    onChange={handleZipUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {zipMsg && (
                <div className="text-xs font-medium text-teal-600 dark:text-teal-400">
                  {zipMsg}
                </div>
              )}

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {filteredLibraries.map((lib) => {
                  const hasUpdate = lib.installed && lib.version !== lib.latestVersion;
                  return (
                    <div
                      key={lib.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {lib.name}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            v{lib.version} · {lib.author} · {lib.headers.join(', ')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {lang === 'ms' ? lib.descriptionMs : lib.descriptionEn}
                        </p>
                        <div className="text-[11px] font-mono">
                          <span
                            className={
                              lib.status === 'simulated'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : lib.status === 'stub'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {lib.status === 'simulated' && t.libs.statusSimulated}
                            {lib.status === 'stub' && t.libs.statusStub}
                            {lib.status === 'unsupported' && t.libs.statusUnsupported}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {hasUpdate && (
                          <button
                            type="button"
                            onClick={() => onUpdateLib(lib.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
                          >
                            <RefreshCw className="w-3 h-3" />
                            {t.actions.update} ({lib.latestVersion})
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={lib.builtIn}
                          onClick={() => onToggleInstallLib(lib.id)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
                            lib.builtIn
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-default'
                              : lib.installed
                                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                                : 'bg-teal-600 text-white hover:bg-teal-500'
                          }`}
                        >
                          {lib.installed ? (
                            lib.builtIn ? (
                              <>
                                <Check className="w-3 h-3" />
                                {t.libs.installed}
                              </>
                            ) : (
                              <>
                                <Trash2 className="w-3 h-3" />
                                {t.actions.remove}
                              </>
                            )
                          ) : (
                            <>
                              <Plus className="w-3 h-3" />
                              {t.actions.install}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SKETCH & EXAMPLE MANAGER */}
          {modal === 'sketches' && (
            <div className="space-y-6">
              {/* New / Save As / Export .zip */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newNameInput.trim()) {
                      onCreateNewSketch(newNameInput.trim());
                      setNewNameInput('');
                      onClose();
                    }
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={newNameInput}
                    onChange={(e) => setNewNameInput(e.target.value)}
                    placeholder={t.sketches.newSketchName}
                    className="flex-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-teal-600 text-white text-xs font-medium whitespace-nowrap"
                  >
                    {t.actions.newSketch}
                  </button>
                </form>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (saveAsInput.trim()) {
                      onSaveAsSketch(saveAsInput.trim());
                    }
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={saveAsInput}
                    onChange={(e) => setSaveAsInput(e.target.value)}
                    placeholder={t.sketches.sketchName}
                    className="flex-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-slate-800 text-white text-xs font-medium whitespace-nowrap"
                  >
                    {t.actions.saveAs}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={onExportZip}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-500 text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5 text-teal-600" />
                  {t.actions.exportZip}
                </button>
              </div>

              {/* Built-in Examples */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.sketches.examples}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {examples.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {lang === 'ms' ? ex.titleMs : ex.titleEn}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {lang === 'ms' ? ex.descriptionMs : ex.descriptionEn}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onLoadExample(ex);
                          onClose();
                        }}
                        className="w-full py-1.5 px-3 rounded bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium"
                      >
                        {t.sketches.loadExample}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Sketches */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.sketches.recent}
                </h3>
                {recentSketches.length === 0 ? (
                  <p className="text-xs text-slate-500">{t.sketches.emptyRecent}</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {recentSketches.map((rs) => (
                      <div
                        key={rs.id}
                        className="p-3 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {rs.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {rs.boardId} · {new Date(rs.updatedAt).toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onLoadRecent(rs);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-teal-600 hover:text-white text-xs font-medium"
                        >
                          {t.sketches.openRecent}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* COMPONENT PLUGIN STUDIO */}
          {modal === 'plugins' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {t.plugins.jsonLabel}
                  </span>
                  <textarea
                    value={pluginJson}
                    onChange={(e) => setPluginJson(e.target.value)}
                    rows={12}
                    spellCheck={false}
                    className="w-full p-3 rounded-lg bg-slate-950 text-teal-300 border border-slate-800 font-mono text-xs outline-none"
                  />
                </label>
                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {t.plugins.svgLabel}
                  </span>
                  <textarea
                    value={pluginSvg}
                    onChange={(e) => setPluginSvg(e.target.value)}
                    rows={12}
                    spellCheck={false}
                    className="w-full p-3 rounded-lg bg-slate-950 text-sky-300 border border-slate-800 font-mono text-xs outline-none"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-3">
                {pluginFeedback ? (
                  <span
                    className={`text-xs font-medium ${
                      pluginFeedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                    }`}
                  >
                    {pluginFeedback.msg}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={handleRegisterPlugin}
                  className="px-4 py-2 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium"
                >
                  {t.plugins.registerPlugin}
                </button>
              </div>
            </div>
          )}

          {/* SETTINGS & ARCHITECTURE */}
          {modal === 'settings' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold">{t.settings.language}</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeLang('ms')}
                      className={`flex-1 py-2 rounded text-xs font-medium ${
                        lang === 'ms' ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      Bahasa Melayu
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeLang('en')}
                      className={`flex-1 py-2 rounded text-xs font-medium ${
                        lang === 'en' ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold">{t.settings.theme}</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeTheme('dark')}
                      className={`flex-1 py-2 rounded text-xs font-medium ${
                        theme === 'dark' ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      {t.settings.dark}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeTheme('light')}
                      className={`flex-1 py-2 rounded text-xs font-medium ${
                        theme === 'light' ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      {t.settings.light}
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{t.settings.fontSize}</span>
                    <span className="font-mono">{fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={20}
                    value={fontSize}
                    onChange={(e) => onChangeFontSize(Number(e.target.value))}
                    className="w-full accent-teal-600"
                  />
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold">{t.settings.layoutMode}</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeLayoutMode('tablet')}
                      className={`flex-1 py-2 rounded text-xs font-medium ${
                        layoutMode === 'tablet' ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      {t.settings.tabletMode}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeLayoutMode('phone')}
                      className={`flex-1 py-2 rounded text-xs font-medium ${
                        layoutMode === 'phone' ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      {t.settings.phoneMode}
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs cursor-pointer">
                <span className="font-semibold">{t.settings.buzzerSound}</span>
                <input
                  type="checkbox"
                  checked={buzzerAudio}
                  onChange={(e) => onChangeBuzzerAudio(e.target.checked)}
                  className="w-4 h-4 accent-teal-600"
                />
              </label>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {t.settings.archTitle}
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.settings.archSummary}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
