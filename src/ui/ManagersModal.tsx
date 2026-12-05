import React, { useMemo, useState } from 'react';
import {
  BookOpen,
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
import { getBoardPinReferenceSummary } from '../boards/pinReference';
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
import {
  isExampleForBoard,
  isExampleForFamily,
  type BuiltInExample,
} from '../storage/examples';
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
  onOpenTeaching?: () => void;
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
  onOpenTeaching,
  t,
}) => {
  const [inspectBoardId, setInspectBoardId] = useState(selectedBoard.id);
  const [boardFamilyFilter, setBoardFamilyFilter] = useState<'all' | 'arduino' | 'esp32' | 'other'>('all');
  const [boardSearch, setBoardSearch] = useState('');
  const [settingsSubTab, setSettingsSubTab] = useState<'board_manager' | 'preferences'>('board_manager');
  const [exampleFilter, setExampleFilter] = useState<'matched' | 'arduino' | 'esp32' | 'all'>('matched');
  const [libSearch, setLibSearch] = useState('');
  const [libFilter, setLibFilter] = useState<'all' | 'simulated' | 'stub' | 'unsupported'>('all');
  const [zipMsg, setZipMsg] = useState<string | null>(null);
  const [newNameInput, setNewNameInput] = useState('');
  const [saveAsInput, setSaveAsInput] = useState(sketchName);
  const [pluginJson, setPluginJson] = useState(DEFAULT_PLUGIN_JSON);
  const [pluginSvg, setPluginSvg] = useState(DEFAULT_PLUGIN_SVG);
  const [pluginFeedback, setPluginFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const filteredBoards = useMemo(() => {
    const q = boardSearch.trim().toLowerCase();
    return boards.filter((b) => {
      if (boardFamilyFilter !== 'all' && b.family !== boardFamilyFilter) return false;
      if (
        q &&
        !b.name.toLowerCase().includes(q) &&
        !b.mcu.toLowerCase().includes(q) &&
        !b.fqbn.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [boards, boardFamilyFilter, boardSearch]);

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

  const matchedExamples = useMemo(
    () => examples.filter((ex) => isExampleForBoard(ex, selectedBoard)),
    [examples, selectedBoard]
  );

  const arduinoExamples = useMemo(
    () => examples.filter((ex) => isExampleForFamily(ex, 'arduino')),
    [examples]
  );

  const esp32Examples = useMemo(
    () => examples.filter((ex) => isExampleForFamily(ex, 'esp32')),
    [examples]
  );

  const visibleExamples = useMemo(() => {
    if (exampleFilter === 'matched') {
      if (matchedExamples.length > 0) return matchedExamples;
      const familyFallback = examples.filter((ex) => isExampleForFamily(ex, selectedBoard.family));
      return familyFallback.length > 0 ? familyFallback : examples;
    }
    if (exampleFilter === 'arduino') return arduinoExamples;
    if (exampleFilter === 'esp32') return esp32Examples;
    return examples;
  }, [exampleFilter, matchedExamples, arduinoExamples, esp32Examples, examples, selectedBoard]);

  if (!modal) return null;

  const inspectedBoard = boards.find((b) => b.id === inspectBoardId) || selectedBoard;
  const inspectedExamples = examples.filter((ex) => isExampleForBoard(ex, inspectedBoard));
  const inspectedPinSummary = getBoardPinReferenceSummary(inspectedBoard);

  const renderBoardManagerContent = () => (
    <div className="space-y-4">
      {/* Filter Tabs & Search across all 26 boards */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
          {(
            [
              { id: 'all', label: `${t.libs.filterAll} (${boards.length})` },
              {
                id: 'arduino',
                label: `Arduino (${boards.filter((b) => b.family === 'arduino').length})`,
              },
              {
                id: 'esp32',
                label: `ESP32 (${boards.filter((b) => b.family === 'esp32').length})`,
              },
              {
                id: 'other',
                label: `${lang === 'ms' ? 'Lain-lain' : 'Other'} (${boards.filter((b) => b.family === 'other').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBoardFamilyFilter(tab.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                boardFamilyFilter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={boardSearch}
          onChange={(e) => setBoardSearch(e.target.value)}
          placeholder={lang === 'ms' ? 'Cari board / MCU...' : 'Search board / MCU...'}
          className="px-3 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs w-56 outline-none focus:border-teal-500"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2 max-h-[52vh] overflow-y-auto pr-1">
          {filteredBoards.map((b) => {
            const isActive = b.id === selectedBoard.id;
            const isInspected = b.id === inspectedBoard.id;
            return (
              <div
                key={b.id}
                onClick={() => setInspectBoardId(b.id)}
                className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                  isInspected
                    ? 'border-teal-500 bg-teal-500/5'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {b.name}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                          b.accuracy === 'verified'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {b.accuracy === 'verified' ? 'Datasheet' : 'Approx'}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {b.mcu} · {(b.clockHz / 1_000_000).toFixed(0)} MHz · {b.flashKB}KB Flash · {b.voltage}V ·{' '}
                      {b.dimensionsMm.length}×{b.dimensionsMm.width}mm
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectBoard(b.id);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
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
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {inspectedBoard.name}
              </span>
              <span className="font-mono text-teal-600 dark:text-teal-400">
                {inspectedBoard.dimensionsMm.length} × {inspectedBoard.dimensionsMm.width} ×{' '}
                {inspectedBoard.dimensionsMm.height} mm
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {inspectedBoard.accuracyNote}
            </p>
            <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 font-mono text-[10px] space-y-0.5 text-slate-700 dark:text-slate-300">
              <div><strong className="text-sky-600 dark:text-sky-400">DIGITAL:</strong> {inspectedPinSummary.digitalList}</div>
              <div><strong className="text-teal-600 dark:text-teal-400">OUTPUT (~PWM):</strong> {inspectedPinSummary.outputPwmList}</div>
              <div><strong className="text-amber-600 dark:text-amber-400">ANALOG IN ({inspectedPinSummary.adcResolutionLabel}):</strong> {inspectedPinSummary.analogInputList}</div>
              {inspectedPinSummary.dacList !== '—' && (
                <div><strong className="text-purple-600 dark:text-purple-400">DAC:</strong> {inspectedPinSummary.dacList}</div>
              )}
              <div><strong>I2C:</strong> {inspectedPinSummary.i2cLabel} · <strong>SPI:</strong> {inspectedPinSummary.spiLabel}</div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'ms'
                  ? `Contoh Sesuai (${inspectedExamples.length})`
                  : `Matching Examples (${inspectedExamples.length})`}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {inspectedBoard.family.toUpperCase()}
              </span>
            </div>
            {inspectedExamples.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                {lang === 'ms'
                  ? 'Tiada contoh khusus; anda boleh menggunakan contoh asas Blink atau buka lakaran baharu.'
                  : 'No dedicated preset yet; you can use Blink or start a new sketch.'}
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {inspectedExamples.slice(0, 6).map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      onSelectBoard(inspectedBoard.id);
                      onLoadExample(ex);
                      onClose();
                    }}
                    className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-500 hover:text-teal-600 dark:hover:text-teal-400 text-[11px] font-medium transition-colors"
                  >
                    {lang === 'ms' ? ex.titleMs : ex.titleEn}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t.boards.jsonSpec} — {inspectedBoard.fqbn}
          </div>
          <pre className="p-3 rounded-lg bg-slate-950 text-teal-300 font-mono text-[11px] overflow-x-auto max-h-44 border border-slate-800">
            {JSON.stringify(inspectedBoard, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );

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
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-1 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[96dvh] sm:max-h-[90dvh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg sm:rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-3 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-200 dark:border-slate-800">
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
          {modal === 'boards' && renderBoardManagerContent()}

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

                <div className="flex flex-wrap items-center gap-2">
                  {onOpenTeaching && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenTeaching();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{lang === 'ms' ? 'Panduan Penggunaan' : 'Library Guides'}</span>
                    </button>
                  )}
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
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.sketches.examples}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'ms'
                        ? `Board aktif di Settings: ${selectedBoard.name} (${selectedBoard.mcu})`
                        : `Active board in Settings: ${selectedBoard.name} (${selectedBoard.mcu})`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
                    {(
                      [
                        {
                          id: 'matched',
                          label:
                            lang === 'ms'
                              ? `Sesuai: ${selectedBoard.name} (${matchedExamples.length})`
                              : `For ${selectedBoard.name} (${matchedExamples.length})`,
                        },
                        { id: 'arduino', label: `Arduino (${arduinoExamples.length})` },
                        { id: 'esp32', label: `ESP32 (${esp32Examples.length})` },
                        { id: 'all', label: `${t.libs.filterAll} (${examples.length})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setExampleFilter(tab.id)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          exampleFilter === tab.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleExamples.map((ex) => {
                    const isMatched = isExampleForBoard(ex, selectedBoard);
                    const targetBoard = boards.find((b) => b.id === ex.boardId);
                    return (
                      <div
                        key={ex.id}
                        className={`p-3.5 rounded-lg border flex flex-col justify-between gap-3 ${
                          isMatched
                            ? 'border-teal-500/50 bg-teal-500/5'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5 mb-1">
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                ex.family === 'esp32' || ex.boardId.startsWith('esp32')
                                  ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                                  : 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
                              }`}
                            >
                              {targetBoard?.name || ex.boardId}
                            </span>
                            {isMatched && (
                              <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                {lang === 'ms' ? 'Sesuai' : 'Matched'}
                              </span>
                            )}
                          </div>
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
                    );
                  })}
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

          {/* SETTINGS > BOARD MANAGER & PREFERENCES */}
          {modal === 'settings' && (
            <div className="space-y-5">
              {/* Settings Section Switcher: Board Manager (All 26 Boards) | General & Architecture */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setSettingsSubTab('board_manager')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                      settingsSubTab === 'board_manager'
                        ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ms'
                        ? `Board Manager (${boards.length} Board)`
                        : `Board Manager (${boards.length} Boards)`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsSubTab('preferences')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                      settingsSubTab === 'preferences'
                        ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>{lang === 'ms' ? 'Umum, Editor & Senibina' : 'General, Editor & Arch'}</span>
                  </button>
                </div>

                {onOpenTeaching && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTeaching();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{lang === 'ms' ? 'Buka Teaching Page' : 'Open Teaching Page'}</span>
                  </button>
                )}
              </div>

              {settingsSubTab === 'board_manager' ? (
                <div className="space-y-4">
                  <div className="p-3 rounded-lg bg-teal-500/10 border border-teal-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-teal-800 dark:text-teal-200">
                        {lang === 'ms' ? 'Board Aktif Sekarang: ' : 'Currently Active Board: '}
                        {selectedBoard.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 ml-2">
                        ({selectedBoard.mcu} · {selectedBoard.fqbn})
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">
                      {lang === 'ms'
                        ? 'Pilih mana-mana daripada 26 jenis board Arduino, ESP32, Pico, STM32 & Teensy di bawah.'
                        : 'Select any of the 26 Arduino, ESP32, Pico, STM32 & Teensy boards below.'}
                    </span>
                  </div>
                  {renderBoardManagerContent()}
                </div>
              ) : (
                <div className="space-y-5">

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
          )}
        </div>
      </div>
    </div>
  );
};
