import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Clock,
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
  FolderPlus,
  Github,
  GraduationCap,
  History,
  Layers,
  ListFilter,
  Menu,
  MoreVertical,
  Play,
  Plus,
  Power,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { ANDROID_STORAGE_PATH, getElectronFs } from '../data/deviceStorageFolder';
import { getElectronOllama } from '../hardware/ollamaClient';
import { ReleaseDownloadControls } from './ReleaseDownloadControls';
import { BUILTIN_EXAMPLES, getExamplesForBoard } from '../data/builtinExamples';
import {
  compareSemVer,
  DEFAULT_GITHUB_REPO,
  extractWhatNewBullets,
  INSTALLED_VERSION_CODE,
  VERSION_CHANGELOG,
} from '../data/appUpdateChecker';
import {
  listRepoSketchFiles,
  type GithubRepoFileItem,
} from '../data/githubClient';
import { useIde } from '../state/useIdeStore';
import {
  BREADBOARD_COLOR_OPTIONS,
  type BoardDefinition,
  type BuiltInExample,
  type MainMenuSection,
  type SavedSketch,
} from '../types/models';
import { CircuitThumbnailSvg } from './CircuitThumbnailSvg';
import { EditorAndAutoSaveSettings } from './EditorAndAutoSaveSettings';

const POPULAR_TEMPLATE_IDS = [
  'blink',
  'button_debounce',
  'read_analog',
  'fade',
  'button_pullup',
  'servo_sweep',
  'dht11_reader',
  'ultrasonic_distance',
  'mic_sound_led_clap',
  'esp32_devkit_pwm_blink',
];

const BEGINNER_STARTER_IDS = new Set(['blink', 'button_debounce', 'read_analog']);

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
    returnToMainWorkspace,
    setMainMenuSection,
    setShowTeaching,
    selectBoard,
    storageFolderLinked,
    connectPhoneStorageFolder,
    saveSimulatorToApk,
    saveSimulatorToStorageFolder,
    saveSketchToStorage,
    exportSketchToDeviceStorage,
    duplicateSavedSketch,
    deleteSavedSketch,
    importSimulatorFile,
    importNativeProjectFile,
    requestLoadExample,
    requestLoadRecent,
    requestCreateNewSketch,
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
    connectGithub,
    disconnectGithub,
    setGithubUploadTarget,
    createGithubRepo,
    uploadSketchInoToGithub,
    importInoFromGithub,
    ollamaStatus,
    ollamaPowerBusy,
    toggleOllamaEnabled,
  } = useIde();

  const isMs = state.lang === 'ms';
  const isElectronExe = Boolean(getElectronOllama());

  // Top-right three-line slide-over drawer
  const [drawerOpen, setDrawerOpen] = useState(false);

  // VoltSim-style header controls
  const [searchOpen, setSearchOpen] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [fileFilter, setFileFilter] = useState<'ALL' | 'STORAGE' | 'APK'>('ALL');
  const [sortAsc, setSortAsc] = useState(false); // false = newest modified first (↑/↓)
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);

  // Multi-select mode & row 3-dot popover
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedSketchIds, setSelectedSketchIds] = useState<string[]>([]);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // "+ Create" modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newBoardId, setNewBoardId] = useState(state.selectedBoardId);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('blink');
  const [showTemplates, setShowTemplates] = useState(true);

  const popularTemplates = useMemo(
    () =>
      POPULAR_TEMPLATE_IDS.map((id) => BUILTIN_EXAMPLES.find((ex) => ex.id === id)).filter(
        (ex): ex is BuiltInExample => Boolean(ex)
      ),
    []
  );

  const selectedTemplate = useMemo(
    () =>
      selectedTemplateId === 'BLANK'
        ? null
        : popularTemplates.find((ex) => ex.id === selectedTemplateId) ?? null,
    [popularTemplates, selectedTemplateId]
  );

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const listMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const autoCheckedUpdatesRef = useRef(false);

  useEffect(() => {
    if (autoCheckedUpdatesRef.current) return;
    if (!state.updateInfo && !state.updateChecking && !state.updateError) {
      autoCheckedUpdatesRef.current = true;
      void checkForAppUpdates(undefined, { silent: true });
    }
  }, [state.updateInfo, state.updateChecking, state.updateError, checkForAppUpdates]);

  useEffect(() => {
    setNewBoardId(state.selectedBoardId);
  }, [state.selectedBoardId]);

  useEffect(() => {
    if (!createModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createModalOpen]);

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
    setRepoInput(state.githubRepo);
  }, [state.githubRepo]);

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
    const list = savedActiveList.filter((sk) => {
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
    return [...list].sort((a, b) => (sortAsc ? a.updatedAt - b.updatedAt : b.updatedAt - a.updatedAt));
  }, [savedActiveList, fileFilter, fileSearch, state.boards, sortAsc]);

  const filteredBoards = useMemo(() => {
    const q = exBoardSearch.trim().toLowerCase();
    return state.boards.filter((b) => {
      if (exFamilyFilter === 'arduino' && b.family !== 'arduino') {
        return false;
      }
      if (exFamilyFilter === 'esp' && b.family !== 'esp32' && b.id !== 'esp8266') {
        return false;
      }
      if (
        exFamilyFilter === 'arm_rp' &&
        !b.id.startsWith('pico') &&
        b.id !== 'bluepill' &&
        !b.id.startsWith('teensy') &&
        b.id !== 'due' &&
        b.id !== 'giga_r1_wifi'
      ) {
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
      label: isMs ? 'Projek & Simpanan' : 'Projects & Storage',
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
      detail: state.updateInfo?.hasUpdate
        ? `NEW ${state.updateInfo.latestTag}`
        : `v${state.installedVersionName}`,
      icon: History,
    },
    {
      id: 'SETTINGS',
      label: 'Settings',
      detail: state.theme === 'DARK' ? (isMs ? 'Gelap (Hitam/Merah)' : 'Dark (Black/Red)') : (isMs ? 'Cerah (Putih/Hijau)' : 'Light (White/Green)'),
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

  const toggleMultiSelectId = (id: string) => {
    setSelectedSketchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const cycleFileFilter = () => {
    setFileFilter((prev) => (prev === 'ALL' ? 'STORAGE' : prev === 'STORAGE' ? 'APK' : 'ALL'));
  };

  const handleBatchDelete = () => {
    selectedSketchIds.forEach((id) => deleteSavedSketch(id));
    setSelectedSketchIds([]);
    setMultiSelectMode(false);
  };

  const handleBatchSaveStorage = () => {
    selectedSketchIds.forEach((id) => {
      const sk = savedActiveList.find((x) => x.id === id);
      if (sk) saveSketchToStorage(sk);
    });
    setSelectedSketchIds([]);
    setMultiSelectMode(false);
  };

  const handleCreateSimulator = () => {
    if (selectedTemplateId !== 'BLANK') {
      const tpl = popularTemplates.find((ex) => ex.id === selectedTemplateId);
      if (tpl) {
        requestLoadExample(tpl, newBoardId, newName.trim() || undefined);
        setNewName('');
        setCreateModalOpen(false);
        return;
      }
    }
    if (newBoardId !== state.selectedBoardId) {
      selectBoard(newBoardId);
    }
    requestCreateNewSketch(newName);
    setNewName('');
    setCreateModalOpen(false);
  };

  const sectionSubtitle =
    state.mainMenuSection === 'FILES'
      ? null
      : state.mainMenuSection === 'EXAMPLES'
      ? isMs
        ? 'Pilih Board & Contoh Penggunaan Komponen'
        : 'Choose Board & Component Examples'
      : state.mainMenuSection === 'GITHUB'
      ? isMs
        ? 'Akaun GitHub & Muat Naik .ino'
        : 'GitHub Account & .ino Upload'
      : state.mainMenuSection === 'PLUGINS'
      ? isMs
        ? 'Plugin Komponen JSON & SVG'
        : 'Custom JSON & SVG Plugins'
      : state.mainMenuSection === 'UPDATES'
      ? isMs
        ? 'Maklumat Update Mengikut Version'
        : 'Updates by Version'
      : isMs
      ? 'Tetapan Studio'
      : 'Studio Settings';

  return (
    <div className="app-viewport flex flex-col overflow-hidden bg-[var(--ide-app-bg)] text-slate-900 dark:text-slate-100">
      {/* Hidden File Input for .ino/.zip/.arduinosim.json import */}
      <input
        ref={importInputRef}
        type="file"
        accept=".ino,.cpp,.c,.h,.py,.zip,.json,.arduinosim.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void importSimulatorFile(f);
            setCreateModalOpen(false);
          }
          e.target.value = '';
        }}
      />

      {/* VoltSim-Inspired Top Bar: Search (left) · Centered Brand · Account + Three-Line Menu (right) */}
      <header className="shrink-0 h-13 px-2 sm:px-4 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] flex items-center justify-between gap-1.5 sm:gap-2 select-none z-20">
        <div className="flex items-center gap-1 min-w-[52px] sm:min-w-[88px]">
          <button
            type="button"
            onClick={returnToMainWorkspace}
            title={isMs ? 'Kembali ke Kod & Simulator' : 'Back to Code & Simulator'}
            aria-label={isMs ? 'Kembali ke Kod & Simulator' : 'Back to Code & Simulator'}
            className="h-9 px-2.5 rounded-lg bg-teal-600/15 hover:bg-teal-600/25 border border-teal-500/35 text-teal-600 dark:text-teal-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Code2 className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">{isMs ? 'Ruang Kerja' : 'Workspace'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (state.mainMenuSection !== 'FILES') {
                setMainMenuSection('FILES');
              }
              setSearchOpen((v) => !v);
            }}
            aria-label={isMs ? 'Cari fail simulator' : 'Search simulator files'}
            title={isMs ? 'Cari projek' : 'Search projects'}
            className={`h-10 w-10 sm:h-11 sm:w-11 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              searchOpen
                ? 'text-[var(--ide-accent)] bg-[var(--ide-accent)]/12'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>
        </div>

        {/* Centered App Title */}
        <div className="min-w-0 text-center flex flex-col items-center">
          <div className="flex items-center justify-center gap-1.5 min-w-0">
            <img
              src="./favicon.svg"
              alt=""
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-md shadow-xs shrink-0"
              referrerPolicy="no-referrer"
            />
            <h1 className="font-extrabold text-sm sm:text-lg tracking-tight text-amber-600 dark:text-amber-400 truncate">
              {t.appName}
            </h1>
          </div>
          {sectionSubtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate -mt-0.5">
              {sectionSubtitle}
            </p>
          )}
        </div>

        {/* Right Controls: AI Chatbot (.exe) + GitHub Account Button + Three-Line Hamburger Menu */}
        <div className="flex items-center justify-end gap-0.5 sm:gap-1 min-w-[76px] sm:min-w-[88px]">
          {isElectronExe && (
            <>
              <button
                type="button"
                disabled={ollamaPowerBusy}
                onClick={() => void toggleOllamaEnabled()}
                title={
                  state.ollamaEnabled
                    ? isMs
                      ? 'Ollama ON — Klik untuk matikan (OFF)'
                      : 'Ollama ON — Click to turn OFF'
                    : isMs
                    ? 'Ollama OFF — Klik untuk hidupkan (ON) model sedia ada'
                    : 'Ollama OFF — Click to turn ON pre-installed model'
                }
                aria-label={state.ollamaEnabled ? 'Ollama ON' : 'Ollama OFF'}
                aria-pressed={state.ollamaEnabled}
                className={`h-9 px-2 rounded-lg border text-xs font-mono-code font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-55 ${
                  state.ollamaEnabled
                    ? ollamaStatus?.running
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-500 dark:text-emerald-300'
                      : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-500 dark:text-amber-300'
                    : 'bg-slate-200/70 dark:bg-slate-800/80 border-[var(--ide-border-subtle)] text-slate-500 dark:text-slate-400'
                }`}
              >
                <Power className="w-4 h-4" />
                <span className="hidden md:inline">
                  {state.ollamaEnabled ? 'Ollama ON' : 'Ollama OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveScreen('AI_CHATBOT')}
                title={
                  isMs
                    ? 'Buka Halaman Chatbot AI Offline & Pembahagian Projek (.exe)'
                    : 'Open Offline AI Chatbot & Project Analyzer (.exe)'
                }
                aria-label="Offline AI Chatbot"
                className="h-9 px-2 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-500 dark:text-violet-300 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Bot className="w-4 h-4" />
                <span className="hidden sm:inline">{isMs ? 'Chatbot AI' : 'AI Chat'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setMainMenuSection('GITHUB')}
            title={
              state.githubAuth.user
                ? `GitHub: @${state.githubAuth.user.login}`
                : isMs
                ? 'Sambung Akaun GitHub'
                : 'Connect GitHub Account'
            }
            aria-label="GitHub Account"
            className="h-11 w-11 rounded-lg flex items-center justify-center cursor-pointer hover:bg-slate-200/70 dark:hover:bg-slate-800/70"
          >
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center text-white shadow-xs ${
                state.githubAuth.user
                  ? 'bg-emerald-600'
                  : 'bg-teal-600 dark:bg-teal-700'
              }`}
            >
              {state.githubAuth.user ? (
                <Github className="w-4 h-4" />
              ) : (
                <User className="w-4 h-4" />
              )}
            </span>
          </button>

          {/* Top-Right Three-Line Menu (Garis Tiga di Atas Kanan) */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={isMs ? 'Buka menu garis tiga' : 'Open menu'}
            title={
              isMs
                ? 'Menu: Settings, Update, Plugins, GitHub & Example'
                : 'Menu: Settings, Updates, Plugins, GitHub & Examples'
            }
            className="h-11 w-11 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Area */}
      <div className="relative flex-1 min-h-0 overflow-y-auto pb-20">
        <div className="max-w-5xl mx-auto px-3 sm:px-5 pt-2.5 pb-6 space-y-3">
          {/* ================= SECTION: FILES (VOLTSIM-STYLE ELONGATED PROJECT LIST) ================= */}
          {state.mainMenuSection === 'FILES' && (
            <>
              {/* Expandable Search Input (toggled by top-left search icon) */}
              {searchOpen && (
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      autoFocus
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder={
                        isMs
                          ? 'Cari nama fail simulator, board atau .ino...'
                          : 'Search simulator project, board, or .ino...'
                      }
                      className="w-full h-10 pl-9 pr-9 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs sm:text-sm"
                    />
                    {fileSearch && (
                      <button
                        type="button"
                        onClick={() => setFileSearch('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                        aria-label="Clear search"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* VoltSim Secondary Toolbar Row: Storage Folder Status (left) + Check / Import / Filter (right) */}
              <div className="flex items-center justify-between gap-2 min-h-10">
                <button
                  type="button"
                  onClick={() => void connectPhoneStorageFolder()}
                  className="min-h-9 px-2.5 py-1 rounded-lg hover:bg-[var(--ide-panel-surface)] text-left flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer min-w-0"
                  title={
                    isMs
                      ? `Folder storan telefon: ${ANDROID_STORAGE_PATH}`
                      : `Phone storage folder: ${ANDROID_STORAGE_PATH}`
                  }
                >
                  {storageFolderLinked ? (
                    <FolderCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <Folder className="w-4 h-4 text-sky-500 shrink-0" />
                  )}
                  <span className="font-mono-code text-[11px] truncate">
                    {ANDROID_STORAGE_PATH}
                  </span>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMultiSelectMode((v) => !v);
                      setSelectedSketchIds([]);
                    }}
                    title={isMs ? 'Pilih berbilang fail' : 'Multi-select files'}
                    aria-label="Multi-select"
                    className={`h-10 w-10 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      multiSelectMode
                        ? 'bg-[var(--ide-accent)] text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <CheckCircle2 className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (getElectronFs()?.openProjectFile) {
                        void importNativeProjectFile();
                      } else {
                        importInputRef.current?.click();
                      }
                    }}
                    title={isMs ? 'Import Fail (.ino / .zip / .json)' : 'Import File (.ino / .zip / .json)'}
                    aria-label="Import file"
                    className="h-10 w-10 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
                  >
                    <FolderPlus className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={cycleFileFilter}
                    title={
                      fileFilter === 'ALL'
                        ? isMs
                          ? 'Penapis: Semua Fail (Ketuk untuk Storan)'
                          : 'Filter: All Files (Tap for Storage)'
                        : fileFilter === 'STORAGE'
                        ? isMs
                          ? 'Penapis: Android/MicroControlSim'
                          : 'Filter: Android/MicroControlSim'
                        : isMs
                        ? 'Penapis: Simpanan App'
                        : 'Filter: In-App'
                    }
                    aria-label="Cycle file filter"
                    className={`h-10 px-2 rounded-lg flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      fileFilter !== 'ALL'
                        ? 'text-[var(--ide-accent)] bg-[var(--ide-accent)]/12'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <ListFilter className="w-5 h-5" />
                    {fileFilter !== 'ALL' && (
                      <span className="text-[10.5px] font-mono-code">
                        {fileFilter === 'STORAGE' ? 'Android' : 'App'}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Batch Multi-Select Action Bar */}
              {multiSelectMode && (
                <div className="rounded-xl border border-[var(--ide-accent)]/40 bg-[var(--ide-panel-surface)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold tabular-nums">
                    {selectedSketchIds.length} {isMs ? 'dipilih' : 'selected'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedSketchIds.length === 0}
                      onClick={handleBatchSaveStorage}
                      className="h-8 px-2.5 rounded-lg bg-sky-600 disabled:opacity-40 text-white font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Folder className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Simpan Storan' : 'Save Storage'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedSketchIds.length === 0}
                      onClick={handleBatchDelete}
                      className="h-8 px-2.5 rounded-lg bg-rose-600 disabled:opacity-40 text-white font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Padam' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* VoltSim-Style Green/Teal Update Banner */}
              {!updateBannerDismissed && (
                <div className="rounded-xl bg-emerald-700 dark:bg-[#0a7c66] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setMainMenuSection('UPDATES')}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-200 shrink-0" />
                    <span className="text-xs sm:text-sm font-medium truncate">
                      {state.updateInfo?.hasUpdate
                        ? (() => {
                            const topBullet =
                              extractWhatNewBullets(
                                state.updateInfo.newerReleases?.[0]?.notes ||
                                  state.updateInfo.releaseNotes
                              )[0] ||
                              state.updateInfo.recentCommits?.[0]?.message;
                            return isMs
                              ? `Kemas kini baharu ${state.updateInfo.latestTag} tersedia${
                                  topBullet ? `: ${topBullet}` : ' — semak apa yang baharu'
                                }`
                              : `New update ${state.updateInfo.latestTag} available${
                                  topBullet ? `: ${topBullet}` : " — check what's new"
                                }`;
                          })()
                        : isMs
                        ? `Semak apa yang baharu dalam kemas kini v${state.installedVersionName}`
                        : `Check out what's new in update v${state.installedVersionName}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUpdateBannerDismissed(true)}
                    aria-label={t.close}
                    className="h-7 w-7 rounded-lg hover:bg-white/15 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Project Templates Quick-Start Shelf */}
              <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[var(--ide-accent)] shrink-0" />
                    <div className="min-w-0">
                      <h2 className="text-xs sm:text-sm font-bold truncate">
                        {isMs ? 'Templat Projek Pantas' : 'Project Templates'}
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {isMs
                          ? 'Mulakan projek baharu daripada contoh Arduino popular dengan litar siap.'
                          : 'Quickly start a new sketch from popular Arduino examples with pre-wired circuits.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMainMenuSection('EXAMPLES')}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:bg-teal-500/10 cursor-pointer"
                    >
                      {isMs ? 'Semua Contoh' : 'All Examples'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTemplates((v) => !v)}
                      className="px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      {showTemplates
                        ? isMs
                          ? 'Sembunyi'
                          : 'Hide'
                        : isMs
                        ? 'Papar'
                        : 'Show'}
                    </button>
                  </div>
                </div>

                {showTemplates && (
                  <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                    {popularTemplates.map((tpl) => {
                      const compCount = tpl.circuit.components.length;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => requestLoadExample(tpl, tpl.boardId)}
                          className="w-56 shrink-0 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-teal-500/60 overflow-hidden text-left flex flex-col transition-colors cursor-pointer group"
                        >
                          <div className="h-24 w-full bg-slate-900 border-b border-[var(--ide-border-subtle)] overflow-hidden">
                            <CircuitThumbnailSvg
                              boardId={tpl.boardId}
                              components={tpl.circuit.components}
                              wires={tpl.circuit.wires}
                              sketchName={isMs ? tpl.titleMs : tpl.titleEn}
                            />
                          </div>
                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                            <div>
                              <div className="text-xs font-bold truncate group-hover:text-teal-500">
                                {isMs ? tpl.titleMs : tpl.titleEn}
                              </div>
                              <div className="text-[10.5px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                                {isMs ? tpl.descriptionMs : tpl.descriptionEn}
                              </div>
                            </div>
                            <div className="flex items-center justify-between pt-1 border-t border-[var(--ide-border-subtle)]/60 text-[10px] font-mono-code text-slate-500">
                              <span>
                                {resolveBoardName(tpl.boardId)} · {compCount}{' '}
                                {isMs ? 'part' : 'parts'}
                              </span>
                              <span className="text-teal-600 dark:text-teal-400 font-semibold flex items-center gap-0.5">
                                <Play className="w-2.5 h-2.5 fill-current" />
                                <span>{isMs ? 'Mula' : 'Use'}</span>
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Sort Row: Date Modified ↑ / ↓ */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => setSortAsc((v) => !v)}
                  className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer py-1 shrink-0"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span className="font-medium">
                    {isMs ? 'Tarikh Diubahsuai' : 'Date Modified'}
                  </span>
                  {sortAsc ? (
                    <ArrowDown className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowUp className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={returnToMainWorkspace}
                  className="min-w-0 max-w-full sm:max-w-xs min-h-8 py-1 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Play className="w-3 h-3 fill-current shrink-0" />
                  <span className="truncate">
                    {isMs
                      ? `Kembali ke Ruang Kerja: ${state.sketchName}${state.hasUnsaved ? '*' : ''}`
                      : `Back to Workspace: ${state.sketchName}${state.hasUnsaved ? '*' : ''}`}
                  </span>
                </button>
              </div>

              {/* Full-Width Elongated Simulator File List (Tersenarai Memanjang) */}
              <section ref={listMenuContainerRef} className="space-y-2.5">
                {filteredSavedSketches.length === 0 ? (
                  <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-8 text-center space-y-2">
                    <Folder className="w-9 h-9 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold">
                      {isMs
                        ? 'Tiada fail simulator ditemui'
                        : 'No simulator files found'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {isMs
                        ? 'Tekan Projek Baharu untuk mencipta projek Arduino daripada templat permulaan atau buka Example.'
                        : 'Tap New Project to start from a beginner Arduino template or open Examples.'}
                    </p>
                    <div className="pt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setCreateModalOpen(true)}
                        className="min-h-9 py-1.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{isMs ? 'Projek Baharu' : 'New Project'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredSavedSketches.map((sk) => {
                      const isActive = sk.id === state.sketchId;
                      const menuOpen = openRowMenuId === sk.id;
                      const confirming = confirmDeleteId === sk.id;
                      const isInStorage = sk.saveLocation === 'STORAGE_ARDUINOSIM';
                      const isChecked = selectedSketchIds.includes(sk.id);
                      const compCount = sk.circuit.components.length;
                      const wireCount = sk.circuit.wires.length;

                      return (
                        <div
                          key={sk.id}
                          className={`relative rounded-xl border transition-colors bg-[var(--ide-panel-surface)] ${
                            isActive
                              ? 'border-teal-500/70'
                              : 'border-[var(--ide-border-subtle)] hover:border-slate-400 dark:hover:border-slate-600'
                          }`}
                        >
                          {/* Upper Clickable Row Body: Left Circuit Thumbnail + Right Info */}
                          <div
                            onClick={() => {
                              if (multiSelectMode) {
                                toggleMultiSelectId(sk.id);
                              } else if (isActive) {
                                returnToMainWorkspace();
                              } else {
                                requestLoadRecent(sk);
                              }
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                if (multiSelectMode) {
                                  toggleMultiSelectId(sk.id);
                                } else if (isActive) {
                                  returnToMainWorkspace();
                                } else {
                                  requestLoadRecent(sk);
                                }
                              }
                            }}
                            className="flex items-stretch cursor-pointer"
                          >
                            {/* Left Circuit Schematic Thumbnail */}
                            <div className="relative w-20 sm:w-28 shrink-0 rounded-tl-xl overflow-hidden border-r border-[var(--ide-border-subtle)] bg-slate-900">
                              <CircuitThumbnailSvg
                                boardId={sk.boardId}
                                components={sk.circuit.components}
                                wires={sk.circuit.wires}
                                sketchName={sk.name}
                              />
                              {multiSelectMode && (
                                <div
                                  className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center border ${
                                    isChecked
                                      ? 'bg-teal-500 border-teal-400 text-white'
                                      : 'bg-slate-900/80 border-slate-400 text-transparent'
                                  }`}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </div>
                              )}
                            </div>

                            {/* Right Side Info + Footer Strip */}
                            <div className="flex-1 min-w-0 flex flex-col justify-between">
                              <div className="px-3.5 pt-2.5 pb-2 space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h2 className="font-bold text-sm sm:text-base truncate">
                                    {sk.name}
                                  </h2>
                                  {isActive && (
                                    <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 shrink-0">
                                      {isMs ? 'Aktif' : 'Active'}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                  <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400 truncate">
                                    {resolveBoardName(sk.boardId)} ·{' '}
                                    {isMs ? 'Komponen' : 'Components'}
                                    {wireCount > 0 ? ` (${wireCount} ${isMs ? 'wayar' : 'wires'})` : ''}
                                  </div>
                                  <span
                                    title={isMs ? 'Bilangan komponen' : 'Component count'}
                                    className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700/90 text-slate-800 dark:text-slate-200 text-xs font-semibold font-mono-code tabular-nums flex items-center justify-center shrink-0"
                                  >
                                    {compCount}
                                  </span>
                                </div>

                                <div className="text-[11px] font-mono-code text-slate-400 truncate">
                                  {isInStorage
                                    ? sk.storagePath || `${ANDROID_STORAGE_PATH}/${sk.name}.arduinosim.json`
                                    : isMs
                                    ? 'Simpanan dalam App'
                                    : 'Saved in App'}
                                </div>
                              </div>

                              {/* VoltSim-Style 4-Slot Bottom Action Divider Bar */}
                              <div
                                className="grid grid-cols-4 border-t border-[var(--ide-border-subtle)]/70 divide-x divide-[var(--ide-border-subtle)]/70 h-10"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => duplicateSavedSketch(sk)}
                                  title={isMs ? 'Duplicate fail ini' : 'Duplicate simulator'}
                                  aria-label="Duplicate"
                                  className="flex items-center justify-center text-teal-600 dark:text-teal-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 cursor-pointer"
                                >
                                  <CopyPlus className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => saveSketchToStorage(sk)}
                                  title={
                                    isMs
                                      ? `Simpan di ${ANDROID_STORAGE_PATH}`
                                      : `Save to ${ANDROID_STORAGE_PATH}`
                                  }
                                  aria-label="Save to Storage"
                                  className={`flex items-center justify-center hover:bg-slate-200/50 dark:hover:bg-slate-800/50 cursor-pointer ${
                                    isInStorage
                                      ? 'text-sky-500'
                                      : 'text-teal-600 dark:text-teal-400'
                                  }`}
                                >
                                  <Folder className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setUploadSourceId(sk.id);
                                    setMainMenuSection('GITHUB');
                                  }}
                                  title={isMs ? 'Muat naik .ino ke GitHub' : 'Upload .ino to GitHub'}
                                  aria-label="Upload to GitHub"
                                  className="flex items-center justify-center text-teal-600 dark:text-teal-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 cursor-pointer"
                                >
                                  <Github className="w-4 h-4" />
                                </button>

                                <div className="relative flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      setOpenRowMenuId(menuOpen ? null : sk.id);
                                    }}
                                    title={isMs ? 'Pilihan fail' : 'File actions'}
                                    aria-label="More options"
                                    className="w-full h-full flex items-center justify-center text-teal-600 dark:text-teal-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 cursor-pointer rounded-br-xl"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>

                                  {menuOpen && (
                                    <div className="absolute right-0 bottom-11 z-40 w-64 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl py-1 text-xs">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          requestLoadRecent(sk);
                                        }}
                                        className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left font-semibold cursor-pointer"
                                      >
                                        <Play className="w-4 h-4 text-teal-500 shrink-0" />
                                        <span>{isMs ? 'Buka di Simulator' : 'Open in Simulator'}</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          saveSketchToStorage(sk);
                                        }}
                                        className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
                                      >
                                        <Folder className="w-4 h-4 text-sky-500 shrink-0" />
                                        <span>
                                          {isMs
                                            ? 'Simpan di Android/MicroControlSim'
                                            : 'Save to Android/MicroControlSim'}
                                        </span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          void exportSketchToDeviceStorage(sk);
                                        }}
                                        className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
                                      >
                                        <Download className="w-4 h-4 text-emerald-500 shrink-0" />
                                        <span>
                                          {isMs ? 'Eksport Fail ke Peranti' : 'Export File to Disk'}
                                        </span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          duplicateSavedSketch(sk);
                                        }}
                                        className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-left cursor-pointer"
                                      >
                                        <CopyPlus className="w-4 h-4 shrink-0" />
                                        <span>{isMs ? 'Duplicate Fail' : 'Duplicate'}</span>
                                      </button>

                                      <div className="my-1 border-t border-[var(--ide-border-subtle)]" />

                                      {!confirming ? (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteId(sk.id)}
                                          className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-rose-500/15 text-rose-500 text-left font-semibold cursor-pointer"
                                        >
                                          <Trash2 className="w-4 h-4 shrink-0" />
                                          <span>{isMs ? 'Padam Fail' : 'Delete'}</span>
                                        </button>
                                      ) : (
                                        <div className="px-3 py-2 bg-rose-500/10 flex items-center justify-between gap-2">
                                          <span className="text-[11px] font-semibold text-rose-500">
                                            {isMs ? 'Pastikan padam?' : 'Confirm delete?'}
                                          </span>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteId(null)}
                                              className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 text-[11px] cursor-pointer"
                                            >
                                              {isMs ? 'Batal' : 'No'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                deleteSavedSketch(sk);
                                                setOpenRowMenuId(null);
                                                setConfirmDeleteId(null);
                                              }}
                                              className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                            >
                                              {isMs ? 'Padam' : 'Delete'}
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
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
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    {isMs ? 'Sesi Draf Belum Disimpan' : 'Unsaved Draft Sessions'}
                  </h3>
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
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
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
                      className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer ${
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
                      className="min-h-9 py-1.5 px-3.5 rounded-lg bg-[var(--ide-accent)] text-white text-xs font-semibold cursor-pointer"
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

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ide-border-subtle)]">
                            <button
                              type="button"
                              onClick={() => setPreviewExampleId(showCode ? null : ex.id)}
                              className="min-h-9 py-1.5 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Code2 className="w-3.5 h-3.5" />
                              <span>{showCode ? (isMs ? 'Tutup Kod' : 'Hide Code') : (isMs ? 'Lihat Kod' : 'View Code')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => requestLoadExample(ex, chosenExampleBoard.id)}
                              className="min-h-9 py-1.5 px-3.5 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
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
                        className="min-h-9 py-1.5 px-4 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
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
                        href="https://github.com/settings/tokens/new?scopes=repo&description=MicroControlSim"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-9 py-1.5 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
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
                          className="h-8 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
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
                                  className="px-2.5 py-1 rounded bg-[var(--ide-accent)] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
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

                  <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px] gap-2">
                    <select
                      value={state.githubAuth.selectedRepo}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = state.githubAuth.repos.find((r) => r.fullName === val);
                        setGithubUploadTarget(val, found?.defaultBranch || state.githubAuth.branch || 'main');
                      }}
                      disabled={state.githubAuth.repos.length === 0}
                      className="min-w-0 w-full h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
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
                      placeholder={DEFAULT_GITHUB_REPO}
                      className="flex-1 h-9 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                    />
                    {repoInput.trim() !== DEFAULT_GITHUB_REPO && (
                      <button
                        type="button"
                        onClick={() => {
                          setRepoInput(DEFAULT_GITHUB_REPO);
                          setGithubRepo(DEFAULT_GITHUB_REPO);
                          void checkForAppUpdates(DEFAULT_GITHUB_REPO);
                        }}
                        title={isMs ? 'Set semula ke repo rasmi' : 'Reset to official repo'}
                        className="h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-medium hover:border-teal-500 cursor-pointer"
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
                      className="h-9 px-3.5 rounded-lg bg-[var(--ide-accent)] hover:opacity-90 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${state.updateChecking ? 'animate-spin' : ''}`} />
                      <span>
                        {state.updateChecking
                          ? isMs
                            ? 'Menyemak...'
                            : 'Checking...'
                          : isMs
                          ? 'Semak Update'
                          : 'Check Updates'}
                      </span>
                    </button>
                  </div>
                </div>

                {state.updateChecking && !state.updateInfo && (
                  <div className="p-3 rounded-lg border border-teal-500/30 bg-teal-500/10 text-xs text-teal-600 dark:text-teal-300 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>
                      {isMs
                        ? 'Sedang menyemak keluaran terbaru di GitHub...'
                        : 'Checking GitHub for the latest release...'}
                    </span>
                  </div>
                )}

                {state.updateError && (
                  <div className="p-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-500 flex items-center justify-between gap-2">
                    <span>{state.updateError}</span>
                    <button
                      type="button"
                      onClick={() => void checkForAppUpdates(repoInput)}
                      className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold shrink-0 cursor-pointer"
                    >
                      {isMs ? 'Cuba Lagi' : 'Retry'}
                    </button>
                  </div>
                )}

                {state.updateInfo && (
                  <div className="p-3.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">
                        {state.updateInfo.hasUpdate
                          ? `${isMs ? 'Versi Baharu Tersedia' : 'New Version Available'}: v${state.installedVersionName} → ${state.updateInfo.latestTag}${state.updateInfo.latestVersionCode ? ` · Build ${state.updateInfo.latestVersionCode}` : ''}`
                          : `${isMs ? 'Anda menggunakan versi terbaru' : 'Up to date'} (${state.updateInfo.latestTag}${state.updateInfo.latestVersionCode ? ` · Build ${state.updateInfo.latestVersionCode}` : ''})`}
                      </span>
                      <div className="flex items-center gap-2 font-mono-code text-[11px] text-slate-500 tabular-nums">
                        {state.updateInfo.publishedAt && (
                          <span>{new Date(state.updateInfo.publishedAt).toLocaleDateString()}</span>
                        )}
                        {state.updateInfo.checkedAt && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-500/10 text-[10px]">
                            {isMs ? 'Disemak' : 'Checked'}{' '}
                            {new Date(state.updateInfo.checkedAt).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Prominent What's New in This / Latest Update section */}
                    {(() => {
                      const newerReleases = state.updateInfo.newerReleases ?? [];
                      const matchingLocalLog = VERSION_CHANGELOG.find(
                        (c) =>
                          c.version === state.updateInfo?.latestVersionName ||
                          c.version === state.installedVersionName
                      );
                      const rawFallbackBullets = extractWhatNewBullets(state.updateInfo.releaseNotes);
                      const fallbackBullets =
                        rawFallbackBullets.length > 0
                          ? rawFallbackBullets
                          : matchingLocalLog
                          ? isMs
                            ? matchingLocalLog.highlightsMs
                            : matchingLocalLog.highlightsEn
                          : [];
                      const recentCommits = state.updateInfo.recentCommits ?? [];
                      const newerChangelogEntries = VERSION_CHANGELOG.filter(
                        (c) => compareSemVer(c.version, state.installedVersionName) > 0
                      );
                      return (
                        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/8 p-3 space-y-2.5">
                          <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-300">
                            <Sparkles className="w-4 h-4 shrink-0" />
                            <span>
                              {state.updateInfo.hasUpdate
                                ? isMs
                                  ? `Apa Yang Baharu Dalam Kemaskini Terbaru (${state.updateInfo.latestTag})`
                                  : `What's New in the Latest Update (${state.updateInfo.latestTag})`
                                : isMs
                                ? `Apa Yang Baharu Dalam Versi Ini (${state.updateInfo.latestTag})`
                                : `What's New in This Version (${state.updateInfo.latestTag})`}
                            </span>
                          </div>

                          {newerReleases.length > 0 ? (
                            <div className="space-y-2">
                              {newerReleases.map((rel) => {
                                const bullets = extractWhatNewBullets(rel.notes);
                                return (
                                  <div
                                    key={rel.tag}
                                    className="p-2 rounded bg-[var(--ide-editor-bg)] border border-[var(--ide-border-subtle)] space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono-code font-bold text-teal-500">
                                        {rel.tag}
                                        {rel.name && rel.name !== rel.tag ? ` — ${rel.name}` : ''}
                                      </span>
                                      {rel.publishedAt && (
                                        <span className="text-[10.5px] font-mono-code text-slate-500">
                                          {new Date(rel.publishedAt).toLocaleDateString()}
                                        </span>
                                      )}
                                    </div>
                                    {bullets.length > 0 ? (
                                      <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-200">
                                        {bullets.map((b, bi) => (
                                          <li key={bi}>{b}</li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <p className="text-slate-500">
                                        {isMs
                                          ? 'Kemas kini penyelenggaraan dan penambahbaikan aplikasi.'
                                          : 'Maintenance update and improvements.'}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : fallbackBullets.length > 0 ? (
                            <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-200">
                              {fallbackBullets.map((b, bi) => (
                                <li key={bi}>{b}</li>
                              ))}
                            </ul>
                          ) : null}

                          {recentCommits.length > 0 && (
                            <div className="space-y-1 pt-1 border-t border-emerald-500/20">
                              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                {isMs
                                  ? 'Senarai Perubahan & Komit Terbaru:'
                                  : 'Recent Changes & Commits:'}
                              </div>
                              <ul className="space-y-1">
                                {recentCommits.map((c) => (
                                  <li
                                    key={c.sha}
                                    className="flex items-start gap-2 text-[11px] font-mono-code text-slate-600 dark:text-slate-300"
                                  >
                                    <span className="px-1.5 py-0.2 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 shrink-0">
                                      {c.sha}
                                    </span>
                                    <span className="font-sans leading-snug">{c.message}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {newerChangelogEntries.length > 0 && (
                            <div className="space-y-1 pt-1 border-t border-emerald-500/20">
                              {newerChangelogEntries.map((ce) => (
                                <div key={ce.version} className="text-[11px]">
                                  <span className="font-mono-code font-semibold text-teal-500">
                                    v{ce.version}:
                                  </span>{' '}
                                  <span>{(isMs ? ce.highlightsMs : ce.highlightsEn).join(' · ')}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {state.updateInfo.releaseNotes && (
                      <pre className="p-2.5 rounded bg-[var(--ide-editor-bg)] border border-[var(--ide-border-subtle)] font-mono-code text-[11px] whitespace-pre-wrap max-h-48 overflow-y-auto">
                        {state.updateInfo.releaseNotes}
                      </pre>
                    )}

                    <ReleaseDownloadControls updateInfo={state.updateInfo} isMs={isMs} />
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
                        className={`flex-1 min-w-[110px] min-h-9 py-2 px-2 rounded-lg text-xs font-semibold text-center leading-tight cursor-pointer ${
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
                        className={`flex-1 min-w-[110px] min-h-9 py-2 px-2 rounded-lg text-xs font-semibold text-center leading-tight cursor-pointer ${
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
                        className={`flex-1 min-w-[96px] min-h-9 py-2 px-2 rounded-lg text-xs font-semibold text-center leading-tight cursor-pointer ${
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

                <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2 sm:col-span-2">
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
                          className={`min-h-9 py-2 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 text-center leading-tight cursor-pointer border ${
                            active
                              ? 'bg-[var(--ide-accent)] border-[var(--ide-accent)] text-white'
                              : 'bg-[var(--ide-header-surface)] border-[var(--ide-border-subtle)] hover:border-[var(--ide-accent)]'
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

              <label className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between cursor-pointer">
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
                className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center justify-between cursor-pointer"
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

              <div className="p-3.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => saveSimulatorToApk()}
                  className="min-h-9 py-1.5 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold text-center leading-tight cursor-pointer"
                >
                  {isMs ? 'Simpan Sesi dalam App' : 'Save Session in App'}
                </button>
                <button
                  type="button"
                  onClick={() => saveSimulatorToStorageFolder()}
                  className="min-h-9 py-1.5 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold text-center leading-tight cursor-pointer"
                >
                  {isMs ? 'Simpan Sesi ke Android/MicroControlSim' : 'Save to Android/MicroControlSim'}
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

      {/* Floating "+ New Project" Button (visible on FILES view) */}
      {state.mainMenuSection === 'FILES' && (
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="fixed right-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-20 h-11 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold shadow-xl flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{isMs ? 'Projek Baharu' : 'New Project'}</span>
        </button>
      )}

      {/* VoltSim-Style 4-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Main Menu Tabs"
        className="shrink-0 h-14 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] px-2 sm:px-6 flex items-center justify-around gap-1 select-none z-20"
      >
        {(
          [
            ['FILES', isMs ? 'Projects' : 'Projects', Layers],
            ['EXAMPLES', 'Examples', BookOpen],
            ['GITHUB', 'GitHub', Github],
            ['PLUGINS', 'Plugins', Puzzle],
          ] as const
        ).map(([tabId, label, Icon]) => {
          const active = state.mainMenuSection === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setMainMenuSection(tabId)}
              className="flex-1 max-w-[140px] h-12 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <span
                className={`px-4 py-1 rounded-full transition-colors flex items-center justify-center ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span
                className={`text-[11px] font-medium ${
                  active
                    ? 'text-teal-600 dark:text-teal-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* "New Project" Modal: Starter Templates, Board Selection & Import */}
      {createModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-dialog-title"
          className="fixed inset-0 z-50 bg-slate-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCreateModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-[var(--ide-accent)] flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 id="new-project-dialog-title" className="font-bold text-base leading-tight">
                    {isMs ? 'Projek Baharu' : 'New Project'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {isMs
                      ? 'Pilih templat permulaan Arduino atau mulakan projek kosong'
                      : 'Choose an Arduino starter template or begin with a blank sketch'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="h-8 w-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 flex items-center justify-center cursor-pointer shrink-0"
                aria-label={t.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="new-project-name" className="text-xs font-semibold">
                    {isMs ? 'Nama Projek' : 'Project Name'}
                  </label>
                  <input
                    id="new-project-name"
                    type="text"
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateSimulator();
                    }}
                    placeholder={
                      selectedTemplate
                        ? selectedTemplate.files[0]?.name.replace(/\.ino$/i, '') || 'Arduino_Starter'
                        : isMs
                        ? 'cth: Projek_Arduino_Saya'
                        : 'e.g. My_Arduino_Project'
                    }
                    className="w-full h-10 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-project-board" className="text-xs font-semibold">
                    {isMs ? 'Board Mikropengawal' : 'Target Board'}
                  </label>
                  <select
                    id="new-project-board"
                    value={newBoardId}
                    onChange={(e) => setNewBoardId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs"
                  >
                    {state.boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.mcu})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold">
                    {isMs ? 'Templat Permulaan' : 'Starter Templates'}
                  </label>
                  <span className="text-[11px] font-mono-code text-slate-500">
                    {popularTemplates.length + 1} {isMs ? 'pilihan' : 'templates'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedTemplateId('BLANK')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                      selectedTemplateId === 'BLANK'
                        ? 'border-teal-500 bg-teal-500/15 ring-1 ring-teal-500/30'
                        : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold">
                        {isMs ? 'Projek Kosong' : 'Blank Sketch'}
                      </span>
                      <span className="text-[10px] font-mono-code text-slate-500">
                        .ino
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                      {isMs
                        ? 'Struktur asas setup() & loop() tanpa litar pra-pasang.'
                        : 'Minimal setup() & loop() boilerplate with empty breadboard.'}
                    </div>
                  </button>

                  {popularTemplates.map((tpl) => {
                    const active = selectedTemplateId === tpl.id;
                    const isBeginnerStarter = BEGINNER_STARTER_IDS.has(tpl.id);
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setSelectedTemplateId(tpl.id);
                          const supportsCurrentBoard =
                            tpl.boardId === newBoardId || tpl.boardIds.includes(newBoardId);
                          if (!supportsCurrentBoard) {
                            setNewBoardId(tpl.boardId);
                          }
                        }}
                        className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                          active
                            ? 'border-teal-500 bg-teal-500/15 ring-1 ring-teal-500/30'
                            : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold truncate">
                            {isMs ? tpl.titleMs : tpl.titleEn}
                          </span>
                          {isBeginnerStarter && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 text-[9.5px] font-semibold shrink-0">
                              {isMs ? 'Asas' : 'Starter'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                          {isMs ? tpl.descriptionMs : tpl.descriptionEn}
                        </div>
                        <div className="mt-1.5 text-[10px] text-slate-500 font-mono-code flex items-center justify-between">
                          <span>
                            {tpl.circuit.components.length} {isMs ? 'komponen' : 'parts'} ·{' '}
                            {tpl.circuit.wires.length} {isMs ? 'wayar' : 'wires'}
                          </span>
                          <span>{tpl.files[0]?.name}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedTemplate && (
                <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] p-2.5 flex items-center gap-3">
                  <div className="w-20 h-14 rounded-lg overflow-hidden border border-[var(--ide-border-subtle)] bg-slate-900 shrink-0">
                    <CircuitThumbnailSvg
                      boardId={newBoardId}
                      components={selectedTemplate.circuit.components}
                      wires={selectedTemplate.circuit.wires}
                      sketchName={isMs ? selectedTemplate.titleMs : selectedTemplate.titleEn}
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-bold truncate">
                      {isMs ? selectedTemplate.titleMs : selectedTemplate.titleEn} ·{' '}
                      <span className="font-mono-code font-normal text-slate-500">
                        {resolveBoardName(newBoardId)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                      {isMs ? selectedTemplate.descriptionMs : selectedTemplate.descriptionEn}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleCreateSimulator}
                className="w-full h-10 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isMs ? 'Cipta & Buka Projek' : 'Create Project'}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="min-h-9 py-1.5 px-2 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold flex items-center justify-center gap-1.5 text-center leading-tight cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{isMs ? 'Import .ino / .zip' : 'Import .ino / .zip'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateModalOpen(false);
                    setSelectedExampleBoardId(newBoardId);
                    setMainMenuSection('EXAMPLES');
                  }}
                  className="min-h-9 py-1.5 px-2 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-xs font-semibold flex items-center justify-center gap-1.5 text-center leading-tight cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>{isMs ? 'Semua Contoh' : 'All Examples'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top-Right Three-Line Slide-Over Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="w-76 max-w-[85vw] h-full bg-[var(--ide-panel-surface)] border-l border-[var(--ide-border-subtle)] flex flex-col shadow-2xl"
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
                        item.id === 'UPDATES' && state.updateInfo?.hasUpdate && !active
                          ? 'px-1.5 py-0.5 rounded bg-emerald-500 text-white font-semibold'
                          : active
                          ? 'text-white/90'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.detail}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setShowTeaching(true);
                }}
                className="w-full min-h-11 px-3 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-teal-600/15 hover:bg-teal-600/25 text-teal-400 font-semibold border border-teal-500/30 mt-2"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <GraduationCap className="w-4 h-4 shrink-0" />
                  <span className="text-xs truncate">
                    {isMs ? 'Pusat Pembelajaran Kod' : 'Code Learning Center'}
                  </span>
                </span>
                <span className="text-[10.5px] font-mono-code shrink-0 text-teal-300">
                  C++ / IoT
                </span>
              </button>

              <div className="pt-3 mt-2 border-t border-[var(--ide-border-subtle)] space-y-1.5 px-1">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                  {isMs ? 'Folder Storan Telefon' : 'Phone Storage Folder'}
                </div>
                <button
                  type="button"
                  onClick={() => void connectPhoneStorageFolder()}
                  className="w-full p-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)] text-left flex items-center gap-2 cursor-pointer"
                >
                  <Folder className="w-4 h-4 text-sky-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-mono-code truncate">{ANDROID_STORAGE_PATH}</div>
                    <div className="text-[10.5px] text-slate-400">
                      {storageFolderLinked
                        ? isMs
                          ? 'Folder disambungkan'
                          : 'Folder connected'
                        : isMs
                        ? 'Ketuk untuk sambung folder storan'
                        : 'Tap to connect device folder'}
                    </div>
                  </div>
                </button>
              </div>
            </nav>

            <div className="p-3 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
              {isElectronExe && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={ollamaPowerBusy}
                    onClick={() => void toggleOllamaEnabled()}
                    aria-pressed={state.ollamaEnabled}
                    className={`w-full min-h-9 py-1.5 px-2 rounded-lg border text-xs font-mono-code font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 ${
                      state.ollamaEnabled
                        ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                        : 'bg-slate-200/80 dark:bg-slate-800 border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Power className="w-4 h-4 shrink-0" />
                    <span>{state.ollamaEnabled ? 'Ollama: ON' : 'Ollama: OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setActiveScreen('AI_CHATBOT');
                    }}
                    className="w-full min-h-10 py-2 px-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center justify-center gap-2 text-center leading-tight cursor-pointer"
                  >
                    <Bot className="w-4 h-4 shrink-0" />
                    <span>{isMs ? 'Chatbot AI Offline (.exe)' : 'Offline AI Chatbot (.exe)'}</span>
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setActiveScreen('IDE');
                }}
                className="w-full min-h-10 py-2 px-2 rounded-lg bg-[var(--ide-accent)] text-white text-xs font-semibold flex items-center justify-center gap-2 text-center leading-tight cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{isMs ? 'Buka Ruang Kerja Simulator' : 'Open Simulator Workspace'}</span>
              </button>
              <div className="text-center text-[11px] font-mono-code text-slate-400 tabular-nums">
                MicroControlSim v{state.installedVersionName}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
