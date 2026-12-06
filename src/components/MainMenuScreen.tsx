import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  CopyPlus,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Folder,
  FolderCheck,
  FolderInput,
  Github,
  History,
  Layers,
  Menu,
  MoreVertical,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ANDROID_STORAGE_PATH } from '../data/deviceStorageFolder';
import { BUILTIN_EXAMPLES, getExamplesForBoard } from '../data/builtinExamples';
import {
  INSTALLED_VERSION_CODE,
  VERSION_CHANGELOG,
} from '../data/appUpdateChecker';
import {
  listRepoSketchFiles,
  type GithubRepoFileItem,
} from '../data/githubClient';
import { useIde } from '../state/useIdeStore';
import type { BoardDefinition, MainMenuSection, SavedSketch } from '../types/models';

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

export const MainMenuScreen: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    setActiveScreen,
    setMainMenuSection,
    storageFolderLinked,
    connectPhoneStorageFolder,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
    saveSketchToStorage,
    exportSketchToDeviceStorage,
    duplicateSimulator,
    duplicateSavedSketch,
    deleteSavedSketch,
    exportCurrentSketchZip,
    importSimulatorFile,
    requestLoadExample,
    requestLoadRecent,
    requestCreateNewSketch,
    registerCustomPlugin,
    deleteCustomPlugin,
    setLang,
    setTheme,
    setFontSize,
    setLayoutMode,
    setBuzzerAudio,
    setGithubRepo,
    checkForAppUpdates,
    connectGithub,
    disconnectGithub,
    setGithubUploadTarget,
    createGithubRepo,
    uploadSketchInoToGithub,
    importInoFromGithub,
  } = useIde();

  const isMs = state.lang === 'ms';

  // Top-right hamburger drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);

  // FILES section state
  const [newName, setNewName] = useState('');
  const [fileSearch, setFileSearch] = useState('');
  const [fileFilter, setFileFilter] = useState<'ALL' | 'STORAGE' | 'APK'>('ALL');
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const listMenuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openRowMenuId) return;
    const onDocPointerDown = (e: MouseEvent) => {
      if (listMenuContainerRef.current && !listMenuContainerRef.current.contains(e.target as Node)) {
        setOpenRowMenuId(null);
        setConfirmDeleteId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenRowMenuId(null);
        setConfirmDeleteId(null);
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openRowMenuId]);

  // EXAMPLES section state
  const [exFamilyFilter, setExFamilyFilter] = useState<'ALL' | 'arduino' | 'esp' | 'arm_rp'>('ALL');
  const [exBoardSearch, setExBoardSearch] = useState('');
  const [selectedExampleBoardId, setSelectedExampleBoardId] = useState<string>(state.selectedBoardId);
  const [previewExampleId, setPreviewExampleId] = useState<string | null>(null);

  // GITHUB section state
  const [patInput, setPatInput] = useState(state.githubAuth.token);
  const [showPat, setShowPat] = useState(false);
  const [rememberPat, setRememberPat] = useState(state.githubAuth.rememberToken);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [showCreateRepo, setShowCreateRepo] = useState(false);
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoPrivate, setNewRepoPrivate] = useState(false);

  const [uploadSourceId, setUploadSourceId] = useState<string>('CURRENT');
  const [uploadMode, setUploadMode] = useState<'SINGLE_INO' | 'ALL_WITH_CIRCUIT'>('SINGLE_INO');
  const [selectedFileToUpload, setSelectedFileToUpload] = useState<string>(
    state.files[0]?.name ?? 'sketch.ino'
  );
  const [targetFolder, setTargetFolder] = useState(
    `sketches/${state.sketchName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'ArduinoSim'}`
  );
  const [commitMessage, setCommitMessage] = useState('');

  const [browsePath, setBrowsePath] = useState('');
  const [browseItems, setBrowseItems] = useState<GithubRepoFileItem[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);

  // UPDATES section state
  const [repoInput, setRepoInput] = useState(state.githubRepo);

  // PLUGINS section state
  const [pluginJson, setPluginJson] = useState(DEFAULT_PLUGIN_JSON);
  const [pluginSvg, setPluginSvg] = useState(DEFAULT_PLUGIN_SVG);
  const [pluginFeedback, setPluginFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [state.githubAuth.user?.avatarUrl]);

  useEffect(() => {
    const srcSketch =
      uploadSourceId === 'CURRENT'
        ? null
        : state.savedSketches.find((s) => s.id === uploadSourceId) ?? null;
    const files = srcSketch ? srcSketch.files : state.files;
    const baseTitle = srcSketch ? srcSketch.name : state.sketchName;
    const primary = files.find((f) => /\.ino$/i.test(f.name)) ?? files[0];
    if (primary) {
      setSelectedFileToUpload(primary.name);
    }
    setTargetFolder(`sketches/${baseTitle.replace(/[^a-zA-Z0-9_-]/g, '_') || 'ArduinoSim'}`);
  }, [uploadSourceId, state.savedSketches, state.files, state.sketchName]);

  const savedActiveList = useMemo(
    () => state.savedSketches.filter((s) => s.saveLocation !== 'UNSAVED_DISCARDED'),
    [state.savedSketches]
  );

  const filteredSavedSketches = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return savedActiveList.filter((sk) => {
      if (fileFilter === 'STORAGE' && sk.saveLocation !== 'STORAGE_ARDUINOSIM') return false;
      if (fileFilter === 'APK' && sk.saveLocation !== 'APK') return false;
      if (!q) return true;
      const bName = state.boards.find((b) => b.id === sk.boardId)?.name ?? sk.boardId;
      return (
        sk.name.toLowerCase().includes(q) ||
        bName.toLowerCase().includes(q) ||
        sk.files.some((f) => f.name.toLowerCase().includes(q))
      );
    });
  }, [savedActiveList, fileFilter, fileSearch, state.boards]);

  const filteredBoards = useMemo(() => {
    const q = exBoardSearch.trim().toLowerCase();
    return state.boards.filter((b) => {
      if (exFamilyFilter === 'arduino' && b.family !== 'avr' && !b.id.startsWith('uno') && b.id !== 'due' && b.id !== 'giga_r1_wifi') {
        return false;
      }
      if (exFamilyFilter === 'esp' && b.family !== 'esp32' && b.family !== 'esp8266') {
        return false;
      }
      if (exFamilyFilter === 'arm_rp' && b.family !== 'rp2040' && b.family !== 'arm') {
        return false;
      }
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.mcu.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
      );
    });
  }, [state.boards, exFamilyFilter, exBoardSearch]);

  const chosenExampleBoard: BoardDefinition = useMemo(
    () => state.boards.find((b) => b.id === selectedExampleBoardId) ?? selectedBoard,
    [state.boards, selectedExampleBoardId, selectedBoard]
  );

  const chosenBoardExamples = useMemo(
    () => getExamplesForBoard(chosenExampleBoard),
    [chosenExampleBoard]
  );

  const customPlugins = useMemo(
    () => state.definitions.filter((d) => d.isCustomPlugin),
    [state.definitions]
  );

  const activeUploadSourceSketch: SavedSketch | undefined = useMemo(
    () =>
      uploadSourceId === 'CURRENT'
        ? undefined
        : state.savedSketches.find((s) => s.id === uploadSourceId),
    [uploadSourceId, state.savedSketches]
  );

  const activeUploadSourceFiles = activeUploadSourceSketch
    ? activeUploadSourceSketch.files
    : state.files;

  const sectionTitle = useMemo(() => {
    switch (state.mainMenuSection) {
      case 'FILES':
        return isMs ? 'Fail Simulator' : 'Simulator Files';
      case 'EXAMPLES':
        return isMs ? 'Example Board & Komponen' : 'Board & Component Examples';
      case 'GITHUB':
        return isMs ? 'Akaun GitHub & Muat Naik .ino' : 'GitHub Account & .ino Upload';
      case 'UPDATES':
        return isMs ? 'Maklumat Update Mengikut Version' : 'Version Update Info';
      case 'PLUGINS':
        return isMs ? 'Plugin Komponen' : 'Component Plugins';
      case 'SETTINGS':
        return isMs ? 'Tetapan Studio' : 'Studio Settings';
    }
  }, [state.mainMenuSection, isMs]);

  const loadGithubFolder = async (folder = browsePath) => {
    const repo = state.githubAuth.selectedRepo;
    if (!repo) return;
    setBrowseLoading(true);
    setBrowseError(null);
    try {
      const items = await listRepoSketchFiles(
        state.githubAuth.token,
        repo,
        state.githubAuth.branch || 'main',
        folder
      );
      setBrowseItems(items);
      setBrowsePath(folder);
    } catch (err) {
      setBrowseError(err instanceof Error ? err.message : 'Gagal membaca repo GitHub.');
    } finally {
      setBrowseLoading(false);
    }
  };

  const navItems: Array<{
    id: MainMenuSection;
    label: string;
    detail: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'FILES',
      label: isMs ? 'Simpanan Simulator' : 'Simulator Files',
      detail: `${savedActiveList.length}`,
      icon: Folder,
    },
    {
      id: 'EXAMPLES',
      label: 'Example',
      detail: `${state.boards.length} boards`,
      icon: BookOpen,
    },
    {
      id: 'GITHUB',
      label: 'GitHub',
      detail: state.githubAuth.user ? `@${state.githubAuth.user.login}` : isMs ? 'Belum sambung' : 'Not linked',
      icon: Github,
    },
    {
      id: 'PLUGINS',
      label: 'Plugins',
      detail: `${customPlugins.length}`,
      icon: Puzzle,
    },
    {
      id: 'UPDATES',
      label: isMs ? 'Maklumat Update' : 'Update Info',
      detail: `v${state.installedVersionName}`,
      icon: History,
    },
    {
      id: 'SETTINGS',
      label: 'Settings',
      detail: state.theme === 'BLACK_RED' ? 'Hitam/Merah' : state.theme === 'DARK' ? 'Gelap' : 'Cerah',
      icon: Settings,
    },
  ];

  const resolveBoardName = (boardId: string) =>
    state.boards.find((b) => b.id === boardId)?.name ?? boardId;

  const resolveComponentLabel = (defId: string) => {
    const def = state.definitions.find((d) => d.id === defId);
    if (!def) return defId;
    return isMs ? def.nameMs || def.name : def.name;
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--ide-app-bg)] text-slate-900 dark:text-slate-100">
      {/* Top Main Menu Header with Top-Right Three-Line Hamburger Button */}
      <header className="shrink-0 h-14 px-3 sm:px-5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-3 select-none">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-rose-600 to-red-700 flex items-center justify-center text-white shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm sm:text-base tracking-tight truncate">
                {t.appName}
              </span>
              <span className="text-xs font-mono-code text-slate-500 tabular-nums hidden sm:inline">
                v{state.installedVersionName}
              </span>
            </div>
            <div className="text-xs text-slate-500 truncate">{sectionTitle}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveScreen('IDE')}
            className="h-9 px-3 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{isMs ? 'Buka Editor' : 'Open Editor'}</span>
          </button>

          {/* Three-Line Menu Button (Garis Tiga di Atas Kanan) */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={isMs ? 'Buka menu garis tiga' : 'Open menu'}
            title={isMs ? 'Menu: Settings, Update, Plugins, GitHub & Example' : 'Menu: Settings, Updates, Plugins, GitHub & Examples'}
            className="h-10 w-10 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-6xl mx-auto p-3 sm:p-5 space-y-5">
          {/* ================= SECTION: FILES (SIMULATOR SAVES) ================= */}
          {state.mainMenuSection === 'FILES' && (
            <>
              {/* Current Active Session Card */}
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {isMs ? 'Sesi Simulator Semasa' : 'Active Simulator Session'}
                  </div>
                  <h1 className="text-lg font-bold truncate">
                    {state.sketchName}
                    {state.hasUnsaved ? '*' : ''}
                  </h1>
                  <div className="text-xs font-mono-code text-slate-500 tabular-nums flex flex-wrap gap-x-2 gap-y-0.5">
                    <span>{selectedBoard.name}</span>
                    <span>·</span>
                    <span>
                      {state.files.length} {isMs ? 'fail kod' : 'code files'}
                    </span>
                    <span>·</span>
                    <span>
                      {state.components.length} {isMs ? 'komponen' : 'components'}
                    </span>
                    <span>·</span>
                    <span>
                      {state.wires.length} {isMs ? 'wayar' : 'wires'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveScreen('IDE')}
                    className="h-9 px-3.5 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Teruskan Simulator' : 'Resume Workspace'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => saveSimulatorToStorageFolder()}
                    className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-sky-500" />
                    <span>{isMs ? 'Simpan di Storan' : 'Save to Storage'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportSketchToDeviceStorage()}
                    className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{isMs ? 'Muat Turun Fail Storan' : 'Save File to Disk'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateSimulator()}
                    className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    <span>Duplicate</span>
                  </button>
                </div>
              </section>

              {/* Create New & Import Bar */}
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={isMs ? 'Nama projek simulator baharu (cth: RobotUltrasonik)' : 'New simulator project name...'}
                    className="flex-1 h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-mono-code"
                  />
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        requestCreateNewSketch(newName || (isMs ? 'ProjekBaru' : 'NewProject'));
                        setNewName('');
                      }}
                      className="h-9 px-3.5 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Fail Simulator Baru' : 'New Simulator'}</span>
                    </button>

                    <input
                      ref={importInputRef}
                      type="file"
                      accept=".zip,.json,.arduinosim.json,.ino,.cpp,.c,.h,.py"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        await importSimulatorFile(file);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <FolderInput className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Import (.ino / .zip / .json)' : 'Import (.ino / .zip / .json)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void exportCurrentSketchZip()}
                      className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ZIP</span>
                    </button>
                  </div>
                </div>

                {/* Search & Location Filter */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-[var(--ide-border-subtle)]">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder={isMs ? 'Cari fail simulator atau board...' : 'Search saved simulator files or board...'}
                      className="w-full h-9 pl-9 pr-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(
                      [
                        ['ALL', isMs ? 'Semua' : 'All'],
                        ['STORAGE', isMs ? 'Storan (Android/ArduinoSim Droid)' : 'Storage (Android/ArduinoSim Droid)'],
                        ['APK', isMs ? 'Dalam App' : 'App Storage'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setFileFilter(id)}
                        className={`h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                          fileFilter === id
                            ? 'bg-[var(--ide-accent)] text-white'
                            : 'border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Android/ArduinoSim Droid Storage Folder Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[var(--ide-border-subtle)] text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {storageFolderLinked ? (
                      <FolderCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <Folder className="w-4 h-4 text-sky-500 shrink-0" />
                    )}
                    <span className="font-semibold shrink-0">
                      {isMs ? 'Folder Storan Telefon:' : 'Phone Storage Folder:'}
                    </span>
                    <span className="font-mono-code text-slate-500 dark:text-slate-300 truncate">
                      {ANDROID_STORAGE_PATH}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void connectPhoneStorageFolder()}
                    className="h-8 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-sky-500 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Folder className="w-3.5 h-3.5 text-sky-500" />
                    <span>
                      {storageFolderLinked
                        ? isMs
                          ? 'Folder Telefon Aktif'
                          : 'Phone Folder Linked'
                        : isMs
                        ? 'Buat / Sambung Folder Telefon'
                        : 'Create / Link Phone Folder'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Saved Simulator Files Full-Width Vertical List ("Tersenarai Memanjang") */}
              <section ref={listMenuContainerRef} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">
                    {isMs ? 'Senarai Fail Simulator' : 'Simulator Files'}
                  </h2>
                  <span className="text-xs font-mono-code text-slate-500 tabular-nums">
                    {filteredSavedSketches.length} {isMs ? 'fail' : 'files'}
                  </span>
                </div>

                {filteredSavedSketches.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-8 text-center space-y-3">
                    <Folder className="w-9 h-9 text-slate-400 mx-auto" />
                    <div className="space-y-1">
                      <div className="text-sm font-semibold">
                        {isMs ? 'Tiada fail simulator disimpan lagi' : 'No saved simulator files yet'}
                      </div>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        {isMs
                          ? `Simpan sesi semasa ke folder ${ANDROID_STORAGE_PATH}, import fail .ino / .arduinosim.json, atau buka contoh sedia ada mengikut board.`
                          : `Save your current session to ${ANDROID_STORAGE_PATH}, import a .ino / .arduinosim.json file, or start from a board example.`}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => saveSimulatorToStorageFolder()}
                        className="h-9 px-3.5 rounded-lg bg-[var(--ide-accent)] text-white text-xs font-semibold cursor-pointer"
                      >
                        {isMs ? 'Simpan Sesi Semasa' : 'Save Current Session'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMainMenuSection('EXAMPLES')}
                        className="h-9 px-3.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold cursor-pointer"
                      >
                        {isMs ? 'Lihat Example Board' : 'Browse Board Examples'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {filteredSavedSketches.map((sk) => {
                      const isMenuOpen = openRowMenuId === sk.id;
                      const isConfirmingDelete = confirmDeleteId === sk.id;
                      const formattedDate = new Date(sk.updatedAt).toLocaleString();
                      return (
                        <div
                          key={sk.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setOpenRowMenuId(null);
                            setConfirmDeleteId(null);
                            requestLoadRecent(sk);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              requestLoadRecent(sk);
                            }
                          }}
                          className="relative w-full rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group"
                        >
                          {/* Left: Simulator Icon + Details */}
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="w-10 h-10 rounded-lg bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] group-hover:border-[var(--ide-accent)] flex items-center justify-center shrink-0">
                              <FileCode2 className="w-5 h-5 text-[var(--ide-accent)]" />
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <h3 className="font-bold text-sm truncate group-hover:text-[var(--ide-accent)] transition-colors">
                                  {sk.name}
                                </h3>
                                <span className="text-[11px] font-mono-code text-slate-500 shrink-0">
                                  {sk.saveLocation === 'STORAGE_ARDUINOSIM'
                                    ? ANDROID_STORAGE_PATH
                                    : isMs
                                    ? 'Dalam App'
                                    : 'App'}
                                </span>
                              </div>
                              <div className="text-xs font-mono-code text-slate-500 tabular-nums truncate">
                                {resolveBoardName(sk.boardId)} · {sk.files.length} {isMs ? 'fail' : 'files'} ·{' '}
                                {sk.circuit.components.length} {isMs ? 'komponen' : 'parts'} ·{' '}
                                {sk.circuit.wires.length} {isMs ? 'wayar' : 'wires'}
                              </div>
                              <div className="text-[11px] font-mono-code text-slate-400 tabular-nums truncate">
                                {sk.storagePath ? `${sk.storagePath} · ` : ''}
                                {formattedDate}
                              </div>
                            </div>
                          </div>

                          {/* Top-Right Three-Dot Menu Button (Titik Tiga) */}
                          <div
                            className="relative self-start shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              aria-label={isMs ? 'Menu pilihan simulator' : 'Simulator options menu'}
                              title={isMs ? 'Pilihan: Simpan di storan, Duplicate, Padam' : 'Options: Save to storage, Duplicate, Delete'}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(null);
                                setOpenRowMenuId((prev) => (prev === sk.id ? null : sk.id));
                              }}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {isMenuOpen && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-0 top-9 z-40 w-60 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl py-1.5 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    if (sk.saveLocation !== 'STORAGE_ARDUINOSIM') {
                                      saveSketchToStorage(sk);
                                    } else {
                                      void exportSketchToDeviceStorage(sk);
                                    }
                                  }}
                                  className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
                                >
                                  <Save className="w-4 h-4 text-sky-500 shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold">
                                      {isMs ? 'Simpan di Storan' : 'Save to Storage'}
                                    </div>
                                    <div className="text-[10.5px] font-mono-code text-slate-400 truncate">
                                      {ANDROID_STORAGE_PATH}
                                    </div>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    duplicateSavedSketch(sk);
                                  }}
                                  className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
                                >
                                  <CopyPlus className="w-4 h-4 text-slate-500 shrink-0" />
                                  <span className="font-semibold">Duplicate</span>
                                </button>

                                <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

                                {isConfirmingDelete ? (
                                  <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        deleteSavedSketch(sk);
                                        setConfirmDeleteId(null);
                                        setOpenRowMenuId(null);
                                      }}
                                      className="flex-1 h-7 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                                    >
                                      {isMs ? 'Sah Padam' : 'Confirm Delete'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2.5 h-7 rounded-md border border-[var(--ide-border-subtle)] text-xs cursor-pointer"
                                    >
                                      {isMs ? 'Batal' : 'Cancel'}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(sk.id)}
                                    className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-rose-500/15 text-rose-500 text-left cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4 shrink-0" />
                                    <span className="font-semibold">{isMs ? 'Padam' : 'Delete'}</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Discarded / Unsaved Sessions Recovery */}
              {state.discardedUnsavedSketches.length > 0 && (
                <section className="space-y-2 pt-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    {isMs ? 'Sesi Draf Belum Disimpan' : 'Unsaved Draft Sessions'}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {state.discardedUnsavedSketches.map((sk) => (
                      <div
                        key={sk.id}
                        className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{sk.name}</div>
                          <div className="text-[11px] font-mono-code text-slate-500 tabular-nums">
                            {resolveBoardName(sk.boardId)} · {new Date(sk.updatedAt).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => requestLoadRecent(sk)}
                            className="h-8 px-2.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            {isMs ? 'Pulih' : 'Restore'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSavedSketch(sk)}
                            className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-500/15 flex items-center justify-center cursor-pointer"
                            aria-label={isMs ? 'Padam' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Quick shortcuts into top-right menu sections */}
              <section className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
                {(
                  [
                    ['EXAMPLES', 'Example', BookOpen, isMs ? 'Pilih board & komponen' : 'Board & component demos'],
                    ['GITHUB', 'GitHub', Github, isMs ? 'Muat naik fail .ino' : 'Upload .ino sketches'],
                    ['PLUGINS', 'Plugins', Puzzle, isMs ? 'Komponen tersuai JSON/SVG' : 'Custom JSON/SVG parts'],
                    ['UPDATES', isMs ? 'Maklumat Update' : 'Updates', History, `Versi v${state.installedVersionName}`],
                    ['SETTINGS', 'Settings', Settings, isMs ? 'Tema, bahasa & susun atur' : 'Theme, language & layout'],
                  ] as const
                ).map(([sec, label, Icon, desc]) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setMainMenuSection(sec)}
                    className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] p-3 text-left space-y-1 cursor-pointer transition-colors"
                  >
                    <Icon className="w-4 h-4 text-[var(--ide-accent)]" />
                    <div className="text-xs font-bold">{label}</div>
                    <div className="text-[11px] text-slate-500 truncate">{desc}</div>
                  </button>
                ))}
              </section>
            </>
          )}

          {/* ================= SECTION: EXAMPLES (BOARD PICKER -> COMPONENT EXAMPLES) ================= */}
          {state.mainMenuSection === 'EXAMPLES' && (
            <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-4 items-start">
              {/* Step 1: Board Choice Column */}
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">
                    {isMs ? '1. Pilih Board' : '1. Choose a Board'}
                  </h2>
                  <span className="text-xs font-mono-code text-slate-500 tabular-nums">
                    {filteredBoards.length} boards
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={exBoardSearch}
                    onChange={(e) => setExBoardSearch(e.target.value)}
                    placeholder={isMs ? 'Cari Uno, ESP32, Pico...' : 'Search Uno, ESP32, Pico...'}
                    className="w-full h-8 pl-8 pr-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['ALL', isMs ? 'Semua' : 'All'],
                      ['arduino', 'Arduino'],
                      ['esp', 'ESP32 / 8266'],
                      ['arm_rp', 'Pico / ARM'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setExFamilyFilter(id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        exFamilyFilter === id
                          ? 'bg-[var(--ide-accent)] text-white'
                          : 'border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="max-h-[420px] lg:max-h-[540px] overflow-y-auto space-y-1.5 pr-1">
                  {filteredBoards.map((b) => {
                    const isSelected = chosenExampleBoard.id === b.id;
                    const count = getExamplesForBoard(b).length;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedExampleBoardId(b.id)}
                        className={`w-full p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[var(--ide-accent)] bg-[var(--ide-accent)]/12'
                            : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-slate-400 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">{b.name}</span>
                          <span className="text-[11px] font-mono-code text-slate-500 shrink-0 tabular-nums">
                            {count} {isMs ? 'contoh' : 'ex'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono-code text-slate-500 mt-0.5 tabular-nums truncate">
                          {b.mcu} · {b.voltage}V · {Math.round(b.clockHz / 1e6)}MHz
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Step 2: Component Usage Examples for Selected Board */}
              <section className="space-y-3 min-w-0">
                <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500">
                      {isMs ? '2. Contoh Penggunaan Komponen untuk:' : '2. Component Usage Examples for:'}
                    </div>
                    <h2 className="text-base font-bold truncate">{chosenExampleBoard.name}</h2>
                    <div className="text-xs font-mono-code text-slate-500 tabular-nums mt-0.5">
                      {chosenExampleBoard.mcu} · {chosenExampleBoard.digitalPins.length} Digital ·{' '}
                      {chosenExampleBoard.analogPins.length} Analog · {chosenExampleBoard.pwmPins.length} PWM
                    </div>
                  </div>
                  <div className="text-xs font-mono-code text-slate-500 shrink-0 tabular-nums">
                    {chosenBoardExamples.length} {isMs ? 'contoh komponen' : 'examples'}
                  </div>
                </div>

                {chosenBoardExamples.length === 0 ? (
                  <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-6 text-center space-y-2">
                    <Layers className="w-8 h-8 text-slate-400 mx-auto" />
                    <div className="text-xs text-slate-500">
                      {isMs
                        ? 'Tiada contoh khusus dipetakan, pilih mana-mana contoh asas di bawah.'
                        : 'No specific examples mapped; load a starter sketch.'}
                    </div>
                    <button
                      type="button"
                      onClick={() => requestLoadExample(BUILTIN_EXAMPLES[0], chosenExampleBoard.id)}
                      className="h-8 px-3 rounded-lg bg-[var(--ide-accent)] text-white text-xs font-semibold cursor-pointer"
                    >
                      {isMs ? 'Buka Blink LED pada Board Ini' : 'Open LED Blink on This Board'}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {chosenBoardExamples.map((ex) => {
                      const componentNames = Array.from(
                        new Set(ex.circuit.components.map((c) => resolveComponentLabel(c.defId)))
                      );
                      const showCode = previewExampleId === ex.id;
                      return (
                        <div
                          key={ex.id}
                          className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-2">
                            <h3 className="font-bold text-sm">
                              {isMs ? ex.titleMs : ex.titleEn}
                            </h3>
                            <p className="text-xs text-slate-500 leading-relaxed">
                              {isMs ? ex.descriptionMs : ex.descriptionEn}
                            </p>

                            <div className="pt-1 space-y-1">
                              <div className="text-[11px] font-semibold text-slate-400">
                                {isMs ? 'Komponen digunakan:' : 'Components used:'}
                              </div>
                              <div className="text-xs font-mono-code text-slate-600 dark:text-slate-300">
                                {componentNames.length > 0
                                  ? componentNames.join(' · ')
                                  : isMs
                                  ? 'LED terbina pada board'
                                  : 'On-board LED'}
                              </div>
                              <div className="text-[11px] font-mono-code text-slate-400 tabular-nums">
                                {ex.files[0]?.name} · {ex.circuit.wires.length}{' '}
                                {isMs ? 'sambungan wayar' : 'wires'}
                              </div>
                            </div>

                            {showCode && ex.files[0] && (
                              <pre className="mt-2 p-2.5 rounded-lg bg-slate-950 text-emerald-300 text-[11px] font-mono-code overflow-x-auto max-h-48 leading-relaxed">
                                {ex.files[0].content}
                              </pre>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--ide-border-subtle)]">
                            <button
                              type="button"
                              onClick={() => setPreviewExampleId(showCode ? null : ex.id)}
                              className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Code2 className="w-3.5 h-3.5" />
                              <span>{showCode ? (isMs ? 'Tutup Kod' : 'Hide Code') : (isMs ? 'Lihat Kod' : 'View Code')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => requestLoadExample(ex, chosenExampleBoard.id)}
                              className="h-8 px-3.5 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>{isMs ? 'Buka di Simulator' : 'Open in Simulator'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ================= SECTION: GITHUB (CONNECT ACCOUNT & UPLOAD .INO) ================= */}
          {state.mainMenuSection === 'GITHUB' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {/* Column 1: GitHub Account Connection */}
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Github className="w-5 h-5 text-[var(--ide-accent)]" />
                    <h2 className="text-sm font-bold">
                      {isMs ? 'Sambungan Akaun GitHub' : 'GitHub Account Connection'}
                    </h2>
                  </div>
                  {state.githubAuth.user && (
                    <span className="text-xs font-mono-code text-emerald-500">
                      {isMs ? 'Disambungkan' : 'Connected'}
                    </span>
                  )}
                </div>

                {!state.githubAuth.user ? (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {isMs
                        ? 'Sambungkan akaun GitHub anda menggunakan Personal Access Token (skop repo) untuk memuat naik fail .ino terus ke repositori anda.'
                        : 'Connect your GitHub account using a Personal Access Token (repo scope) to push .ino sketches directly to your repositories.'}
                    </p>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold">
                        GitHub Personal Access Token (PAT)
                      </label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <input
                            type={showPat ? 'text' : 'password'}
                            value={patInput}
                            onChange={(e) => setPatInput(e.target.value)}
                            placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                            className="w-full h-9 pl-3 pr-9 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPat((v) => !v)}
                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-200 cursor-pointer"
                            aria-label="Toggle token visibility"
                          >
                            {showPat ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberPat}
                        onChange={(e) => setRememberPat(e.target.checked)}
                        className="accent-teal-500"
                      />
                      <span>
                        {isMs
                          ? 'Simpan sesi token dalam storan pelayar'
                          : 'Remember token session in browser storage'}
                      </span>
                    </label>

                    {state.githubAuth.error && (
                      <div className="p-2.5 rounded-lg bg-rose-500/15 text-rose-500 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{state.githubAuth.error}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={state.githubAuth.connecting || !patInput.trim()}
                        onClick={() => void connectGithub(patInput, rememberPat)}
                        className="h-9 px-4 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Github className="w-4 h-4" />
                        <span>
                          {state.githubAuth.connecting
                            ? isMs
                              ? 'Menyambung...'
                              : 'Connecting...'
                            : isMs
                            ? 'Sambung Akaun GitHub'
                            : 'Connect GitHub Account'}
                        </span>
                      </button>

                      <a
                        href="https://github.com/settings/tokens/new?scopes=repo&description=ArduinoSim+Droid"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Cipta Token GitHub' : 'Create Token'}</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="p-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {state.githubAuth.user.avatarUrl && !avatarFailed ? (
                          <img
                            src={state.githubAuth.user.avatarUrl}
                            alt={state.githubAuth.user.login}
                            referrerPolicy="no-referrer"
                            onError={() => setAvatarFailed(true)}
                            className="w-10 h-10 rounded-full object-cover shrink-0 border border-[var(--ide-border-subtle)]"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-white shrink-0">
                            <Github className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-sm truncate">
                            {state.githubAuth.user.name || state.githubAuth.user.login}
                          </div>
                          <a
                            href={state.githubAuth.user.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-mono-code text-sky-500 hover:underline truncate block"
                          >
                            @{state.githubAuth.user.login}
                          </a>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => disconnectGithub()}
                        className="h-8 px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        {isMs ? 'Putuskan' : 'Disconnect'}
                      </button>
                    </div>

                    {/* Browse & Import .ino from GitHub Repo */}
                    <div className="space-y-2 pt-2 border-t border-[var(--ide-border-subtle)]">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold">
                          {isMs ? 'Import Fail .ino daripada Repo Terpilih' : 'Import .ino from Selected Repo'}
                        </h3>
                        <button
                          type="button"
                          disabled={browseLoading || !state.githubAuth.selectedRepo}
                          onClick={() => void loadGithubFolder('')}
                          className="h-7 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${browseLoading ? 'animate-spin' : ''}`} />
                          <span>{isMs ? 'Senarai Fail' : 'List Files'}</span>
                        </button>
                      </div>

                      {browseError && <p className="text-xs text-rose-500">{browseError}</p>}

                      {browsePath && (
                        <button
                          type="button"
                          onClick={() => {
                            const parent = browsePath.split('/').slice(0, -1).join('/');
                            void loadGithubFolder(parent);
                          }}
                          className="text-xs font-mono-code text-sky-500 hover:underline cursor-pointer"
                        >
                          ← .. ({browsePath})
                        </button>
                      )}

                      {browseItems.length > 0 && (
                        <div className="max-h-48 overflow-y-auto space-y-1">
                          {browseItems.map((item) => {
                            const isDir = item.name.endsWith('/');
                            return (
                              <div
                                key={item.sha + item.path}
                                className="px-2.5 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="font-mono-code truncate flex items-center gap-1.5">
                                  {isDir ? (
                                    <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                  ) : (
                                    <FileCode2 className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                                  )}
                                  <span className="truncate">{item.name}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isDir) {
                                      void loadGithubFolder(item.path);
                                    } else {
                                      void importInoFromGithub(
                                        state.githubAuth.selectedRepo,
                                        state.githubAuth.branch,
                                        item.path
                                      );
                                    }
                                  }}
                                  className="px-2 py-0.5 rounded bg-[var(--ide-accent)] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                                >
                                  {isDir ? (isMs ? 'Buka' : 'Open') : 'Import'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Column 2: Upload .ino File to GitHub */}
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-3.5">
                <div className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[var(--ide-accent)]" />
                  <h2 className="text-sm font-bold">
                    {isMs ? 'Muat Naik Fail .ino ke GitHub' : 'Upload .ino File to GitHub'}
                  </h2>
                </div>

                {/* Repository Selector + New Repo Inline */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold">
                      {isMs ? 'Repositori Sasaran' : 'Target Repository'}
                    </label>
                    {state.githubAuth.user && (
                      <button
                        type="button"
                        onClick={() => setShowCreateRepo((v) => !v)}
                        className="text-xs text-sky-500 hover:underline font-semibold cursor-pointer"
                      >
                        {showCreateRepo
                          ? isMs
                            ? 'Tutup'
                            : 'Close'
                          : isMs
                          ? '+ Cipta Repo Baru'
                          : '+ New Repo'}
                      </button>
                    )}
                  </div>

                  {showCreateRepo && state.githubAuth.user && (
                    <div className="p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newRepoName}
                          onChange={(e) => setNewRepoName(e.target.value)}
                          placeholder={isMs ? 'nama-repo-arduino' : 'arduino-sketches'}
                          className="flex-1 h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                        />
                        <button
                          type="button"
                          disabled={!newRepoName.trim() || state.githubAuth.connecting}
                          onClick={async () => {
                            const ok = await createGithubRepo(newRepoName, newRepoPrivate);
                            if (ok) {
                              setNewRepoName('');
                              setShowCreateRepo(false);
                            }
                          }}
                          className="h-8 px-3 rounded bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          {isMs ? 'Cipta' : 'Create'}
                        </button>
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newRepoPrivate}
                          onChange={(e) => setNewRepoPrivate(e.target.checked)}
                          className="accent-teal-500"
                        />
                        <span>{isMs ? 'Repositori peribadi (Private)' : 'Private repository'}</span>
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-2">
                    <select
                      value={state.githubAuth.selectedRepo}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = state.githubAuth.repos.find((r) => r.fullName === val);
                        setGithubUploadTarget(val, found?.defaultBranch || state.githubAuth.branch || 'main');
                      }}
                      disabled={state.githubAuth.repos.length === 0}
                      className="h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                    >
                      {state.githubAuth.repos.length === 0 ? (
                        <option value="">
                          {isMs ? '-- Sambungkan akaun dahulu --' : '-- Connect account first --'}
                        </option>
                      ) : (
                        state.githubAuth.repos.map((r) => (
                          <option key={r.fullName} value={r.fullName}>
                            {r.fullName} {r.private ? '(Private)' : ''}
                          </option>
                        ))
                      )}
                    </select>
                    <input
                      type="text"
                      value={state.githubAuth.branch}
                      onChange={(e) =>
                        setGithubUploadTarget(state.githubAuth.selectedRepo, e.target.value)
                      }
                      placeholder="main"
                      className="h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                    />
                  </div>
                </div>

                {/* Source Sketch & File Selection */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">
                    {isMs ? 'Sumber Fail Simulator' : 'Source Simulator Sketch'}
                  </label>
                  <select
                    value={uploadSourceId}
                    onChange={(e) => setUploadSourceId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                  >
                    <option value="CURRENT">
                      {isMs ? `Sesi Semasa: ${state.sketchName}` : `Current Session: ${state.sketchName}`}
                    </option>
                    {savedActiveList.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.name} ({resolveBoardName(sk.boardId)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">
                      {isMs ? 'Mod Muat Naik' : 'Upload Scope'}
                    </label>
                    <select
                      value={uploadMode}
                      onChange={(e) =>
                        setUploadMode(e.target.value as 'SINGLE_INO' | 'ALL_WITH_CIRCUIT')
                      }
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                    >
                      <option value="SINGLE_INO">
                        {isMs ? 'Satu Fail (.ino)' : 'Single .ino File'}
                      </option>
                      <option value="ALL_WITH_CIRCUIT">
                        {isMs ? 'Semua Fail + circuit.json' : 'All Files + circuit.json'}
                      </option>
                    </select>
                  </div>

                  {uploadMode === 'SINGLE_INO' && (
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">
                        {isMs ? 'Pilih Fail Kod' : 'Select Code File'}
                      </label>
                      <select
                        value={selectedFileToUpload}
                        onChange={(e) => setSelectedFileToUpload(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                      >
                        {activeUploadSourceFiles.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">
                      {isMs ? 'Folder dalam Repo' : 'Folder Path in Repo'}
                    </label>
                    <input
                      type="text"
                      value={targetFolder}
                      onChange={(e) => setTargetFolder(e.target.value)}
                      placeholder="sketches/MyProject"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Commit Message</label>
                    <input
                      type="text"
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      placeholder={`Upload ${selectedFileToUpload}`}
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                    />
                  </div>
                </div>

                {state.githubAuth.error && state.githubAuth.user && (
                  <div className="p-2.5 rounded-lg bg-rose-500/15 text-rose-500 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{state.githubAuth.error}</span>
                  </div>
                )}

                {state.githubAuth.lastUpload && (
                  <div className="p-3 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-xs space-y-1.5">
                    <div className="font-semibold text-emerald-500 flex items-center gap-1.5">
                      <Check className="w-4 h-4" />
                      <span>
                        {isMs ? 'Berjaya dimuat naik:' : 'Uploaded:'} {state.githubAuth.lastUpload.path}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <a
                        href={state.githubAuth.lastUpload.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-500 hover:underline font-semibold inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Lihat Fail .ino' : 'View .ino File'}</span>
                      </a>
                      <a
                        href={state.githubAuth.lastUpload.commitUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-500 hover:underline font-semibold inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Lihat Commit' : 'View Commit'}</span>
                      </a>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    state.githubAuth.uploading ||
                    !state.githubAuth.user ||
                    !state.githubAuth.selectedRepo
                  }
                  onClick={() =>
                    void uploadSketchInoToGithub({
                      sketch: activeUploadSourceSketch,
                      fileName: selectedFileToUpload,
                      includeAllFiles: uploadMode === 'ALL_WITH_CIRCUIT',
                      folderPath: targetFolder,
                      commitMessage,
                    })
                  }
                  className="w-full h-10 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {state.githubAuth.uploading
                      ? isMs
                        ? 'Sedang Memuat Naik...'
                        : 'Uploading...'
                      : isMs
                      ? 'Muat Naik Fail .ino ke GitHub'
                      : 'Push .ino to GitHub'}
                  </span>
                </button>
              </section>
            </div>
          )}

          {/* ================= SECTION: UPDATES BY VERSION ================= */}
          {state.mainMenuSection === 'UPDATES' && (
            <div className="space-y-4">
              {/* Installed Version & Remote Check */}
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500">
                      {isMs ? 'Versi Terpasang Semasa' : 'Currently Installed Version'}
                    </div>
                    <div className="text-lg font-bold font-mono-code tabular-nums">
                      v{state.installedVersionName} · Build {INSTALLED_VERSION_CODE}
                    </div>
                  </div>
                  <div className="flex flex-1 max-w-md gap-2">
                    <input
                      type="text"
                      value={repoInput}
                      onChange={(e) => setRepoInput(e.target.value)}
                      onBlur={() => setGithubRepo(repoInput)}
                      className="flex-1 h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                    />
                    <button
                      type="button"
                      disabled={state.updateChecking}
                      onClick={() => {
                        setGithubRepo(repoInput);
                        void checkForAppUpdates(repoInput);
                      }}
                      className="h-9 px-3.5 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${state.updateChecking ? 'animate-spin' : ''}`} />
                      <span>{isMs ? 'Semak Update' : 'Check Updates'}</span>
                    </button>
                  </div>
                </div>

                {state.updateError && (
                  <p className="text-xs text-rose-500">{state.updateError}</p>
                )}

                {state.updateInfo && (
                  <div className="p-3.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">
                        {state.updateInfo.hasUpdate
                          ? `${isMs ? 'Versi Baharu Tersedia' : 'New Version Available'}: ${state.updateInfo.latestTag}`
                          : `${isMs ? 'Anda menggunakan versi terbaru' : 'Up to date'} (${state.updateInfo.latestTag})`}
                      </span>
                      {state.updateInfo.publishedAt && (
                        <span className="font-mono-code text-slate-500 tabular-nums">
                          {new Date(state.updateInfo.publishedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>

                    {state.updateInfo.releaseNotes && (
                      <pre className="p-2.5 rounded bg-[var(--ide-editor-bg)] border border-[var(--ide-border-subtle)] font-mono-code text-[11px] whitespace-pre-wrap max-h-48 overflow-y-auto">
                        {state.updateInfo.releaseNotes}
                      </pre>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={state.updateInfo.releaseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-3 rounded-lg bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>GitHub Releases</span>
                      </a>
                      {state.updateInfo.apkDownloadUrl && (
                        <a
                          href={state.updateInfo.apkDownloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{isMs ? 'Muat Turun APK' : 'Download APK'}</span>
                        </a>
                      )}
                      {state.updateInfo.exeDownloadUrl && (
                        <a
                          href={state.updateInfo.exeDownloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{isMs ? 'Muat Turun Windows EXE' : 'Download EXE'}</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Version-by-Version Changelog History */}
              <section className="space-y-3">
                <h2 className="text-sm font-bold">
                  {isMs ? 'Maklumat Kemas Kini Mengikut Version' : 'Changelog by Version'}
                </h2>
                <div className="space-y-3">
                  {VERSION_CHANGELOG.map((entry) => {
                    const isInstalled = entry.version === state.installedVersionName;
                    return (
                      <article
                        key={entry.version}
                        className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono-code font-bold text-sm tabular-nums text-[var(--ide-accent)]">
                              v{entry.version}
                            </span>
                            <h3 className="font-bold text-sm">
                              {isMs ? entry.titleMs : entry.titleEn}
                            </h3>
                          </div>
                          <span className="text-xs font-mono-code text-slate-500 tabular-nums">
                            {entry.date}
                            {isInstalled ? ` · ${isMs ? 'Dipasang' : 'Installed'}` : ''}
                          </span>
                        </div>
                        <ul className="list-disc pl-5 space-y-1 text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
                          {(isMs ? entry.highlightsMs : entry.highlightsEn).map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      </article>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* ================= SECTION: PLUGINS ================= */}
          {state.mainMenuSection === 'PLUGINS' && (
            <div className="space-y-4">
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-3">
                <p className="text-xs text-slate-500">{t.pluginsSubtitle}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">{t.jsonLabel}</label>
                    <textarea
                      value={pluginJson}
                      onChange={(e) => setPluginJson(e.target.value)}
                      rows={11}
                      spellCheck={false}
                      className="w-full p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">{t.svgLabel}</label>
                    <textarea
                      value={pluginSvg}
                      onChange={(e) => setPluginSvg(e.target.value)}
                      rows={11}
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
                  className="h-9 px-4 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white text-xs font-semibold cursor-pointer"
                >
                  {t.registerPlugin}
                </button>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm font-bold">
                  {isMs ? 'Plugin Terdaftar' : 'Registered Plugins'} ({customPlugins.length})
                </h2>
                {customPlugins.length === 0 ? (
                  <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 text-xs text-slate-500">
                    {isMs
                      ? 'Tiada plugin komponen tersuai didaftarkan lagi.'
                      : 'No custom component plugins registered yet.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {customPlugins.map((pl) => (
                      <div
                        key={pl.id}
                        className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-xs truncate">
                            {isMs ? pl.nameMs : pl.name}
                          </div>
                          <div className="text-[11px] font-mono-code text-slate-500 truncate">
                            {pl.id} · {pl.pins.length} pins
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteCustomPlugin(pl.id)}
                          className="h-8 px-2.5 rounded-lg text-rose-500 hover:bg-rose-500/15 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isMs ? 'Padam' : 'Delete'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ================= SECTION: SETTINGS ================= */}
          {state.mainMenuSection === 'SETTINGS' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                  <div className="text-xs font-semibold">{t.language}</div>
                  <div className="flex gap-2">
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
                        className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                          state.lang === code
                            ? 'bg-[var(--ide-accent)] text-white'
                            : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                  <div className="text-xs font-semibold">{t.theme}</div>
                  <div className="flex gap-2">
                    {(
                      [
                        ['DARK', t.dark],
                        ['BLACK_RED', t.blackRed],
                        ['LIGHT', t.light],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setTheme(mode)}
                        className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                          state.theme === mode
                            ? 'bg-[var(--ide-accent)] text-white'
                            : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                  <div className="text-xs font-semibold tabular-nums">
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

                <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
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
                        className={`flex-1 min-w-[96px] py-2 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                          state.layoutMode === mode
                            ? 'bg-[var(--ide-accent)] text-white'
                            : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between cursor-pointer">
                <span className="text-xs font-semibold">{t.buzzerSound}</span>
                <input
                  type="checkbox"
                  checked={state.buzzerAudio}
                  onChange={(e) => setBuzzerAudio(e.target.checked)}
                  className="w-4 h-4 accent-teal-500"
                />
              </label>

              <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => saveSimulatorToApk()}
                  className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold cursor-pointer"
                >
                  {isMs ? 'Simpan Sesi dalam App' : 'Save Session in App'}
                </button>
                <button
                  type="button"
                  onClick={() => saveSimulatorToStorageFolder()}
                  className="h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold cursor-pointer"
                >
                  {isMs ? 'Simpan Sesi dalam Storan' : 'Save Session in Storage'}
                </button>
              </div>

              <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-1">
                <div className="text-xs font-bold">{t.archTitle}</div>
                <p className="text-xs text-slate-500 leading-relaxed">{t.archSummary}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top-Right Three-Line Slide-Over Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] h-full bg-[var(--ide-panel-surface)] border-l border-[var(--ide-border-subtle)] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-4 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between">
              <span className="font-bold text-sm">
                {isMs ? 'Menu Utama' : 'Main Menu'}
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="h-9 w-9 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 flex items-center justify-center cursor-pointer"
                aria-label={t.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = state.mainMenuSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMainMenuSection(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`w-full min-h-11 px-3 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--ide-accent)] text-white font-semibold'
                        : 'hover:bg-[var(--ide-header-surface)] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="text-xs truncate">{item.label}</span>
                    </span>
                    <span
                      className={`text-[11px] font-mono-code tabular-nums shrink-0 ${
                        active ? 'text-white/90' : 'text-slate-400'
                      }`}
                    >
                      {item.detail}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setActiveScreen('IDE');
                }}
                className="w-full h-10 rounded-lg bg-[var(--ide-accent)] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{isMs ? 'Buka Ruang Kerja Simulator' : 'Open Simulator Workspace'}</span>
              </button>
              <div className="text-center text-[11px] font-mono-code text-slate-400 tabular-nums">
                ArduinoSim Droid v{state.installedVersionName}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
