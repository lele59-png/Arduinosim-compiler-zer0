import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  CopyPlus,
  Cpu,
  Download,
  ExternalLink,
  Folder,
  FolderOpen,
  Pencil,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  Save,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import {
  DEFAULT_GITHUB_REPO,
  extractWhatNewBullets,
  VERSION_CHANGELOG,
} from '../data/appUpdateChecker';
import {
  buildCustomLibraryTemplate,
  detectIncludesInCode,
  exportLibraryAsZip,
  matchesLibraryHeader,
  PRESET_I2C_LIBRARY_TEMPLATES,
  sanitizeLibraryIdentifier,
} from '../data/defaultLibraries';
import {
  isLibraryCompatibleWithBoard,
  parseDependencyToken,
  searchRegistryEntries,
} from '../data/libraryRegistry';
import { ANDROID_LIBRARIES_PATH } from '../data/deviceStorageFolder';
import { useIde } from '../state/useIdeStore';
import { ReleaseDownloadControls } from './ReleaseDownloadControls';
import { BREADBOARD_COLOR_OPTIONS } from '../types/models';
import { EditorAndAutoSaveSettings } from './EditorAndAutoSaveSettings';

const DEFAULT_PLUGIN_JSON = `{
  "id": "custom_uv_sensor",
  "name": "UV Light Sensor",
  "nameMs": "Sensor UV Cahaya",
  "category": "Sensors",
  "model": "ldr",
  "width": 52,
  "height": 42,
  "pins": [
    { "name": "VCC", "type": "power", "x": 10, "y": 38 },
    { "name": "SIG", "type": "analog", "x": 26, "y": 38 },
    { "name": "GND", "type": "ground", "x": 42, "y": 38 }
  ]
}`;

const DEFAULT_PLUGIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 42" width="52" height="42">
  <rect x="2" y="2" width="48" height="30" rx="6" fill="#6d28d9"/>
  <circle cx="26" cy="17" r="9" fill="#c4b5fd"/>
</svg>`;

export const ManagersSheet: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    examples,
    boardPackages,
    boardIndexUpdatedAt,
    registryEntries,
    registryUpdatedAt,
    registryBusy,
    dependencyReport,
    refreshBoardPackageIndex,
    installBoardPackage,
    upgradeBoardPackage,
    removeBoardPackage,
    refreshLibraryRegistryIndex,
    installRegistryLibrary,
    switchLibraryVersion,
    installLibraryFromUrlOrGit,
    installLibraryDependencies,
    installAllMissingWithDependencies,
    setActiveModal,
    selectBoard,
    requestLoadExample,
    requestLoadRecent,
    requestCreateNewSketch,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
    saveSketchToStorage,
    duplicateSavedSketch,
    deleteSavedSketch,
    exportCurrentSketchZip,
    importSketchZip,
    toggleInstallLibrary,
    updateLibrary,
    importLibraryZip,
    importLibraryFiles,
    loadLibraryExample,
    createOrUpdateCustomLibrary,
    deleteCustomLibrary,
    openLibraryInEditor,
    openMainMenuSection,
    registerCustomPlugin,
    deleteCustomPlugin,
    setLang,
    setTheme,
    setBreadboardColor,
    setFontSize,
    setLayoutMode,
    setBuzzerAudio,
    setSoundEffectsEnabled,
    setGithubRepo,
    checkForAppUpdates,
  } = useIde();

  const [boardSearch, setBoardSearch] = useState('');
  const [boardFamily, setBoardFamily] = useState('ALL');
  const [inspectBoardId, setInspectBoardId] = useState<string | null>(null);

  const [libSearch, setLibSearch] = useState('');
  const [libFilter, setLibFilter] = useState<'ALL' | 'SIMULATED' | 'STUB' | 'UNSUPPORTED'>('ALL');
  const [libMessage, setLibMessage] = useState<string | null>(null);
  const [showCustomLibForm, setShowCustomLibForm] = useState(false);
  const [editingLibId, setEditingLibId] = useState<string | undefined>(undefined);
  const [customLibName, setCustomLibName] = useState('MyCustomLib');
  const [customLibAuthor, setCustomLibAuthor] = useState('Pengguna MicroControlSim');
  const [customLibDesc, setCustomLibDesc] = useState('Library tersuai MicroControlSim');
  const initialTpl = useMemo(() => buildCustomLibraryTemplate('MyCustomLib'), []);
  const [customLibHeaderCode, setCustomLibHeaderCode] = useState(initialTpl.headerCode);
  const [customLibCppCode, setCustomLibCppCode] = useState(initialTpl.cppCode);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const libFilesInputRef = useRef<HTMLInputElement | null>(null);
  const sketchZipInputRef = useRef<HTMLInputElement | null>(null);

  const [newProjectName, setNewProjectName] = useState('');
  const [exampleFilterBoard, setExampleFilterBoard] = useState('ALL');

  const [pluginJson, setPluginJson] = useState(DEFAULT_PLUGIN_JSON);
  const [pluginSvg, setPluginSvg] = useState(DEFAULT_PLUGIN_SVG);
  const [pluginFeedback, setPluginFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [repoInput, setRepoInput] = useState(state.githubRepo);

  useEffect(() => {
    setRepoInput(state.githubRepo);
  }, [state.githubRepo]);

  const [showEsp32QuickExamples, setShowEsp32QuickExamples] = useState(true);
  const [showI2cPresets, setShowI2cPresets] = useState(true);
  const [showBoardPackages, setShowBoardPackages] = useState(false);
  const [gitUrlInput, setGitUrlInput] = useState('');
  const [selectedRegistryVersions, setSelectedRegistryVersions] = useState<Record<string, string>>({});
  const [selectedCoreVersions, setSelectedCoreVersions] = useState<Record<string, string>>({});
  const [showRegistryCatalog, setShowRegistryCatalog] = useState(true);

  const isMs = state.lang === 'ms';

  const matchingRegistryEntries = useMemo(() => {
    const filtered = searchRegistryEntries(registryEntries, libSearch, 30);
    if (libFilter === 'ALL') return filtered;
    return filtered.filter((e) => e.simStatus === libFilter);
  }, [registryEntries, libSearch, libFilter]);

  const detectedHeaders = useMemo(() => {
    const combined = state.files.map((f) => f.content).join('\n');
    return detectIncludesInCode(combined);
  }, [state.files]);

  const esp32QuickExamples = useMemo(() => {
    const priorityIds = [
      'esp32_wifi_connect',
      'esp32_ble_beacon',
      'esp32_wifi_mqtt_sim',
      'esp32_oled_dht11',
      'esp32_devkit_pwm_blink',
    ];
    const byId = new Map(examples.map((ex) => [ex.id, ex]));
    const ordered = priorityIds
      .map((id) => byId.get(id))
      .filter((ex): ex is (typeof examples)[number] => Boolean(ex));
    const extras = examples.filter(
      (ex) => ex.family === 'esp32' && !priorityIds.includes(ex.id)
    );
    return [...ordered, ...extras].slice(0, 6);
  }, [examples]);

  if (!state.activeModal) return null;

  const modalTitle =
    state.activeModal === 'BOARDS'
      ? t.boardsTitle
      : state.activeModal === 'LIBRARIES'
      ? t.libsTitle
      : state.activeModal === 'SKETCHES'
      ? t.sketchesTitle
      : state.activeModal === 'PLUGINS'
      ? t.pluginsTitle
      : t.settingsTitle;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[90dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {state.activeModal === 'BOARDS' && <Cpu className="w-5 h-5 text-teal-500 shrink-0" />}
              {state.activeModal === 'LIBRARIES' && <BookOpen className="w-5 h-5 text-teal-500 shrink-0" />}
              {state.activeModal === 'SKETCHES' && <FolderOpen className="w-5 h-5 text-teal-500 shrink-0" />}
              {state.activeModal === 'PLUGINS' && <Puzzle className="w-5 h-5 text-teal-500 shrink-0" />}
              {state.activeModal === 'SETTINGS' && <Settings className="w-5 h-5 text-teal-500 shrink-0" />}
              <h2 className="font-bold text-base truncate">{modalTitle}</h2>
            </div>

            <div className="flex items-center gap-1.5 min-w-0">
              <div className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar">
                {(['BOARDS', 'LIBRARIES', 'SKETCHES', 'PLUGINS', 'SETTINGS'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveModal(tab)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 cursor-pointer ${
                      state.activeModal === tab
                        ? 'bg-teal-600 text-white'
                        : 'text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {tab === 'BOARDS'
                      ? t.navBoards
                      : tab === 'LIBRARIES'
                      ? t.navLibraries
                      : tab === 'SKETCHES'
                      ? t.navSketches
                      : tab === 'PLUGINS'
                      ? t.navPlugins
                      : t.navSettings}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer shrink-0"
                aria-label={t.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex md:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(['BOARDS', 'LIBRARIES', 'SKETCHES', 'PLUGINS', 'SETTINGS'] as const).map((tab) => (
              <button
                key={`mob_${tab}`}
                type="button"
                onClick={() => setActiveModal(tab)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 cursor-pointer ${
                  state.activeModal === tab
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-200/50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab === 'BOARDS'
                  ? t.navBoards
                  : tab === 'LIBRARIES'
                  ? t.navLibraries
                  : tab === 'SKETCHES'
                  ? t.navSketches
                  : tab === 'PLUGINS'
                  ? t.navPlugins
                  : t.navSettings}
              </button>
            ))}
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-auto p-4 space-y-4 text-sm">
          {/* ================= BOARDS ================= */}
          {state.activeModal === 'BOARDS' && (
            <>
              <p className="text-xs text-slate-500">{t.boardsSubtitle}</p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={boardSearch}
                    onChange={(e) => setBoardSearch(e.target.value)}
                    placeholder={isMs ? 'Cari board, MCU, FQBN...' : 'Search boards, MCU, FQBN...'}
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                  />
                </div>
                {['ALL', 'arduino', 'esp32', 'esp8266', 'rp2040', 'arm'].map((fam) => (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => setBoardFamily(fam)}
                    className={`min-h-8 py-1 px-2.5 rounded-lg text-xs font-mono-code whitespace-nowrap cursor-pointer ${
                      boardFamily === fam
                        ? 'bg-teal-600 text-white font-semibold'
                        : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {fam.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Collapsible Board Package Manager (Arduino, ESP32, ESP8266, RP2040, STM32, Teensy) */}
              <section className="rounded-xl border border-sky-500/35 bg-sky-500/5 overflow-hidden">
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setShowBoardPackages((v) => !v)}
                    className="flex items-center gap-2 min-w-0 cursor-pointer text-left flex-1"
                  >
                    <Cpu className="w-4 h-4 text-sky-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm truncate">
                        {isMs
                          ? `Pengurus Pakej Board (${boardPackages.filter((p) => p.installed).length}/${boardPackages.length} Teras Terpasang)`
                          : `Board Package Manager (${boardPackages.filter((p) => p.installed).length}/${boardPackages.length} Cores Installed)`}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {boardIndexUpdatedAt
                          ? `${isMs ? 'Indeks dikemas kini:' : 'Index updated:'} ${new Date(boardIndexUpdatedAt).toLocaleString()}`
                          : isMs
                          ? 'Pasang, kemas kini atau buang pakej teras Arduino AVR, UNO R4, ESP32, ESP8266, RP2040, STM32 & Teensy.'
                          : 'Install, update, or remove Arduino AVR, UNO R4, ESP32, ESP8266, RP2040, STM32 & Teensy cores.'}
                      </div>
                    </div>
                    {showBoardPackages ? (
                      <ChevronUp className="w-4 h-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={registryBusy}
                    onClick={() => void refreshBoardPackageIndex()}
                    className="min-h-7 py-1 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${registryBusy ? 'animate-spin' : ''}`} />
                    <span>{isMs ? 'Kemas Kini Indeks' : 'Update Index'}</span>
                  </button>
                </div>

                {showBoardPackages && (
                  <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {boardPackages
                      .filter((pkg) => {
                        const q = boardSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          pkg.name.toLowerCase().includes(q) ||
                          pkg.id.toLowerCase().includes(q) ||
                          pkg.maintainer.toLowerCase().includes(q) ||
                          pkg.boards.some((bn) => bn.toLowerCase().includes(q))
                        );
                      })
                      .map((pkg) => {
                        const chosenVer =
                          selectedCoreVersions[pkg.id] || pkg.installedVersion || pkg.latestVersion;
                        const hasUpgrade =
                          pkg.installed &&
                          pkg.installedVersion &&
                          pkg.latestVersion !== pkg.installedVersion;
                        return (
                          <div
                            key={pkg.id}
                            className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-col justify-between gap-2"
                          >
                            <div className="space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-bold text-xs truncate">{pkg.name}</div>
                                  <div className="text-[10.5px] font-mono-code text-slate-500 truncate">
                                    {pkg.id} · {pkg.maintainer}
                                  </div>
                                </div>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                    pkg.installed
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                      : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'
                                  }`}
                                >
                                  {pkg.installed
                                    ? `v${pkg.installedVersion || pkg.latestVersion}`
                                    : isMs
                                    ? 'Belum Dipasang'
                                    : 'Not Installed'}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500">
                                {isMs ? pkg.descriptionMs : pkg.descriptionEn}
                              </p>
                              <div className="text-[10px] font-mono-code text-slate-400 truncate">
                                {pkg.boards.slice(0, 4).join(', ')}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                              <select
                                value={chosenVer}
                                onChange={(e) =>
                                  setSelectedCoreVersions((prev) => ({
                                    ...prev,
                                    [pkg.id]: e.target.value,
                                  }))
                                }
                                className="min-h-7 py-0.5 px-2 max-w-full min-w-0 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-[11px] font-mono-code"
                              >
                                {(pkg.availableVersions.length > 0
                                  ? pkg.availableVersions
                                  : [pkg.latestVersion]
                                ).map((v) => (
                                  <option key={v} value={v}>
                                    v{v}
                                  </option>
                                ))}
                              </select>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {hasUpgrade && (
                                  <button
                                    type="button"
                                    disabled={registryBusy}
                                    onClick={() => void upgradeBoardPackage(pkg.id)}
                                    className="min-h-7 py-1 px-2 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {t.update} ({pkg.latestVersion})
                                  </button>
                                )}
                                {pkg.installed ? (
                                  <button
                                    type="button"
                                    disabled={registryBusy}
                                    onClick={() => void removeBoardPackage(pkg.id)}
                                    className="min-h-7 py-1 px-2.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {t.remove}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={registryBusy}
                                    onClick={() => void installBoardPackage(pkg.id, chosenVer)}
                                    className="min-h-7 py-1 px-2.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {t.install}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {state.boards
                  .filter((b) => {
                    if (boardFamily === 'arduino' && b.family !== 'arduino') return false;
                    if (boardFamily === 'esp32' && b.family !== 'esp32') return false;
                    if (boardFamily === 'esp8266' && b.id !== 'esp8266') return false;
                    if (
                      boardFamily === 'rp2040' &&
                      !b.id.startsWith('pico') &&
                      !b.fqbn.startsWith('rp2040:')
                    ) {
                      return false;
                    }
                    if (
                      boardFamily === 'arm' &&
                      b.id !== 'bluepill' &&
                      !b.id.startsWith('teensy') &&
                      b.id !== 'due' &&
                      b.id !== 'giga_r1_wifi'
                    ) {
                      return false;
                    }
                    const q = boardSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      b.name.toLowerCase().includes(q) ||
                      b.mcu.toLowerCase().includes(q) ||
                      b.fqbn.toLowerCase().includes(q)
                    );
                  })
                  .map((b) => {
                    const active = b.id === selectedBoard.id;
                    const inspected = inspectBoardId === b.id;
                    return (
                      <div
                        key={b.id}
                        className={`p-3 rounded-xl border transition-colors ${
                          active
                            ? 'border-teal-500 bg-teal-500/8'
                            : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm flex items-center gap-2">
                              <span>{b.name}</span>
                              {active && (
                                <span className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px]">
                                  {t.boardSelected}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono-code text-slate-500 mt-0.5">
                              {b.mcu} · {b.fqbn}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              selectBoard(b.id);
                              setActiveModal(null);
                            }}
                            className={`min-h-7 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-teal-600 text-white'
                                : 'bg-teal-500/15 text-teal-600 dark:text-teal-300 hover:bg-teal-500/25'
                            }`}
                          >
                            {active ? <Check className="w-3.5 h-3.5 inline mr-1" /> : null}
                            {active ? t.boardSelected : t.selectBoard}
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 mt-2.5 text-[11px] font-mono-code text-slate-600 dark:text-slate-300">
                          <div>Flash: {b.flashKB}KB</div>
                          <div>SRAM: {b.sramKB}KB</div>
                          <div>{b.voltage}V · {Math.round(b.clockHz / 1e6)}MHz</div>
                        </div>

                        <div className="mt-2 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setInspectBoardId(inspected ? null : b.id)}
                            className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            {inspected ? t.close : t.jsonSpec}
                          </button>
                          <span className="text-[10.5px] text-slate-500">
                            D:{b.digitalPins.length} · A:{b.analogPins.length} · PWM:{b.pwmPins.length}
                          </span>
                        </div>

                        {inspected && (
                          <pre className="mt-2 p-2 rounded-lg bg-slate-950 text-emerald-300 text-[10.5px] font-mono-code overflow-x-auto max-h-40">
                            {JSON.stringify(b, null, 2)}
                          </pre>
                        )}
                      </div>
                    );
                  })}
              </div>
            </>
          )}

          {/* ================= LIBRARIES ================= */}
          {state.activeModal === 'LIBRARIES' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">{t.libsSubtitle}</p>
                <span className="text-[11px] font-mono-code text-teal-600 dark:text-teal-400">
                  {isMs ? 'Folder Bersama:' : 'Shared Folder:'} {ANDROID_LIBRARIES_PATH}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    placeholder={t.libsSearchPlaceholder}
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                  />
                </div>
                <input
                  ref={zipInputRef}
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const res = await importLibraryZip(file);
                    setLibMessage(
                      res.ok
                        ? `${t.zipInstalled} (${res.lib.name}${
                            res.lib.examples?.length
                              ? ` · ${res.lib.examples.length} ${isMs ? 'contoh' : 'examples'}`
                              : ''
                          } → ${res.lib.folderPath ?? ANDROID_LIBRARIES_PATH})`
                        : `${t.zipInvalid} ${res.error}`
                    );
                    e.target.value = '';
                  }}
                />
                <input
                  ref={libFilesInputRef}
                  type="file"
                  accept=".h,.hpp,.cpp,.c,.ino,.properties"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length === 0) return;
                    const res = await importLibraryFiles(files);
                    setLibMessage(
                      res.ok
                        ? `${t.zipInstalled} (${res.lib.name} · ${res.lib.headers.slice(0, 3).join(', ')} → ${res.lib.folderPath ?? ANDROID_LIBRARIES_PATH})`
                        : `${t.zipInvalid} ${res.error}`
                    );
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => zipInputRef.current?.click()}
                  className="min-h-9 py-1.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t.uploadZip}</span>
                </button>
                <button
                  type="button"
                  onClick={() => libFilesInputRef.current?.click()}
                  className="min-h-9 py-1.5 px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Import .h / .cpp' : 'Import .h / .cpp'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!showCustomLibForm) {
                      setEditingLibId(undefined);
                      const freshName = 'MyCustomLib';
                      const tpl = buildCustomLibraryTemplate(freshName);
                      setCustomLibName(freshName);
                      setCustomLibAuthor('Pengguna MicroControlSim');
                      setCustomLibDesc('Library tersuai dalam folder yang sama dengan .zip');
                      setCustomLibHeaderCode(tpl.headerCode);
                      setCustomLibCppCode(tpl.cppCode);
                    }
                    setShowCustomLibForm((v) => !v);
                  }}
                  className="min-h-9 py-1.5 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Buat Library Sendiri' : 'Create Custom Library'}</span>
                </button>
              </div>

              {showCustomLibForm && (
                <div className="p-3.5 rounded-xl border border-teal-500/40 bg-[var(--ide-header-surface)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-teal-600 dark:text-teal-300">
                      {editingLibId
                        ? isMs
                          ? `Edit Library: ${customLibName}`
                          : `Edit Library: ${customLibName}`
                        : isMs
                        ? 'Cipta Library Sendiri (.h & .cpp dalam Folder Bersama)'
                        : 'Create Custom Library (.h & .cpp in Shared Folder)'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCustomLibForm(false)}
                      className="text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {!editingLibId && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500 font-semibold">
                        {isMs ? 'Templat Pantas I2C:' : 'I2C Sensor Presets:'}
                      </span>
                      {PRESET_I2C_LIBRARY_TEMPLATES.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setCustomLibName(preset.name);
                            setCustomLibAuthor(preset.author);
                            setCustomLibDesc(isMs ? preset.descriptionMs : preset.descriptionEn);
                            setCustomLibHeaderCode(preset.headerCode);
                            setCustomLibCppCode(preset.cppCode);
                          }}
                          className={`px-2 py-0.5 rounded-md border font-mono-code cursor-pointer transition-colors ${
                            customLibName === preset.name
                              ? 'bg-teal-600 text-white border-teal-500 font-semibold'
                              : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {preset.name} ({preset.addressHex})
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-mono-code text-slate-500 mb-1">
                        {isMs ? 'Nama Library / Kelas' : 'Library / Class Name'}
                      </label>
                      <input
                        type="text"
                        value={customLibName}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setCustomLibName(nextName);
                          if (!editingLibId) {
                            const tpl = buildCustomLibraryTemplate(nextName);
                            setCustomLibHeaderCode(tpl.headerCode);
                            setCustomLibCppCode(tpl.cppCode);
                          }
                        }}
                        className="w-full h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-mono-code"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono-code text-slate-500 mb-1">
                        {isMs ? 'Pengarang' : 'Author'}
                      </label>
                      <input
                        type="text"
                        value={customLibAuthor}
                        onChange={(e) => setCustomLibAuthor(e.target.value)}
                        className="w-full h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono-code text-slate-500 mb-1">
                        {isMs ? 'Penerangan' : 'Description'}
                      </label>
                      <input
                        type="text"
                        value={customLibDesc}
                        onChange={(e) => setCustomLibDesc(e.target.value)}
                        className="w-full h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div>
                      <div className="text-[11px] font-mono-code font-semibold text-slate-400 mb-1">
                        {sanitizeLibraryIdentifier(customLibName)}.h (Header)
                      </div>
                      <textarea
                        value={customLibHeaderCode}
                        onChange={(e) => setCustomLibHeaderCode(e.target.value)}
                        rows={8}
                        spellCheck={false}
                        className="w-full p-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-[11px] font-mono-code resize-y focus:outline-none focus:border-teal-500"
                      />
                    </div>
                    <div>
                      <div className="text-[11px] font-mono-code font-semibold text-slate-400 mb-1">
                        {sanitizeLibraryIdentifier(customLibName)}.cpp (Source)
                      </div>
                      <textarea
                        value={customLibCppCode}
                        onChange={(e) => setCustomLibCppCode(e.target.value)}
                        rows={8}
                        spellCheck={false}
                        className="w-full p-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-[11px] font-mono-code resize-y focus:outline-none focus:border-teal-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-mono-code text-slate-400">
                      #include &lt;{sanitizeLibraryIdentifier(customLibName)}.h&gt;
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const sym = sanitizeLibraryIdentifier(customLibName);
                        const saved = await createOrUpdateCustomLibrary({
                          id: editingLibId,
                          name: customLibName.trim() || sym,
                          author: customLibAuthor,
                          description: customLibDesc,
                          headerName: `${sym}.h`,
                          headerCode: customLibHeaderCode,
                          cppName: `${sym}.cpp`,
                          cppCode: customLibCppCode,
                        });
                        setLibMessage(
                          isMs
                            ? `Library '${saved.name}' disimpan ke ${saved.folderPath ?? ANDROID_LIBRARIES_PATH}. Boleh terus guna #include <${saved.headers[0]}>!`
                            : `Library '${saved.name}' saved to ${saved.folderPath ?? ANDROID_LIBRARIES_PATH}. Ready for #include <${saved.headers[0]}>!`
                        );
                        setShowCustomLibForm(false);
                        setEditingLibId(undefined);
                      }}
                      className="min-h-8 py-1.5 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Simpan Library ke Folder' : 'Save Library to Folder'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* GitHub / URL Archive Installer & Official Arduino Library Registry Update */}
              <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={gitUrlInput}
                  onChange={(e) => setGitUrlInput(e.target.value)}
                  placeholder={
                    isMs
                      ? 'URL GitHub atau ZIP (cth: https://github.com/adafruit/Adafruit_BusIO)'
                      : 'GitHub repo or .zip URL (e.g. https://github.com/adafruit/Adafruit_BusIO)'
                  }
                  className="flex-1 min-w-[210px] h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-mono-code"
                />
                <button
                  type="button"
                  disabled={registryBusy || !gitUrlInput.trim()}
                  onClick={async () => {
                    const res = await installLibraryFromUrlOrGit(gitUrlInput);
                    if (res.ok) {
                      setLibMessage(
                        isMs
                          ? `Library dari ${gitUrlInput.trim()} berjaya dipasang!`
                          : `Installed library from ${gitUrlInput.trim()}!`
                      );
                      setGitUrlInput('');
                    } else if (res.error) {
                      setLibMessage(`${t.zipInvalid} ${res.error}`);
                    }
                  }}
                  className="min-h-8 py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Pasang URL / GitHub' : 'Install URL / GitHub'}</span>
                </button>
                <button
                  type="button"
                  disabled={registryBusy}
                  onClick={() => void refreshLibraryRegistryIndex()}
                  className="min-h-8 py-1.5 px-3 rounded-lg border border-teal-500/40 bg-teal-500/10 hover:bg-teal-500/20 disabled:opacity-45 text-teal-600 dark:text-teal-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${registryBusy ? 'animate-spin' : ''}`} />
                  <span>
                    {isMs
                      ? `Indeks Registry (${registryEntries.length})`
                      : `Registry Index (${registryEntries.length})`}
                  </span>
                </button>
              </div>

              {libMessage && (
                <div className="px-3 py-2 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-300 text-xs font-medium">
                  {libMessage}
                </div>
              )}

              {detectedHeaders.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-slate-500">{t.detectedIncludes}:</span>
                  {detectedHeaders.map((h) => (
                    <span
                      key={h}
                      className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 font-mono-code text-[11px]"
                    >
                      #{h}
                    </span>
                  ))}
                </div>
              )}

              {/* Dependency, Architecture & Conflict Diagnostic Strip */}
              {(dependencyReport.missingHeaders.length > 0 ||
                dependencyReport.missingDependencies.length > 0 ||
                dependencyReport.architectureMismatches.length > 0 ||
                dependencyReport.conflicts.length > 0 ||
                dependencyReport.hardwareOnlyLibraries.length > 0) && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/8 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-300">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>
                        {isMs
                          ? 'Diagnostik Dependensi, Konflik & Keserasian Senibina'
                          : 'Dependency, Conflict & Architecture Diagnostics'}
                      </span>
                    </div>
                    {(dependencyReport.missingHeaders.length > 0 ||
                      dependencyReport.missingDependencies.length > 0) && (
                      <button
                        type="button"
                        disabled={registryBusy}
                        onClick={() => void installAllMissingWithDependencies()}
                        className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {isMs ? 'Pasang Semua Hilang & Dependensi' : 'Install All Missing & Dependencies'}
                      </button>
                    )}
                  </div>

                  {dependencyReport.missingHeaders.length > 0 && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-200">
                      {isMs ? 'Header hilang dalam sketch:' : 'Missing sketch headers:'}{' '}
                      <span className="font-mono-code">{dependencyReport.missingHeaders.join(', ')}</span>
                    </div>
                  )}

                  {dependencyReport.missingDependencies.length > 0 && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-200">
                      {isMs ? 'Dependensi diperlukan:' : 'Required dependencies:'}{' '}
                      {dependencyReport.missingDependencies
                        .map((d) => `${d.name} (${isMs ? 'oleh' : 'by'} ${d.requiredBy})`)
                        .join(', ')}
                    </div>
                  )}

                  {dependencyReport.architectureMismatches.map((mm) => (
                    <div key={mm.libraryId} className="text-[11px] text-rose-600 dark:text-rose-300">
                      {isMs
                        ? `Senibina tidak serasi: ${mm.libraryName} hanya menyokong [${mm.supportedArchitectures.join(', ')}], bukan ${mm.boardName} (${mm.boardArchitecture}).`
                        : `Architecture mismatch: ${mm.libraryName} supports [${mm.supportedArchitectures.join(', ')}], not ${mm.boardName} (${mm.boardArchitecture}).`}
                    </div>
                  ))}

                  {dependencyReport.conflicts.map((cf, idx) => (
                    <div key={`${cf.kind}_${idx}`} className="text-[11px] text-amber-700 dark:text-amber-300">
                      {isMs ? cf.messageMs : cf.messageEn}
                    </div>
                  ))}

                  {dependencyReport.hardwareOnlyLibraries.map((hwLib) => (
                    <div key={hwLib.name} className="text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-rose-500">[{isMs ? 'Perkakasan Sebenar' : 'Hardware Required'}] {hwLib.name}:</span>{' '}
                      {isMs ? hwLib.noteMs : hwLib.noteEn}
                    </div>
                  ))}
                </div>
              )}

              {/* Preset Library Templates for Common I2C Sensors (MPU6050, BME280, SHT31, BH1750) */}
              <section className="rounded-xl border border-teal-500/35 bg-teal-500/6 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowI2cPresets((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-teal-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm truncate">
                        {isMs
                          ? 'Templat Library Sensor I2C Pratetap (MPU6050, BME280, SHT31, BH1750)'
                          : 'Preset I2C Sensor Library Templates (MPU6050, BME280, SHT31, BH1750)'}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {isMs
                          ? 'Cipta atau ubah suai pemacu daftar I2C Wire.h (.h & .cpp) terus ke folder library.'
                          : 'Install or customize Wire.h I2C register driver templates (.h & .cpp) straight into your library folder.'}
                      </div>
                    </div>
                  </div>
                  <span className="flex items-center gap-1.5 text-[11px] font-mono-code text-teal-600 dark:text-teal-400 shrink-0">
                    <span>{PRESET_I2C_LIBRARY_TEMPLATES.length}</span>
                    {showI2cPresets ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {showI2cPresets && (
                  <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {PRESET_I2C_LIBRARY_TEMPLATES.map((preset) => {
                      const alreadySaved = state.libraries.some((l) =>
                        l.headers.some((h) => h.toLowerCase() === preset.headerName.toLowerCase())
                      );
                      return (
                        <div
                          key={preset.id}
                          className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-col justify-between gap-2"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-xs font-mono-code text-teal-600 dark:text-teal-300 truncate">
                                {preset.chip}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 font-mono-code text-[10px] font-bold shrink-0">
                                I2C {preset.addressHex}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              {isMs ? preset.descriptionMs : preset.descriptionEn}
                            </p>
                            <div className="text-[10.5px] font-mono-code text-slate-400">
                              #include &lt;{preset.headerName}&gt;
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLibId(undefined);
                                setCustomLibName(preset.name);
                                setCustomLibAuthor(preset.author);
                                setCustomLibDesc(isMs ? preset.descriptionMs : preset.descriptionEn);
                                setCustomLibHeaderCode(preset.headerCode);
                                setCustomLibCppCode(preset.cppCode);
                                setShowCustomLibForm(true);
                              }}
                              className="px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] hover:border-teal-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{isMs ? 'Ubah Suai' : 'Customize'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const saved = await createOrUpdateCustomLibrary({
                                  name: preset.name,
                                  author: preset.author,
                                  description: isMs ? preset.descriptionMs : preset.descriptionEn,
                                  headerName: preset.headerName,
                                  headerCode: preset.headerCode,
                                  cppName: preset.cppName,
                                  cppCode: preset.cppCode,
                                });
                                setLibMessage(
                                  isMs
                                    ? `Templat I2C '${saved.name}' dipasang. Guna #include <${saved.headers[0]}> dalam kod anda.`
                                    : `I2C template '${saved.name}' installed. Use #include <${saved.headers[0]}> in your sketch.`
                                );
                              }}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                                alreadySaved
                                  ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300'
                                  : 'bg-teal-600 hover:bg-teal-500 text-white'
                              }`}
                            >
                              {alreadySaved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                              <span>
                                {alreadySaved
                                  ? isMs
                                    ? 'Pasang Lagi'
                                    : 'Installed'
                                  : isMs
                                  ? 'Pasang Templat'
                                  : 'Install Template'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Pre-loaded Common ESP32 Quick-Start Sketches */}
              {esp32QuickExamples.length > 0 && (
                <section className="rounded-xl border border-sky-500/35 bg-sky-500/6 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowEsp32QuickExamples((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Cpu className="w-4 h-4 text-sky-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-xs sm:text-sm truncate">
                          {isMs
                            ? 'Contoh Pantas ESP32 (Wi-Fi, BLE Beacon & IoT)'
                            : 'ESP32 Quick-Start Example Sketches'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {isMs
                            ? 'Pilih terus sketch pra-muat untuk library ESP32 (WiFi.h, BLEDevice.h, MQTT, OLED).'
                            : 'Pre-loaded common ESP32 sketches ready for 1-click selection with required libraries.'}
                        </div>
                      </div>
                    </div>
                    <span className="flex items-center gap-1.5 text-[11px] font-mono-code text-sky-600 dark:text-sky-400 shrink-0">
                      <span>{esp32QuickExamples.length}</span>
                      {showEsp32QuickExamples ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {showEsp32QuickExamples && (
                    <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {esp32QuickExamples.map((ex) => {
                        const includes = detectIncludesInCode(
                          ex.files.map((f) => f.content).join('\n')
                        );
                        const isBle =
                          ex.id.includes('ble') ||
                          includes.some((h) => /ble|bluetooth/i.test(h));
                        const isWifi =
                          ex.id.includes('wifi') ||
                          includes.some((h) => /wifi|http|pubsub/i.test(h));
                        const targetBoardId =
                          selectedBoard.family === 'esp32' &&
                          (ex.boardId === selectedBoard.id ||
                            ex.boardIds.includes(selectedBoard.id))
                            ? selectedBoard.id
                            : ex.boardId;

                        return (
                          <div
                            key={ex.id}
                            className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-col justify-between gap-2"
                          >
                            <div className="space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1.5 font-bold text-xs min-w-0">
                                  {isBle && !isWifi ? (
                                    <Bluetooth className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                                  ) : isWifi ? (
                                    <Wifi className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                  ) : (
                                    <Cpu className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {isMs ? ex.titleMs : ex.titleEn}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono-code text-slate-400 shrink-0">
                                  {targetBoardId}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 line-clamp-2">
                                {isMs ? ex.descriptionMs : ex.descriptionEn}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex flex-wrap items-center gap-1 min-w-0">
                                {includes.slice(0, 3).map((hdr) => (
                                  <span
                                    key={hdr}
                                    className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800/80 text-[10px] font-mono-code text-slate-600 dark:text-slate-300"
                                  >
                                    {hdr}
                                  </span>
                                ))}
                                {includes.length === 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800/80 text-[10px] font-mono-code text-slate-500">
                                    esp32:esp32
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  requestLoadExample(ex, targetBoardId);
                                  setActiveModal(null);
                                }}
                                className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>{isMs ? 'Muat Sketch' : 'Load Sketch'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['ALL', t.filterAll],
                    ['SIMULATED', t.filterSimulated],
                    ['STUB', t.filterStub],
                    ['UNSUPPORTED', t.filterUnsupported],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setLibFilter(id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      libFilter === id
                        ? 'bg-teal-600 text-white'
                        : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                {state.libraries
                  .filter((lib) => {
                    if (libFilter !== 'ALL' && lib.simStatus !== libFilter) return false;
                    const q = libSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      lib.name.toLowerCase().includes(q) ||
                      lib.headers.some((h) => h.toLowerCase().includes(q))
                    );
                  })
                  .map((lib) => {
                    const inUse = lib.headers.some((h) =>
                      detectedHeaders.some((dh) => matchesLibraryHeader([h], dh))
                    );
                    const hasUpdate = Boolean(lib.availableVersion && lib.availableVersion !== lib.version);
                    const isCustom = Boolean(lib.isCustomZip || lib.isCustomCreated || (lib.files && lib.files.length > 0));
                    const archCompatible = isLibraryCompatibleWithBoard(lib.architectures, selectedBoard);
                    const versionsList = Array.from(
                      new Set([lib.version, ...(lib.availableVersions ?? [])].filter(Boolean))
                    );
                    const missingDeps = (lib.dependencies ?? []).filter((rawDep) => {
                      const { name: depName } = parseDependencyToken(rawDep);
                      const slug = depName.toLowerCase().replace(/[^a-z0-9]/g, '');
                      return !state.libraries.some(
                        (other) =>
                          other.installed &&
                          (other.name.toLowerCase().replace(/[^a-z0-9]/g, '') === slug ||
                            matchesLibraryHeader(other.headers, `${depName}.h`))
                      );
                    });
                    return (
                      <div
                        key={lib.id}
                        className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm">{lib.name}</span>
                            {versionsList.length > 1 ? (
                              <select
                                value={lib.version}
                                disabled={registryBusy}
                                onChange={(e) => void switchLibraryVersion(lib.id, e.target.value)}
                                className="h-6 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-[11px] font-mono-code text-slate-500"
                              >
                                {versionsList.map((v) => (
                                  <option key={v} value={v}>
                                    v{v}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[11px] font-mono-code text-slate-500">v{lib.version}</span>
                            )}
                            {lib.installed && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-semibold">
                                {isMs ? 'Terpasang' : 'Installed'}
                              </span>
                            )}
                            {inUse && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-mono-code">
                                IN USE
                              </span>
                            )}
                            {isCustom && (
                              <span className="text-[10px] font-mono-code text-sky-500">
                                {lib.isCustomZip ? '.ZIP' : isMs ? 'TERSUAI' : 'CUSTOM'}
                              </span>
                            )}
                            {lib.license && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[10px] font-mono-code text-slate-600 dark:text-slate-300">
                                {lib.license}
                              </span>
                            )}
                            {lib.architectures && lib.architectures.length > 0 && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code ${
                                  archCompatible
                                    ? 'bg-slate-200/60 dark:bg-slate-800/80 text-slate-500'
                                    : 'bg-rose-500/15 text-rose-500 font-semibold'
                                }`}
                              >
                                {lib.architectures.join(',')}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-medium ${
                                lib.simStatus === 'SIMULATED'
                                  ? 'text-emerald-500'
                                  : lib.simStatus === 'STUB'
                                  ? 'text-amber-500'
                                  : 'text-rose-500'
                              }`}
                            >
                              {lib.simStatus === 'SIMULATED'
                                ? t.statusSimulated
                                : lib.simStatus === 'STUB'
                                ? t.statusStub
                                : t.statusUnsupported}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {isMs ? lib.descriptionMs : lib.descriptionEn}
                          </p>
                          <div className="text-[11px] font-mono-code text-slate-400">
                            {lib.headers.join(', ')} · {lib.author}
                            {lib.folderPath ? ` · ${lib.folderPath}` : ''}
                          </div>
                          {lib.dependencies && lib.dependencies.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                              <span className="text-slate-500">
                                {isMs ? 'Dependensi:' : 'Depends:'}
                              </span>
                              {lib.dependencies.map((d) => (
                                <span
                                  key={d}
                                  className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-300 font-mono-code"
                                >
                                  {d}
                                </span>
                              ))}
                              {missingDeps.length > 0 && (
                                <button
                                  type="button"
                                  disabled={registryBusy}
                                  onClick={() => void installLibraryDependencies(lib.id)}
                                  className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-600 dark:text-amber-300 font-semibold cursor-pointer"
                                >
                                  {isMs ? 'Pasang Dependensi' : 'Install Deps'}
                                </button>
                              )}
                            </div>
                          )}
                          {(lib.hardwareNoteMs || lib.hardwareNoteEn) && lib.simStatus !== 'SIMULATED' && (
                            <div className="text-[10.5px] text-amber-600 dark:text-amber-300">
                              {isMs ? lib.hardwareNoteMs : lib.hardwareNoteEn}
                            </div>
                          )}
                          {lib.examples && lib.examples.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="text-[10px] font-semibold text-teal-600 dark:text-teal-400">
                                {isMs ? 'Contoh (.ino):' : 'Examples (.ino):'}
                              </span>
                              {lib.examples.map((ex) => (
                                <button
                                  key={ex.id}
                                  type="button"
                                  onClick={() => {
                                    loadLibraryExample(lib.id, ex.id);
                                    setActiveModal(null);
                                  }}
                                  className="px-2 py-0.5 rounded bg-teal-500/15 hover:bg-teal-500/25 text-teal-600 dark:text-teal-300 font-mono-code text-[10.5px] flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-2.5 h-2.5 fill-current" />
                                  <span>{isMs ? ex.titleMs : ex.titleEn}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {lib.files && lib.files.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const hdr = lib.files?.find((f) => /\.(h|hpp)$/i.test(f.name));
                                  const cpp = lib.files?.find((f) => /\.(cpp|c)$/i.test(f.name));
                                  setEditingLibId(lib.id);
                                  setCustomLibName(lib.name);
                                  setCustomLibAuthor(lib.author);
                                  setCustomLibDesc(lib.descriptionMs);
                                  setCustomLibHeaderCode(hdr?.content ?? '');
                                  setCustomLibCppCode(cpp?.content ?? '');
                                  setShowCustomLibForm(true);
                                }}
                                title={isMs ? 'Edit Kod Library' : 'Edit Library Code'}
                                className="px-2 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] hover:border-teal-500 text-xs flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{isMs ? 'Edit' : 'Edit'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openLibraryInEditor(lib.id)}
                                title={isMs ? 'Buka Fail di Tab Kod' : 'Open Files in Code Tabs'}
                                className="px-2 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] hover:border-sky-500 text-xs flex items-center gap-1 cursor-pointer"
                              >
                                <Code2 className="w-3 h-3" />
                                <span>{isMs ? 'Buka' : 'Open'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void exportLibraryAsZip(lib)}
                                title={isMs ? 'Eksport sebagai .ZIP' : 'Export .ZIP'}
                                className="px-2 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] hover:border-teal-500 text-xs flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          {hasUpdate && lib.installed && (
                            <button
                              type="button"
                              onClick={() => updateLibrary(lib.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                            >
                              {t.update} ({lib.availableVersion})
                            </button>
                          )}
                          {isCustom && (
                            <button
                              type="button"
                              onClick={() => deleteCustomLibrary(lib.id)}
                              title={isMs ? 'Padam dari Folder' : 'Delete from Folder'}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleInstallLibrary(lib.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              lib.installed
                                ? 'bg-rose-500/15 text-rose-500 hover:bg-rose-500/25'
                                : 'bg-teal-600 hover:bg-teal-500 text-white'
                            }`}
                          >
                            {lib.installed ? t.remove : t.install}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Official Arduino Registry, Adafruit, Espressif & Community Online/Offline Catalog */}
              <section className="rounded-xl border border-indigo-500/35 bg-indigo-500/5 overflow-hidden">
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setShowRegistryCatalog((v) => !v)}
                    className="flex items-center gap-2 min-w-0 cursor-pointer text-left flex-1"
                  >
                    <BookOpen className="w-4 h-4 text-indigo-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm truncate">
                        {isMs
                          ? `Katalog Registry Rasmi Arduino, Adafruit & Espressif (${matchingRegistryEntries.length} dipapar / ${registryEntries.length} indeks)`
                          : `Arduino, Adafruit & Espressif Registry Catalog (${matchingRegistryEntries.length} shown / ${registryEntries.length} indexed)`}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {registryUpdatedAt
                          ? `${isMs ? 'Indeks rasmi dikemas kini:' : 'Official index updated:'} ${new Date(registryUpdatedAt).toLocaleString()}`
                          : isMs
                          ? 'Tekan "Indeks Registry" di atas untuk memuat turun ribuan library rasmi Arduino Registry.'
                          : 'Click "Registry Index" above to download thousands of official Arduino Registry libraries.'}
                      </div>
                    </div>
                    {showRegistryCatalog ? (
                      <ChevronUp className="w-4 h-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
                    )}
                  </button>
                </div>

                {showRegistryCatalog && (
                  <div className="p-3 space-y-2">
                    {matchingRegistryEntries.map((entry) => {
                      const localMatch = state.libraries.find(
                        (l) =>
                          l.name.toLowerCase() === entry.name.toLowerCase() ||
                          l.headers.some((h) => entry.headers.some((eh) => matchesLibraryHeader([h], eh)))
                      );
                      const chosenVer =
                        selectedRegistryVersions[entry.name] || entry.latestVersion;
                      const compat = isLibraryCompatibleWithBoard(entry.architectures, selectedBoard);
                      return (
                        <div
                          key={entry.name}
                          className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-xs">{entry.name}</span>
                              <span className="text-[10px] font-mono-code text-slate-400">
                                {entry.category}
                              </span>
                              {entry.license && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[10px] font-mono-code">
                                  {entry.license}
                                </span>
                              )}
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code ${
                                  compat
                                    ? 'bg-slate-200/60 dark:bg-slate-800 text-slate-500'
                                    : 'bg-rose-500/15 text-rose-500 font-semibold'
                                }`}
                              >
                                {entry.architectures.join(',')}
                              </span>
                              <span
                                className={`text-[10px] font-medium ${
                                  entry.simStatus === 'SIMULATED'
                                    ? 'text-emerald-500'
                                    : entry.simStatus === 'STUB'
                                    ? 'text-amber-500'
                                    : 'text-rose-500'
                                }`}
                              >
                                {entry.simStatus === 'SIMULATED'
                                  ? t.statusSimulated
                                  : entry.simStatus === 'STUB'
                                  ? t.statusStub
                                  : t.statusUnsupported}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-2">{entry.sentence}</p>
                            <div className="text-[10.5px] font-mono-code text-slate-400">
                              {entry.author}
                              {entry.headers.length > 0 ? ` · ${entry.headers.slice(0, 3).join(', ')}` : ''}
                              {entry.dependencies.length > 0
                                ? ` · Deps: ${entry.dependencies.join(', ')}`
                                : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              value={chosenVer}
                              onChange={(e) =>
                                setSelectedRegistryVersions((prev) => ({
                                  ...prev,
                                  [entry.name]: e.target.value,
                                }))
                              }
                              className="min-h-7 py-0.5 px-2 max-w-full min-w-0 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-[11px] font-mono-code"
                            >
                              {entry.versions.map((v) => (
                                <option key={v} value={v}>
                                  v{v}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={registryBusy}
                              onClick={async () => {
                                const res = await installRegistryLibrary(entry, chosenVer);
                                if (!res.ok && res.error) {
                                  setLibMessage(res.error);
                                } else if (res.ok) {
                                  setLibMessage(
                                    isMs
                                      ? `${entry.name} v${chosenVer} berjaya dipasang ke folder libraries!`
                                      : `Installed ${entry.name} v${chosenVer} to libraries folder!`
                                  );
                                }
                              }}
                              className={`min-h-7 py-1 px-3 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                localMatch?.installed
                                  ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300'
                                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                              }`}
                            >
                              {localMatch?.installed
                                ? localMatch.version === chosenVer
                                  ? isMs
                                    ? 'Pasang Semula'
                                    : 'Reinstall'
                                  : isMs
                                  ? `Tukar v${chosenVer}`
                                  : `Switch v${chosenVer}`
                                : t.install}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ================= SKETCHES & EXAMPLES ================= */}
          {state.activeModal === 'SKETCHES' && (
            <>
              <p className="text-xs text-slate-500">{t.sketchesSubtitle}</p>

              {/* Action Bar: New + Save Targets + Export ZIP */}
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder={t.newSketchName}
                    className="flex-1 min-w-[160px] h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-mono-code"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      requestCreateNewSketch(newProjectName || t.newSketchName);
                      setNewProjectName('');
                      setActiveModal(null);
                    }}
                    className="min-h-8 py-1.5 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.newSketch}</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => saveSimulatorToApk()}
                    className="min-h-8 py-1.5 px-3 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Simpan di APK' : 'Save in APK'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => saveSimulatorToStorageFolder()}
                    className="min-h-8 py-1.5 px-3 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Folder className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Simpan di Android/MicroControlSim' : 'Save in Android/MicroControlSim'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportCurrentSketchZip()}
                    className="min-h-8 py-1.5 px-3 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.exportZip}</span>
                  </button>
                  <input
                    ref={sketchZipInputRef}
                    type="file"
                    accept=".zip"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      await importSketchZip(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => sketchZipInputRef.current?.click()}
                    className="min-h-8 py-1.5 px-3 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t.importZip}</span>
                  </button>
                </div>
              </div>

              {/* Saved & Unsaved Projects */}
              {state.discardedUnsavedSketches.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    {isMs ? 'Sesi Belum Disimpan' : 'Unsaved / Discarded Sessions'}
                  </h3>
                  {state.discardedUnsavedSketches.map((sk) => (
                    <div
                      key={sk.id}
                      className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-xs truncate">{sk.name}</div>
                        <div className="text-[10.5px] font-mono-code text-slate-500">
                          {new Date(sk.updatedAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            requestLoadRecent(sk);
                            setActiveModal(null);
                          }}
                          className="px-2.5 py-1 rounded bg-teal-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          {t.openRecent}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedSketch(sk)}
                          className="p-1.5 rounded text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {(state.recentSketches.length > 0 || state.storageSketches.length > 0) && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">{t.recent}</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[...state.storageSketches, ...state.recentSketches].map((sk) => (
                      <div
                        key={sk.id}
                        className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-xs truncate">{sk.name}</div>
                          <div className="text-[10.5px] font-mono-code text-slate-500 truncate">
                            {sk.storagePath ?? 'APK'} · {sk.boardId}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              requestLoadRecent(sk);
                              setActiveModal(null);
                            }}
                            className="px-2.5 py-1 rounded bg-teal-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            {t.openRecent}
                          </button>
                          {sk.saveLocation !== 'STORAGE_ARDUINOSIM' && (
                            <button
                              type="button"
                              onClick={() => saveSketchToStorage(sk)}
                              title={isMs ? 'Simpan ke Storan' : 'Save to Storage'}
                              className="p-1.5 rounded text-sky-500 hover:bg-sky-500/15 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => duplicateSavedSketch(sk)}
                            title="Duplicate"
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSavedSketch(sk)}
                            className="p-1.5 rounded text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Built-in Examples */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">{t.examples}</h3>
                  <div className="flex gap-1">
                    {['ALL', 'uno', 'esp32', 'mega2560'].map((bf) => (
                      <button
                        key={bf}
                        type="button"
                        onClick={() => setExampleFilterBoard(bf)}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono-code cursor-pointer ${
                          exampleFilterBoard === bf
                            ? 'bg-teal-600 text-white'
                            : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {bf.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {examples
                    .filter(
                      (ex) =>
                        exampleFilterBoard === 'ALL' ||
                        ex.boardId === exampleFilterBoard ||
                        ex.boardIds.includes(exampleFilterBoard)
                    )
                    .map((ex) => (
                      <div
                        key={ex.id}
                        className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-xs">{isMs ? ex.titleMs : ex.titleEn}</div>
                          <p className="text-[11.5px] text-slate-500 mt-0.5">
                            {isMs ? ex.descriptionMs : ex.descriptionEn}
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10.5px] font-mono-code text-slate-400">
                            {ex.boardId} · {ex.circuit.components.length} parts
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              requestLoadExample(ex);
                              setActiveModal(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
                          >
                            {t.loadExample}
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}

          {/* ================= CUSTOM COMPONENT PLUGINS ================= */}
          {state.activeModal === 'PLUGINS' && (
            <>
              <p className="text-xs text-slate-500">{t.pluginsSubtitle}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">{t.jsonLabel}</label>
                  <textarea
                    value={pluginJson}
                    onChange={(e) => setPluginJson(e.target.value)}
                    rows={12}
                    spellCheck={false}
                    className="w-full p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">{t.svgLabel}</label>
                  <textarea
                    value={pluginSvg}
                    onChange={(e) => setPluginSvg(e.target.value)}
                    rows={12}
                    spellCheck={false}
                    className="w-full p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                  />
                </div>
              </div>

              {pluginFeedback && (
                <div
                  className={`px-3 py-2 rounded-lg text-xs flex items-center gap-2 ${
                    pluginFeedback.ok
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-rose-500/15 text-rose-500'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{pluginFeedback.msg}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const res = registerCustomPlugin(pluginJson, pluginSvg);
                  if (res.ok) {
                    setPluginFeedback({ ok: true, msg: `${t.pluginAdded} (${res.def.name})` });
                  } else {
                    setPluginFeedback({ ok: false, msg: `${t.pluginError} ${res.error}` });
                  }
                }}
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
              >
                {t.registerPlugin}
              </button>

              {state.definitions.some((d) => d.isCustomPlugin) && (
                <div className="space-y-2 pt-2 border-t border-[var(--ide-border-subtle)]">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {isMs ? 'Plugin Terdaftar' : 'Registered Plugins'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {state.definitions
                      .filter((d) => d.isCustomPlugin)
                      .map((pl) => (
                        <div
                          key={pl.id}
                          className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-xs truncate">
                              {isMs ? pl.nameMs : pl.name}
                            </div>
                            <div className="text-[10.5px] font-mono-code text-slate-500 truncate">
                              {pl.id} · {pl.pins.length} pins
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteCustomPlugin(pl.id)}
                            className="p-1.5 rounded text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ================= SETTINGS & UPDATES ================= */}
          {state.activeModal === 'SETTINGS' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                  <div className="text-xs font-semibold">{t.language}</div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['ms', 'Bahasa Melayu'],
                        ['en', 'English'],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setLang(code)}
                        className={`flex-1 min-w-[110px] min-h-8 py-1.5 px-2 rounded-lg text-xs font-semibold text-center leading-tight cursor-pointer ${
                          state.lang === code
                            ? 'bg-teal-600 text-white'
                            : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                  <div className="text-xs font-semibold">{t.theme}</div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['DARK', t.dark],
                        ['LIGHT', t.light],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setTheme(mode)}
                        className={`flex-1 min-w-[110px] min-h-8 py-1.5 px-2 rounded-lg text-xs font-semibold text-center leading-tight cursor-pointer ${
                          state.theme === mode
                            ? 'bg-[var(--ide-accent)] text-white'
                            : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                  <div className="text-xs font-semibold">
                    {t.fontSize}: {state.fontSize}px
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={20}
                    value={state.fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    className="w-full accent-teal-500"
                  />
                </div>

                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                  <div className="text-xs font-semibold">{t.layoutMode}</div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['AUTO', t.autoLayoutMode],
                        ['TABLET', t.tabletMode],
                        ['PHONE', t.phoneMode],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setLayoutMode(mode)}
                        className={`flex-1 min-w-[96px] min-h-8 py-1.5 px-2 rounded-lg text-xs font-semibold text-center leading-tight cursor-pointer ${
                          state.layoutMode === mode
                            ? 'bg-teal-600 text-white'
                            : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2 sm:col-span-2">
                  <div className="text-xs font-semibold">
                    {isMs ? 'Warna Breadboard Simulator' : 'Simulator Breadboard Color'}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {BREADBOARD_COLOR_OPTIONS.map((opt) => {
                      const active = state.breadboardColor === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setBreadboardColor(opt.id)}
                          className={`min-h-8 py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 text-center leading-tight cursor-pointer border ${
                            active
                              ? 'bg-teal-600 border-teal-500 text-white'
                              : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-slate-500/50 shrink-0"
                            style={{ backgroundColor: opt.swatchHex }}
                          />
                          <span>{isMs ? opt.labelMs : opt.labelEn}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <EditorAndAutoSaveSettings />

              <label className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between cursor-pointer">
                <span className="text-xs font-semibold">{t.buzzerSound}</span>
                <input
                  type="checkbox"
                  checked={state.buzzerAudio}
                  onChange={(e) => setBuzzerAudio(e.target.checked)}
                  className="w-4 h-4 accent-teal-500"
                />
              </label>

              <label
                data-no-click-sfx="true"
                className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between cursor-pointer"
              >
                <span className="text-xs font-semibold">{t.tactileSound}</span>
                <input
                  type="checkbox"
                  data-no-click-sfx="true"
                  checked={state.soundEffectsEnabled}
                  onChange={(e) => setSoundEffectsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-teal-500"
                />
              </label>

              {/* GitHub Update Checker */}
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">
                    {isMs ? 'Kemas Kini GitHub Releases' : 'GitHub Releases Update'}
                  </span>
                  <span className="text-[11px] font-mono-code text-slate-500">
                    v{state.installedVersionName}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    onBlur={() => setGithubRepo(repoInput)}
                    placeholder={DEFAULT_GITHUB_REPO}
                    className="flex-1 h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                  />
                  {repoInput.trim() !== DEFAULT_GITHUB_REPO && (
                    <button
                      type="button"
                      onClick={() => {
                        setRepoInput(DEFAULT_GITHUB_REPO);
                        setGithubRepo(DEFAULT_GITHUB_REPO);
                        void checkForAppUpdates(DEFAULT_GITHUB_REPO);
                      }}
                      className="h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-medium hover:border-teal-500 cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={state.updateChecking}
                    onClick={() => {
                      setGithubRepo(repoInput);
                      void checkForAppUpdates(repoInput);
                    }}
                    className="h-8 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${state.updateChecking ? 'animate-spin' : ''}`} />
                    <span>
                      {state.updateChecking
                        ? isMs
                          ? 'Menyemak...'
                          : 'Checking...'
                        : isMs
                        ? 'Semak'
                        : 'Check'}
                    </span>
                  </button>
                </div>

                {state.updateError && (
                  <p className="text-xs text-rose-500">{state.updateError}</p>
                )}

                {state.updateInfo && (
                  <div className="p-2.5 rounded-lg bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] space-y-2 text-xs">
                    <div className="font-semibold flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {state.updateInfo.hasUpdate
                          ? `${isMs ? 'Versi baharu tersedia' : 'Update available'}: ${state.updateInfo.latestTag}${state.updateInfo.latestVersionCode ? ` · Build ${state.updateInfo.latestVersionCode}` : ''}`
                          : `${isMs ? 'Anda menggunakan versi terkini' : 'You are on the latest version'} (${state.updateInfo.latestTag}${state.updateInfo.latestVersionCode ? ` · Build ${state.updateInfo.latestVersionCode}` : ''})`}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {state.updateInfo.checkedAt && (
                          <span className="text-[10px] font-mono-code text-slate-400">
                            {new Date(state.updateInfo.checkedAt).toLocaleTimeString()}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveModal(null);
                            openMainMenuSection('UPDATES');
                          }}
                          className="text-[11px] text-teal-500 hover:underline font-semibold cursor-pointer"
                        >
                          {isMs ? 'Lihat Apa Yang Baharu →' : "View What's New →"}
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const matchingLocalLog = VERSION_CHANGELOG.find(
                        (c) =>
                          c.version === state.updateInfo?.latestVersionName ||
                          c.version === state.installedVersionName
                      );
                      const rawFallback = extractWhatNewBullets(state.updateInfo.releaseNotes);
                      const relBullets =
                        state.updateInfo.newerReleases && state.updateInfo.newerReleases.length > 0
                          ? state.updateInfo.newerReleases.flatMap((rel) =>
                              extractWhatNewBullets(rel.notes).map((line) => `${rel.tag}: ${line}`)
                            )
                          : rawFallback.length > 0
                          ? rawFallback
                          : matchingLocalLog
                          ? isMs
                            ? matchingLocalLog.highlightsMs
                            : matchingLocalLog.highlightsEn
                          : [];
                      const commits = state.updateInfo.recentCommits ?? [];
                      if (relBullets.length === 0 && commits.length === 0) return null;
                      return (
                        <div className="p-2 rounded bg-[var(--ide-editor-bg)] border border-[var(--ide-border-subtle)] space-y-1.5">
                          <div className="font-semibold text-[11px] text-emerald-500 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {isMs
                                ? 'Apa Yang Baharu dalam Kemaskini Terbaru:'
                                : "What's New in the Latest Update:"}
                            </span>
                          </div>
                          {relBullets.length > 0 && (
                            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                              {relBullets.slice(0, 6).map((b, i) => (
                                <li key={i}>{b}</li>
                              ))}
                            </ul>
                          )}
                          {commits.length > 0 && (
                            <div className="space-y-0.5 pt-1 border-t border-[var(--ide-border-subtle)]">
                              <div className="text-[10.5px] font-semibold text-slate-500">
                                {isMs ? 'Perubahan Komit Terbaru:' : 'Latest Commits:'}
                              </div>
                              {commits.slice(0, 5).map((c) => (
                                <div
                                  key={c.sha}
                                  className="text-[10.5px] font-mono-code text-slate-500 dark:text-slate-300 truncate"
                                >
                                  <span className="text-teal-500">{c.sha}</span> · {c.message}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <ReleaseDownloadControls updateInfo={state.updateInfo} isMs={isMs} compact />
                  </div>
                )}
              </div>

              {/* Engine Architecture Info */}
              <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1">
                <div className="text-xs font-bold">{t.archTitle}</div>
                <p className="text-xs text-slate-500 leading-relaxed">{t.archSummary}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
