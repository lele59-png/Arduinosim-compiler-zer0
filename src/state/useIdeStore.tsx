import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import JSZip from 'jszip';
import {
  analyzeSymbolAndSyntaxDiagnostics,
  compileArduinoSketch,
  type CompiledProgramPayload,
} from '../compiler/arduinoCompiler';
import {
  applySmartAutoFixToFiles,
  createCodeSnapshotBackup,
  diagnoseBuildOrUploadFailure,
  runIterativeAutoRepairAndVerify,
  runSmartCompileAudit,
  verifyLogicPreservation,
  type SmartAuditOutput,
} from '../compiler/smartRepairEngine';
import { buildOfflineFirmwareArtifacts } from '../compiler/firmwareBuilder';
import {
  checkLatestRelease,
  INSTALLED_VERSION_NAME,
  normalizeRepoSlug,
} from '../data/appUpdateChecker';
import {
  getBoardIndexLastUpdated,
  loadPersistedBoardPackages,
  persistBoardPackages,
  refreshOnlineBoardPackageIndex,
  resolveBoardCoreId,
} from '../data/boardPackages';
import {
  ANDROID_LIBRARIES_PATH,
  ANDROID_STORAGE_PATH,
  buildStorageFilePath,
  connectAndCreatePhoneStorageFolder,
  ensureOpfsArduinoSimFolder,
  getElectronFs,
  hasConnectedPhoneFolder,
  loadSavedLibrariesFromStorageFolders,
  loadSavedSketchesFromStorageFolders,
  removeLibraryFromStorageFolders,
  removeSketchFromStorageFolders,
  saveLibraryToStorageFolder,
  saveSketchToAndroidFolder,
} from '../data/deviceStorageFolder';
import {
  connectGithubAccount,
  createGithubRepository,
  fetchGithubFileContent,
  uploadFileToGithubRepo,
  type GithubRepoSummary,
  type GithubUploadResult,
  type GithubUserProfile,
} from '../data/githubClient';
import { BUILTIN_BOARDS } from '../data/boards';
import { BUILTIN_COMPONENTS } from '../data/builtinComponents';
import { BUILTIN_EXAMPLES } from '../data/builtinExamples';
import {
  createCustomLibraryObject,
  DEFAULT_LIBRARIES,
  detectIncludesInCode,
  findLibraryForHeader,
  matchesLibraryHeader,
  parseLibraryZip,
  parseUploadedLibraryFiles,
} from '../data/defaultLibraries';
import {
  analyzeLibraryDependenciesAndConflicts,
  CURATED_ECOSYSTEM_REGISTRY,
  downloadAndParseLibraryFromUrl,
  getRegistryIndexLastUpdated,
  loadCachedRegistryCatalog,
  parseDependencyToken,
  updateOfficialLibraryRegistryIndex,
  type RegistryLibraryEntry,
} from '../data/libraryRegistry';
import { getTranslation, type TranslationDictionary } from '../data/i18n';
import {
  buildRp2040Uf2,
  clearBuildCacheViaElectron,
  compileViaNativeOrBridge,
  decodeBase64Bytes,
  detectHardwareProfile,
  flashAvrStk500v1WebSerial,
  flashEspSlipWebSerial,
  getDiagnosticBlinkHex,
  getElectronSerial,
  getExpectedMainSketchFileName,
  getNativeElectronDiagnostics,
  getWebSerialPortById,
  hasNativeElectronCli,
  installBoardCoreViaElectron,
  isCp210xUsbDevice,
  isEsp32UsbDevice,
  isWebSerialSupported,
  listAllDetectedUsbPorts,
  parseIntelHex,
  pickBestUsbPortForBoard,
  pingArduinoBridge,
  readBoardMemoryWebSerial,
  repairLibrariesViaElectron,
  requestAndRegisterUsbSerialPort,
  requestUsbSerialPort,
  runUsbDriverActionViaElectron,
  sanitizeSketchFolderName,
  subscribeCompileProgress,
  subscribeCoreInstallProgress,
  subscribeUsbHotplug,
  uploadViaNativeOrBridge,
  type CliDetectedBoardPort,
  type RemoteCompileCacheStats,
  type WebSerialPortLike,
} from '../hardware/webSerialAndUploader';
import { saveOrShareExportedBlob } from '../hardware/releaseDownloader';
import { getElectronOllama, type OllamaStatus } from '../hardware/ollamaClient';
import { ArduinoVM, type WirelessSimEvent } from '../sim/arduinoVm';
import {
  findBestBreadboardSnap,
  findFreeBreadboardPlacement,
  getBoardPins,
  getRotatedComponentPinPos,
  snapComponentToBreadboardGrid,
} from '../sim/breadboardLayout';
import { buzzerAudioEngine } from '../sim/buzzerAudioEngine';
import { tactileAudioEngine } from '../sim/tactileAudioEngine';
import {
  analyzeSketchHardware,
  analyzeUncertainConnections,
  autoArrangeWorkspace,
  computeCircuitFingerprint,
  connectMatchingLabeledComponents,
  detectBoardFromCode,
  pruneUnusedAutoComponents,
  synthesizeCircuit,
  type DetectedHardwareSummary,
  type UncertainConnectionItem,
} from '../sim/codeCircuitSync';
import { synthesizeMissingComponentDefinitions } from '../sim/autoComponentFactory';
import { evaluateComponentBehavior } from '../sim/componentBehavior';
import { validateHardwareAndSimulator } from '../sim/hardwareAndSimValidator';
import {
  solveCircuitNetlist,
  type BoardPinElectricalState,
  type NetlistResult,
} from '../sim/netlistSolver';
import {
  getNextAutoLabel,
  resolveComponentLabels,
} from '../sim/componentLabels';
import {
  computeFnv1aChecksum,
  loadVirtualEsp32Files,
  persistVirtualEsp32Files,
  sanitizeVirtualPath,
} from '../sim/virtualEsp32';
import {
  defaultRuntimeState,
  type ActiveModalType,
  type ActivePane,
  type ActiveScreen,
  type ArduinoLibrary,
  type AutoRepairRunReport,
  type BoardCorePackage,
  type BoardDefinition,
  type BreadboardColor,
  type BtRemoteInputState,
  type BtRemoteSensorPayload,
  type BtRemoteTelemetrySnapshot,
  type BuildCacheStats,
  type BuildRecoveryLogEntry,
  type BuiltInExample,
  type BusTrafficFrame,
  type CircuitNote,
  type CodeSnapshotBackup,
  type CompileResult,
  type ComponentDefinition,
  type ComponentParams,
  type ComponentRuntimeState,
  CUSTOM_THEME_TOKENS,
  type CustomThemeColors,
  type CustomThemeGroup,
  type CustomThemeTokenKey,
  type DebugWatchVar,
  type DependencyDiagnosticReport,
  type DetectedHardwareProfile,
  type FailureDiagnosis,
  type FirmwareSource,
  type HardwareUploadUiState,
  type LanguageCode,
  type LayoutMode,
  type LearningProgressState,
  type LogicTransitionEvent,
  type MainMenuSection,
  type MultiEspPeerNode,
  type OscilloscopeSample,
  type PendingUnsavedAction,
  type PlacedComponent,
  type ReleaseUpdateInfo,
  type SaveLocation,
  type SavedSketch,
  type SerialLogLine,
  type SerialTab,
  type SimViewMode,
  type SketchFileTab,
  type SmartAuditItem,
  type StickyNoteColor,
  type SyntaxThemeId,
  type ThemeMode,
  type UsbDeviceBrief,
  type ValidationReport,
  type VirtualEsp32StorageFile,
  type WireConnection,
  type WirelessPacket,
  type WirelessSimState,
} from '../types/models';

const STORAGE_SKETCHES_KEY = 'arduinosim_saved_sketches_v1';
const STORAGE_STARTERS_SEEDED_KEY = 'arduinosim_menu_starters_v1';
const STORAGE_STARTERS_MIGRATED_KEY = 'arduinosim_menu_starters_v2';
const STORAGE_LIBS_KEY = 'arduinosim_libraries_v1';
const STORAGE_PLUGINS_KEY = 'arduinosim_custom_plugins_v1';
const STORAGE_PREFS_KEY = 'arduinosim_prefs_v1';
const STORAGE_GITHUB_KEY = 'arduinosim_github_v1';
const STORAGE_AUTOSAVE_DRAFT_KEY = 'arduinosim_active_draft_v1';
const STORAGE_LEARNING_PROGRESS_KEY = 'arduinosim_learning_progress_v1';

const DEFAULT_LEARNING_PROGRESS: LearningProgressState = {
  completedLessonIds: [],
  passedChallengeIds: [],
  quizScores: {},
  lastLessonId: null,
};

function loadLearningProgress(): LearningProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_LEARNING_PROGRESS_KEY);
    if (!raw) return DEFAULT_LEARNING_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LearningProgressState>;
    return {
      completedLessonIds: Array.isArray(parsed.completedLessonIds) ? parsed.completedLessonIds : [],
      passedChallengeIds: Array.isArray(parsed.passedChallengeIds) ? parsed.passedChallengeIds : [],
      quizScores: parsed.quizScores && typeof parsed.quizScores === 'object' ? parsed.quizScores : {},
      lastLessonId: typeof parsed.lastLessonId === 'string' ? parsed.lastLessonId : null,
    };
  } catch {
    return DEFAULT_LEARNING_PROGRESS;
  }
}

function persistLearningProgress(next: LearningProgressState): void {
  try {
    localStorage.setItem(STORAGE_LEARNING_PROGRESS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export interface GithubAccountState {
  token: string;
  rememberToken: boolean;
  user: GithubUserProfile | null;
  repos: GithubRepoSummary[];
  selectedRepo: string;
  branch: string;
  connecting: boolean;
  uploading: boolean;
  error: string | null;
  lastUpload: GithubUploadResult | null;
}

const INITIAL_WIRELESS_STATE: WirelessSimState = {
  isSimulatedOnly: true,
  wifiMode: 'OFF',
  wifiSsid: '',
  wifiIp: '0.0.0.0',
  wifiConnected: false,
  mqttConnected: false,
  mqttBroker: '',
  mqttSubscriptions: [],
  bleEnabled: false,
  bleDeviceName: 'ESP32_BLE_Sim',
  btClassicConnected: false,
  btPairedPeer: '',
  packets: [],
};

export interface CircuitHistorySnapshot {
  components: PlacedComponent[];
  wires: WireConnection[];
  notes?: CircuitNote[];
  actionLabel?: string;
  timestamp?: number;
}

function cloneCircuitSnapshot(
  components: PlacedComponent[],
  wires: WireConnection[],
  notes: CircuitNote[] = [],
  actionLabel?: string,
  timestamp?: number
): CircuitHistorySnapshot {
  return {
    components: components.map((c) => ({
      ...c,
      params: { ...c.params },
      runtimeState: { ...c.runtimeState },
    })),
    wires: wires.map((w) => ({
      ...w,
      ...(w.waypoints
        ? { waypoints: w.waypoints.map(([x, y]) => [x, y] as [number, number]) }
        : {}),
    })),
    notes: notes.map((n) => ({ ...n })),
    ...(actionLabel ? { actionLabel } : {}),
    timestamp: timestamp ?? Date.now(),
  };
}

function pushUndoEntry(
  stack: CircuitHistorySnapshot[],
  components: PlacedComponent[],
  wires: WireConnection[],
  notes: CircuitNote[] = [],
  actionLabel?: string
): CircuitHistorySnapshot[] {
  const snap = cloneCircuitSnapshot(components, wires, notes, actionLabel, Date.now());
  return stack.length >= 50 ? [...stack.slice(-49), snap] : [...stack, snap];
}

export interface IdeState {
  lang: LanguageCode;
  theme: ThemeMode;
  syntaxTheme: SyntaxThemeId;
  customThemeColors: CustomThemeColors;
  breadboardColor: BreadboardColor;
  showComponentLabels: boolean;
  fontSize: number;
  layoutMode: LayoutMode;
  simZoomPct: number;
  buzzerAudio: boolean;
  soundEffectsEnabled: boolean;
  autoSaveEnabled: boolean;
  autoSaveIntervalSec: number;
  paneView: ActivePane;
  simViewMode: SimViewMode;
  isFullscreenLandscape: boolean;
  autoSyncCircuit: boolean;
  activeModal: ActiveModalType;
  showTeaching: boolean;
  showKeyboardShortcuts: boolean;
  showThemeCustomizer: boolean;
  showSyntaxThemePreview: boolean;
  showHardwareUpload: boolean;
  showHexInspector: boolean;
  showExportConfig: boolean;
  showOllamaAssistant: boolean;
  ollamaEnabled: boolean;

  sketchId: string;
  sketchName: string;
  selectedBoardId: string;
  boards: BoardDefinition[];
  definitions: ComponentDefinition[];
  libraries: ArduinoLibrary[];
  savedSketches: SavedSketch[];
  recentSketches: SavedSketch[];
  storageSketches: SavedSketch[];
  discardedUnsavedSketches: SavedSketch[];
  files: SketchFileTab[];
  activeFileIndex: number;
  hasUnsaved: boolean;
  lastSavedAt: number | null;
  currentSaveLocation: SaveLocation;

  components: PlacedComponent[];
  wires: WireConnection[];
  notes: CircuitNote[];
  circuitUndoStack: CircuitHistorySnapshot[];
  circuitRedoStack: CircuitHistorySnapshot[];
  clipboardComponent: PlacedComponent | null;
  pinStates: Record<string, BoardPinElectricalState>;
  netlist: NetlistResult;

  compileResult: CompileResult | null;
  simRunning: boolean;
  simPaused: boolean;
  simSpeed: number;
  simTimeMs: number;
  activeSimLine: number | null;
  jumpToLine: { line: number; token: number } | null;
  breakpointsByFile: Record<string, number[]>;
  pausedAtBreakpointLine: number | null;
  debugWatchVars: DebugWatchVar[];

  serialCollapsed: boolean;
  serialHidden: boolean;
  serialTab: SerialTab;
  serialLines: SerialLogLine[];
  baudRate: number;
  usbMonitorConnected: boolean;
  usbMonitorStatus: string | null;

  oscilloscopeSamples: OscilloscopeSample[];
  logicTransitions: LogicTransitionEvent[];
  busTraffic: BusTrafficFrame[];
  wireless: WirelessSimState;
  multiEspPeers: MultiEspPeerNode[];
  showBluetoothRemote: boolean;
  hardware: HardwareUploadUiState;

  activeScreen: ActiveScreen;
  mainMenuSection: MainMenuSection;
  githubRepo: string;
  githubAuth: GithubAccountState;
  installedVersionName: string;
  updateChecking: boolean;
  updateInfo: ReleaseUpdateInfo | null;
  updateError: string | null;
  statusMessage: string | null;
  pendingUnsavedAction: PendingUnsavedAction | null;
}

interface PrefsSnapshot {
  lang: LanguageCode;
  theme: ThemeMode;
  syntaxTheme: SyntaxThemeId;
  customThemeColors?: CustomThemeColors;
  breadboardColor: BreadboardColor;
  showComponentLabels: boolean;
  fontSize: number;
  layoutMode: LayoutMode;
  buzzerAudio: boolean;
  soundEffectsEnabled?: boolean;
  autoSaveEnabled: boolean;
  autoSaveIntervalSec: number;
  githubRepo: string;
}

function loadPrefs(): Partial<PrefsSnapshot> {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    return raw ? (JSON.parse(raw) as Partial<PrefsSnapshot>) : {};
  } catch {
    return {};
  }
}

interface ActiveDraftSnapshot {
  sketchId: string;
  sketchName: string;
  boardId: string;
  files: SketchFileTab[];
  circuit: {
    components: PlacedComponent[];
    wires: WireConnection[];
    notes?: CircuitNote[];
  };
  currentSaveLocation: SaveLocation;
  savedAt: number;
}

function loadActiveDraftSnapshot(): ActiveDraftSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_AUTOSAVE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveDraftSnapshot>;
    if (!parsed || !Array.isArray(parsed.files) || parsed.files.length === 0) return null;
    return {
      sketchId: parsed.sketchId || `sketch_${Date.now()}`,
      sketchName: parsed.sketchName || 'AutoRecoveredSketch',
      boardId: parsed.boardId || 'uno',
      files: parsed.files.map((f) => ({ name: String(f.name || 'sketch.ino'), content: String(f.content ?? '') })),
      circuit: {
        components: Array.isArray(parsed.circuit?.components) ? parsed.circuit.components : [],
        wires: Array.isArray(parsed.circuit?.wires) ? parsed.circuit.wires : [],
        notes: Array.isArray(parsed.circuit?.notes) ? parsed.circuit.notes : [],
      },
      currentSaveLocation:
        parsed.currentSaveLocation === 'STORAGE_ARDUINOSIM' ? 'STORAGE_ARDUINOSIM' : 'APK',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function buildDefaultMenuStarterSimulators(): SavedSketch[] {
  const now = Date.now();
  const specs: Array<{ exampleId: string; id: string; name: string; offsetMs: number }> = [
    {
      exampleId: 'blink',
      id: 'starter_arduino_blink',
      name: 'Arduino Uno — Blink LED',
      offsetMs: 1000,
    },
    {
      exampleId: 'esp32_devkit_pwm_blink',
      id: 'starter_esp32_pwm_blink',
      name: 'ESP32 — GPIO 2 Blink & PWM LED',
      offsetMs: 2000,
    },
    {
      exampleId: 'esp32_oled_dht11',
      id: 'starter_esp32_oled_dht11',
      name: 'ESP32 — OLED I2C + DHT11 Sensor',
      offsetMs: 3000,
    },
  ];

  const starters: SavedSketch[] = [];
  for (const spec of specs) {
    const ex = BUILTIN_EXAMPLES.find((item) => item.id === spec.exampleId);
    if (!ex) continue;
    starters.push({
      id: spec.id,
      name: spec.name,
      boardId: ex.boardId,
      files: ex.files.map((f) => ({ ...f })),
      circuit: {
        components: ex.circuit.components.map((c) => ({
          ...c,
          params: { ...c.params },
          runtimeState: { ...c.runtimeState },
        })),
        wires: ex.circuit.wires.map((w) => ({ ...w })),
      },
      updatedAt: now - spec.offsetMs,
      saveLocation: 'APK',
    });
  }
  return starters;
}

function loadSavedSketches(): SavedSketch[] {
  try {
    const raw = localStorage.getItem(STORAGE_SKETCHES_KEY);
    const existing: SavedSketch[] = raw ? (JSON.parse(raw) as SavedSketch[]) : [];
    const alreadySeeded = localStorage.getItem(STORAGE_STARTERS_SEEDED_KEY) === '1';
    const alreadyMigratedV2 = localStorage.getItem(STORAGE_STARTERS_MIGRATED_KEY) === '1';
    const starters = buildDefaultMenuStarterSimulators();

    if (!alreadySeeded) {
      const existingIds = new Set(existing.map((sk) => sk.id));
      const merged = [...existing, ...starters.filter((st) => !existingIds.has(st.id))];
      localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(merged));
      localStorage.setItem(STORAGE_STARTERS_SEEDED_KEY, '1');
      localStorage.setItem(STORAGE_STARTERS_MIGRATED_KEY, '1');
      return merged;
    }

    if (!alreadyMigratedV2) {
      const starterById = new Map(starters.map((st) => [st.id, st]));
      const refreshed = existing.map((sk) => {
        const fresh = starterById.get(sk.id);
        return fresh ? { ...sk, boardId: fresh.boardId, files: fresh.files, circuit: fresh.circuit } : sk;
      });
      localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(refreshed));
      localStorage.setItem(STORAGE_STARTERS_MIGRATED_KEY, '1');
      return refreshed;
    }

    return existing;
  } catch {
    return buildDefaultMenuStarterSimulators();
  }
}

function loadSavedLibraries(): ArduinoLibrary[] {
  try {
    const raw = localStorage.getItem(STORAGE_LIBS_KEY);
    if (!raw) return DEFAULT_LIBRARIES;
    const saved = JSON.parse(raw) as ArduinoLibrary[];
    const preinstalledMigratedKey = 'arduinosim_libs_all_preinstalled_v1';
    const needsPreinstallMigration = !localStorage.getItem(preinstalledMigratedKey);
    const merged = DEFAULT_LIBRARIES.map((def) => {
      const match = saved.find((s) => s.id === def.id);
      return match
        ? {
            ...def,
            installed: needsPreinstallMigration ? true : match.installed,
            version: match.version || def.version,
            availableVersion: match.availableVersion ?? def.availableVersion,
            availableVersions:
              match.availableVersions && match.availableVersions.length > 0
                ? Array.from(new Set([...match.availableVersions, ...(def.availableVersions ?? [])]))
                : def.availableVersions,
            files: match.files ?? def.files,
            examples: match.examples && match.examples.length > 0 ? match.examples : def.examples,
            architectures:
              match.architectures && match.architectures.length > 0
                ? match.architectures
                : def.architectures,
            dependencies:
              match.dependencies && match.dependencies.length > 0
                ? match.dependencies
                : def.dependencies,
            license: match.license || def.license,
            hardwareNoteMs: match.hardwareNoteMs || def.hardwareNoteMs,
            hardwareNoteEn: match.hardwareNoteEn || def.hardwareNoteEn,
          }
        : def;
    });
    if (needsPreinstallMigration) {
      localStorage.setItem(preinstalledMigratedKey, '1');
    }
    const customOnly = saved
      .filter((s) => !DEFAULT_LIBRARIES.some((d) => d.id === s.id))
      .map((s) => ({
        ...s,
        simStatus: s.files && s.files.length > 0 ? ('SIMULATED' as const) : s.simStatus,
      }));
    return [...customOnly, ...merged];
  } catch {
    return DEFAULT_LIBRARIES;
  }
}

function loadCustomPlugins(): ComponentDefinition[] {
  try {
    const raw = localStorage.getItem(STORAGE_PLUGINS_KEY);
    return raw ? (JSON.parse(raw) as ComponentDefinition[]) : [];
  } catch {
    return [];
  }
}

function loadGithubAuth(): GithubAccountState {
  try {
    const raw = localStorage.getItem(STORAGE_GITHUB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GithubAccountState>;
      return {
        token: parsed.token ?? '',
        rememberToken: parsed.rememberToken ?? true,
        user: parsed.user ?? null,
        repos: parsed.repos ?? [],
        selectedRepo: parsed.selectedRepo ?? '',
        branch: parsed.branch ?? 'main',
        connecting: false,
        uploading: false,
        error: null,
        lastUpload: null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    token: '',
    rememberToken: true,
    user: null,
    repos: [],
    selectedRepo: '',
    branch: 'main',
    connecting: false,
    uploading: false,
    error: null,
    lastUpload: null,
  };
}

export interface IdeContextValue {
  state: IdeState;
  selectedBoard: BoardDefinition;
  t: TranslationDictionary;
  examples: BuiltInExample[];
  codeAnalysis: DetectedHardwareSummary;
  uncertainConnections: UncertainConnectionItem[];
  dismissUncertainConnection: (id: string) => void;
  dismissAllUncertainConnections: () => void;
  replaceUncertainComponent: (uncertainId: string, newDefId: string) => void;

  virtualEsp32Files: VirtualEsp32StorageFile[];
  saveVirtualEsp32File: (input: {
    name: string;
    path?: string;
    mime: string;
    sizeBytes: number;
    checksum?: string;
    dataUrl?: string;
    textContent?: string;
    sourceTransport: VirtualEsp32StorageFile['sourceTransport'];
  }) => VirtualEsp32StorageFile;
  deleteVirtualEsp32File: (id: string) => void;
  clearVirtualEsp32Files: () => void;
  renderVirtualImageToDisplay: (file: VirtualEsp32StorageFile) => Promise<void>;

  setActiveScreen: (screen: ActiveScreen) => void;
  returnToMainWorkspace: () => void;
  setMainMenuSection: (section: MainMenuSection) => void;
  openMainMenuSection: (section: MainMenuSection) => void;

  setActiveModal: (modal: ActiveModalType) => void;
  setShowTeaching: (show: boolean) => void;
  setShowKeyboardShortcuts: (show: boolean) => void;
  setShowThemeCustomizer: (show: boolean) => void;
  setShowSyntaxThemePreview: (show: boolean) => void;
  setShowHardwareUpload: (show: boolean) => void;
  setShowHexInspector: (show: boolean) => void;
  setShowExportConfig: (show: boolean) => void;
  setShowOllamaAssistant: (show: boolean) => void;
  ollamaStatus: OllamaStatus | null;
  ollamaPowerBusy: boolean;
  refreshOllamaStatus: () => Promise<OllamaStatus | null>;
  toggleOllamaEnabled: (force?: boolean) => Promise<{ ok: boolean; error?: string }>;
  setPaneView: (view: ActivePane) => void;
  setSimViewMode: (mode: SimViewMode) => void;
  toggleFullscreenLandscape: () => void;
  toggleAutoSyncCircuit: () => void;
  applyDetectedHardware: (switchBoard?: boolean) => void;
  selectBoard: (boardId: string) => void;

  selectFileTab: (index: number) => void;
  addSketchFile: (rawName: string) => void;
  renameSketchFile: (index: number, rawName: string) => void;
  syncMainFileWithFolder: () => void;
  deleteSketchFile: (index: number) => void;
  updateFileCode: (index: number, content: string) => void;
  jumpToCodeLine: (line: number, fileIndex?: number) => void;

  verifyCode: () => CompileResult;
  runSimulator: () => void;
  pauseSimulation: () => void;
  stopSimulation: () => void;
  stepSimulation: () => void;
  stepSimulationLine: () => void;
  continueSimulationFromBreakpoint: () => void;
  toggleBreakpoint: (fileName: string, line: number) => void;
  resetSimulation: () => void;
  setSimSpeed: (speed: number) => void;
  repairComponent: (instanceId: string) => void;
  repairAllDamagedComponents: () => void;

  addComponent: (
    defId: string,
    options?: { worldX?: number; worldY?: number; snapToBreadboard?: boolean; gridPitch?: number }
  ) => string | null;
  copyComponent: (instanceId: string) => void;
  cutComponent: (instanceId: string) => void;
  pasteComponent: () => string | null;
  pasteComponentAt: (worldX?: number, worldY?: number) => string | null;
  duplicateComponent: (instanceId: string) => string | null;
  moveComponent: (
    instanceId: string,
    x: number,
    y: number,
    options?: { skipHistory?: boolean }
  ) => void;
  moveComponentsDelta: (
    instanceIds: string[],
    dx: number,
    dy: number,
    options?: { skipHistory?: boolean; label?: string }
  ) => void;
  snapComponentToHole: (
    instanceId: string,
    options?: { skipHistory?: boolean; gridPitch?: number }
  ) => void;
  snapComponentsBlockToGrid: (
    instanceIds: string[],
    anchorInstanceId?: string,
    gridPitch?: number,
    options?: { skipHistory?: boolean }
  ) => void;
  alignAllComponentsToGrid: (gridPitch?: number) => void;
  groupComponents: (instanceIds: string[], customLabel?: string) => string | null;
  ungroupComponents: (groupIdOrInstanceIds: string | string[]) => void;
  renameComponentGroup: (groupId: string, label: string) => void;
  duplicateComponentGroup: (groupId: string) => string[];
  removeComponentGroup: (groupIdOrInstanceIds: string | string[]) => void;
  wireGroupBlock: (
    groupId: string,
    options?: { connectPower?: boolean; connectSignals?: boolean; wireColor?: string }
  ) => number;
  rotateComponent: (instanceId: string) => void;
  transformComponent: (
    instanceId: string,
    patch: { rotation?: number; scale?: number; snapIfAligned?: boolean },
    options?: { skipHistory?: boolean }
  ) => void;
  removeComponent: (instanceId: string) => void;
  updateComponentRuntime: (
    instanceId: string,
    updater: (rt: ComponentRuntimeState) => ComponentRuntimeState
  ) => void;
  updateResistorValue: (instanceId: string, ohms: number) => void;
  updateComponentParams: (instanceId: string, patch: Partial<ComponentParams>) => void;
  updateComponentLabel: (instanceId: string, label: string) => void;

  addNote: (x: number, y: number, text?: string, color?: StickyNoteColor) => string;
  updateNote: (
    noteId: string,
    patch: Partial<Pick<CircuitNote, 'x' | 'y' | 'width' | 'height' | 'text' | 'color'>>,
    options?: { skipHistory?: boolean }
  ) => void;
  removeNote: (noteId: string) => void;
  clearNotes: () => void;

  addWire: (
    fromRef: string,
    toRef: string,
    color: string,
    options?: { autoRoute?: boolean; waypoints?: Array<[number, number]> }
  ) => void;
  autoRouteAllWires: () => void;
  autoArrangeCircuit: () => void;
  cleanUnusedAutoComponents: () => void;
  removeWire: (wireId: string) => void;
  clearWires: () => void;
  canUndoCircuit: boolean;
  canRedoCircuit: boolean;
  undoCircuit: () => void;
  redoCircuit: () => void;
  undoCircuitSteps: (steps: number) => void;
  redoCircuitSteps: (steps: number) => void;
  pushCircuitUndoSnapshot: (snapshot: CircuitHistorySnapshot) => void;

  setSerialTab: (tab: SerialTab) => void;
  toggleSerialCollapsed: () => void;
  toggleSerialHidden: () => void;
  setSerialHidden: (hidden: boolean) => void;
  setBaudRate: (baud: number) => void;
  toggleUsbSerialMonitor: () => void;
  resetUsbSerialBoard: () => Promise<void>;
  clearSerial: () => void;
  sendSerialText: (text: string) => void;
  clearBusTraffic: () => void;
  appendBusTrafficFrame: (frame: Omit<BusTrafficFrame, 'id'>) => void;

  triggerVirtualWirelessRx: (protocol: WirelessPacket['protocol'], topicOrPeer: string, payload: string) => void;
  clearWirelessPackets: () => void;
  toggleVirtualBle: () => void;
  toggleVirtualWifi: () => void;
  injectGsmSms: (sender: string, body: string) => void;
  injectLoraRx: (payload: string, rssi?: number) => void;
  injectMqttRx: (topic: string, payload: string) => void;
  injectHttpTestRequest: (method: string, path: string, body?: string) => void;
  addEspPeer: (name: string, protocol: MultiEspPeerNode['protocol']) => void;
  removeEspPeer: (id: string) => void;
  toggleEspPeerOnline: (id: string) => void;
  toggleEspPeerAutoReply: (id: string) => void;
  sendFromEspPeer: (id: string, payload: string) => void;
  setShowBluetoothRemote: (show: boolean) => void;
  applyBtRemoteInput: (clientId: string, inputs: BtRemoteInputState, sensors?: BtRemoteSensorPayload | null) => void;
  getBtRemoteTelemetrySnapshot: () => BtRemoteTelemetrySnapshot;

  storageFolderLinked: boolean;
  connectPhoneStorageFolder: () => Promise<boolean>;
  saveSimulatorToApk: () => void;
  saveSimulatorToStorageFolder: () => void;
  saveSketchToStorage: (sketch: SavedSketch) => void;
  exportSketchToDeviceStorage: (sketch?: SavedSketch) => Promise<void>;
  duplicateSimulator: () => void;
  duplicateSavedSketch: (sketch: SavedSketch) => void;
  deleteSimulator: () => void;
  deleteSavedSketch: (sketchOrId: SavedSketch | string) => void;
  exportCurrentSketchZip: () => Promise<void>;
  importSketchZip: (file: File) => Promise<void>;
  importSimulatorFile: (file: File) => Promise<void>;
  importNativeProjectFile: () => Promise<boolean>;
  requestLoadExample: (
    example: BuiltInExample,
    targetBoardId?: string,
    customName?: string
  ) => void;
  requestLoadRecent: (sketch: SavedSketch) => void;
  requestCreateNewSketch: (rawName: string) => void;
  resolvePendingUnsaved: (saveFirst: boolean, location?: SaveLocation) => void;
  dismissPendingUnsavedAction: () => void;

  boardPackages: BoardCorePackage[];
  boardIndexUpdatedAt: number | null;
  registryEntries: RegistryLibraryEntry[];
  registryUpdatedAt: number | null;
  registryBusy: boolean;
  dependencyReport: DependencyDiagnosticReport;

  refreshBoardPackageIndex: () => Promise<void>;
  installBoardPackage: (coreId: string, version?: string) => Promise<void>;
  upgradeBoardPackage: (coreId: string) => Promise<void>;
  removeBoardPackage: (coreId: string) => Promise<void>;

  toggleInstallLibrary: (libId: string) => void;
  updateLibrary: (libId: string) => void;
  installMissingLibByHeader: (header: string) => void;
  refreshLibraryRegistryIndex: () => Promise<void>;
  installRegistryLibrary: (
    entry: RegistryLibraryEntry,
    version?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  switchLibraryVersion: (
    libId: string,
    version: string
  ) => Promise<{ ok: boolean; error?: string }>;
  installLibraryFromUrlOrGit: (url: string) => Promise<{ ok: boolean; error?: string }>;
  installLibraryDependencies: (libIdOrName: string) => Promise<number>;
  installAllMissingWithDependencies: () => Promise<number>;
  importLibraryZip: (
    file: File
  ) => Promise<{ ok: true; lib: ArduinoLibrary } | { ok: false; error: string }>;
  importLibraryFiles: (
    files: File[]
  ) => Promise<{ ok: true; lib: ArduinoLibrary } | { ok: false; error: string }>;
  loadLibraryExample: (libId: string, exampleId?: string) => boolean;
  createOrUpdateCustomLibrary: (params: {
    id?: string;
    name: string;
    author?: string;
    version?: string;
    description?: string;
    headerName?: string;
    headerCode: string;
    cppName?: string;
    cppCode?: string;
  }) => Promise<ArduinoLibrary>;
  deleteCustomLibrary: (libId: string) => void;
  openLibraryInEditor: (libId: string) => void;
  registerCustomPlugin: (
    jsonStr: string,
    svgStr: string
  ) => { ok: true; def: ComponentDefinition } | { ok: false; error: string };
  deleteCustomPlugin: (pluginId: string) => void;

  setLang: (lang: LanguageCode) => void;
  setTheme: (theme: ThemeMode) => void;
  setSyntaxTheme: (syntaxTheme: SyntaxThemeId) => void;
  updateCustomThemeColors: (patch: CustomThemeColors) => void;
  resetCustomThemeColors: (group?: CustomThemeGroup) => void;
  setBreadboardColor: (color: BreadboardColor) => void;
  setShowComponentLabels: (show: boolean) => void;
  toggleComponentLabels: () => void;
  setFontSize: (size: number) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  setSimZoomPct: (pct: number) => void;
  applyHeaderZoom: (action: 'IN' | 'OUT' | 'RESET' | 'SET', pct?: number) => void;
  setBuzzerAudio: (enabled: boolean) => void;
  setSoundEffectsEnabled: (enabled: boolean) => void;
  toggleSoundEffects: () => void;
  setAutoSaveEnabled: (enabled: boolean) => void;
  setAutoSaveIntervalSec: (seconds: number) => void;
  setGithubRepo: (repo: string) => void;
  checkForAppUpdates: (repoOverride?: string, opts?: { silent?: boolean }) => Promise<void>;

  connectGithub: (token: string, remember: boolean) => Promise<boolean>;
  disconnectGithub: () => void;
  setGithubUploadTarget: (selectedRepo: string, branch: string) => void;
  createGithubRepo: (name: string, isPrivate: boolean) => Promise<boolean>;
  uploadSketchInoToGithub: (params: {
    sketch?: SavedSketch;
    fileName?: string;
    includeAllFiles?: boolean;
    folderPath: string;
    commitMessage: string;
  }) => Promise<boolean>;
  importInoFromGithub: (repo: string, branch: string, filePath: string) => Promise<boolean>;

  scanUsbPorts: (autoSelectNew?: boolean) => Promise<UsbDeviceBrief[]>;
  refreshHardwareDiagnostics: () => Promise<void>;
  installMissingCore: (coreId: string) => Promise<void>;
  setupEsp32Ready: () => Promise<void>;
  installUsbDriverAction: (
    mode: 'auto' | 'pick_file' | 'open_devmgmt' | 'open_download',
    hint?: string
  ) => Promise<void>;
  selectUsbPort: (portId: string) => void;
  refreshUsbDevices: () => Promise<void>;
  setBridgeUrl: (url: string) => void;
  setBridgePort: (port: string) => void;
  setUploadBaud: (baud: number) => void;
  setEspFlashOffset: (offset: number) => void;
  setFirmwareSource: (src: FirmwareSource) => void;
  readBoardMemoryOtg: () => Promise<void>;
  runHardwareVerifyOnly: () => void;
  loadFirmwareFromFile: (file: File) => Promise<void>;
  runHardwareCompileOnly: () => Promise<void>;
  runHardwareUpload: (mode: 'normal' | 'avr_blink_test' | 'esp_probe_only') => Promise<void>;
  runVerifyCompileAndUpload: () => Promise<void>;
  clearBuildCache: () => Promise<void>;
  exportFirmwareDownload: (format?: 'auto' | 'hex' | 'bin') => void;

  smartAudit: SmartAuditOutput;
  detectedHardwareProfile: DetectedHardwareProfile;
  validationReport: ValidationReport;
  lastFailureDiagnosis: FailureDiagnosis | null;
  codeBackups: CodeSnapshotBackup[];
  lastAutoRepairReport: AutoRepairRunReport | null;
  buildRecoveryLogs: BuildRecoveryLogEntry[];
  autoRepairBusy: boolean;
  runSmartAuditAndCompile: () => SmartAuditOutput;
  runAutoRepairLoop: () => Promise<AutoRepairRunReport>;
  applySingleSmartFix: (item: SmartAuditItem, allowLogicChange?: boolean) => Promise<boolean>;
  createCodeBackupSnapshot: (reasonMs: string, reasonEn?: string) => CodeSnapshotBackup;
  restoreCodeBackup: (backupId?: string) => boolean;
  applyDetectedHardwareProfile: () => void;
  runBuildRecoveryAndRetry: (target?: 'compile' | 'upload') => Promise<void>;
  clearFailureDiagnosis: () => void;

  learningProgress: LearningProgressState;
  markLearningQuizScore: (lessonId: string, score: number, total: number) => void;
  markLearningChallengePassed: (lessonId: string) => void;
  markLearningLessonCompleted: (lessonId: string, completed?: boolean) => void;
  setLastLearningLessonId: (lessonId: string) => void;
  openLearningLessonInIde: (params: {
    title: string;
    boardId: string;
    files: SketchFileTab[];
    exampleId?: string;
  }) => void;

  clearStatusMessage: () => void;
}

function alignMainSketchFileWithFolder(sketchName: string, files: SketchFileTab[]): SketchFileTab[] {
  if (files.length === 0) return files;
  const expectedName = getExpectedMainSketchFileName(sketchName, files[0]?.name);
  if (files[0].name === expectedName) return files;
  return files.map((f, idx) => (idx === 0 ? { ...f, name: expectedName } : f));
}

const IdeContext = createContext<IdeContextValue | null>(null);

export const IdeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const initialDraft = useMemo(() => loadActiveDraftSnapshot(), []);
  const firstExample = BUILTIN_EXAMPLES[0];
  const initialBoard = useMemo(() => {
    const wantedId = initialDraft?.boardId ?? firstExample.boardId;
    return BUILTIN_BOARDS.find((b) => b.id === wantedId) ?? BUILTIN_BOARDS[0];
  }, [initialDraft, firstExample.boardId]);
  const initialPlugins = useMemo(() => loadCustomPlugins(), []);
  const initialDefs = useMemo(() => [...BUILTIN_COMPONENTS, ...initialPlugins], [initialPlugins]);

  const initialComponents = useMemo(
    () =>
      (initialDraft ? initialDraft.circuit.components : firstExample.circuit.components).map((c) => ({
        ...c,
        params: { ...c.params },
        runtimeState: { ...c.runtimeState },
      })),
    [initialDraft, firstExample.circuit.components]
  );

  const initialWires = useMemo(
    () =>
      (initialDraft ? initialDraft.circuit.wires : firstExample.circuit.wires).map((w) => ({
        ...w,
      })),
    [initialDraft, firstExample.circuit.wires]
  );

  const initialNotes = useMemo(
    () =>
      (initialDraft ? initialDraft.circuit.notes ?? [] : firstExample.circuit.notes ?? []).map((n) => ({
        ...n,
      })),
    [initialDraft, firstExample.circuit.notes]
  );

  const initialNetlist = useMemo(
    () =>
      solveCircuitNetlist(
        initialBoard,
        initialComponents,
        initialDefs,
        initialWires,
        {}
      ),
    [initialBoard, initialComponents, initialDefs, initialWires]
  );

  const [state, setState] = useState<IdeState>(() => ({
    lang: initialPrefs.lang ?? 'ms',
    theme: initialPrefs.theme === 'LIGHT' ? 'LIGHT' : 'DARK',
    syntaxTheme: initialPrefs.syntaxTheme ?? 'DEFAULT',
    customThemeColors: initialPrefs.customThemeColors ?? {},
    breadboardColor: initialPrefs.breadboardColor ?? 'WHITE',
    showComponentLabels: initialPrefs.showComponentLabels ?? true,
    fontSize: initialPrefs.fontSize ?? 14,
    layoutMode: initialPrefs.layoutMode ?? 'AUTO',
    simZoomPct: 100,
    buzzerAudio: initialPrefs.buzzerAudio ?? true,
    soundEffectsEnabled: initialPrefs.soundEffectsEnabled ?? true,
    autoSaveEnabled: initialPrefs.autoSaveEnabled ?? true,
    autoSaveIntervalSec: initialPrefs.autoSaveIntervalSec ?? 15,
    paneView: 'SPLIT',
    simViewMode: 'VIEW_2D',
    isFullscreenLandscape: false,
    autoSyncCircuit: true,
    activeModal: null,
    showTeaching: false,
    showKeyboardShortcuts: false,
    showThemeCustomizer: false,
    showSyntaxThemePreview: false,
    showHardwareUpload: false,
    showHexInspector: false,
    showExportConfig: false,
    showOllamaAssistant: false,
    ollamaEnabled: (() => {
      try {
        return localStorage.getItem('arduinosim_ollama_enabled_v1') !== 'false';
      } catch {
        return true;
      }
    })(),

    sketchId: initialDraft?.sketchId ?? `sketch_${Date.now()}`,
    sketchName: initialDraft?.sketchName ?? firstExample.titleEn,
    selectedBoardId: initialBoard.id,
    boards: BUILTIN_BOARDS,
    definitions: initialDefs,
    libraries: loadSavedLibraries(),
    savedSketches: loadSavedSketches(),
    recentSketches: [],
    storageSketches: [],
    discardedUnsavedSketches: [],
    files: alignMainSketchFileWithFolder(
      initialDraft?.sketchName ?? firstExample.titleEn,
      (initialDraft ? initialDraft.files : firstExample.files).map((f) => ({ ...f }))
    ),
    activeFileIndex: 0,
    hasUnsaved: false,
    lastSavedAt: initialDraft?.savedAt ?? null,
    currentSaveLocation: initialDraft?.currentSaveLocation ?? 'APK',

    components: initialComponents,
    wires: initialWires,
    notes: initialNotes,
    circuitUndoStack: [],
    circuitRedoStack: [],
    clipboardComponent: null,
    pinStates: {},
    netlist: initialNetlist,

    compileResult: null,
    simRunning: false,
    simPaused: false,
    simSpeed: 1,
    simTimeMs: 0,
    activeSimLine: null,
    jumpToLine: null,
    breakpointsByFile: {},
    pausedAtBreakpointLine: null,
    debugWatchVars: [],

    serialCollapsed: false,
    serialHidden: false,
    serialTab: 'COMPILE',
    serialLines: [],
    baudRate: 9600,
    usbMonitorConnected: false,
    usbMonitorStatus: null,

    oscilloscopeSamples: [],
    logicTransitions: [],
    busTraffic: [],
    wireless: { ...INITIAL_WIRELESS_STATE },
    multiEspPeers: [
      {
        id: 'peer_esp32_gateway',
        name: 'ESP32_Gateway_Node2',
        macAddress: 'AA:BB:CC:DD:EE:02',
        protocol: 'ESPNOW',
        online: true,
        autoReply: true,
        lastPacket: '',
        lastSeenMs: 0,
      },
      {
        id: 'peer_lora_relay',
        name: 'LoRa_Relay_SX1278',
        macAddress: 'LORA:433MHz:NODE2',
        protocol: 'LORA',
        online: true,
        autoReply: true,
        lastPacket: '',
        lastSeenMs: 0,
      },
    ],
    showBluetoothRemote: false,
    hardware: {
      connectedPortLabel: null,
      selectedUsbPortId: null,
      bridgeUrl: 'http://127.0.0.1:8765',
      bridgePort: '/dev/ttyUSB0',
      uploadBaud: 115200,
      espFlashOffset: 0x10000,
      firmwareSource: 'BRIDGE',
      compiledHex: null,
      compiledBin: null,
      customFileName: null,
      verifySnapshot: '',
      isBusy: false,
      progress: null,
      logs: [],
      usbSupported: isWebSerialSupported() || Boolean(getElectronSerial()),
      usbDevices: [],
      memoryReport: null,
      cliAvailable: null,
      cliPath: null,
      bridgeOnline: null,
      missingDriverHints: [],
      missingCore: null,
      installingCoreId: null,
      installedCores: [],
      buildCacheStats: null,
    },

    activeScreen: 'MAIN_MENU',
    mainMenuSection: 'FILES',
    githubRepo: initialPrefs.githubRepo ?? 'lele59-png/Arduinosim-compiler-zer0',
    githubAuth: loadGithubAuth(),
    installedVersionName: INSTALLED_VERSION_NAME,
    updateChecking: false,
    updateInfo: null,
    updateError: null,
    statusMessage: null,
    pendingUnsavedAction: null,
  }));

  const stateRef = useRef(state);
  stateRef.current = state;

  const vmRef = useRef<ArduinoVM | null>(null);
  const serialRxQueueRef = useRef<number[]>([]);
  const partialSerialLineIdRef = useRef<string | null>(null);
  const lastFingerprintRef = useRef<string>('');
  const lastLabelSyncKeyRef = useRef<string>('');
  const activeUsbPortRef = useRef<WebSerialPortLike | null>(null);
  const monitorPortRef = useRef<WebSerialPortLike | null>(null);
  const nativeMonitorPortRef = useRef<string | null>(null);
  const monitorCancelRef = useRef(false);
  const usbRxPartialRef = useRef<{ lineId: string | null; buf: string }>({
    lineId: null,
    buf: '',
  });
  const lastAutoBoardCodeRef = useRef<string>('');
  const lastAutoPortBoardSwitchRef = useRef<string | null>(null);
  const lastPushedDiagSigRef = useRef<string>('');
  const lastFaultToastSigRef = useRef<string>('');
  const verifyCacheRef = useRef<{
    boardId: string;
    libsKey: string;
    fileHashes: Record<string, string>;
    fullKey: string;
    result: CompileResult | null;
  }>({
    boardId: '',
    libsKey: '',
    fileHashes: {},
    fullKey: '',
    result: null,
  });
  const buildCacheSessionRef = useRef<{ hits: number; misses: number }>({ hits: 0, misses: 0 });
  const updateCheckInFlightRef = useRef<Promise<void> | null>(null);

  const recordBuildCacheStats = useCallback(
    (
      source: 'CLI' | 'SIM',
      fqbn: string,
      raw: RemoteCompileCacheStats | null | undefined,
      fallbackFilesCount: number,
      fallbackDurationMs: number
    ): BuildCacheStats => {
      const stats: RemoteCompileCacheStats = raw ?? {
        mode: 'INCREMENTAL',
        hits: 0,
        misses: Math.max(1, fallbackFilesCount),
        hitRatePct: 0,
        durationMs: Math.max(1, fallbackDurationMs),
        changedFiles: Math.max(1, fallbackFilesCount),
        cachedFiles: 0,
        coreCached: false,
      };
      const nextSessionHits = buildCacheSessionRef.current.hits + stats.hits;
      const nextSessionMisses = buildCacheSessionRef.current.misses + stats.misses;
      buildCacheSessionRef.current = { hits: nextSessionHits, misses: nextSessionMisses };
      const sessionTotal = Math.max(1, nextSessionHits + nextSessionMisses);
      return {
        mode: stats.mode,
        source,
        hits: stats.hits,
        misses: stats.misses,
        hitRatePct: stats.hitRatePct,
        sessionHits: nextSessionHits,
        sessionMisses: nextSessionMisses,
        sessionHitRatePct: Math.round((nextSessionHits / sessionTotal) * 100),
        durationMs: Math.max(1, Math.round(stats.durationMs)),
        changedFiles: stats.changedFiles,
        cachedFiles: stats.cachedFiles,
        coreCached: stats.coreCached,
        fqbn,
        updatedAt: Date.now(),
      };
    },
    []
  );

  const selectedBoard = useMemo(
    () => state.boards.find((b) => b.id === state.selectedBoardId) ?? state.boards[0],
    [state.boards, state.selectedBoardId]
  );

  const codeAnalysis = useMemo(
    () => analyzeSketchHardware(state.files, state.boards, selectedBoard, state.definitions),
    [state.files, state.boards, selectedBoard, state.definitions]
  );

  const [dismissedUncertainIds, setDismissedUncertainIds] = useState<string[]>([]);
  const uncertainConnections = useMemo(() => {
    const rawItems = analyzeUncertainConnections(
      state.files,
      selectedBoard,
      state.components,
      state.definitions
    );
    const dismissed = new Set(dismissedUncertainIds);
    return rawItems.filter((item) => !dismissed.has(item.id));
  }, [state.files, selectedBoard, state.components, state.definitions, dismissedUncertainIds]);

  const [virtualEsp32Files, setVirtualEsp32Files] = useState<VirtualEsp32StorageFile[]>(() =>
    loadVirtualEsp32Files()
  );

  useEffect(() => {
    persistVirtualEsp32Files(virtualEsp32Files);
  }, [virtualEsp32Files]);

  const t = useMemo(() => getTranslation(state.lang), [state.lang]);

  const exposedState = useMemo<IdeState>(
    () => ({
      ...state,
      recentSketches: state.savedSketches.filter((sk) => sk.saveLocation === 'APK'),
      storageSketches: state.savedSketches.filter((sk) => sk.saveLocation === 'STORAGE_ARDUINOSIM'),
      discardedUnsavedSketches: state.savedSketches.filter(
        (sk) => sk.saveLocation === 'UNSAVED_DISCARDED'
      ),
    }),
    [state]
  );

  const [storageFolderLinked, setStorageFolderLinked] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [ollamaPowerBusy, setOllamaPowerBusy] = useState(false);

  const [boardPackages, setBoardPackages] = useState<BoardCorePackage[]>(() =>
    loadPersistedBoardPackages([])
  );
  const [boardIndexUpdatedAt, setBoardIndexUpdatedAt] = useState<number | null>(() =>
    getBoardIndexLastUpdated()
  );
  const [registryEntries, setRegistryEntries] = useState<RegistryLibraryEntry[]>(
    CURATED_ECOSYSTEM_REGISTRY
  );
  const [registryUpdatedAt, setRegistryUpdatedAt] = useState<number | null>(() =>
    getRegistryIndexLastUpdated()
  );
  const [registryBusy, setRegistryBusy] = useState(false);
  const registryEntriesRef = useRef(registryEntries);
  registryEntriesRef.current = registryEntries;
  const boardPackagesRef = useRef(boardPackages);
  boardPackagesRef.current = boardPackages;

  const [cliDetectedBoards, setCliDetectedBoards] = useState<CliDetectedBoardPort[]>([]);
  const [lastFailureDiagnosis, setLastFailureDiagnosis] = useState<FailureDiagnosis | null>(null);
  const [codeBackups, setCodeBackups] = useState<CodeSnapshotBackup[]>([]);
  const [lastAutoRepairReport, setLastAutoRepairReport] = useState<AutoRepairRunReport | null>(null);
  const [buildRecoveryLogs, setBuildRecoveryLogs] = useState<BuildRecoveryLogEntry[]>([]);
  const [autoRepairBusy, setAutoRepairBusy] = useState(false);
  const [learningProgress, setLearningProgress] = useState<LearningProgressState>(() =>
    loadLearningProgress()
  );

  const pushRecoveryLog = useCallback(
    (
      stage: BuildRecoveryLogEntry['stage'],
      status: BuildRecoveryLogEntry['status'],
      message: string
    ) => {
      setBuildRecoveryLogs((prev) => [
        ...prev.slice(-59),
        {
          id: `rlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestampMs: Date.now(),
          stage,
          status,
          message,
        },
      ]);
    },
    []
  );

  const dependencyReport = useMemo<DependencyDiagnosticReport>(
    () =>
      analyzeLibraryDependenciesAndConflicts({
        files: state.files,
        libraries: state.libraries,
        board: selectedBoard,
        registryEntries,
      }),
    [state.files, state.libraries, selectedBoard, registryEntries]
  );

  const smartAudit = useMemo<SmartAuditOutput>(
    () =>
      runSmartCompileAudit({
        files: state.files,
        board: selectedBoard,
        boards: state.boards,
        libraries: state.libraries,
        registryEntries,
        lang: state.lang,
      }),
    [state.files, selectedBoard, state.boards, state.libraries, registryEntries, state.lang]
  );

  const detectedHardwareProfile = useMemo<DetectedHardwareProfile>(
    () =>
      detectHardwareProfile({
        selectedBoard,
        boards: state.boards,
        usbDevices: state.hardware.usbDevices,
        selectedUsbPortId: state.hardware.selectedUsbPortId,
        cliDetectedBoards,
        codeRecommendedBoardId: smartAudit.recommendedBoardId,
      }),
    [
      selectedBoard,
      state.boards,
      state.hardware.usbDevices,
      state.hardware.selectedUsbPortId,
      cliDetectedBoards,
      smartAudit.recommendedBoardId,
    ]
  );

  const validationReport = useMemo<ValidationReport>(
    () =>
      validateHardwareAndSimulator({
        files: state.files,
        board: selectedBoard,
        boards: state.boards,
        circuit: {
          components: state.components,
          wires: state.wires,
          notes: state.notes,
        },
        definitions: state.definitions,
        netlist: state.netlist,
        compileResult: state.compileResult ?? smartAudit.compileResult,
        dependencyReport,
        hardware: state.hardware,
        detectedProfile: detectedHardwareProfile,
      }),
    [
      state.files,
      selectedBoard,
      state.boards,
      state.components,
      state.wires,
      state.notes,
      state.definitions,
      state.netlist,
      state.compileResult,
      smartAudit.compileResult,
      dependencyReport,
      state.hardware,
      detectedHardwareProfile,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    void loadCachedRegistryCatalog().then((res) => {
      if (cancelled) return;
      if (res.entries.length > 0) setRegistryEntries(res.entries);
      if (res.updatedAt) setRegistryUpdatedAt(res.updatedAt);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (state.hardware.installedCores.length === 0) return;
    setBoardPackages((prev) => {
      const cliSet = new Set(state.hardware.installedCores.map((c) => c.toLowerCase()));
      let changed = false;
      const next = prev.map((pkg) => {
        const isCli = cliSet.has(pkg.id.toLowerCase());
        if (isCli && (!pkg.installed || pkg.source !== 'CLI')) {
          changed = true;
          return {
            ...pkg,
            installed: true,
            installedVersion: pkg.installedVersion || pkg.latestVersion,
            source: 'CLI' as const,
          };
        }
        return pkg;
      });
      if (changed) persistBoardPackages(next);
      return changed ? next : prev;
    });
  }, [state.hardware.installedCores]);

  const refreshOllamaStatus = useCallback(async (): Promise<OllamaStatus | null> => {
    const bridge = getElectronOllama();
    if (!bridge) return null;
    try {
      const st = await bridge.getStatus();
      setOllamaStatus(st);
      return st;
    } catch {
      return null;
    }
  }, []);

  const toggleOllamaEnabled = useCallback(
    async (force?: boolean): Promise<{ ok: boolean; error?: string }> => {
      const bridge = getElectronOllama();
      const next = typeof force === 'boolean' ? force : !stateRef.current.ollamaEnabled;
      try {
        localStorage.setItem('arduinosim_ollama_enabled_v1', String(next));
      } catch {
        // ignore storage errors
      }
      setState((s) => ({ ...s, ollamaEnabled: next }));
      if (!bridge) {
        return { ok: true };
      }
      setOllamaPowerBusy(true);
      try {
        const res = typeof bridge.setEnabled === 'function'
          ? await bridge.setEnabled(next)
          : next
          ? await bridge.startServer()
          : await bridge.stopServer();
        if (res.status) {
          setOllamaStatus(res.status);
        } else {
          await refreshOllamaStatus();
        }
        return { ok: res.ok, error: res.error };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        setOllamaPowerBusy(false);
      }
    },
    [refreshOllamaStatus]
  );

  // Sync persisted Electron Ollama ON/OFF & pre-bundled model status on launch
  useEffect(() => {
    const bridge = getElectronOllama();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      const st = await refreshOllamaStatus();
      if (cancelled || !st) return;
      let wanted = true;
      try {
        const raw = localStorage.getItem('arduinosim_ollama_enabled_v1');
        if (raw !== null) {
          wanted = raw !== 'false';
        } else if (typeof st.enabled === 'boolean') {
          wanted = st.enabled;
        }
      } catch {
        wanted = typeof st.enabled === 'boolean' ? st.enabled : true;
      }
      setState((s) => ({ ...s, ollamaEnabled: wanted }));
      if (wanted && !st.running && st.installed) {
        const started = await bridge.startServer();
        if (!cancelled && started.status) setOllamaStatus(started.status);
      } else if (!wanted && st.running && typeof bridge.stopServer === 'function') {
        const stopped = await bridge.stopServer();
        if (!cancelled && stopped.status) setOllamaStatus(stopped.status);
      }
    })();

    const unsubPull = bridge.onPullProgress((ev) => {
      if (cancelled) return;
      if (ev.status === 'completed' || ev.status === 'success' || ev.pct === 100) {
        void refreshOllamaStatus();
      }
    });

    return () => {
      cancelled = true;
      unsubPull();
    };
  }, [refreshOllamaStatus]);

  // Provision storage folder, load disk/OPFS sketches, & silently check for updates
  useEffect(() => {
    void ensureOpfsArduinoSimFolder();
    void hasConnectedPhoneFolder().then((ok) => setStorageFolderLinked(ok));
    void loadSavedSketchesFromStorageFolders().then((diskSketches) => {
      if (!diskSketches || diskSketches.length === 0) return;
      setState((s) => {
        const existingIds = new Set(s.savedSketches.map((x) => x.id));
        const existingSlugs = new Set(s.savedSketches.map((x) => `${x.name.toLowerCase()}::${x.saveLocation}`));
        const additions = diskSketches.filter(
          (d) => !existingIds.has(d.id) && !existingSlugs.has(`${d.name.toLowerCase()}::${d.saveLocation}`)
        );
        if (additions.length === 0) return s;
        const merged = [...additions, ...s.savedSketches];
        try {
          localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        return { ...s, savedSketches: merged };
      });
    });
    void loadSavedLibrariesFromStorageFolders().then((diskLibs) => {
      if (!diskLibs || diskLibs.length === 0) return;
      const normName = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
      setState((s) => {
        const updated = s.libraries.map((lib) => {
          const libSlug = normName(lib.name);
          const matchedDisk = diskLibs.find(
            (dl) =>
              normName(dl.name) === libSlug ||
              dl.headers.some((dh) => matchesLibraryHeader(lib.headers, dh))
          );
          if (!matchedDisk) return lib;
          return {
            ...lib,
            installed: true,
            version: matchedDisk.version || lib.version,
            folderPath: matchedDisk.folderPath || lib.folderPath,
            architectures:
              matchedDisk.architectures && matchedDisk.architectures.length > 0
                ? matchedDisk.architectures
                : lib.architectures,
            dependencies:
              matchedDisk.dependencies && matchedDisk.dependencies.length > 0
                ? matchedDisk.dependencies
                : lib.dependencies,
            license: matchedDisk.license || lib.license,
            examples:
              matchedDisk.examples && matchedDisk.examples.length > 0
                ? matchedDisk.examples
                : lib.examples,
            ...(matchedDisk.files && matchedDisk.files.length > 0 ? { files: matchedDisk.files } : {}),
          };
        });
        const additions: ArduinoLibrary[] = [];
        for (const dl of diskLibs) {
          const dlSlug = normName(dl.name);
          const alreadyExists = updated.some(
            (lib) =>
              normName(lib.name) === dlSlug ||
              dl.headers.some((dh) => matchesLibraryHeader(lib.headers, dh))
          );
          if (!alreadyExists) {
            additions.push({
              ...dl,
              simStatus: dl.files && dl.files.length > 0 ? 'SIMULATED' : dl.simStatus || 'SIMULATED',
              installed: true,
            });
          }
        }
        return { ...s, libraries: [...additions, ...updated] };
      });
    });
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      if (!updateCheckInFlightRef.current) {
        setState((s) => ({ ...s, updateChecking: true, updateError: null }));
        const p = checkLatestRelease(stateRef.current.githubRepo, {
          token: stateRef.current.githubAuth.token,
        })
          .then((info) => {
            setState((s) => ({ ...s, updateChecking: false, updateInfo: info, updateError: null }));
          })
          .catch(() => {
            // ignore offline / unpublished release errors on startup
            setState((s) => ({ ...s, updateChecking: false }));
          })
          .finally(() => {
            if (updateCheckInFlightRef.current === p) {
              updateCheckInFlightRef.current = null;
            }
          });
        updateCheckInFlightRef.current = p;
      }
    }
  }, []);

  // Apply root theme, syntax highlighting scheme, and custom palette overrides cleanly
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-black-red');
    if (state.theme === 'DARK') {
      root.classList.add('dark');
    }
    if (state.syntaxTheme && state.syntaxTheme !== 'DEFAULT') {
      root.dataset.syntaxTheme = state.syntaxTheme;
    } else {
      delete root.dataset.syntaxTheme;
    }

    const styleId = 'arduinosim-custom-theme-vars';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    const validDecls: string[] = [];
    for (const meta of CUSTOM_THEME_TOKENS) {
      const val = state.customThemeColors[meta.key];
      if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
        validDecls.push(`${meta.key}: ${val.trim()};`);
      }
    }

    if (validDecls.length > 0) {
      root.dataset.customTheme = 'true';
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }
      styleEl.textContent =
        `:root[data-custom-theme="true"],` +
        `:root.dark[data-custom-theme="true"],` +
        `:root.theme-black-red[data-custom-theme="true"],` +
        `:root[data-custom-theme="true"][data-syntax-theme],` +
        `:root.dark[data-custom-theme="true"][data-syntax-theme],` +
        `:root.theme-black-red[data-custom-theme="true"][data-syntax-theme] { ${validDecls.join(' ')} }`;
    } else {
      delete root.dataset.customTheme;
      if (styleEl) styleEl.remove();
    }
  }, [state.theme, state.syntaxTheme, state.customThemeColors]);

  // Persist user preferences
  useEffect(() => {
    try {
      const prefs: PrefsSnapshot = {
        lang: state.lang,
        theme: state.theme,
        syntaxTheme: state.syntaxTheme,
        customThemeColors: state.customThemeColors,
        breadboardColor: state.breadboardColor,
        showComponentLabels: state.showComponentLabels,
        fontSize: state.fontSize,
        layoutMode: state.layoutMode,
        buzzerAudio: state.buzzerAudio,
        soundEffectsEnabled: state.soundEffectsEnabled,
        autoSaveEnabled: state.autoSaveEnabled,
        autoSaveIntervalSec: state.autoSaveIntervalSec,
        githubRepo: state.githubRepo,
      };
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore quota errors
    }
  }, [
    state.lang,
    state.theme,
    state.syntaxTheme,
    state.customThemeColors,
    state.breadboardColor,
    state.showComponentLabels,
    state.fontSize,
    state.layoutMode,
    state.buzzerAudio,
    state.soundEffectsEnabled,
    state.autoSaveEnabled,
    state.autoSaveIntervalSec,
    state.githubRepo,
  ]);

  // Persist libraries
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIBS_KEY, JSON.stringify(state.libraries));
    } catch {
      // ignore quota errors
    }
  }, [state.libraries]);

  // Sync buzzer & tactile audio engine settings
  useEffect(() => {
    buzzerAudioEngine.setEnabled(state.buzzerAudio);
  }, [state.buzzerAudio]);

  useEffect(() => {
    tactileAudioEngine.setEnabled(state.soundEffectsEnabled);
  }, [state.soundEffectsEnabled]);

  // Real-time syntax & compiler diagnostics service -> updates live compileResult & pushes human-friendly alerts to Serial Monitor
  useEffect(() => {
    if (state.activeScreen !== 'IDE') return;
    const timer = window.setTimeout(() => {
      const cur = stateRef.current;
      const board = cur.boards.find((b) => b.id === cur.selectedBoardId) ?? cur.boards[0];
      const analysis = analyzeSymbolAndSyntaxDiagnostics(
        cur.files,
        board,
        cur.libraries,
        cur.lang
      );

      const errorItems = analysis.items.filter((it) => it.severity === 'error');
      const errSig = errorItems
        .map((it) => `${it.file}:${it.line}:${it.title}:${it.message}`)
        .join('|');

      let newDiagnosticLogs: SerialLogLine[] = [];
      if (errSig && errSig !== lastPushedDiagSigRef.current) {
        lastPushedDiagSigRef.current = errSig;
        const isMsLang = cur.lang === 'ms';
        const now = Date.now();
        newDiagnosticLogs = errorItems.slice(0, 3).map((it, idx) => {
          const catPrefix =
            it.category === 'SYMBOL'
              ? isMsLang
                ? 'SIMBOL'
                : 'SYMBOL'
              : it.category === 'SYNTAX'
              ? isMsLang
                ? 'SINTAKS'
                : 'SYNTAX'
              : isMsLang
              ? 'RALAT'
              : 'ERROR';
          const fixPart = it.exampleFix
            ? isMsLang
              ? ` | Contoh: ${it.exampleFix}`
              : ` | Fix: ${it.exampleFix}`
            : '';
          return {
            id: `diag_${now}_${idx}_${Math.random()}`,
            timestampMs: now,
            source: 'diagnostic' as const,
            text: `[${catPrefix} · ${it.file}:${it.line}] ${it.title} — ${it.message}${fixPart}`,
          };
        });
      } else if (!errSig && lastPushedDiagSigRef.current) {
        lastPushedDiagSigRef.current = '';
        const isMsLang = cur.lang === 'ms';
        newDiagnosticLogs = [
          {
            id: `diag_ok_${Date.now()}`,
            timestampMs: Date.now(),
            source: 'diagnostic' as const,
            text: isMsLang
              ? '[SEMAK KOD OK] Semua ralat sintaks dan simbol telah dibetulkan.'
              : '[CODE CHECK OK] All syntax and symbol errors resolved.',
          },
        ];
      }

      setState((s) => ({
        ...s,
        compileResult: analysis.compileResult,
        serialLines:
          newDiagnosticLogs.length > 0
            ? [...s.serialLines.slice(-(240 - newDiagnosticLogs.length)), ...newDiagnosticLogs]
            : s.serialLines,
      }));
    }, 480);

    return () => window.clearTimeout(timer);
  }, [state.activeScreen, state.files, state.selectedBoardId, state.libraries, state.lang]);

  const showToast = useCallback((msg: string) => {
    setState((s) => ({ ...s, statusMessage: msg }));
  }, []);

  const clearStatusMessage = useCallback(() => {
    setState((s) => ({ ...s, statusMessage: null }));
  }, []);

  const appendSerialLine = useCallback((text: string, source: SerialLogLine['source'] = 'sim') => {
    if (source === 'sim' || source === 'usb') {
      tactileAudioEngine.playSerialRx();
    }
    if (source !== 'usb') {
      partialSerialLineIdRef.current = null;
    }
    setState((s) => {
      const next: SerialLogLine[] = [
        ...s.serialLines.slice(-240),
        { id: `ser_${Date.now()}_${Math.random()}`, timestampMs: Date.now(), text, source },
      ];
      return { ...s, serialLines: next };
    });
  }, []);

  const appendOrUpdateUsbSerialChunk = useCallback((rawChunk: string) => {
    if (!rawChunk) return;
    tactileAudioEngine.playSerialRx();
    const normalized = rawChunk.replace(/\r\n/g, '\n');
    const segments = normalized.split('\n');

    setState((s) => {
      let lines = [...s.serialLines];
      const tracker = usbRxPartialRef.current;

      const applyCarriageReturn = (prev: string, nextSeg: string) => {
        const combined = prev + nextSeg;
        const lastCr = combined.lastIndexOf('\r');
        return lastCr >= 0 ? combined.slice(lastCr + 1) : combined;
      };

      const upsertPartial = (textVal: string, commit: boolean) => {
        if (tracker.lineId) {
          const idx = lines.findIndex((ln) => ln.id === tracker.lineId);
          if (idx >= 0) {
            lines[idx] = { ...lines[idx], text: textVal, timestampMs: Date.now() };
            if (commit) {
              tracker.lineId = null;
              tracker.buf = '';
            }
            return;
          }
        }
        const id = `ser_usb_${Date.now()}_${Math.random()}`;
        lines = [
          ...lines.slice(-240),
          { id, timestampMs: Date.now(), text: textVal, source: 'usb' },
        ];
        if (commit) {
          tracker.lineId = null;
          tracker.buf = '';
        } else {
          tracker.lineId = id;
          tracker.buf = textVal;
        }
      };

      if (segments.length === 1) {
        const nextText = applyCarriageReturn(tracker.buf, segments[0]);
        upsertPartial(nextText, false);
        return { ...s, serialLines: lines };
      }

      // First segment finishes any partial buffer
      const firstText = applyCarriageReturn(tracker.buf, segments[0]);
      upsertPartial(firstText, true);

      // Middle complete lines
      for (let i = 1; i < segments.length - 1; i++) {
        const segText = applyCarriageReturn('', segments[i]);
        const id = `ser_usb_${Date.now()}_${Math.random()}`;
        lines = [
          ...lines.slice(-240),
          { id, timestampMs: Date.now(), text: segText, source: 'usb' },
        ];
      }

      // Trailing partial segment (only keep if non-empty)
      const tail = segments[segments.length - 1];
      if (tail.length > 0) {
        const tailText = applyCarriageReturn('', tail);
        upsertPartial(tailText, false);
      }

      return { ...s, serialLines: lines };
    });
  }, []);

  const handleSerialPrintChunk = useCallback((text: string, isNewline: boolean) => {
    tactileAudioEngine.playSerialRx();
    setState((s) => {
      const pid = partialSerialLineIdRef.current;
      if (pid) {
        const idx = s.serialLines.findIndex((ln) => ln.id === pid);
        if (idx >= 0) {
          const updated = [...s.serialLines];
          updated[idx] = { ...updated[idx], text, timestampMs: Date.now() };
          if (isNewline) partialSerialLineIdRef.current = null;
          return { ...s, serialLines: updated };
        }
      }
      const id = `ser_${Date.now()}_${Math.random()}`;
      partialSerialLineIdRef.current = isNewline ? null : id;
      return {
        ...s,
        serialLines: [
          ...s.serialLines.slice(-240),
          { id, timestampMs: Date.now(), text, source: 'sim' },
        ],
      };
    });
  }, []);

  const handleWirelessEvent = useCallback((ev: WirelessSimEvent) => {
    setState((s) => {
      const w = { ...s.wireless };
      if (ev.wifiMode !== undefined) w.wifiMode = ev.wifiMode;
      if (ev.wifiSsid !== undefined) w.wifiSsid = ev.wifiSsid;
      if (ev.wifiIp !== undefined) w.wifiIp = ev.wifiIp;
      if (ev.wifiConnected !== undefined) w.wifiConnected = ev.wifiConnected;
      if (ev.mqttConnected !== undefined) w.mqttConnected = ev.mqttConnected;
      if (ev.mqttBroker !== undefined) w.mqttBroker = ev.mqttBroker;
      if (ev.mqttSubscribe && !w.mqttSubscriptions.includes(ev.mqttSubscribe)) {
        w.mqttSubscriptions = [...w.mqttSubscriptions, ev.mqttSubscribe];
      }
      if (ev.bleEnabled !== undefined) w.bleEnabled = ev.bleEnabled;
      if (ev.bleDeviceName !== undefined) w.bleDeviceName = ev.bleDeviceName;
      if (ev.btClassicConnected !== undefined) w.btClassicConnected = ev.btClassicConnected;
      if (ev.btPairedPeer !== undefined) w.btPairedPeer = ev.btPairedPeer;
      if (ev.packet) {
        w.packets = [
          ...w.packets.slice(-119),
          {
            id: `wp_${Date.now()}_${Math.random()}`,
            timestampMs: Date.now(),
            ...ev.packet,
          },
        ];
      }
      return { ...s, wireless: w };
    });

    // Multi-ESP32 virtual peer auto-reply for ESP-NOW / LORA / MQTT TX frames
    if (ev.packet && ev.packet.direction === 'TX' && !ev.packet.payload.startsWith('ACK:')) {
      const txProto = ev.packet.protocol;
      const txPayload = ev.packet.payload;
      const txTopic = ev.packet.topicOrPeer;
      const onlinePeer = stateRef.current.multiEspPeers.find(
        (p) => p.online && p.autoReply && p.protocol === txProto
      );
      const vm = vmRef.current;
      if (onlinePeer && vm) {
        window.setTimeout(() => {
          if (vmRef.current !== vm || !vm.running) return;
          const reply = `ACK:${onlinePeer.name} rx "${txPayload.slice(0, 48)}"`;
          if (txProto === 'ESPNOW') {
            vm.injectEspNowPacket(onlinePeer.macAddress, reply);
          } else if (txProto === 'LORA') {
            vm.injectLoraPacket(reply, -58);
          } else if (txProto === 'MQTT') {
            vm.injectMqttMessage(`${txTopic}/ack`, reply);
          }
          setState((st) => ({
            ...st,
            multiEspPeers: st.multiEspPeers.map((peer) =>
              peer.id === onlinePeer.id
                ? { ...peer, lastPacket: txPayload.slice(0, 64), lastSeenMs: Date.now() }
                : peer
            ),
          }));
        }, 65);
      }
    }
  }, []);

  const recomputeStaticNetlist = useCallback(
    (
      board: BoardDefinition,
      components: PlacedComponent[],
      definitions: ComponentDefinition[],
      wires: WireConnection[],
      pinStates: Record<string, BoardPinElectricalState>
    ) => {
      const nl = solveCircuitNetlist(board, components, definitions, wires, pinStates);
      const vm = vmRef.current;
      const totalLoadMa = components.reduce((acc, c) => acc + Math.max(0, c.runtimeState.currentMa ?? 0), 0);
      const evalCtx = {
        netlist: nl,
        boardVoltage: board.voltage,
        servoAnglesByPin: vm ? vm.servoAnglesByPin : {},
        lcdI2cState: vm ? vm.lcdI2cState : { lines: ['', ''] as [string, string], backlight: false },
        lcdI2cCustomChars: vm ? vm.lcdI2cCustomChars : [],
        lcdParallelState: vm
          ? vm.lcdParallelState
          : { lines: ['', ''] as [string, string], backlight: false },
        lcdParallelCustomChars: vm ? vm.lcdParallelCustomChars : [],
        oledLines: vm ? vm.oledLines : [],
        oledFrame: vm ? vm.oledFrame : undefined,
        tftLines: vm ? vm.tftLines : [],
        tftFrame: vm ? vm.tftFrame : undefined,
        buzzerStateByPin: vm ? vm.buzzerStateByPin : {},
        neopixelRgb: vm ? vm.neopixelRgb : undefined,
        neopixelStripRgbs: vm ? vm.neopixelStripRgbs : undefined,
        matrixRows: vm ? vm.matrixRows : undefined,
        tm1637Digits: vm ? vm.tm1637Digits : undefined,
        shiftRegByDataPin: vm ? vm.shiftRegByDataPin : undefined,
        sdActive: vm ? vm.simTimeMs < vm.sdActiveUntilMs : false,
        dtMs: 0,
        totalLoadMa,
        gsmState: vm
          ? (() => {
              const g = vm.getGsmRuntimeState();
              return {
                registered: g.gsmRegistered,
                operator: g.gsmOperator,
                rssi: g.gsmSignalRssi,
                lastSms: g.gsmLastSms,
                phoneNumber: g.gsmPhoneNumber,
                modemReady: g.gsmModemReady,
                txPulse: g.gsmActiveTx,
              };
            })()
          : undefined,
        loraState: vm
          ? (() => {
              const l = vm.getLoraRuntimeState();
              return {
                freqMhz: l.loraFreqMhz,
                rssi: l.loraRssi,
                lastPacket: l.loraLastPacket,
                txCount: l.loraTxCount,
                rxCount: l.loraRxCount,
                txPulse: l.loraActiveTx,
              };
            })()
          : undefined,
      };
      const updatedComps = components.map((c) => {
        const def = definitions.find((d) => d.id === c.defId);
        return def ? { ...c, runtimeState: evaluateComponentBehavior(c, def, evalCtx) } : c;
      });
      return { nl, updatedComps };
    },
    []
  );

  // Recompute netlist reactively whenever circuit geometry or board changes while stopped
  useEffect(() => {
    if (state.simRunning) return;
    const { nl, updatedComps } = recomputeStaticNetlist(
      selectedBoard,
      state.components,
      state.definitions,
      state.wires,
      state.pinStates
    );
    setState((s) => ({ ...s, netlist: nl, components: updatedComps }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.selectedBoardId, state.wires, state.components.length]);

  // Auto-sync board, dynamic component definitions, & circuit from code when enabled
  useEffect(() => {
    const rawKey = state.files.map((f) => f.content).join('\n');
    const labelsSig = state.components.map((c) => `${c.instanceId}:${c.label ?? ''}`).join(',');

    const customDefs = state.definitions.filter((d) => d.isCustomPlugin);
    const baseDefs = [...BUILTIN_COMPONENTS, ...customDefs];
    const autoDefs = synthesizeMissingComponentDefinitions(state.files, baseDefs, selectedBoard);
    const autoDefIds = new Set(autoDefs.map((d) => d.id));
    const placedAutoIds = new Set(state.components.map((c) => c.defId));
    const retainedAuto = state.definitions.filter(
      (d) => d.isAutoGenerated && !autoDefIds.has(d.id) && placedAutoIds.has(d.id)
    );
    const nextDefs = [...baseDefs, ...autoDefs, ...retainedAuto];
    const defsChanged =
      nextDefs.length !== state.definitions.length ||
      nextDefs.some((d, idx) => state.definitions[idx]?.id !== d.id);

    if (!state.autoSyncCircuit) {
      const labelSyncKey = `${selectedBoard.id}::${computeCircuitFingerprint(state.files, selectedBoard, nextDefs)}::${labelsSig}`;
      if (labelSyncKey === lastLabelSyncKeyRef.current && !defsChanged) return;
      lastLabelSyncKeyRef.current = labelSyncKey;

      const labelSync = connectMatchingLabeledComponents(
        state.files,
        selectedBoard,
        nextDefs,
        state.components,
        state.wires
      );
      if (labelSync.changed || defsChanged) {
        const { nl, updatedComps } = recomputeStaticNetlist(
          selectedBoard,
          state.components,
          nextDefs,
          labelSync.wires,
          state.pinStates
        );
        const first = labelSync.matched[0];
        const summary = first
          ? first.bindings
              .filter(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')
              .map(([, b]) => `Pin ${b}`)
              .join(', ') || first.matchedSymbol
          : '';
        setState((s) => ({
          ...s,
          definitions: nextDefs,
          wires: labelSync.wires,
          components: updatedComps,
          netlist: nl,
          statusMessage:
            first && summary
              ? s.lang === 'ms'
                ? `Label "${first.label}" dipadankan dengan kod — disambung ke ${summary}.`
                : `Label "${first.label}" matched code — wired to ${summary}.`
              : s.statusMessage,
        }));
      }
      return;
    }

    let targetBoard = selectedBoard;
    let boardChanged = false;
    if (
      rawKey !== lastAutoBoardCodeRef.current &&
      codeAnalysis.recommendedBoard.confidence === 'high' &&
      codeAnalysis.recommendedBoard.boardId !== selectedBoard.id
    ) {
      const nextBoard = state.boards.find((b) => b.id === codeAnalysis.recommendedBoard.boardId);
      if (nextBoard) {
        targetBoard = nextBoard;
        boardChanged = true;
      }
    }
    lastAutoBoardCodeRef.current = rawKey;

    const codeFp = computeCircuitFingerprint(state.files, targetBoard, nextDefs);
    const fp = `${targetBoard.id}::${codeFp}`;
    lastLabelSyncKeyRef.current = `${targetBoard.id}::${codeFp}::${labelsSig}`;
    if (fp === lastFingerprintRef.current && !boardChanged && !defsChanged) return;
    lastFingerprintRef.current = fp;

    const synth = synthesizeCircuit(state.files, targetBoard, nextDefs, {
      components: state.components,
      wires: state.wires,
    });
    if (synth) {
      const { nl, updatedComps } = recomputeStaticNetlist(
        targetBoard,
        synth.components,
        nextDefs,
        synth.wires,
        state.pinStates
      );
      setState((s) => ({
        ...s,
        selectedBoardId: targetBoard.id,
        definitions: nextDefs,
        components: updatedComps,
        wires: synth.wires,
        netlist: nl,
      }));
    } else if (boardChanged || defsChanged) {
      const { nl, updatedComps } = recomputeStaticNetlist(
        targetBoard,
        state.components,
        nextDefs,
        state.wires,
        state.pinStates
      );
      setState((s) => ({
        ...s,
        selectedBoardId: targetBoard.id,
        definitions: nextDefs,
        components: updatedComps,
        netlist: nl,
      }));
    }
  }, [
    state.autoSyncCircuit,
    state.files,
    state.boards,
    selectedBoard,
    codeAnalysis,
    state.definitions,
    state.pinStates,
    state.components,
    state.wires,
    recomputeStaticNetlist,
  ]);

  // Simulation 60Hz animation tick loop
  useEffect(() => {
    if (!state.simRunning || state.simPaused) {
      buzzerAudioEngine.stop();
      return;
    }

    let timer = 0;
    let lastTs = performance.now();
    let tickCount = 0;

    const stepFrame = () => {
      const now = performance.now();
      const dt = Math.min(48, Math.max(8, now - lastTs)) * stateRef.current.simSpeed;
      lastTs = now;

      const vm = vmRef.current;
      if (!vm || !vm.running) {
        buzzerAudioEngine.stop();
        setState((s) => ({ ...s, simRunning: false, simPaused: false }));
        return;
      }

      vm.tick(dt);
      const cur = stateRef.current;
      const board = cur.boards.find((b) => b.id === cur.selectedBoardId) ?? cur.boards[0];
      const nl = solveCircuitNetlist(board, cur.components, cur.definitions, cur.wires, vm.pinStates);
      const totalLoadMa = cur.components.reduce((acc, c) => acc + Math.max(0, c.runtimeState.currentMa ?? 0), 0);
      const evalCtx = {
        netlist: nl,
        boardVoltage: board.voltage,
        servoAnglesByPin: vm.servoAnglesByPin,
        lcdI2cState: vm.lcdI2cState,
        lcdI2cCustomChars: vm.lcdI2cCustomChars,
        lcdParallelState: vm.lcdParallelState,
        lcdParallelCustomChars: vm.lcdParallelCustomChars,
        oledLines: vm.oledLines,
        oledFrame: vm.oledFrame,
        tftLines: vm.tftLines,
        tftFrame: vm.tftFrame,
        buzzerStateByPin: vm.buzzerStateByPin,
        neopixelRgb: vm.neopixelRgb,
        neopixelStripRgbs: vm.neopixelStripRgbs,
        matrixRows: vm.matrixRows,
        tm1637Digits: vm.tm1637Digits,
        shiftRegByDataPin: vm.shiftRegByDataPin,
        sdActive: vm.simTimeMs < vm.sdActiveUntilMs,
        dtMs: dt,
        totalLoadMa,
        gsmState: (() => {
          const g = vm.getGsmRuntimeState();
          return {
            registered: g.gsmRegistered,
            operator: g.gsmOperator,
            rssi: g.gsmSignalRssi,
            lastSms: g.gsmLastSms,
            phoneNumber: g.gsmPhoneNumber,
            modemReady: g.gsmModemReady,
            txPulse: g.gsmActiveTx,
          };
        })(),
        loraState: (() => {
          const l = vm.getLoraRuntimeState();
          return {
            freqMhz: l.loraFreqMhz,
            rssi: l.loraRssi,
            lastPacket: l.loraLastPacket,
            txCount: l.loraTxCount,
            rxCount: l.loraRxCount,
            txPulse: l.loraActiveTx,
          };
        })(),
      };
      const updatedComps = cur.components.map((c) => {
        const def = cur.definitions.find((d) => d.id === c.defId);
        return def ? { ...c, runtimeState: evaluateComponentBehavior(c, def, evalCtx) } : c;
      });

      const activeBuzzer = updatedComps.find((c) => c.runtimeState.buzzerOn && c.runtimeState.buzzerFreq > 0);
      if (activeBuzzer) {
        buzzerAudioEngine.update(true, activeBuzzer.runtimeState.buzzerFreq);
      } else {
        buzzerAudioEngine.update(false, 0);
      }

      // Throttled electrical fault & burnout alerting
      const critFaults = nl.faults.filter((f) => f.severity === 'CRITICAL');
      const burntComps = updatedComps.filter((c) => c.runtimeState.damaged);
      const faultSig = `${critFaults.map((f) => f.type + f.pinOrNet).join(',')}|${burntComps.map((c) => c.instanceId).join(',')}`;
      let faultLogLine: SerialLogLine | null = null;
      if (faultSig !== '|' && faultSig !== lastFaultToastSigRef.current) {
        lastFaultToastSigRef.current = faultSig;
        const msg =
          critFaults[0]?.messageMs ||
          (burntComps[0]
            ? cur.lang === 'ms'
              ? `Komponen rosak/terbakar akibat beban lampau (${Math.round(burntComps[0].runtimeState.temperatureC ?? 100)}°C)!`
              : `Component burnt out due to overload (${Math.round(burntComps[0].runtimeState.temperatureC ?? 100)}°C)!`
            : '');
        if (msg) {
          tactileAudioEngine.playErrorAlert();
          faultLogLine = {
            id: `fault_${Date.now()}_${Math.random()}`,
            timestampMs: Date.now(),
            source: 'diagnostic',
            text: `[LITAR] ${msg}`,
          };
        }
      } else if (faultSig === '|') {
        lastFaultToastSigRef.current = '';
      }

      tickCount += 1;
      const sampleScopeNow = cur.serialTab === 'OSCILLOSCOPE' || tickCount % 3 === 0;
      let sample: OscilloscopeSample | null = null;
      if (sampleScopeNow) {
        const voltages: Record<string, number> = {};
        for (const [pin, st] of Object.entries(vm.pinStates)) {
          if (st.analogOutVoltage !== undefined && st.analogOutVoltage !== null) {
            voltages[pin] = st.analogOutVoltage;
          } else if (st.pwmDuty > 0 && st.pwmDuty < 1) {
            const periodMs = 2.04;
            const phase = (vm.simTimeMs % periodMs) / periodMs;
            voltages[pin] = phase < st.pwmDuty ? board.voltage : 0;
          } else {
            voltages[pin] = st.digitalOut ? board.voltage : 0;
          }
        }
        for (const aPin of board.analogPins.slice(0, 8)) {
          const inv = nl.getBoardPinInputVoltage(aPin);
          if (inv !== null) voltages[aPin] = inv;
        }
        for (const dPin of board.digitalPins) {
          if (voltages[dPin] === undefined) {
            const inv = nl.getBoardPinInputVoltage(dPin);
            if (inv !== null) voltages[dPin] = inv;
          }
        }
        sample = {
          timeMs: vm.simTimeMs,
          voltages,
        };
      }

      const newLogic = vm.consumeLogicTransitions();
      const rawBus = vm.consumeBusTraffic();
      const newBus: BusTrafficFrame[] =
        rawBus.length > 0
          ? rawBus.map((b, idx) => ({
              ...b,
              id: `bus_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            }))
          : [];
      const hitBreak = vm.pausedOnBreakpoint;
      const shouldRefreshWatch = hitBreak || tickCount % 4 === 0 || cur.serialTab === 'DEBUG';
      const watchVars = shouldRefreshWatch ? vm.getWatchVariables() : cur.debugWatchVars;

      setState((s) => ({
        ...s,
        pinStates: { ...vm.pinStates },
        netlist: nl,
        components: updatedComps,
        simTimeMs: vm.simTimeMs,
        activeSimLine: vm.currentLine,
        simRunning: vm.running,
        simPaused: hitBreak ? true : s.simPaused,
        pausedAtBreakpointLine: hitBreak ? vm.currentLine : null,
        debugWatchVars: watchVars,
        serialLines: faultLogLine ? [...s.serialLines.slice(-240), faultLogLine] : s.serialLines,
        statusMessage: faultLogLine ? faultLogLine.text : s.statusMessage,
        oscilloscopeSamples: sample ? [...s.oscilloscopeSamples.slice(-239), sample] : s.oscilloscopeSamples,
        logicTransitions:
          newLogic.length > 0
            ? [...s.logicTransitions, ...newLogic].slice(-1000)
            : s.logicTransitions,
        busTraffic:
          newBus.length > 0
            ? [...s.busTraffic, ...newBus].slice(-250)
            : s.busTraffic,
      }));

      timer = window.setTimeout(stepFrame, 32);
    };

    timer = window.setTimeout(stepFrame, 32);
    return () => {
      window.clearTimeout(timer);
      buzzerAudioEngine.stop();
    };
  }, [state.simRunning, state.simPaused]);

  const verifyCodeWithOptions = useCallback(
    (silentAudio = false): CompileResult => {
      const t0 = performance.now();
      const cur = stateRef.current;
      const board = cur.boards.find((b) => b.id === cur.selectedBoardId) ?? cur.boards[0];
      const libsKey = cur.libraries
        .filter((l) => l.installed)
        .map((l) => `${l.id}:${l.files?.length ?? 0}`)
        .join(',');
      const nextFileHashes: Record<string, string> = {};
      for (const f of cur.files) {
        nextFileHashes[f.name] = `${f.content.length}:${f.content}`;
      }
      const fullKey = `${board.id}::${libsKey}::${cur.files.map((f) => `${f.name}=${f.content.length}:${f.content}`).join('\n---\n')}`;

      const prev = verifyCacheRef.current;
      let res: CompileResult;
      let cacheStats: BuildCacheStats;

      if (prev.fullKey === fullKey && prev.result) {
        res = prev.result;
        const totalFiles = Math.max(1, cur.files.length);
        cacheStats = recordBuildCacheStats(
          'SIM',
          board.fqbn,
          {
            mode: 'FULL_HIT',
            hits: totalFiles + 1,
            misses: 0,
            hitRatePct: 100,
            durationMs: Math.max(1, Math.round(performance.now() - t0)),
            changedFiles: 0,
            cachedFiles: totalFiles,
            coreCached: true,
          },
          totalFiles,
          1
        );
      } else {
        res = compileArduinoSketch(cur.files, board, cur.libraries);
        const sameBoardAndLibs = Boolean(prev.result) && prev.boardId === board.id && prev.libsKey === libsKey;
        let cachedFilesCount = 0;
        let changedFilesCount = 0;
        for (const f of cur.files) {
          if (sameBoardAndLibs && prev.fileHashes[f.name] === nextFileHashes[f.name]) {
            cachedFilesCount++;
          } else {
            changedFilesCount++;
          }
        }
        const hits = cachedFilesCount + (sameBoardAndLibs ? 1 : 0);
        const misses = changedFilesCount + (sameBoardAndLibs ? 0 : 1);
        const hitRatePct = Math.round((hits / Math.max(1, hits + misses)) * 100);
        const mode: BuildCacheStats['mode'] =
          hits === 0 ? 'COLD' : misses === 0 ? 'FULL_HIT' : 'INCREMENTAL';
        const durationMs = Math.max(1, Math.round(performance.now() - t0));

        verifyCacheRef.current = {
          boardId: board.id,
          libsKey,
          fileHashes: nextFileHashes,
          fullKey,
          result: res,
        };
        cacheStats = recordBuildCacheStats(
          'SIM',
          board.fqbn,
          {
            mode,
            hits,
            misses,
            hitRatePct,
            durationMs,
            changedFiles: changedFilesCount,
            cachedFiles: cachedFilesCount,
            coreCached: sameBoardAndLibs,
          },
          cur.files.length,
          durationMs
        );
      }

      setState((s) => ({
        ...s,
        compileResult: res,
        hardware: {
          ...s.hardware,
          buildCacheStats: cacheStats,
        },
        serialTab: !res.success || res.missingLibraries.length > 0 ? 'COMPILE' : s.serialTab,
        serialCollapsed: !res.success ? false : s.serialCollapsed,
        serialHidden: !res.success ? false : s.serialHidden,
      }));
      if (!silentAudio) {
        if (res.success && res.errors.length === 0) {
          tactileAudioEngine.playCompileSuccess();
        } else {
          tactileAudioEngine.playErrorAlert();
        }
      }
      return res;
    },
    [recordBuildCacheStats]
  );

  const verifyCode = useCallback(() => verifyCodeWithOptions(false), [verifyCodeWithOptions]);

  const createVmAndBridge = useCallback(
    (payload: CompiledProgramPayload) => {
      const vm = new ArduinoVM(payload, {
        get board() {
          const cur = stateRef.current;
          return cur.boards.find((b) => b.id === cur.selectedBoardId) ?? cur.boards[0];
        },
        getNetlist: () => stateRef.current.netlist,
        getComponents: () => stateRef.current.components,
        onSerialPrint: (chunk, isNewline) => {
          handleSerialPrintChunk(chunk, isNewline);
        },
        consumeSerialByte: () =>
          serialRxQueueRef.current.length > 0 ? serialRxQueueRef.current.shift()! : -1,
        serialAvailable: () => serialRxQueueRef.current.length,
        onWirelessEvent: handleWirelessEvent,
      });
      const mainFile = stateRef.current.files[0]?.name ?? 'sketch.ino';
      const bpLines = stateRef.current.breakpointsByFile[mainFile] ?? [];
      vm.setBreakpoints(bpLines);
      vm.onBreakpointHit = (line) => {
        setState((s) => ({
          ...s,
          simPaused: true,
          pausedAtBreakpointLine: line,
          activeSimLine: line,
          debugWatchVars: vm.getWatchVariables(),
          statusMessage:
            s.lang === 'ms' ? `Berhenti pada Breakpoint baris ${line}` : `Paused at Breakpoint line ${line}`,
        }));
      };
      return vm;
    },
    [handleSerialPrintChunk, handleWirelessEvent]
  );

  const runSimulator = useCallback(() => {
    if (stateRef.current.simRunning && stateRef.current.simPaused && vmRef.current) {
      vmRef.current.continueFromBreakpoint();
      setState((s) => ({ ...s, simPaused: false, pausedAtBreakpointLine: null }));
      return;
    }

    const res = verifyCode();
    if (!res.success || !res.program) {
      showToast(t.compileFailed);
      return;
    }

    serialRxQueueRef.current = [];
    partialSerialLineIdRef.current = null;
    lastFaultToastSigRef.current = '';
    const vm = createVmAndBridge(res.program as CompiledProgramPayload);
    vm.running = true;
    vm.paused = false;
    vmRef.current = vm;

    setState((s) => ({
      ...s,
      simRunning: true,
      simPaused: false,
      pausedAtBreakpointLine: null,
      debugWatchVars: [],
      simTimeMs: 0,
      oscilloscopeSamples: [],
      logicTransitions: [],
      busTraffic: [],
      wireless: { ...INITIAL_WIRELESS_STATE },
      serialTab: s.serialTab === 'COMPILE' ? 'MONITOR' : s.serialTab,
    }));
  }, [createVmAndBridge, showToast, t.compileFailed, verifyCode]);

  const pauseSimulation = useCallback(() => {
    if (vmRef.current) vmRef.current.paused = true;
    buzzerAudioEngine.stop();
    setState((s) => ({
      ...s,
      simPaused: true,
      debugWatchVars: vmRef.current ? vmRef.current.getWatchVariables() : s.debugWatchVars,
    }));
  }, []);

  const stopSimulation = useCallback(() => {
    if (vmRef.current) {
      vmRef.current.running = false;
      vmRef.current.paused = false;
    }
    vmRef.current = null;
    serialRxQueueRef.current = [];
    partialSerialLineIdRef.current = null;
    lastFaultToastSigRef.current = '';
    buzzerAudioEngine.stop();
    setState((s) => {
      const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
      const resetComps = s.components.map((c) => ({
        ...c,
        runtimeState: defaultRuntimeState(c.params),
      }));
      const nl = solveCircuitNetlist(board, resetComps, s.definitions, s.wires, {});
      return {
        ...s,
        simRunning: false,
        simPaused: false,
        pausedAtBreakpointLine: null,
        debugWatchVars: [],
        simTimeMs: 0,
        activeSimLine: null,
        pinStates: {},
        components: resetComps,
        netlist: nl,
      };
    });
  }, []);

  const stepSimulation = useCallback(() => {
    let vm = vmRef.current;
    if (!vm) {
      const res = verifyCode();
      if (!res.success || !res.program) return;
      vm = createVmAndBridge(res.program as CompiledProgramPayload);
      vm.running = true;
      vm.paused = true;
      vmRef.current = vm;
    }
    vm.stepOnce();
    const rawTransitions = vm.consumeLogicTransitions();
    const rawBus = vm.consumeBusTraffic();
    const newBus: BusTrafficFrame[] = rawBus.map((b, idx) => ({
      ...b,
      id: `bus_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    }));
    const cur = stateRef.current;
    const board = cur.boards.find((b) => b.id === cur.selectedBoardId) ?? cur.boards[0];
    const { nl, updatedComps } = recomputeStaticNetlist(
      board,
      cur.components,
      cur.definitions,
      cur.wires,
      vm.pinStates
    );
    setState((s) => ({
      ...s,
      simRunning: true,
      simPaused: true,
      pausedAtBreakpointLine: vm!.pausedOnBreakpoint ? vm!.currentLine : null,
      debugWatchVars: vm!.getWatchVariables(),
      pinStates: { ...vm!.pinStates },
      netlist: nl,
      components: updatedComps,
      simTimeMs: vm!.simTimeMs,
      activeSimLine: vm!.currentLine,
      logicTransitions:
        rawTransitions.length > 0
          ? [...s.logicTransitions, ...rawTransitions].slice(-1000)
          : s.logicTransitions,
      busTraffic:
        newBus.length > 0 ? [...s.busTraffic, ...newBus].slice(-250) : s.busTraffic,
    }));
  }, [createVmAndBridge, recomputeStaticNetlist, verifyCode]);

  const stepSimulationLine = useCallback(() => {
    let vm = vmRef.current;
    if (!vm) {
      const res = verifyCode();
      if (!res.success || !res.program) return;
      vm = createVmAndBridge(res.program as CompiledProgramPayload);
      vm.running = true;
      vm.paused = true;
      vmRef.current = vm;
    }
    vm.stepLine();
    const rawTransitions = vm.consumeLogicTransitions();
    const rawBus = vm.consumeBusTraffic();
    const newBus: BusTrafficFrame[] = rawBus.map((b, idx) => ({
      ...b,
      id: `bus_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    }));
    const cur = stateRef.current;
    const board = cur.boards.find((b) => b.id === cur.selectedBoardId) ?? cur.boards[0];
    const { nl, updatedComps } = recomputeStaticNetlist(
      board,
      cur.components,
      cur.definitions,
      cur.wires,
      vm.pinStates
    );
    setState((s) => ({
      ...s,
      simRunning: true,
      simPaused: true,
      pausedAtBreakpointLine: vm!.currentLine,
      debugWatchVars: vm!.getWatchVariables(),
      pinStates: { ...vm!.pinStates },
      netlist: nl,
      components: updatedComps,
      simTimeMs: vm!.simTimeMs,
      activeSimLine: vm!.currentLine,
      logicTransitions:
        rawTransitions.length > 0
          ? [...s.logicTransitions, ...rawTransitions].slice(-1000)
          : s.logicTransitions,
      busTraffic:
        newBus.length > 0 ? [...s.busTraffic, ...newBus].slice(-250) : s.busTraffic,
    }));
  }, [createVmAndBridge, recomputeStaticNetlist, verifyCode]);

  const continueSimulationFromBreakpoint = useCallback(() => {
    const vm = vmRef.current;
    if (!vm) {
      runSimulator();
      return;
    }
    vm.continueFromBreakpoint();
    setState((s) => ({
      ...s,
      simRunning: true,
      simPaused: false,
      pausedAtBreakpointLine: null,
    }));
  }, [runSimulator]);

  const toggleBreakpoint = useCallback((fileName: string, line: number) => {
    if (line <= 0) return;
    setState((s) => {
      const prev = s.breakpointsByFile[fileName] ?? [];
      const exists = prev.includes(line);
      const nextLines = exists
        ? prev.filter((n) => n !== line)
        : [...prev, line].sort((a, b) => a - b);
      const nextMap = { ...s.breakpointsByFile, [fileName]: nextLines };
      if (vmRef.current && fileName === (s.files[0]?.name ?? fileName)) {
        vmRef.current.setBreakpoints(nextLines);
      }
      return { ...s, breakpointsByFile: nextMap };
    });
  }, []);

  const resetSimulation = useCallback(() => {
    stopSimulation();
    setState((s) => ({
      ...s,
      serialLines: [],
      oscilloscopeSamples: [],
      logicTransitions: [],
      busTraffic: [],
    }));
  }, [stopSimulation]);

  // Saving helpers
  const persistActiveDraftSnapshot = useCallback((savedAtOverride?: number) => {
    const cur = stateRef.current;
    const savedAt = savedAtOverride ?? Date.now();
    const draft: ActiveDraftSnapshot = {
      sketchId: cur.sketchId,
      sketchName: cur.sketchName,
      boardId: cur.selectedBoardId,
      files: cur.files.map((f) => ({ ...f })),
      circuit: {
        components: cur.components.map((c) => ({ ...c, runtimeState: { ...c.runtimeState } })),
        wires: cur.wires.map((w) => ({ ...w })),
        notes: cur.notes.map((n) => ({ ...n })),
      },
      currentSaveLocation: cur.currentSaveLocation === 'UNSAVED_DISCARDED' ? 'APK' : cur.currentSaveLocation,
      savedAt,
    };
    try {
      localStorage.setItem(STORAGE_AUTOSAVE_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
    return savedAt;
  }, []);

  const persistCurrentSketch = useCallback(
    (location: SaveLocation) => {
      const cur = stateRef.current;
      const effectiveLocation: SaveLocation =
        location === 'UNSAVED_DISCARDED' ? 'APK' : location;
      const now = Date.now();
      const savedItem: SavedSketch = {
        id: cur.sketchId,
        name: cur.sketchName,
        boardId: cur.selectedBoardId,
        files: cur.files.map((f) => ({ ...f })),
        circuit: {
          components: cur.components.map((c) => ({ ...c })),
          wires: cur.wires.map((w) => ({ ...w })),
          notes: cur.notes.map((n) => ({ ...n })),
        },
        updatedAt: now,
        saveLocation: effectiveLocation,
        storagePath:
          effectiveLocation === 'STORAGE_ARDUINOSIM'
            ? buildStorageFilePath(cur.sketchName)
            : null,
      };
      const nextList = [savedItem, ...cur.savedSketches.filter((s) => s.id !== savedItem.id)];
      try {
        localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(nextList));
      } catch {
        // ignore storage errors
      }
      persistActiveDraftSnapshot(now);
      if (effectiveLocation === 'STORAGE_ARDUINOSIM') {
        void saveSketchToAndroidFolder(savedItem);
      }
      setState((s) => ({
        ...s,
        savedSketches: nextList,
        hasUnsaved: false,
        lastSavedAt: now,
        currentSaveLocation: effectiveLocation,
      }));
    },
    [persistActiveDraftSnapshot]
  );

  // Short edit-debounce auto-save to active storage location + draft
  useEffect(() => {
    if (!state.autoSaveEnabled || !state.hasUnsaved) return;
    const id = window.setTimeout(() => {
      persistCurrentSketch(stateRef.current.currentSaveLocation);
    }, 2200);
    return () => window.clearTimeout(id);
  }, [
    state.autoSaveEnabled,
    state.hasUnsaved,
    state.files,
    state.components,
    state.wires,
    state.notes,
    persistCurrentSketch,
  ]);

  // Periodic background auto-save timer (interval configurable in Settings)
  useEffect(() => {
    if (!state.autoSaveEnabled) return;
    const intervalMs = Math.max(5000, (state.autoSaveIntervalSec || 15) * 1000);
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (!cur.autoSaveEnabled) return;
      if (cur.hasUnsaved) {
        persistCurrentSketch(cur.currentSaveLocation);
      } else {
        persistActiveDraftSnapshot();
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    state.autoSaveEnabled,
    state.autoSaveIntervalSec,
    persistCurrentSketch,
    persistActiveDraftSnapshot,
  ]);

  // Flush active sketch draft & storage on tab hide / app exit to prevent data loss
  useEffect(() => {
    const flushOnExit = () => {
      const cur = stateRef.current;
      if (!cur.autoSaveEnabled) return;
      persistActiveDraftSnapshot();
      if (cur.hasUnsaved) {
        persistCurrentSketch(cur.currentSaveLocation);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushOnExit();
      }
    };
    window.addEventListener('beforeunload', flushOnExit);
    window.addEventListener('pagehide', flushOnExit);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', flushOnExit);
      window.removeEventListener('pagehide', flushOnExit);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [persistActiveDraftSnapshot, persistCurrentSketch]);

  const applyPendingAction = useCallback(
    (action: PendingUnsavedAction) => {
      stopSimulation();
      if (action.type === 'LOAD_EXAMPLE') {
        const ex = action.example;
        const chosenBoardId = action.targetBoardId || ex.boardId;
        const board = stateRef.current.boards.find((b) => b.id === chosenBoardId) ?? stateRef.current.boards[0];
        const nextSketchName =
          action.customName?.trim() || `${stateRef.current.lang === 'ms' ? ex.titleMs : ex.titleEn}`;
        const nextFiles = alignMainSketchFileWithFolder(
          nextSketchName,
          ex.files.map((f) => ({ ...f }))
        );
        lastAutoBoardCodeRef.current = nextFiles.map((f) => f.content).join('\n');
        const exFp = `${board.id}::${computeCircuitFingerprint(nextFiles, board)}`;
        lastFingerprintRef.current = exFp;
        lastLabelSyncKeyRef.current = `${exFp}::${ex.circuit.components.map((c) => `${c.instanceId}:${c.label ?? ''}`).join(',')}`;
        const nl = solveCircuitNetlist(
          board,
          ex.circuit.components,
          stateRef.current.definitions,
          ex.circuit.wires,
          {}
        );
        setState((s) => ({
          ...s,
          sketchId: `ex_${ex.id}_${board.id}_${Date.now()}`,
          sketchName: nextSketchName,
          selectedBoardId: board.id,
          files: nextFiles,
          activeFileIndex: 0,
          components: ex.circuit.components.map((c) => ({ ...c, runtimeState: { ...c.runtimeState } })),
          wires: ex.circuit.wires.map((w) => ({ ...w })),
          notes: (ex.circuit.notes ?? []).map((n) => ({ ...n })),
          circuitUndoStack: [],
          circuitRedoStack: [],
          netlist: nl,
          pinStates: {},
          compileResult: null,
          serialLines: [],
          oscilloscopeSamples: [],
          logicTransitions: [],
          busTraffic: [],
          wireless: { ...INITIAL_WIRELESS_STATE },
          hasUnsaved: false,
          activeScreen: 'IDE',
          activeModal: null,
          showTeaching: false,
          pendingUnsavedAction: null,
        }));
      } else if (action.type === 'LOAD_RECENT') {
        const sk = action.sketch;
        const board = stateRef.current.boards.find((b) => b.id === sk.boardId) ?? stateRef.current.boards[0];
        const nextFiles = alignMainSketchFileWithFolder(
          sk.name,
          sk.files.map((f) => ({ ...f }))
        );
        lastAutoBoardCodeRef.current = nextFiles.map((f) => f.content).join('\n');
        const skFp = `${board.id}::${computeCircuitFingerprint(nextFiles, board)}`;
        lastFingerprintRef.current = skFp;
        lastLabelSyncKeyRef.current = `${skFp}::${sk.circuit.components.map((c) => `${c.instanceId}:${c.label ?? ''}`).join(',')}`;
        const nl = solveCircuitNetlist(
          board,
          sk.circuit.components,
          stateRef.current.definitions,
          sk.circuit.wires,
          {}
        );
        setState((s) => ({
          ...s,
          sketchId: sk.id,
          sketchName: sk.name,
          selectedBoardId: board.id,
          files: nextFiles,
          activeFileIndex: 0,
          components: sk.circuit.components.map((c) => ({ ...c, runtimeState: { ...c.runtimeState } })),
          wires: sk.circuit.wires.map((w) => ({ ...w })),
          notes: (sk.circuit.notes ?? []).map((n) => ({ ...n })),
          circuitUndoStack: [],
          circuitRedoStack: [],
          netlist: nl,
          pinStates: {},
          compileResult: null,
          serialLines: [],
          oscilloscopeSamples: [],
          logicTransitions: [],
          busTraffic: [],
          wireless: { ...INITIAL_WIRELESS_STATE },
          hasUnsaved: false,
          currentSaveLocation: sk.saveLocation,
          activeScreen: 'IDE',
          activeModal: null,
          pendingUnsavedAction: null,
        }));
      } else if (action.type === 'CREATE_NEW') {
        const cleanName = action.rawName.trim() || 'NewSketch';
        const folderName = sanitizeSketchFolderName(cleanName);
        const template = `void setup() {\n  Serial.begin(9600);\n  pinMode(LED_BUILTIN, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(LED_BUILTIN, HIGH);\n  delay(500);\n  digitalWrite(LED_BUILTIN, LOW);\n  delay(500);\n}\n`;
        const nextFiles = [{ name: `${folderName}.ino`, content: template }];
        lastAutoBoardCodeRef.current = '';
        lastFingerprintRef.current = '';
        lastLabelSyncKeyRef.current = '';
        const nl = solveCircuitNetlist(selectedBoard, [], stateRef.current.definitions, [], {});
        setState((s) => ({
          ...s,
          sketchId: `sketch_${Date.now()}`,
          sketchName: cleanName,
          files: nextFiles,
          activeFileIndex: 0,
          components: [],
          wires: [],
          notes: [],
          circuitUndoStack: [],
          circuitRedoStack: [],
          netlist: nl,
          pinStates: {},
          compileResult: null,
          serialLines: [],
          oscilloscopeSamples: [],
          logicTransitions: [],
          busTraffic: [],
          wireless: { ...INITIAL_WIRELESS_STATE },
          hasUnsaved: true,
          activeScreen: 'IDE',
          activeModal: null,
          pendingUnsavedAction: null,
        }));
      }
    },
    [selectedBoard, stopSimulation]
  );

  const importSimulatorFileRef = useRef<((file: File) => Promise<void>) | null>(null);

  // Global desktop/web file drop for .arduinosim.json / .ino / .zip (ignores component drag-drop)
  useEffect(() => {
    const isProjectFileDrag = (e: DragEvent) => {
      const types = Array.from(e.dataTransfer?.types ?? []);
      if (types.includes('application/x-arduinosim-component')) return false;
      return types.includes('Files');
    };
    const onDragOver = (e: DragEvent) => {
      if (isProjectFileDrag(e)) {
        e.preventDefault();
      }
    };
    const onDrop = (e: DragEvent) => {
      if (!isProjectFileDrag(e)) return;
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      const file = files[0];
      if (!/\.(arduinosim\.json|json|ino|cpp|c|h|py|zip)$/i.test(file.name)) return;
      e.preventDefault();
      void importSimulatorFileRef.current?.(file);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const scanUsbPorts = useCallback(async (autoSelectSingle = true): Promise<UsbDeviceBrief[]> => {
    const detected = await listAllDetectedUsbPorts();
    const curState = stateRef.current;
    const prevHw = curState.hardware;
    const prevIds = new Set(prevHw.usbDevices.map((d) => d.id));
    const newlyPlugged = detected.find((d) => !prevIds.has(d.id));

    // Keep user's explicit COM port choice if still connected; only auto-pick COM if exactly 1 port exists.
    // NEVER auto-detect, auto-select, or switch the target board (selectedBoardId) from USB hardware.
    const existingSelection = detected.find((d) => d.id === prevHw.selectedUsbPortId) ?? null;
    const chosen =
      existingSelection ??
      (autoSelectSingle && detected.length === 1 ? detected[0] : null);

    if (chosen) {
      const webPort = getWebSerialPortById(chosen.id);
      if (webPort) activeUsbPortRef.current = webPort;
      if (chosen.portPath) {
        void getElectronSerial()?.selectPortPreference?.(chosen.portPath);
      } else {
        void getElectronSerial()?.selectPortPreference?.(chosen.label);
      }
    } else if (detected.length === 0) {
      activeUsbPortRef.current = null;
    }

    const listChanged =
      detected.length !== prevHw.usbDevices.length ||
      detected.some((d, idx) => prevHw.usbDevices[idx]?.id !== d.id);

    setState((s) => {
      const autoMsg =
        newlyPlugged && !s.hardware.logs.slice(-2).some((l) => l.includes(newlyPlugged.label))
          ? `Port COM dikesan: ${newlyPlugged.label}`
          : null;

      const nextLogs =
        autoMsg && !s.hardware.logs.slice(-2).some((l) => l === autoMsg)
          ? [...s.hardware.logs, autoMsg]
          : s.hardware.logs;

      if (
        !listChanged &&
        (chosen?.id ?? null) === s.hardware.selectedUsbPortId &&
        nextLogs === s.hardware.logs
      ) {
        return s;
      }

      return {
        ...s,
        hardware: {
          ...s.hardware,
          usbDevices: detected,
          selectedUsbPortId: chosen ? chosen.id : null,
          connectedPortLabel: chosen ? chosen.label : null,
          bridgePort: chosen?.portPath ? chosen.portPath : s.hardware.bridgePort,
          logs: nextLogs,
        },
      };
    });

    return detected;
  }, []);

  const closeUsbSerialMonitorConnection = useCallback(async (reason: 'user' | 'upload' | 'reopen' = 'user') => {
    monitorCancelRef.current = true;
    usbRxPartialRef.current = { lineId: null, buf: '' };
    const es = getElectronSerial();
    if (nativeMonitorPortRef.current || es?.monitorClose) {
      nativeMonitorPortRef.current = null;
      await es?.monitorClose?.().catch(() => undefined);
    }
    if (monitorPortRef.current) {
      await monitorPortRef.current.close().catch(() => undefined);
      monitorPortRef.current = null;
    }
    if (reason === 'user') {
      setState((s) => ({
        ...s,
        usbMonitorConnected: false,
        usbMonitorStatus:
          s.lang === 'ms' ? 'USB Serial diputuskan.' : 'USB Serial disconnected.',
      }));
    } else if (reason === 'upload') {
      setState((s) => ({
        ...s,
        usbMonitorConnected: false,
        usbMonitorStatus:
          s.lang === 'ms'
            ? 'Port bersiri dilepaskan sementara untuk muat naik...'
            : 'Serial port temporarily released for upload...',
      }));
    }
  }, []);

  const openUsbSerialMonitorConnection = useCallback(
    async (baudOverride?: number, portIdOverride?: string | null) => {
      await closeUsbSerialMonitorConnection('reopen');
      const baud = baudOverride ?? stateRef.current.baudRate;
      let cur = stateRef.current;
      let devices = cur.hardware.usbDevices;
      if (devices.length === 0) {
        devices = await scanUsbPorts(true);
        cur = stateRef.current;
      }

      const preferredId = portIdOverride ?? cur.hardware.selectedUsbPortId;
      const targetBrief =
        devices.find((d) => d.id === preferredId) ?? devices[0] ?? null;

      const es = getElectronSerial();
      const comCandidate =
        targetBrief?.portPath ||
        (/^COM\d+$/i.test(cur.hardware.bridgePort) ? cur.hardware.bridgePort : '');

      if (es?.monitorOpen) {
        if (!comCandidate) {
          throw new Error(
            cur.lang === 'ms'
              ? 'Tiada port COM USB dikesan. Sambungkan kabel board dan tekan Imbas.'
              : 'No USB COM port detected. Plug in your board and press Scan.'
          );
        }
        const res = await es.monitorOpen({ port: comCandidate, baudRate: baud });
        if (!res.ok) {
          throw new Error(
            res.error ||
              (cur.lang === 'ms'
                ? `Gagal membuka ${comCandidate}.`
                : `Failed to open ${comCandidate}.`)
          );
        }
        nativeMonitorPortRef.current = res.port || comCandidate;
        setState((s) => ({
          ...s,
          usbMonitorConnected: true,
          usbMonitorStatus: `${t.usbConnected} · ${res.port || comCandidate} (${baud} baud)`,
          hardware: targetBrief
            ? {
                ...s.hardware,
                selectedUsbPortId: targetBrief.id,
                connectedPortLabel: targetBrief.label,
                bridgePort: targetBrief.portPath || s.hardware.bridgePort,
              }
            : s.hardware,
        }));
        return;
      }

      // Web Serial API path (Chrome / Edge desktop & Android WebUSB)
      let port = getWebSerialPortById(targetBrief?.id);
      let chosenBrief = targetBrief;
      if (!port) {
        const registered = await requestAndRegisterUsbSerialPort(
          targetBrief?.portPath || cur.hardware.bridgePort || cur.hardware.connectedPortLabel || undefined
        );
        port = registered.port;
        chosenBrief = registered.brief;
        const refreshed = await listAllDetectedUsbPorts();
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            selectedUsbPortId: registered.id,
            connectedPortLabel: registered.brief.label,
            usbDevices: refreshed.some((d) => d.id === registered.id)
              ? refreshed
              : [registered.brief, ...refreshed],
          },
        }));
      }

      await port.open({ baudRate: baud });
      await port
        .setSignals?.({ dataTerminalReady: true, requestToSend: false })
        .catch(() => undefined);

      monitorPortRef.current = port;
      activeUsbPortRef.current = port;
      monitorCancelRef.current = false;

      setState((s) => ({
        ...s,
        usbMonitorConnected: true,
        usbMonitorStatus: `${t.usbConnected}${chosenBrief ? ` · ${chosenBrief.label}` : ''} (${baud} baud)`,
      }));

      if (port.readable) {
        const reader = port.readable.getReader();
        const decoder = new TextDecoder();
        void (async () => {
          try {
            while (!monitorCancelRef.current) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                const decoded = decoder.decode(value, { stream: true });
                if (decoded) appendOrUpdateUsbSerialChunk(decoded);
              }
            }
          } catch {
            if (!monitorCancelRef.current) {
              setState((s) => ({
                ...s,
                usbMonitorConnected: false,
                usbMonitorStatus:
                  s.lang === 'ms' ? 'Sambungan USB Serial terputus.' : 'USB Serial connection lost.',
              }));
            }
          } finally {
            reader.releaseLock();
          }
        })();
      }
    },
    [appendOrUpdateUsbSerialChunk, closeUsbSerialMonitorConnection, scanUsbPorts, t.usbConnected]
  );

  const disconnectMonitorForUpload = useCallback(async () => {
    const cur = stateRef.current;
    const wasConnected =
      cur.usbMonitorConnected ||
      Boolean(monitorPortRef.current) ||
      Boolean(nativeMonitorPortRef.current);
    const baud = cur.baudRate;
    const portId = cur.hardware.selectedUsbPortId;
    if (wasConnected) {
      await closeUsbSerialMonitorConnection('upload');
      await new Promise((r) => window.setTimeout(r, 140));
    }
    return { wasConnected, baud, portId };
  }, [closeUsbSerialMonitorConnection]);

  const reconnectMonitorAfterUpload = useCallback(
    (info: { wasConnected: boolean; baud: number; portId: string | null }) => {
      if (!info.wasConnected) return;
      window.setTimeout(() => {
        void openUsbSerialMonitorConnection(info.baud, info.portId).catch(() => undefined);
      }, 450);
    },
    [openUsbSerialMonitorConnection]
  );

  useEffect(() => {
    const es = getElectronSerial();
    if (!es) return;
    const unsubData = es.onMonitorData?.((data) => {
      if (data?.text) {
        appendOrUpdateUsbSerialChunk(data.text);
      }
    });
    const unsubStatus = es.onMonitorStatus?.((st) => {
      if (st.connected) {
        nativeMonitorPortRef.current = st.port || null;
        setState((s) => ({
          ...s,
          usbMonitorConnected: true,
          usbMonitorStatus: `${t.usbConnected} · ${st.port || 'COM'} (${st.baudRate ?? s.baudRate} baud)`,
        }));
      } else {
        if (st.reason === 'reopen' || st.reason === 'upload') return;
        if (!st.port || nativeMonitorPortRef.current === st.port || nativeMonitorPortRef.current === null) {
          nativeMonitorPortRef.current = null;
          setState((s) => ({
            ...s,
            usbMonitorConnected: false,
            usbMonitorStatus: st.error
              ? `Ralat ${st.port || 'COM'}: ${st.error}`
              : s.lang === 'ms'
              ? 'USB Serial diputuskan.'
              : 'USB Serial disconnected.',
          }));
        }
      }
    });
    return () => {
      unsubData?.();
      unsubStatus?.();
    };
  }, [appendOrUpdateUsbSerialChunk, t.usbConnected]);

  const refreshHardwareDiagnostics = useCallback(async () => {
    const bridgeUrl = stateRef.current.hardware.bridgeUrl;
    const [diag, bridgeOk] = await Promise.all([
      getNativeElectronDiagnostics(),
      pingArduinoBridge(bridgeUrl),
    ]);
    if (diag?.detectedBoards) {
      setCliDetectedBoards(diag.detectedBoards);
    }
    setState((s) => ({
      ...s,
      hardware: {
        ...s.hardware,
        cliAvailable: diag ? diag.cliAvailable : false,
        cliPath: diag?.cliPath ?? null,
        bridgeOnline: bridgeOk,
        missingDriverHints: diag?.missingDriverDevices ?? [],
        installedCores: diag?.installedCores ?? [],
      },
    }));
  }, []);

  const autoEnsuredEsp32Ref = useRef(false);

  // Always stream arduino-cli core install progress into hardware logs/progress (including auto-setup on launch)
  useEffect(() => {
    if (!getElectronSerial()) return;
    return subscribeCoreInstallProgress(({ coreId, line }) => {
      const cleanLine = String(line || '').trim();
      if (!cleanLine) return;
      setState((s) => {
        const lastLog = s.hardware.logs[s.hardware.logs.length - 1];
        const formatted = `[${coreId}] ${cleanLine}`;
        const nextLogs =
          lastLog === formatted ? s.hardware.logs : [...s.hardware.logs.slice(-110), formatted];
        return {
          ...s,
          hardware: {
            ...s.hardware,
            progress: {
              phase: 'SYNC',
              pct: 55,
              message: `Memasang ${coreId}: ${cleanLine.slice(0, 96)}`,
            },
            logs: nextLogs,
          },
        };
      });
    });
  }, []);

  useEffect(() => {
    if (!getElectronSerial()) return;
    let cancelled = false;
    void (async () => {
      await scanUsbPorts(true);
      const diag = await getNativeElectronDiagnostics();
      if (cancelled) return;
      if (diag?.detectedBoards) {
        setCliDetectedBoards(diag.detectedBoards);
      }
      const cores = diag?.installedCores ?? [];
      setState((s) => ({
        ...s,
        hardware: {
          ...s.hardware,
          cliAvailable: diag ? diag.cliAvailable : false,
          cliPath: diag?.cliPath ?? null,
          missingDriverHints: diag?.missingDriverDevices ?? [],
          installedCores: cores,
        },
      }));
      if (diag?.cliAvailable && !cores.includes('esp32:esp32') && !autoEnsuredEsp32Ref.current) {
        autoEnsuredEsp32Ref.current = true;
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            installingCoreId: 'esp32:esp32',
            progress: {
              phase: 'SYNC',
              pct: 20,
              message: 'Memasang sedia core esp32:esp32 secara automatik...',
            },
            logs: [...s.hardware.logs, 'Core esp32:esp32 belum ditemui — memasang sedia secara automatik...'],
          },
        }));
        const res = await installBoardCoreViaElectron('esp32:esp32');
        if (cancelled) return;
        if (res.success) {
          const updated =
            res.installedCores && res.installedCores.length > 0
              ? res.installedCores
              : Array.from(new Set([...cores, 'esp32:esp32']));
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              installingCoreId: null,
              missingCore: s.hardware.missingCore === 'esp32:esp32' ? null : s.hardware.missingCore,
              installedCores: updated,
              progress: {
                phase: 'DONE',
                pct: 100,
                message: 'Core esp32:esp32 kini sedia dipasang di MicroControlSim.',
              },
              logs: [...s.hardware.logs, 'Core esp32:esp32 kini sedia dipasang di MicroControlSim.'],
            },
          }));
        } else {
          const errDetail = (res.stderr || res.stdout || 'Semak sambungan internet untuk muat turun core ESP32.').trim();
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              installingCoreId: null,
              installedCores:
                res.installedCores && res.installedCores.length > 0
                  ? res.installedCores
                  : s.hardware.installedCores,
              progress: {
                phase: 'ERROR',
                pct: 0,
                message: `Auto-pasang esp32:esp32 gagal: ${errDetail.slice(0, 120)}`,
              },
              logs: [...s.hardware.logs, `ERR auto-pasang esp32:esp32: ${errDetail}`],
            },
          }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scanUsbPorts]);

  // Background USB hotplug + Electron OS port detection while IDE is active
  useEffect(() => {
    const unsub = subscribeUsbHotplug(() => {
      void scanUsbPorts(true).then(() => refreshHardwareDiagnostics());
    });
    const onFocus = () => {
      if (getElectronSerial()?.listPorts || isWebSerialSupported()) {
        void scanUsbPorts(true);
      }
    };
    window.addEventListener('focus', onFocus);
    const bgPollId =
      getElectronSerial()?.listPorts && state.activeScreen === 'IDE' && !state.showHardwareUpload
        ? window.setInterval(() => {
            if (stateRef.current.hardware.isBusy) return;
            void scanUsbPorts(true);
          }, 4000)
        : null;
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
      if (bgPollId !== null) window.clearInterval(bgPollId);
    };
  }, [state.activeScreen, state.showHardwareUpload, scanUsbPorts, refreshHardwareDiagnostics]);

  // Auto-detect USB ports, stream compile progress & check CLI/Bridge readiness while dialog is open
  useEffect(() => {
    if (!state.showHardwareUpload) return;
    void scanUsbPorts(true).then(() => refreshHardwareDiagnostics());
    const unsub = subscribeUsbHotplug(() => {
      void scanUsbPorts(true).then(() => refreshHardwareDiagnostics());
    });
    const unsubCompileProgress = subscribeCompileProgress(({ line }) => {
      const cleanLine = String(line || '').trim();
      if (!cleanLine) return;
      setState((s) => {
        if (!s.hardware.isBusy) return s;
        const lower = cleanLine.toLowerCase();
        let nextPct = s.hardware.progress?.pct ?? 25;
        let nextPhase = s.hardware.progress?.phase ?? 'CONNECTING';
        let nextMsg = s.hardware.progress?.message ?? cleanLine;

        const esptoolPct = cleanLine.match(/Writing at 0x[0-9a-f]+\.\.\.\s*\((\d+)\s*%\)/i);
        if (esptoolPct) {
          const p = Math.min(100, Math.max(0, Number(esptoolPct[1]) || 0));
          nextPhase = 'WRITE';
          nextPct = Math.max(nextPct, 82 + Math.round(p * 0.16));
          nextMsg = `Menulis flash ESP32 (${p}%)...`;
        } else if (lower.includes('menyalin core esp32') || lower.includes('menyediakan data core')) {
          nextPhase = 'SYNC';
          nextPct = Math.max(nextPct, 20);
          nextMsg = cleanLine.slice(0, 100);
        } else if (lower.includes('detecting libraries')) {
          nextPct = Math.max(nextPct, 32);
          nextMsg = 'Mengesan library yang digunakan...';
        } else if (lower.includes('generating function prototypes')) {
          nextPct = Math.max(nextPct, 42);
          nextMsg = 'Menjana prototaip fungsi C++...';
        } else if (lower.includes('compiling sketch')) {
          nextPct = Math.max(nextPct, 52);
          nextMsg = 'Mengompil kod sketch...';
        } else if (lower.includes('compiling libraries')) {
          nextPct = Math.max(nextPct, 60);
          nextMsg = 'Mengompil library...';
        } else if (lower.includes('compiling core')) {
          nextPct = Math.max(nextPct, 68);
          nextMsg = 'Mengompil teras board (cache disimpan untuk kompilasi pantas)...';
        } else if (lower.includes('linking everything together')) {
          nextPct = Math.max(nextPct, 78);
          nextMsg = 'Memaut fail binari firmware...';
        } else if (lower.includes('connecting') && lower.includes('...')) {
          nextPhase = 'SYNC';
          nextPct = Math.max(nextPct, 82);
          nextMsg = 'Menyambung ke bootloader ESP32...';
        } else if (lower.includes('hash of data verified') || lower.includes('hard resetting')) {
          nextPhase = 'WRITE';
          nextPct = Math.max(nextPct, 98);
          nextMsg = cleanLine.slice(0, 100);
        }

        const isVerboseCmd =
          /^(cmd|xtensa-|riscv32-|avr-|"[^"]*(g\+\+|gcc|ar|objcopy)"|Using board|Using platform|Alternatives for)/i.test(
            cleanLine
          );
        const lastLog = s.hardware.logs[s.hardware.logs.length - 1];
        const nextLogs =
          isVerboseCmd || lastLog === cleanLine
            ? s.hardware.logs
            : [...s.hardware.logs.slice(-110), cleanLine];

        return {
          ...s,
          hardware: {
            ...s.hardware,
            progress: { phase: nextPhase, pct: nextPct, message: nextMsg },
            logs: nextLogs,
          },
        };
      });
    });
    const hasNativePorts = Boolean(getElectronSerial()?.listPorts);
    const pollId = hasNativePorts
      ? window.setInterval(() => {
          if (stateRef.current.hardware.isBusy) return;
          void scanUsbPorts(true).then(() => refreshHardwareDiagnostics());
        }, 2500)
      : null;
    return () => {
      unsub();
      unsubCompileProgress();
      if (pollId !== null) window.clearInterval(pollId);
    };
  }, [state.showHardwareUpload, scanUsbPorts, refreshHardwareDiagnostics]);

  const upsertLibraryIntoState = useCallback((nextLib: ArduinoLibrary) => {
    setState((s) => {
      const slug = nextLib.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const existing = s.libraries.find(
        (l) =>
          l.id === nextLib.id ||
          l.name.toLowerCase().replace(/[^a-z0-9]/g, '') === slug
      );
      const merged: ArduinoLibrary = existing
        ? {
            ...existing,
            ...nextLib,
            id: existing.id,
            installed: true,
            availableVersions: Array.from(
              new Set([
                ...(nextLib.availableVersions ?? []),
                ...(existing.availableVersions ?? []),
                nextLib.version,
              ].filter(Boolean))
            ),
            examples:
              nextLib.examples && nextLib.examples.length > 0
                ? nextLib.examples
                : existing.examples,
          }
        : { ...nextLib, installed: true };
      const rest = s.libraries.filter(
        (l) =>
          l.id !== merged.id &&
          l.name.toLowerCase().replace(/[^a-z0-9]/g, '') !== slug
      );
      return { ...s, libraries: [merged, ...rest] };
    });
  }, []);

  const installRegistryEntryInternal = useCallback(
    async (
      entry: RegistryLibraryEntry,
      requestedVersion?: string,
      depth = 0,
      visited = new Set<string>()
    ): Promise<{ ok: boolean; lib?: ArduinoLibrary; installedDeps: number; error?: string }> => {
      const cleanKey = entry.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (visited.has(cleanKey) || depth > 4) {
        return { ok: true, installedDeps: 0 };
      }
      visited.add(cleanKey);

      const ver = requestedVersion || entry.latestVersion;
      const rel =
        entry.releases[ver] ??
        entry.releases[entry.latestVersion] ??
        Object.values(entry.releases)[0];
      let installedLib: ArduinoLibrary | null = null;
      let cliInstalled = false;

      // 1. Try desktop arduino-cli first if available
      const serialBridge = getElectronSerial();
      if (serialBridge?.libInstall && (await hasNativeElectronCli())) {
        try {
          const cliRes = await serialBridge.libInstall({
            name: entry.name,
            version: rel?.version || ver,
          });
          if (cliRes.success) {
            cliInstalled = true;
            const diskLibs = await loadSavedLibrariesFromStorageFolders();
            const foundDisk = diskLibs.find(
              (dl) =>
                dl.name.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanKey ||
                dl.headers.some((dh) => entry.headers.some((eh) => matchesLibraryHeader([eh], dh)))
            );
            if (foundDisk) {
              installedLib = {
                ...foundDisk,
                availableVersions: entry.versions,
                license: foundDisk.license || entry.license,
                source: 'CLI',
                simStatus: entry.simStatus,
                installed: true,
              };
            }
          }
        } catch {
          // fall back to direct registry ZIP download
        }
      }

      // 2. Download real library ZIP archive from Arduino Registry / GitHub when not resolved by CLI
      if (!installedLib && rel?.url) {
        try {
          const downloaded = await downloadAndParseLibraryFromUrl(rel.url, {
            name: entry.name,
            author: entry.author,
            category: entry.category,
            version: rel.version || ver,
            availableVersions: entry.versions,
            architectures: rel.architectures?.length ? rel.architectures : entry.architectures,
            dependencies: rel.dependencies?.length ? rel.dependencies : entry.dependencies,
            license: entry.license,
            repositoryUrl: entry.repository,
            website: entry.website,
            source: cliInstalled ? 'CLI' : 'REGISTRY',
            simStatus: entry.simStatus,
          });
          const stored = await saveLibraryToStorageFolder(downloaded);
          installedLib = {
            ...downloaded,
            folderPath: stored.folderPath || ANDROID_LIBRARIES_PATH,
          };
        } catch {
          if (!cliInstalled) {
            // Fall through to metadata-backed entry only if completely offline & uncached
          }
        }
      }

      if (!installedLib) {
        if (!cliInstalled && typeof navigator !== 'undefined' && navigator.onLine === false) {
          return {
            ok: false,
            installedDeps: 0,
            error: `Luar talian: gagal memuat turun arkib ${entry.name}. Sambung internet atau import fail .ZIP.`,
          };
        }
        installedLib = {
          id: `reg_${cleanKey}`,
          name: entry.name,
          version: rel?.version || ver,
          availableVersions: entry.versions,
          author: entry.author,
          category: entry.category,
          headers: entry.headers.length > 0 ? entry.headers : [`${entry.name.replace(/\s+/g, '_')}.h`],
          simStatus: entry.simStatus,
          descriptionMs: entry.sentence,
          descriptionEn: entry.sentence,
          installed: true,
          architectures: entry.architectures,
          dependencies: entry.dependencies,
          license: entry.license,
          repositoryUrl: entry.repository,
          website: entry.website,
          source: cliInstalled ? 'CLI' : 'REGISTRY',
        };
      }

      upsertLibraryIntoState(installedLib);

      // 3. Recursively resolve & install dependencies
      let installedDeps = 0;
      const depsToEnsure = Array.from(
        new Set([...(installedLib.dependencies ?? []), ...(entry.dependencies ?? [])])
      );
      for (const rawDep of depsToEnsure) {
        const { name: depName } = parseDependencyToken(rawDep);
        if (!depName) continue;
        const depSlug = depName.toLowerCase().replace(/[^a-z0-9]/g, '');
        const existingLocal = stateRef.current.libraries.find(
          (l) =>
            l.name.toLowerCase().replace(/[^a-z0-9]/g, '') === depSlug ||
            matchesLibraryHeader(l.headers, `${depName}.h`)
        );
        if (existingLocal?.installed) continue;
        if (existingLocal && !existingLocal.installed) {
          setState((s) => ({
            ...s,
            libraries: s.libraries.map((l) =>
              l.id === existingLocal.id ? { ...l, installed: true } : l
            ),
          }));
          installedDeps += 1;
          continue;
        }
        const depEntry = registryEntriesRef.current.find(
          (r) =>
            r.name.toLowerCase().replace(/[^a-z0-9]/g, '') === depSlug ||
            r.headers.some((h) => matchesLibraryHeader([h], `${depName}.h`))
        );
        if (depEntry) {
          const sub = await installRegistryEntryInternal(depEntry, undefined, depth + 1, visited);
          if (sub.ok) installedDeps += 1 + sub.installedDeps;
        }
      }

      return { ok: true, lib: installedLib, installedDeps };
    },
    [upsertLibraryIntoState]
  );

  const resolveDependenciesForLib = useCallback(
    async (
      lib: ArduinoLibrary,
      depth = 0,
      visited = new Set<string>()
    ): Promise<number> => {
      if (depth > 4) return 0;
      const slug = lib.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (visited.has(slug)) return 0;
      visited.add(slug);

      let count = 0;
      for (const rawDep of lib.dependencies ?? []) {
        const { name: depName } = parseDependencyToken(rawDep);
        if (!depName) continue;
        const depSlug = depName.toLowerCase().replace(/[^a-z0-9]/g, '');
        const localMatch = stateRef.current.libraries.find(
          (l) =>
            l.name.toLowerCase().replace(/[^a-z0-9]/g, '') === depSlug ||
            matchesLibraryHeader(l.headers, `${depName}.h`)
        );
        if (localMatch) {
          if (!localMatch.installed) {
            setState((s) => ({
              ...s,
              libraries: s.libraries.map((l) =>
                l.id === localMatch.id ? { ...l, installed: true } : l
              ),
            }));
            count += 1;
          }
          count += await resolveDependenciesForLib(localMatch, depth + 1, visited);
          continue;
        }
        const regMatch = registryEntriesRef.current.find(
          (r) =>
            r.name.toLowerCase().replace(/[^a-z0-9]/g, '') === depSlug ||
            r.headers.some((h) => matchesLibraryHeader([h], `${depName}.h`))
        );
        if (regMatch) {
          const res = await installRegistryEntryInternal(regMatch, undefined, depth + 1, visited);
          if (res.ok) count += 1 + res.installedDeps;
        }
      }
      return count;
    },
    [installRegistryEntryInternal]
  );

  // Actions object
  const value = useMemo<IdeContextValue>(
    () => ({
      state: exposedState,
      selectedBoard,
      t,
      examples: BUILTIN_EXAMPLES,
      codeAnalysis,
      boardPackages,
      boardIndexUpdatedAt,
      registryEntries,
      registryUpdatedAt,
      registryBusy,
      dependencyReport,

      setActiveScreen: (screen) => setState((s) => ({ ...s, activeScreen: screen })),
      returnToMainWorkspace: () =>
        setState((s) => ({
          ...s,
          activeScreen: 'IDE',
          isFullscreenLandscape: false,
          paneView: 'SPLIT',
          serialHidden: false,
          serialCollapsed: false,
          activeModal: null,
        })),
      setMainMenuSection: (section) => setState((s) => ({ ...s, mainMenuSection: section })),
      openMainMenuSection: (section) =>
        setState((s) => ({ ...s, activeScreen: 'MAIN_MENU', mainMenuSection: section, activeModal: null })),

      setActiveModal: (modal) => setState((s) => ({ ...s, activeModal: modal })),
      setShowTeaching: (show) => setState((s) => ({ ...s, showTeaching: show })),
      setShowKeyboardShortcuts: (show) =>
        setState((s) => ({ ...s, showKeyboardShortcuts: show })),
      setShowThemeCustomizer: (show) =>
        setState((s) => ({ ...s, showThemeCustomizer: show })),
      setShowSyntaxThemePreview: (show) =>
        setState((s) => ({ ...s, showSyntaxThemePreview: show })),
      setShowHardwareUpload: (show) => setState((s) => ({ ...s, showHardwareUpload: show })),
      setShowHexInspector: (show) => setState((s) => ({ ...s, showHexInspector: show })),
      setShowExportConfig: (show) => setState((s) => ({ ...s, showExportConfig: show })),
      setShowOllamaAssistant: (show) => setState((s) => ({ ...s, showOllamaAssistant: show })),
      ollamaStatus,
      ollamaPowerBusy,
      refreshOllamaStatus,
      toggleOllamaEnabled,
      setPaneView: (view) => setState((s) => ({ ...s, paneView: view })),
      setSimViewMode: (mode) => setState((s) => ({ ...s, simViewMode: mode })),
      toggleFullscreenLandscape: () =>
        setState((s) => ({ ...s, isFullscreenLandscape: !s.isFullscreenLandscape })),
      toggleAutoSyncCircuit: () =>
        setState((s) => ({ ...s, autoSyncCircuit: !s.autoSyncCircuit })),
      applyDetectedHardware: (switchBoard = true) => {
        const cur = stateRef.current;
        const analysis = analyzeSketchHardware(cur.files, cur.boards, selectedBoard, cur.definitions);
        const targetBoard =
          switchBoard && analysis.recommendedBoard.boardId
            ? cur.boards.find((b) => b.id === analysis.recommendedBoard.boardId) ?? selectedBoard
            : selectedBoard;
        const synth = synthesizeCircuit(cur.files, targetBoard, cur.definitions, {
          components: cur.components,
          wires: cur.wires,
        });
        const nextComps = synth ? synth.components : cur.components;
        const nextWires = synth ? synth.wires : cur.wires;
        const { nl, updatedComps } = recomputeStaticNetlist(
          targetBoard,
          nextComps,
          cur.definitions,
          nextWires,
          cur.pinStates
        );
        lastAutoBoardCodeRef.current = cur.files.map((f) => f.content).join('\n');
        const fp = `${targetBoard.id}::${computeCircuitFingerprint(cur.files, targetBoard)}`;
        lastFingerprintRef.current = fp;
        lastLabelSyncKeyRef.current = `${fp}::${updatedComps.map((c) => `${c.instanceId}:${c.label ?? ''}`).join(',')}`;
        setState((s) => ({
          ...s,
          selectedBoardId: targetBoard.id,
          components: updatedComps,
          wires: nextWires,
          circuitUndoStack: pushUndoEntry(
            s.circuitUndoStack,
            s.components,
            s.wires,
            s.notes,
            s.lang === 'ms' ? 'Auto-Bina Litar' : 'Auto-Build Circuit'
          ),
          circuitRedoStack: [],
          netlist: nl,
        }));
      },
      selectBoard: (boardId) =>
        setState((s) => {
          const nextBoard = s.boards.find((b) => b.id === boardId) ?? s.boards[0];
          const recommendedBaud = boardId === 'nano' ? 57600 : 115200;
          const keepCustomBaud = s.hardware.uploadBaud !== 57600 && s.hardware.uploadBaud !== 115200;
          const nextOffset =
            boardId === 'esp8266'
              ? 0x0
              : nextBoard.family === 'esp32'
              ? 0x10000
              : s.hardware.espFlashOffset;
          const { nl, updatedComps } = recomputeStaticNetlist(
            nextBoard,
            s.components,
            s.definitions,
            s.wires,
            s.pinStates
          );
          const preserveFileFirmware = s.hardware.firmwareSource === 'FILE';
          return {
            ...s,
            selectedBoardId: boardId,
            components: updatedComps,
            netlist: nl,
            hasUnsaved: true,
            hardware: {
              ...s.hardware,
              uploadBaud: keepCustomBaud ? s.hardware.uploadBaud : recommendedBaud,
              espFlashOffset: nextOffset,
              compiledHex: preserveFileFirmware ? s.hardware.compiledHex : null,
              compiledBin: preserveFileFirmware ? s.hardware.compiledBin : null,
              customFileName: preserveFileFirmware ? s.hardware.customFileName : null,
              verifySnapshot: '',
              missingCore: null,
              progress: null,
            },
          };
        }),

      selectFileTab: (index) => setState((s) => ({ ...s, activeFileIndex: index })),
      addSketchFile: (rawName) => {
        const clean = rawName.trim();
        if (!clean) return;
        const normalized = /\.(ino|cpp|c|h|hpp|py)$/i.test(clean) ? clean : `${clean}.ino`;
        setState((s) => {
          if (s.files.some((f) => f.name.toLowerCase() === normalized.toLowerCase())) return s;
          const low = normalized.toLowerCase();
          const guardName = normalized.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
          const starter = low.endsWith('.py')
            ? `from machine import Pin\nimport time\n\nled = Pin(${selectedBoard.ledBuiltin}, Pin.OUT)\nfor i in range(5):\n    led.on()\n    time.sleep(0.5)\n    led.off()\n    time.sleep(0.5)\n`
            : low.endsWith('.ino')
            ? `void setup() {\n  Serial.begin(${selectedBoard.family === 'esp32' || selectedBoard.family === 'esp8266' ? 115200 : 9600});\n  pinMode(LED_BUILTIN, OUTPUT);\n}\n\nvoid loop() {\n  // Tulis kod utama anda di sini\n  \n}\n`
            : low.endsWith('.h') || low.endsWith('.hpp')
            ? `#ifndef ${guardName}\n#define ${guardName}\n\n#include <Arduino.h>\n\n#endif\n`
            : `#include <Arduino.h>\n\n// ${normalized}\n`;
          const preserveFileFirmware = s.hardware.firmwareSource === 'FILE';
          return {
            ...s,
            files: [...s.files, { name: normalized, content: starter }],
            activeFileIndex: s.files.length,
            hasUnsaved: true,
            hardware: {
              ...s.hardware,
              compiledHex: preserveFileFirmware ? s.hardware.compiledHex : null,
              compiledBin: preserveFileFirmware ? s.hardware.compiledBin : null,
              verifySnapshot: '',
            },
          };
        });
      },
      renameSketchFile: (index, rawName) => {
        const clean = rawName.trim();
        if (!clean) return;
        const curFile = stateRef.current.files[index];
        if (!curFile) return;
        const normalized = /\.(ino|cpp|c|h|hpp|py)$/i.test(clean)
          ? clean
          : index === 0
          ? `${clean}.ino`
          : `${clean}.h`;
        setState((s) => {
          if (s.files.some((f, i) => i !== index && f.name.toLowerCase() === normalized.toLowerCase())) {
            return s;
          }
          const nextFiles = s.files.map((f, i) => (i === index ? { ...f, name: normalized } : f));
          const preserveFileFirmware = s.hardware.firmwareSource === 'FILE';
          return {
            ...s,
            files: nextFiles,
            hasUnsaved: true,
            hardware: {
              ...s.hardware,
              compiledHex: preserveFileFirmware ? s.hardware.compiledHex : null,
              compiledBin: preserveFileFirmware ? s.hardware.compiledBin : null,
              verifySnapshot: '',
            },
          };
        });
      },
      syncMainFileWithFolder: () => {
        setState((s) => {
          if (s.files.length === 0) return s;
          const expected = getExpectedMainSketchFileName(s.sketchName, s.files[0]?.name);
          if (s.files[0].name === expected) return s;
          const nextFiles = s.files.map((f, i) => (i === 0 ? { ...f, name: expected } : f));
          const preserveFileFirmware = s.hardware.firmwareSource === 'FILE';
          return {
            ...s,
            files: nextFiles,
            hasUnsaved: true,
            hardware: {
              ...s.hardware,
              compiledHex: preserveFileFirmware ? s.hardware.compiledHex : null,
              compiledBin: preserveFileFirmware ? s.hardware.compiledBin : null,
              verifySnapshot: '',
            },
          };
        });
        const cur = stateRef.current;
        const expected = getExpectedMainSketchFileName(cur.sketchName, cur.files[0]?.name);
        showToast(
          cur.lang === 'ms'
            ? `Tab utama dinamakan semula ke "${expected}".`
            : `Main tab renamed to "${expected}".`
        );
      },
      deleteSketchFile: (index) =>
        setState((s) => {
          if (s.files.length <= 1) return s;
          const next = s.files.filter((_, i) => i !== index);
          const preserveFileFirmware = s.hardware.firmwareSource === 'FILE';
          return {
            ...s,
            files: next,
            activeFileIndex: Math.min(s.activeFileIndex, next.length - 1),
            hasUnsaved: true,
            hardware: {
              ...s.hardware,
              compiledHex: preserveFileFirmware ? s.hardware.compiledHex : null,
              compiledBin: preserveFileFirmware ? s.hardware.compiledBin : null,
              verifySnapshot: '',
            },
          };
        }),
      updateFileCode: (index, content) =>
        setState((s) => {
          const next = s.files.map((f, i) => (i === index ? { ...f, content } : f));
          const preserveFileFirmware = s.hardware.firmwareSource === 'FILE';
          return {
            ...s,
            files: next,
            hasUnsaved: true,
            hardware: {
              ...s.hardware,
              compiledHex: preserveFileFirmware ? s.hardware.compiledHex : null,
              compiledBin: preserveFileFirmware ? s.hardware.compiledBin : null,
              customFileName: preserveFileFirmware ? s.hardware.customFileName : null,
              verifySnapshot: '',
            },
          };
        }),
      jumpToCodeLine: (line, fileIndex) =>
        setState((s) => ({
          ...s,
          activeFileIndex:
            typeof fileIndex === 'number' && fileIndex >= 0 && fileIndex < s.files.length
              ? fileIndex
              : s.activeFileIndex,
          paneView: s.paneView === 'CIRCUIT' ? 'SPLIT' : s.paneView,
          jumpToLine: { line, token: Date.now() },
        })),

      verifyCode,
      runSimulator,
      pauseSimulation,
      stopSimulation,
      stepSimulation,
      stepSimulationLine,
      continueSimulationFromBreakpoint,
      toggleBreakpoint,
      resetSimulation,
      setSimSpeed: (speed) => setState((s) => ({ ...s, simSpeed: speed })),
      repairComponent: (instanceId) =>
        setState((s) => {
          const nextComps = s.components.map((c) =>
            c.instanceId === instanceId
              ? {
                  ...c,
                  runtimeState: {
                    ...c.runtimeState,
                    damaged: false,
                    overheated: false,
                    temperatureC: 25,
                    batteryPct:
                      c.defId === 'battery_lipo' || c.defId === 'battery'
                        ? 100
                        : c.runtimeState.batteryPct,
                  },
                }
              : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          lastFaultToastSigRef.current = '';
          return { ...s, components: updatedComps, netlist: nl };
        }),
      repairAllDamagedComponents: () =>
        setState((s) => {
          const nextComps = s.components.map((c) => ({
            ...c,
            runtimeState: {
              ...c.runtimeState,
              damaged: false,
              overheated: false,
              temperatureC: 25,
            },
          }));
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          lastFaultToastSigRef.current = '';
          return { ...s, components: updatedComps, netlist: nl };
        }),

      addComponent: (defId, options) => {
        const current = stateRef.current;
        const exists = current.definitions.some((d) => d.id === defId);
        if (!exists) return null;
        const newId = `comp_${defId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        setState((s) => {
          const def = s.definitions.find((d) => d.id === defId);
          if (!def) return s;
          let x: number;
          let y: number;
          if (options?.worldX !== undefined && options?.worldY !== undefined) {
            const rawX = options.worldX - def.width / 2;
            const rawY = options.worldY - def.height / 2;
            x = rawX;
            y = rawY;
            if (options.snapToBreadboard !== false) {
              const candidate: PlacedComponent = {
                instanceId: newId,
                defId,
                x: rawX,
                y: rawY,
                rotation: 0,
                params: { ...def.params },
                runtimeState: defaultRuntimeState(def.params),
              };
              const snap = snapComponentToBreadboardGrid(candidate, def, 28, options.gridPitch);
              x = snap.x;
              y = snap.y;
            }
          } else {
            [x, y] = findFreeBreadboardPlacement(def, s.components, s.definitions);
          }
          const autoLabel = getNextAutoLabel(def, s.components, s.definitions);
          const comp: PlacedComponent = {
            instanceId: newId,
            defId,
            label: autoLabel,
            x,
            y,
            rotation: 0,
            params: { ...def.params },
            runtimeState: defaultRuntimeState(def.params),
          };
          const nextComps = [...s.components, comp];
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const labelSync = connectMatchingLabeledComponents(
            s.files,
            board,
            s.definitions,
            nextComps,
            s.wires,
            { targetInstanceIds: [newId] }
          );
          const nextWires = labelSync.wires;
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          const matchedEntry = labelSync.matched[0];
          const pinDesc = matchedEntry
            ? matchedEntry.bindings
                .filter(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')
                .map(([, b]) => `Pin ${b}`)
                .join(', ') || matchedEntry.matchedSymbol
            : '';
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Tambah' : 'Place'} ${def.name}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
            statusMessage:
              labelSync.changed && matchedEntry
                ? s.lang === 'ms'
                  ? `Label "${matchedEntry.label}" sama dengan kod — disambungkan ke ${pinDesc}.`
                  : `Label "${matchedEntry.label}" matches code — wired to ${pinDesc}.`
                : s.statusMessage,
          };
        });
        return newId;
      },
      copyComponent: (instanceId) =>
        setState((s) => {
          const comp = s.components.find((c) => c.instanceId === instanceId);
          return comp ? { ...s, clipboardComponent: { ...comp } } : s;
        }),
      cutComponent: (instanceId) =>
        setState((s) => {
          const comp = s.components.find((c) => c.instanceId === instanceId);
          if (!comp) return s;
          const def = s.definitions.find((d) => d.id === comp.defId);
          const nextComps = s.components.filter((c) => c.instanceId !== instanceId);
          const nextWires = s.wires.filter(
            (w) => !w.fromRef.startsWith(`${instanceId}:`) && !w.toRef.startsWith(`${instanceId}:`)
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            clipboardComponent: { ...comp },
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Potong' : 'Cut'} ${comp.label || def?.name || 'Part'}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      pasteComponent: () => {
        const clip = stateRef.current.clipboardComponent;
        if (!clip) return null;
        const newId = `comp_${clip.defId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        setState((s) => {
          const def = s.definitions.find((d) => d.id === clip.defId);
          const onBreadboard = def ? Boolean(findBestBreadboardSnap(clip, def, 6)) : false;
          const [px, py] =
            def && onBreadboard
              ? findFreeBreadboardPlacement(def, s.components, s.definitions, clip.rotation ?? 0)
              : [clip.x + 32, clip.y + 32];
          const autoLabel = getNextAutoLabel(def, s.components, s.definitions);
          const pasted: PlacedComponent = {
            ...clip,
            instanceId: newId,
            label: autoLabel,
            groupId: undefined,
            groupLabel: undefined,
            x: px,
            y: py,
            runtimeState: defaultRuntimeState(clip.params),
          };
          const nextComps = [...s.components, pasted];
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const labelSync = connectMatchingLabeledComponents(
            s.files,
            board,
            s.definitions,
            nextComps,
            s.wires,
            { targetInstanceIds: [newId] }
          );
          const nextWires = labelSync.wires;
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Tampal' : 'Paste'} ${def?.name || autoLabel}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        });
        return newId;
      },
      pasteComponentAt: (worldX, worldY) => {
        const clip = stateRef.current.clipboardComponent;
        if (!clip) return null;
        const newId = `comp_${clip.defId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        setState((s) => {
          const def = s.definitions.find((d) => d.id === clip.defId);
          let px: number;
          let py: number;
          if (worldX !== undefined && worldY !== undefined && def) {
            const rawX = worldX - def.width / 2;
            const rawY = worldY - def.height / 2;
            const candidate: PlacedComponent = {
              ...clip,
              instanceId: newId,
              x: rawX,
              y: rawY,
              rotation: clip.rotation ?? 0,
              params: { ...clip.params },
              runtimeState: defaultRuntimeState(clip.params),
            };
            const snap = snapComponentToBreadboardGrid(candidate, def, 28);
            px = snap.x;
            py = snap.y;
          } else {
            const onBreadboard = def ? Boolean(findBestBreadboardSnap(clip, def, 6)) : false;
            [px, py] =
              def && onBreadboard
                ? findFreeBreadboardPlacement(def, s.components, s.definitions, clip.rotation ?? 0)
                : [clip.x + 32, clip.y + 32];
          }
          const autoLabel = getNextAutoLabel(def, s.components, s.definitions);
          const pasted: PlacedComponent = {
            ...clip,
            instanceId: newId,
            label: autoLabel,
            groupId: undefined,
            groupLabel: undefined,
            x: px,
            y: py,
            runtimeState: defaultRuntimeState(clip.params),
          };
          const nextComps = [...s.components, pasted];
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const labelSync = connectMatchingLabeledComponents(
            s.files,
            board,
            s.definitions,
            nextComps,
            s.wires,
            { targetInstanceIds: [newId] }
          );
          const nextWires = labelSync.wires;
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Tampal' : 'Paste'} ${def?.name || autoLabel}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        });
        return newId;
      },
      duplicateComponent: (instanceId) => {
        const comp = stateRef.current.components.find((c) => c.instanceId === instanceId);
        if (!comp) return null;
        const newId = `comp_${comp.defId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        setState((s) => {
          const target = s.components.find((c) => c.instanceId === instanceId);
          if (!target) return s;
          const def = s.definitions.find((d) => d.id === target.defId);
          const onBreadboard = def ? Boolean(findBestBreadboardSnap(target, def, 6)) : false;
          const [cx, cy] =
            def && onBreadboard
              ? findFreeBreadboardPlacement(def, s.components, s.definitions, target.rotation ?? 0)
              : [target.x + 32, target.y + 32];
          const autoLabel = getNextAutoLabel(def, s.components, s.definitions);
          const copy: PlacedComponent = {
            ...target,
            instanceId: newId,
            label: autoLabel,
            groupId: undefined,
            groupLabel: undefined,
            x: cx,
            y: cy,
            runtimeState: defaultRuntimeState(target.params),
          };
          const nextComps = [...s.components, copy];
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const labelSync = connectMatchingLabeledComponents(
            s.files,
            board,
            s.definitions,
            nextComps,
            s.wires,
            { targetInstanceIds: [newId] }
          );
          const nextWires = labelSync.wires;
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Pendua' : 'Duplicate'} ${def?.name || autoLabel}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        });
        return newId;
      },
      moveComponent: (instanceId, x, y, options) =>
        setState((s) => {
          const movedTarget = s.components.find((c) => c.instanceId === instanceId);
          const def = movedTarget ? s.definitions.find((d) => d.id === movedTarget.defId) : undefined;
          const nextComps = s.components.map((c) =>
            c.instanceId === instanceId ? { ...c, x, y, userModifiedLayout: true } : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            ...(options?.skipHistory
              ? {}
              : {
                  circuitUndoStack: pushUndoEntry(
                    s.circuitUndoStack,
                    s.components,
                    s.wires,
                    s.notes,
                    `${s.lang === 'ms' ? 'Alih' : 'Move'} ${movedTarget?.label || def?.name || 'Part'}`
                  ),
                  circuitRedoStack: [],
                }),
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      moveComponentsDelta: (instanceIds, dx, dy, options) => {
        if (instanceIds.length === 0 || (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001)) return;
        const idSet = new Set(instanceIds);
        setState((s) => {
          const anyChanged = s.components.some((c) => idSet.has(c.instanceId));
          if (!anyChanged) return s;
          const nextComps = s.components.map((c) =>
            idSet.has(c.instanceId)
              ? { ...c, x: c.x + dx, y: c.y + dy, userModifiedLayout: true }
              : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            ...(options?.skipHistory
              ? {}
              : {
                  circuitUndoStack: pushUndoEntry(
                    s.circuitUndoStack,
                    s.components,
                    s.wires,
                    s.notes,
                    options?.label ||
                      (s.lang === 'ms'
                        ? `Alih Blok (${idSet.size} kom.)`
                        : `Move Block (${idSet.size} parts)`)
                  ),
                  circuitRedoStack: [],
                }),
            netlist: nl,
            hasUnsaved: true,
          };
        });
      },
      snapComponentToHole: (instanceId, options) =>
        setState((s) => {
          const comp = s.components.find((c) => c.instanceId === instanceId);
          const def = comp ? s.definitions.find((d) => d.id === comp.defId) : undefined;
          if (!comp || !def) return s;
          const snap = snapComponentToBreadboardGrid(comp, def, 24, options?.gridPitch);
          if (Math.abs(snap.x - comp.x) < 0.01 && Math.abs(snap.y - comp.y) < 0.01) return s;
          const nextComps = s.components.map((c) =>
            c.instanceId === instanceId ? { ...c, x: snap.x, y: snap.y, userModifiedLayout: true } : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            ...(options?.skipHistory
              ? {}
              : {
                  circuitUndoStack: pushUndoEntry(
                    s.circuitUndoStack,
                    s.components,
                    s.wires,
                    s.notes,
                    `${s.lang === 'ms' ? 'Sejajar Grid' : 'Snap Grid'} (${comp.label || def.name})`
                  ),
                  circuitRedoStack: [],
                }),
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      snapComponentsBlockToGrid: (instanceIds, anchorInstanceId, gridPitch, options) => {
        if (instanceIds.length === 0) return;
        const idSet = new Set(instanceIds);
        setState((s) => {
          const members = s.components.filter((c) => idSet.has(c.instanceId));
          if (members.length === 0) return s;
          const anchor =
            (anchorInstanceId ? members.find((m) => m.instanceId === anchorInstanceId) : null) ??
            members[0];
          const anchorDef = s.definitions.find((d) => d.id === anchor.defId);
          if (!anchorDef) return s;
          const snap = snapComponentToBreadboardGrid(anchor, anchorDef, 24, gridPitch);
          const sdx = snap.x - anchor.x;
          const sdy = snap.y - anchor.y;
          if (Math.abs(sdx) < 0.01 && Math.abs(sdy) < 0.01) return s;
          const nextComps = s.components.map((c) =>
            idSet.has(c.instanceId)
              ? { ...c, x: c.x + sdx, y: c.y + sdy, userModifiedLayout: true }
              : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            ...(options?.skipHistory
              ? {}
              : {
                  circuitUndoStack: pushUndoEntry(
                    s.circuitUndoStack,
                    s.components,
                    s.wires,
                    s.notes,
                    s.lang === 'ms'
                      ? `Sejajar Blok (${members.length} kom.)`
                      : `Snap Block (${members.length} parts)`
                  ),
                  circuitRedoStack: [],
                }),
            netlist: nl,
            hasUnsaved: true,
          };
        });
      },
      alignAllComponentsToGrid: (gridPitch) => {
        const cur = stateRef.current;
        if (cur.components.length === 0) return;
        let movedCount = 0;
        const nextComps = cur.components.map((c) => {
          const def = cur.definitions.find((d) => d.id === c.defId);
          if (!def) return c;
          const snap = snapComponentToBreadboardGrid(c, def, 24, gridPitch);
          if (Math.abs(snap.x - c.x) >= 0.01 || Math.abs(snap.y - c.y) >= 0.01) {
            movedCount += 1;
            return { ...c, x: snap.x, y: snap.y, userModifiedLayout: true };
          }
          return c;
        });
        if (movedCount === 0) {
          showToast(
            cur.lang === 'ms'
              ? 'Semua komponen sudah sejajar dengan grid.'
              : 'All components are already aligned to the grid.'
          );
          return;
        }
        setState((s) => {
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms'
                ? `Sejajar Semua (${gridPitch ?? 16}px)`
                : `Align All (${gridPitch ?? 16}px)`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        });
        showToast(
          cur.lang === 'ms'
            ? `${movedCount} komponen diselaraskan ke grid (${gridPitch ?? 16}px).`
            : `Aligned ${movedCount} component${movedCount === 1 ? '' : 's'} to the ${gridPitch ?? 16}px grid.`
        );
      },
      groupComponents: (instanceIds, customLabel) => {
        const cur = stateRef.current;
        const uniqueIds = Array.from(new Set(instanceIds)).filter((id) =>
          cur.components.some((c) => c.instanceId === id)
        );
        if (uniqueIds.length < 2) return null;
        const existingLabels = new Set(
          cur.components.map((c) => c.groupLabel).filter((lbl): lbl is string => Boolean(lbl))
        );
        let idx = 1;
        while (existingLabels.has(`Block ${idx}`)) {
          idx += 1;
        }
        const label = (customLabel?.trim() || `Block ${idx}`).slice(0, 24);
        const groupId = `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const idSet = new Set(uniqueIds);

        setState((s) => {
          const nextComps = s.components.map((c) =>
            idSet.has(c.instanceId) ? { ...c, groupId, groupLabel: label } : c
          );
          // Dissolve any leftover 1-component group
          const counts = new Map<string, number>();
          for (const c of nextComps) {
            if (c.groupId) counts.set(c.groupId, (counts.get(c.groupId) ?? 0) + 1);
          }
          const sanitizedComps = nextComps.map((c) =>
            c.groupId && (counts.get(c.groupId) ?? 0) < 2
              ? { ...c, groupId: undefined, groupLabel: undefined }
              : c
          );
          return {
            ...s,
            components: sanitizedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Kumpul' : 'Group'} "${label}" (${uniqueIds.length})`
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
          };
        });
        showToast(
          cur.lang === 'ms'
            ? `${uniqueIds.length} komponen dikumpulkan sebagai "${label}".`
            : `Grouped ${uniqueIds.length} components as "${label}".`
        );
        return groupId;
      },
      ungroupComponents: (groupIdOrInstanceIds) => {
        const cur = stateRef.current;
        const byGroup = typeof groupIdOrInstanceIds === 'string';
        const idSet = byGroup ? null : new Set(groupIdOrInstanceIds);
        const matches = cur.components.filter((c) =>
          byGroup ? c.groupId === groupIdOrInstanceIds : Boolean(idSet?.has(c.instanceId) && c.groupId)
        );
        if (matches.length === 0) return;
        const removedLabel = matches.find((m) => m.groupLabel)?.groupLabel ?? 'Block';

        setState((s) => {
          const nextComps = s.components.map((c) => {
            const hit = byGroup
              ? c.groupId === groupIdOrInstanceIds
              : Boolean(idSet?.has(c.instanceId));
            return hit ? { ...c, groupId: undefined, groupLabel: undefined } : c;
          });
          const counts = new Map<string, number>();
          for (const c of nextComps) {
            if (c.groupId) counts.set(c.groupId, (counts.get(c.groupId) ?? 0) + 1);
          }
          const sanitized = nextComps.map((c) =>
            c.groupId && (counts.get(c.groupId) ?? 0) < 2
              ? { ...c, groupId: undefined, groupLabel: undefined }
              : c
          );
          return {
            ...s,
            components: sanitized,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Pisah Kumpulan' : 'Ungroup'} "${removedLabel}"`
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
          };
        });
        showToast(
          cur.lang === 'ms'
            ? `Kumpulan "${removedLabel}" dipisahkan.`
            : `Ungrouped "${removedLabel}".`
        );
      },
      renameComponentGroup: (groupId, label) => {
        const clean = label.trim().slice(0, 24);
        if (!clean) return;
        setState((s) => {
          if (!s.components.some((c) => c.groupId === groupId)) return s;
          return {
            ...s,
            components: s.components.map((c) =>
              c.groupId === groupId ? { ...c, groupLabel: clean } : c
            ),
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Namakan Blok' : 'Rename Block'} "${clean}"`
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
          };
        });
      },
      duplicateComponentGroup: (groupId) => {
        const cur = stateRef.current;
        const members = cur.components.filter((c) => c.groupId === groupId);
        if (members.length === 0) return [];
        const newGroupId = `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const baseLabel = members.find((m) => m.groupLabel)?.groupLabel ?? 'Block';
        const newGroupLabel = `${baseLabel.replace(/\s+Copy$/i, '')} Copy`.slice(0, 24);
        const idMap = new Map<string, string>();
        const newIds: string[] = [];

        let runningComps = [...cur.components];
        const clonedComps: PlacedComponent[] = members.map((m, idx) => {
          const nid = `comp_${m.defId}_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`;
          idMap.set(m.instanceId, nid);
          newIds.push(nid);
          const def = cur.definitions.find((d) => d.id === m.defId);
          const autoLbl = getNextAutoLabel(def, runningComps, cur.definitions);
          const cloned: PlacedComponent = {
            ...m,
            instanceId: nid,
            label: autoLbl,
            groupId: newGroupId,
            groupLabel: newGroupLabel,
            x: m.x + 48,
            y: m.y + 48,
            params: { ...m.params },
            runtimeState: defaultRuntimeState(m.params),
          };
          runningComps = [...runningComps, cloned];
          return cloned;
        });

        // Clone intra-group wires mapped to the duplicated component IDs
        const clonedWires: WireConnection[] = [];
        for (const w of cur.wires) {
          const [fComp, fPin] = w.fromRef.split(':');
          const [tComp, tPin] = w.toRef.split(':');
          const nf = idMap.get(fComp);
          const nt = idMap.get(tComp);
          if (nf && nt && fPin && tPin) {
            clonedWires.push({
              id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              fromRef: `${nf}:${fPin}`,
              toRef: `${nt}:${tPin}`,
              color: w.color,
              autoRoute: w.autoRoute ?? true,
            });
          }
        }

        setState((s) => {
          const nextComps = [...s.components, ...clonedComps];
          const nextWires = [...s.wires, ...clonedWires];
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Pendua Blok' : 'Duplicate Block'} "${baseLabel}"`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        });
        showToast(
          cur.lang === 'ms'
            ? `Blok "${baseLabel}" diduakan (${clonedComps.length} kom., ${clonedWires.length} wayar dalaman).`
            : `Duplicated block "${baseLabel}" (${clonedComps.length} parts, ${clonedWires.length} internal wires).`
        );
        return newIds;
      },
      removeComponentGroup: (groupIdOrInstanceIds) => {
        const cur = stateRef.current;
        const byGroup = typeof groupIdOrInstanceIds === 'string';
        const idSet = byGroup
          ? new Set(cur.components.filter((c) => c.groupId === groupIdOrInstanceIds).map((c) => c.instanceId))
          : new Set(groupIdOrInstanceIds);
        if (idSet.size === 0) return;
        setState((s) => {
          const nextComps = s.components.filter((c) => !idSet.has(c.instanceId));
          const nextWires = s.wires.filter((w) => {
            const fc = w.fromRef.split(':')[0];
            const tc = w.toRef.split(':')[0];
            return !idSet.has(fc) && !idSet.has(tc);
          });
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms'
                ? `Padam Blok (${idSet.size} kom.)`
                : `Delete Block (${idSet.size} parts)`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        });
      },
      wireGroupBlock: (groupId, options) => {
        const cur = stateRef.current;
        const members = cur.components.filter((c) => c.groupId === groupId);
        if (members.length === 0) return 0;
        const board = cur.boards.find((b) => b.id === cur.selectedBoardId) ?? cur.boards[0];
        const boardPins = getBoardPins(board);
        const connectPower = options?.connectPower !== false;
        const connectSignals = options?.connectSignals !== false;
        const sigColor = options?.wireColor || '#3b82f6';

        const existingWires = [...cur.wires];
        const newWires: WireConnection[] = [];
        const hasWireBetween = (a: string, b: string) =>
          existingWires.some(
            (w) => (w.fromRef === a && w.toRef === b) || (w.fromRef === b && w.toRef === a)
          ) ||
          newWires.some(
            (w) => (w.fromRef === a && w.toRef === b) || (w.fromRef === b && w.toRef === a)
          );
        const isPinAlreadyWired = (ref: string) =>
          existingWires.some((w) => w.fromRef === ref || w.toRef === ref) ||
          newWires.some((w) => w.fromRef === ref || w.toRef === ref);

        const gndBoardPin = boardPins.find((bp) => bp.pinName === 'GND')?.ref ?? null;
        const vcc5BoardPin =
          boardPins.find((bp) => bp.pinName === '5V' || bp.pinName === 'VCC')?.ref ?? null;
        const vcc33BoardPin = boardPins.find((bp) => bp.pinName === '3.3V' || bp.pinName === '3V3')?.ref ?? null;

        const gndPins: string[] = [];
        const vccPins: Array<{ ref: string; is33: boolean }> = [];
        const i2cSdaPins: string[] = [];
        const i2cSclPins: string[] = [];
        const signalPins: Array<{ ref: string; preferAnalog: boolean }> = [];

        for (const comp of members) {
          const def = cur.definitions.find((d) => d.id === comp.defId);
          if (!def) continue;
          for (const pin of def.pins) {
            const pRef = `${comp.instanceId}:${pin.name}`;
            const upper = pin.name.toUpperCase();
            const funcs = (pin.functions ?? []).map((f) => f.toUpperCase());
            if (upper === 'GND' || upper === '-' || upper === 'CATHODE' || upper === 'COM' || funcs.includes('GND')) {
              gndPins.push(pRef);
            } else if (
              upper === 'VCC' ||
              upper === 'VDD' ||
              upper === '5V' ||
              upper === '3.3V' ||
              upper === '3V3' ||
              upper === '+' ||
              funcs.includes('POWER')
            ) {
              const is33 = upper.includes('3') || board.id === 'esp32' || board.id === 'esp8266';
              vccPins.push({ ref: pRef, is33 });
            } else if (upper === 'SDA' || funcs.includes('SDA')) {
              i2cSdaPins.push(pRef);
            } else if (upper === 'SCL' || funcs.includes('SCL')) {
              i2cSclPins.push(pRef);
            } else {
              const preferAnalog =
                upper.startsWith('A') ||
                upper === 'AO' ||
                (upper === 'SIG' && def.model === 'potentiometer') ||
                funcs.includes('ANALOG');
              signalPins.push({ ref: pRef, preferAnalog });
            }
          }
        }

        const pushBlockWire = (fromRef: string, toRef: string, color: string) => {
          if (fromRef === toRef || hasWireBetween(fromRef, toRef)) return;
          newWires.push({
            id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}_${newWires.length}`,
            fromRef,
            toRef,
            color,
            autoRoute: true,
          });
        };

        if (connectPower) {
          // Daisy-chain GND bus across block members + connect head to MCU GND
          const freeGnd = gndPins.filter((r) => !isPinAlreadyWired(r));
          if (freeGnd.length > 0) {
            if (gndBoardPin && !hasWireBetween(freeGnd[0], gndBoardPin)) {
              pushBlockWire(freeGnd[0], gndBoardPin, '#1e293b');
            }
            for (let i = 1; i < freeGnd.length; i++) {
              pushBlockWire(freeGnd[i], freeGnd[i - 1], '#1e293b');
            }
          }
          // Daisy-chain VCC bus across block members + connect head to MCU 5V / 3.3V
          const freeVcc = vccPins.filter((v) => !isPinAlreadyWired(v.ref));
          if (freeVcc.length > 0) {
            const targetVccBoard = freeVcc[0].is33 ? vcc33BoardPin ?? vcc5BoardPin : vcc5BoardPin ?? vcc33BoardPin;
            if (targetVccBoard && !hasWireBetween(freeVcc[0].ref, targetVccBoard)) {
              pushBlockWire(freeVcc[0].ref, targetVccBoard, '#ef4444');
            }
            for (let i = 1; i < freeVcc.length; i++) {
              pushBlockWire(freeVcc[i].ref, freeVcc[i - 1].ref, '#ef4444');
            }
          }
        }

        if (connectSignals) {
          const usedBoardRefs = new Set<string>(
            [...existingWires, ...newWires].flatMap((w) => [w.fromRef, w.toRef]).filter((r) => r.startsWith('board:'))
          );

          // Shared I2C SDA / SCL bus if applicable
          const sdaBoard =
            boardPins.find((bp) => bp.functions.some((f) => f.toUpperCase() === 'SDA') || bp.pinName === 'A4') ??
            boardPins.find((bp) => bp.pinName === 'GPIO21');
          const sclBoard =
            boardPins.find((bp) => bp.functions.some((f) => f.toUpperCase() === 'SCL') || bp.pinName === 'A5') ??
            boardPins.find((bp) => bp.pinName === 'GPIO22');
          for (const sda of i2cSdaPins) {
            if (!isPinAlreadyWired(sda) && sdaBoard) {
              pushBlockWire(sda, sdaBoard.ref, '#22c55e');
              usedBoardRefs.add(sdaBoard.ref);
            }
          }
          for (const scl of i2cSclPins) {
            if (!isPinAlreadyWired(scl) && sclBoard) {
              pushBlockWire(scl, sclBoard.ref, '#eab308');
              usedBoardRefs.add(sclBoard.ref);
            }
          }

          const analogCandidates = boardPins.filter(
            (bp) =>
              bp.pinName !== 'GND' &&
              bp.pinName !== '5V' &&
              bp.pinName !== '3.3V' &&
              bp.pinName !== 'VIN' &&
              bp.pinName !== 'RESET' &&
              bp.functions.some((f) => f.toUpperCase().includes('ANALOG') || f.toUpperCase().startsWith('ADC')) &&
              !usedBoardRefs.has(bp.ref)
          );
          const digitalCandidates = boardPins.filter(
            (bp) =>
              bp.pinName !== 'GND' &&
              bp.pinName !== '5V' &&
              bp.pinName !== '3.3V' &&
              bp.pinName !== 'VIN' &&
              bp.pinName !== 'RESET' &&
              bp.pinName !== '0' &&
              bp.pinName !== '1' &&
              bp.pinName !== 'RX' &&
              bp.pinName !== 'TX' &&
              !bp.functions.some((f) => f.toUpperCase() === 'GND' || f.toUpperCase() === 'POWER') &&
              !usedBoardRefs.has(bp.ref)
          );

          const signalPalette = [sigColor, '#f97316', '#a855f7', '#22c55e', '#eab308'];
          let colorIdx = 0;
          for (const sig of signalPins) {
            if (isPinAlreadyWired(sig.ref)) continue;
            const pool = sig.preferAnalog && analogCandidates.length > 0 ? analogCandidates : digitalCandidates;
            const nextPin = pool.find((bp) => !usedBoardRefs.has(bp.ref));
            if (!nextPin) continue;
            usedBoardRefs.add(nextPin.ref);
            pushBlockWire(sig.ref, nextPin.ref, signalPalette[colorIdx % signalPalette.length]);
            colorIdx += 1;
          }
        }

        if (newWires.length === 0) {
          showToast(
            cur.lang === 'ms'
              ? 'Semua pin dalam blok ini sudah disambungkan atau tiada pin bebas.'
              : 'All pins in this block are already wired or no free board pins remain.'
          );
          return 0;
        }

        const blockName = members.find((m) => m.groupLabel)?.groupLabel ?? 'Block';
        setState((s) => {
          const nextWires = [...s.wires, ...newWires];
          const b = s.boards.find((item) => item.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            b,
            s.components,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            wires: nextWires,
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Wayar Blok' : 'Wire Block'} "${blockName}" (+${newWires.length})`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        });
        showToast(
          cur.lang === 'ms'
            ? `Blok "${blockName}" disambungkan (${newWires.length} wayar ditambah).`
            : `Wired block "${blockName}" (+${newWires.length} wires added).`
        );
        return newWires.length;
      },
      rotateComponent: (instanceId) =>
        setState((s) => {
          const targetComp = s.components.find((c) => c.instanceId === instanceId);
          if (!targetComp) return s;
          const targetDef = s.definitions.find((d) => d.id === targetComp.defId);
          const nextComps = s.components.map((c) => {
            if (c.instanceId !== instanceId) return c;
            const rotated: PlacedComponent = {
              ...c,
              rotation: ((c.rotation ?? 0) + 90) % 360,
              userModifiedLayout: true,
            };
            const def = s.definitions.find((d) => d.id === rotated.defId);
            if (def) {
              const snap = findBestBreadboardSnap(rotated, def, 18);
              if (snap) {
                return { ...rotated, x: rotated.x + snap.dx, y: rotated.y + snap.dy };
              }
            }
            return rotated;
          });
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Putar' : 'Rotate'} ${targetComp.label || targetDef?.name || 'Part'}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      transformComponent: (instanceId, patch, options) =>
        setState((s) => {
          const targetComp = s.components.find((c) => c.instanceId === instanceId);
          if (!targetComp) return s;
          const targetDef = s.definitions.find((d) => d.id === targetComp.defId);
          const nextComps = s.components.map((c) => {
            if (c.instanceId !== instanceId) return c;
            const nextRot =
              patch.rotation !== undefined
                ? ((patch.rotation % 360) + 360) % 360
                : c.rotation;
            const nextScale =
              patch.scale !== undefined
                ? Math.max(0.55, Math.min(2.2, Number(patch.scale.toFixed(3))))
                : c.scale;
            const updated: PlacedComponent = {
              ...c,
              rotation: nextRot,
              scale: nextScale,
              userModifiedLayout: true,
            };
            if (patch.snapIfAligned && Math.abs((nextRot % 90)) < 0.01 && Math.abs((nextScale ?? 1) - 1) < 0.02) {
              const def = s.definitions.find((d) => d.id === updated.defId);
              if (def) {
                const snap = findBestBreadboardSnap(updated, def, 12);
                if (snap) {
                  return { ...updated, x: updated.x + snap.dx, y: updated.y + snap.dy };
                }
              }
            }
            return updated;
          });
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            ...(options?.skipHistory
              ? {}
              : {
                  circuitUndoStack: pushUndoEntry(
                    s.circuitUndoStack,
                    s.components,
                    s.wires,
                    s.notes,
                    `${s.lang === 'ms' ? 'Ubah Saiz/Sudut' : 'Transform'} ${targetComp.label || targetDef?.name || 'Part'}`
                  ),
                  circuitRedoStack: [],
                }),
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      removeComponent: (instanceId) =>
        setState((s) => {
          const targetComp = s.components.find((c) => c.instanceId === instanceId);
          if (!targetComp) return s;
          const targetDef = s.definitions.find((d) => d.id === targetComp.defId);
          const nextComps = s.components.filter((c) => c.instanceId !== instanceId);
          const nextWires = s.wires.filter(
            (w) => !w.fromRef.startsWith(`${instanceId}:`) && !w.toRef.startsWith(`${instanceId}:`)
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Padam' : 'Remove'} ${targetComp.label || targetDef?.name || 'Part'}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      updateComponentRuntime: (instanceId, updater) =>
        setState((s) => {
          const nextComps = s.components.map((c) =>
            c.instanceId === instanceId ? { ...c, runtimeState: updater(c.runtimeState) } : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return { ...s, components: updatedComps, netlist: nl };
        }),
      updateResistorValue: (instanceId, ohms) =>
        setState((s) => {
          const targetComp = s.components.find((c) => c.instanceId === instanceId);
          if (!targetComp) return s;
          const nextComps = s.components.map((c) =>
            c.instanceId === instanceId
              ? { ...c, userModifiedParams: true, params: { ...c.params, resistanceOhm: ohms } }
              : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Tukar Perintang' : 'Resistor'} ${targetComp.label || ''} (${ohms}Ω)`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      updateComponentParams: (instanceId, patch) =>
        setState((s) => {
          if (!s.components.some((c) => c.instanceId === instanceId)) return s;
          const nextComps = s.components.map((c) => {
            if (c.instanceId !== instanceId) return c;
            const nextParams: ComponentParams = { ...c.params, ...patch };
            const nextRuntime: ComponentRuntimeState = { ...c.runtimeState };
            if (patch.uid !== undefined && patch.uid !== null) {
              nextRuntime.rfidUid = String(patch.uid);
            }
            if (typeof patch.knobPct === 'number') nextRuntime.knobPct = patch.knobPct;
            if (typeof patch.lightPct === 'number') nextRuntime.lightPct = patch.lightPct;
            if (typeof patch.distanceCm === 'number') nextRuntime.distanceCm = patch.distanceCm;
            if (typeof patch.temperatureC === 'number') nextRuntime.temperatureC = patch.temperatureC;
            if (typeof patch.humidityPct === 'number') nextRuntime.humidityPct = patch.humidityPct;
            if (typeof patch.pressureHpa === 'number') nextRuntime.pressureHpa = patch.pressureHpa;
            if (typeof patch.moisturePct === 'number') nextRuntime.moisturePct = patch.moisturePct;
            if (typeof patch.soundLevelPct === 'number') nextRuntime.soundLevelPct = patch.soundLevelPct;
            if (typeof patch.weightGrams === 'number') nextRuntime.weightGrams = patch.weightGrams;
            if (typeof patch.currentSensorMa === 'number') nextRuntime.currentSensorMa = patch.currentSensorMa;
            if (typeof patch.busVoltageV === 'number') nextRuntime.busVoltageV = patch.busVoltageV;
            if (typeof patch.adcVolts === 'number') nextRuntime.adcVolts = patch.adcVolts;
            if (typeof patch.toggled === 'boolean') nextRuntime.toggled = patch.toggled;
            if (typeof patch.motionDetected === 'boolean') nextRuntime.motionDetected = patch.motionDetected;
            return { ...c, userModifiedParams: true, params: nextParams, runtimeState: nextRuntime };
          });
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            s.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? 'Ubah Sifat Komponen' : 'Edit Properties'
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      updateComponentLabel: (instanceId, label) =>
        setState((s) => {
          const target = s.components.find((c) => c.instanceId === instanceId);
          if (!target) return s;
          const trimmed = label.trim().slice(0, 18);
          const resolved =
            trimmed ||
            getNextAutoLabel(
              s.definitions.find((d) => d.id === target.defId),
              s.components.filter((c) => c.instanceId !== instanceId),
              s.definitions
            );
          const currentResolved =
            target.label ?? resolveComponentLabels(s.components, s.definitions).get(instanceId);
          const nextComps = s.components.map((c) =>
            c.instanceId === instanceId ? { ...c, label: resolved } : c
          );
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const labelSync = connectMatchingLabeledComponents(
            s.files,
            board,
            s.definitions,
            nextComps,
            s.wires,
            { targetInstanceIds: [instanceId] }
          );
          if (currentResolved === resolved && !labelSync.changed) {
            return s;
          }
          const nextWires = labelSync.wires;
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            nextComps,
            s.definitions,
            nextWires,
            pinSt
          );
          const matchedEntry = labelSync.matched[0];
          const pinDesc = matchedEntry
            ? matchedEntry.bindings
                .filter(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')
                .map(([, b]) => `Pin ${b}`)
                .join(', ') || matchedEntry.matchedSymbol
            : '';
          return {
            ...s,
            components: updatedComps,
            wires: nextWires,
            netlist: nl,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Label' : 'Rename'} ${resolved}`
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
            statusMessage:
              labelSync.changed && matchedEntry
                ? s.lang === 'ms'
                  ? `Label "${resolved}" sama dengan kod — disambungkan ke ${pinDesc}.`
                  : `Label "${resolved}" matches code — wired to ${pinDesc}.`
                : s.statusMessage,
          };
        }),

      addNote: (x, y, text = '', color = 'AMBER') => {
        const id = `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        setState((s) => {
          const note: CircuitNote = {
            id,
            x: Math.round(x),
            y: Math.round(y),
            width: 148,
            height: 76,
            text,
            color,
          };
          return {
            ...s,
            notes: [...s.notes, note],
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? 'Tambah Nota' : 'Add Note'
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
          };
        });
        return id;
      },
      updateNote: (noteId, patch, options) =>
        setState((s) => {
          if (!s.notes.some((n) => n.id === noteId)) return s;
          const nextNotes = s.notes.map((n) => (n.id === noteId ? { ...n, ...patch } : n));
          return {
            ...s,
            notes: nextNotes,
            ...(options?.skipHistory
              ? {}
              : {
                  circuitUndoStack: pushUndoEntry(
                    s.circuitUndoStack,
                    s.components,
                    s.wires,
                    s.notes,
                    s.lang === 'ms' ? 'Edit Nota' : 'Edit Note'
                  ),
                  circuitRedoStack: [],
                }),
            hasUnsaved: true,
          };
        }),
      removeNote: (noteId) =>
        setState((s) => {
          if (!s.notes.some((n) => n.id === noteId)) return s;
          return {
            ...s,
            notes: s.notes.filter((n) => n.id !== noteId),
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? 'Padam Nota' : 'Delete Note'
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
          };
        }),
      clearNotes: () =>
        setState((s) => {
          if (s.notes.length === 0) return s;
          return {
            ...s,
            notes: [],
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? 'Kosongkan Nota' : 'Clear Notes'
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
          };
        }),

      addWire: (fromRef, toRef, color, options) =>
        setState((s) => {
          if (fromRef === toRef) return s;
          const dup = s.wires.some(
            (w) =>
              (w.fromRef === fromRef && w.toRef === toRef) ||
              (w.fromRef === toRef && w.toRef === fromRef)
          );
          if (dup) return s;
          const wire: WireConnection = {
            id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            fromRef,
            toRef,
            color,
            ...(options?.autoRoute ? { autoRoute: true } : {}),
            ...(options?.waypoints ? { waypoints: options.waypoints } : {}),
          };
          const nextWires = [...s.wires, wire];
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            s.components,
            s.definitions,
            nextWires,
            pinSt
          );
          const formatShort = (r: string) => {
            if (r.startsWith('board:')) return r.slice(6);
            if (r.includes(':')) {
              const [cid, pin] = r.split(':');
              const c = s.components.find((item) => item.instanceId === cid);
              return `${c?.label || 'Part'}:${pin}`;
            }
            return r;
          };
          return {
            ...s,
            wires: nextWires,
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              `${s.lang === 'ms' ? 'Wayar' : 'Wire'} ${formatShort(fromRef)} → ${formatShort(toRef)}`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      autoRouteAllWires: () =>
        setState((s) => {
          if (s.wires.every((w) => w.autoRoute)) return s;
          return {
            ...s,
            wires: s.wires.map((w) => ({ ...w, autoRoute: true })),
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? 'Kemas Laluan Wayar' : 'Tidy Wire Routes'
            ),
            circuitRedoStack: [],
            hasUnsaved: true,
          };
        }),
      autoArrangeCircuit: () =>
        setState((s) => {
          if (s.components.length === 0) return s;
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const arranged = autoArrangeWorkspace(board, s.components, s.definitions, s.wires);
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            arranged.components,
            s.definitions,
            arranged.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: arranged.wires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? 'Auto-Susun Litar' : 'Auto-Arrange Circuit'
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
            statusMessage:
              s.lang === 'ms'
                ? `Susun atur ${updatedComps.length} komponen & ${arranged.wires.length} wayar dikemas kini.`
                : `Arranged ${updatedComps.length} components and ${arranged.wires.length} wires cleanly.`,
          };
        }),
      cleanUnusedAutoComponents: () =>
        setState((s) => {
          if (s.components.length === 0) return s;
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const cleaned = pruneUnusedAutoComponents(
            s.files,
            board,
            s.components,
            s.definitions,
            s.wires
          );
          const removedCount = s.components.length - cleaned.components.length;
          if (removedCount === 0 && cleaned.wires.length === s.wires.length) {
            return {
              ...s,
              statusMessage:
                s.lang === 'ms'
                  ? 'Semua komponen sedia ada sedang digunakan oleh kod.'
                  : 'All placed components are currently referenced by your code.',
            };
          }
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            cleaned.components,
            s.definitions,
            cleaned.wires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: cleaned.wires,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms'
                ? `Bersihkan (${removedCount} kom.)`
                : `Clean Unused (${removedCount})`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
            statusMessage:
              s.lang === 'ms'
                ? `${removedCount} komponen tidak digunakan telah dibersihkan.`
                : `Cleaned ${removedCount} unused component(s).`,
          };
        }),
      removeWire: (wireId) =>
        setState((s) => {
          const targetWire = s.wires.find((w) => w.id === wireId);
          if (!targetWire) return s;
          const nextWires = s.wires.filter((w) => w.id !== wireId);
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            s.components,
            s.definitions,
            nextWires,
            pinSt
          );
          return {
            ...s,
            wires: nextWires,
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? 'Padam Wayar' : 'Delete Wire'
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      clearWires: () =>
        setState((s) => {
          if (s.wires.length === 0) return s;
          const count = s.wires.length;
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            s.components,
            s.definitions,
            [],
            pinSt
          );
          return {
            ...s,
            wires: [],
            components: updatedComps,
            circuitUndoStack: pushUndoEntry(
              s.circuitUndoStack,
              s.components,
              s.wires,
              s.notes,
              s.lang === 'ms' ? `Padam Semua Wayar (${count})` : `Clear All Wires (${count})`
            ),
            circuitRedoStack: [],
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      canUndoCircuit: exposedState.circuitUndoStack.length > 0,
      canRedoCircuit: exposedState.circuitRedoStack.length > 0,
      undoCircuit: () =>
        setState((s) => {
          if (s.circuitUndoStack.length === 0) return s;
          const prev = s.circuitUndoStack[s.circuitUndoStack.length - 1];
          const nextUndo = s.circuitUndoStack.slice(0, -1);
          const nextRedo = pushUndoEntry(
            s.circuitRedoStack,
            s.components,
            s.wires,
            s.notes,
            prev.actionLabel
          );
          const restoredComps = prev.components.map((c) => ({
            ...c,
            params: { ...c.params },
            runtimeState: { ...c.runtimeState },
          }));
          const restoredWires = prev.wires.map((w) => ({
            ...w,
            ...(w.waypoints
              ? { waypoints: w.waypoints.map(([x, y]) => [x, y] as [number, number]) }
              : {}),
          }));
          const restoredNotes = (prev.notes ?? s.notes).map((n) => ({ ...n }));
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            restoredComps,
            s.definitions,
            restoredWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: restoredWires,
            notes: restoredNotes,
            circuitUndoStack: nextUndo,
            circuitRedoStack: nextRedo,
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      redoCircuit: () =>
        setState((s) => {
          if (s.circuitRedoStack.length === 0) return s;
          const next = s.circuitRedoStack[s.circuitRedoStack.length - 1];
          const nextRedo = s.circuitRedoStack.slice(0, -1);
          const nextUndo = pushUndoEntry(
            s.circuitUndoStack,
            s.components,
            s.wires,
            s.notes,
            next.actionLabel
          );
          const restoredComps = next.components.map((c) => ({
            ...c,
            params: { ...c.params },
            runtimeState: { ...c.runtimeState },
          }));
          const restoredWires = next.wires.map((w) => ({
            ...w,
            ...(w.waypoints
              ? { waypoints: w.waypoints.map(([x, y]) => [x, y] as [number, number]) }
              : {}),
          }));
          const restoredNotes = (next.notes ?? s.notes).map((n) => ({ ...n }));
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            restoredComps,
            s.definitions,
            restoredWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: restoredWires,
            notes: restoredNotes,
            circuitUndoStack: nextUndo,
            circuitRedoStack: nextRedo,
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      undoCircuitSteps: (steps) =>
        setState((s) => {
          const count = Math.min(Math.max(1, Math.floor(steps)), s.circuitUndoStack.length);
          if (count <= 0) return s;
          let curUndo = s.circuitUndoStack;
          let curRedo = s.circuitRedoStack;
          let curComps = s.components;
          let curWires = s.wires;
          let curNotes = s.notes;
          for (let i = 0; i < count; i++) {
            const prev = curUndo[curUndo.length - 1];
            curUndo = curUndo.slice(0, -1);
            curRedo = pushUndoEntry(curRedo, curComps, curWires, curNotes, prev.actionLabel);
            curComps = prev.components.map((c) => ({
              ...c,
              params: { ...c.params },
              runtimeState: { ...c.runtimeState },
            }));
            curWires = prev.wires.map((w) => ({
              ...w,
              ...(w.waypoints
                ? { waypoints: w.waypoints.map(([x, y]) => [x, y] as [number, number]) }
                : {}),
            }));
            curNotes = (prev.notes ?? curNotes).map((n) => ({ ...n }));
          }
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            curComps,
            s.definitions,
            curWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: curWires,
            notes: curNotes,
            circuitUndoStack: curUndo,
            circuitRedoStack: curRedo,
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      redoCircuitSteps: (steps) =>
        setState((s) => {
          const count = Math.min(Math.max(1, Math.floor(steps)), s.circuitRedoStack.length);
          if (count <= 0) return s;
          let curUndo = s.circuitUndoStack;
          let curRedo = s.circuitRedoStack;
          let curComps = s.components;
          let curWires = s.wires;
          let curNotes = s.notes;
          for (let i = 0; i < count; i++) {
            const next = curRedo[curRedo.length - 1];
            curRedo = curRedo.slice(0, -1);
            curUndo = pushUndoEntry(curUndo, curComps, curWires, curNotes, next.actionLabel);
            curComps = next.components.map((c) => ({
              ...c,
              params: { ...c.params },
              runtimeState: { ...c.runtimeState },
            }));
            curWires = next.wires.map((w) => ({
              ...w,
              ...(w.waypoints
                ? { waypoints: w.waypoints.map(([x, y]) => [x, y] as [number, number]) }
                : {}),
            }));
            curNotes = (next.notes ?? curNotes).map((n) => ({ ...n }));
          }
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const pinSt = vmRef.current?.pinStates ?? s.pinStates;
          const { nl, updatedComps } = recomputeStaticNetlist(
            board,
            curComps,
            s.definitions,
            curWires,
            pinSt
          );
          return {
            ...s,
            components: updatedComps,
            wires: curWires,
            notes: curNotes,
            circuitUndoStack: curUndo,
            circuitRedoStack: curRedo,
            netlist: nl,
            hasUnsaved: true,
          };
        }),
      pushCircuitUndoSnapshot: (snapshot) =>
        setState((s) => ({
          ...s,
          circuitUndoStack: pushUndoEntry(
            s.circuitUndoStack,
            snapshot.components,
            snapshot.wires,
            snapshot.notes ?? s.notes,
            snapshot.actionLabel
          ),
          circuitRedoStack: [],
        })),

      setSerialTab: (tab) =>
        setState((s) => ({ ...s, serialTab: tab, serialCollapsed: false, serialHidden: false })),
      toggleSerialCollapsed: () => setState((s) => ({ ...s, serialCollapsed: !s.serialCollapsed })),
      toggleSerialHidden: () => setState((s) => ({ ...s, serialHidden: !s.serialHidden })),
      setSerialHidden: (hidden) => setState((s) => ({ ...s, serialHidden: hidden })),
      setBaudRate: (baud) => {
        setState((s) => ({ ...s, baudRate: baud }));
        if (stateRef.current.usbMonitorConnected) {
          void openUsbSerialMonitorConnection(baud).catch((err) => {
            showToast(err instanceof Error ? err.message : String(err));
          });
        }
      },
      toggleUsbSerialMonitor: async () => {
        if (stateRef.current.usbMonitorConnected) {
          await closeUsbSerialMonitorConnection('user');
          return;
        }
        try {
          await openUsbSerialMonitorConnection();
          setState((s) => ({ ...s, serialTab: 'MONITOR', serialCollapsed: false, serialHidden: false }));
        } catch (err) {
          showToast(err instanceof Error ? err.message : t.usbNotSupported);
        }
      },
      resetUsbSerialBoard: async () => {
        const es = getElectronSerial();
        if (nativeMonitorPortRef.current && es?.monitorReset) {
          const res = await es.monitorReset();
          if (!res.ok) {
            showToast(res.error || 'Gagal reset board.');
            return;
          }
          showToast(
            stateRef.current.lang === 'ms'
              ? 'Isyarat DTR/RTS dihantar — board dimulakan semula.'
              : 'DTR/RTS reset pulse sent to board.'
          );
          return;
        }
        if (monitorPortRef.current?.setSignals) {
          try {
            await monitorPortRef.current.setSignals({ dataTerminalReady: false, requestToSend: true });
            await new Promise((r) => window.setTimeout(r, 120));
            await monitorPortRef.current.setSignals({ dataTerminalReady: true, requestToSend: false });
            showToast(
              stateRef.current.lang === 'ms'
                ? 'Isyarat DTR/RTS dihantar — board dimulakan semula.'
                : 'DTR/RTS reset pulse sent to board.'
            );
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Gagal reset board.');
          }
        }
      },
      clearSerial: () => {
        usbRxPartialRef.current = { lineId: null, buf: '' };
        partialSerialLineIdRef.current = null;
        setState((s) => ({ ...s, serialLines: [] }));
      },
      sendSerialText: (text) => {
        tactileAudioEngine.playSerialTx();
        for (let i = 0; i < text.length; i++) {
          serialRxQueueRef.current.push(text.charCodeAt(i));
        }
        appendSerialLine(`> ${text.replace(/\r?\n$/, '')}`, 'rx');
        const es = getElectronSerial();
        if (nativeMonitorPortRef.current && es?.monitorWrite) {
          void es.monitorWrite({ text });
          return;
        }
        if (monitorPortRef.current?.writable) {
          const writer = monitorPortRef.current.writable.getWriter();
          void writer.write(new TextEncoder().encode(text)).finally(() => writer.releaseLock());
        }
      },
      clearBusTraffic: () => setState((s) => ({ ...s, busTraffic: [] })),
      appendBusTrafficFrame: (frame) =>
        setState((s) => ({
          ...s,
          busTraffic: [
            ...s.busTraffic.slice(-249),
            {
              ...frame,
              id: `bus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            },
          ],
        })),

      triggerVirtualWirelessRx: (protocol, topicOrPeer, payload) => {
        const vm = vmRef.current;
        if (vm) {
          if (protocol === 'MQTT') vm.injectMqttMessage(topicOrPeer, payload);
          else if (protocol === 'LORA') vm.injectLoraPacket(payload);
          else if (protocol === 'GSM') vm.injectGsmIncomingSms(topicOrPeer, payload);
          else if (protocol === 'ESPNOW') vm.injectEspNowPacket(topicOrPeer, payload);
          else if (protocol === 'HTTP') vm.injectHttpRequest('POST', topicOrPeer, payload);
          else {
            handleWirelessEvent({
              packet: { protocol, direction: 'RX', topicOrPeer, payload },
            });
          }
        } else {
          handleWirelessEvent({
            packet: { protocol, direction: 'RX', topicOrPeer, payload },
          });
        }
      },
      clearWirelessPackets: () =>
        setState((s) => ({ ...s, wireless: { ...s.wireless, packets: [] } })),
      toggleVirtualBle: () =>
        setState((s) => ({
          ...s,
          wireless: { ...s.wireless, bleEnabled: !s.wireless.bleEnabled },
        })),
      toggleVirtualWifi: () =>
        setState((s) => ({
          ...s,
          wireless: {
            ...s.wireless,
            wifiConnected: !s.wireless.wifiConnected,
            wifiMode: !s.wireless.wifiConnected ? 'STA' : 'OFF',
            wifiIp: !s.wireless.wifiConnected ? '192.168.4.102' : '0.0.0.0',
            wifiSsid: s.wireless.wifiSsid || 'MicroControlSim-Lab',
          },
        })),
      injectGsmSms: (sender, body) => {
        if (vmRef.current) {
          vmRef.current.injectGsmIncomingSms(sender, body);
        } else {
          handleWirelessEvent({
            packet: { protocol: 'GSM', direction: 'RX', topicOrPeer: sender, payload: body },
          });
        }
      },
      injectLoraRx: (payload, rssi = -62) => {
        if (vmRef.current) {
          vmRef.current.injectLoraPacket(payload, rssi);
        } else {
          handleWirelessEvent({
            packet: { protocol: 'LORA', direction: 'RX', topicOrPeer: `433MHz (${rssi}dBm)`, payload },
          });
        }
      },
      injectMqttRx: (topic, payload) => {
        if (vmRef.current) {
          vmRef.current.injectMqttMessage(topic, payload);
        } else {
          handleWirelessEvent({
            packet: { protocol: 'MQTT', direction: 'RX', topicOrPeer: topic, payload },
          });
        }
      },
      injectHttpTestRequest: (method, path, body = '') => {
        if (vmRef.current) {
          vmRef.current.injectHttpRequest(method, path, body);
        } else {
          handleWirelessEvent({
            packet: { protocol: 'HTTP', direction: 'RX', topicOrPeer: path, payload: `${method} ${path} ${body}`.trim() },
          });
        }
      },
      addEspPeer: (name, protocol) =>
        setState((s) => ({
          ...s,
          multiEspPeers: [
            ...s.multiEspPeers,
            {
              id: `peer_${Date.now().toString(36)}`,
              name: name.trim() || `ESP32_Peer_${s.multiEspPeers.length + 1}`,
              macAddress: `AA:BB:CC:DD:${String((s.multiEspPeers.length + 10) % 99).padStart(2, '0')}:01`,
              protocol,
              online: true,
              autoReply: true,
              lastPacket: '',
              lastSeenMs: 0,
            },
          ],
        })),
      removeEspPeer: (id) =>
        setState((s) => ({
          ...s,
          multiEspPeers: s.multiEspPeers.filter((p) => p.id !== id),
        })),
      toggleEspPeerOnline: (id) =>
        setState((s) => ({
          ...s,
          multiEspPeers: s.multiEspPeers.map((p) => (p.id === id ? { ...p, online: !p.online } : p)),
        })),
      toggleEspPeerAutoReply: (id) =>
        setState((s) => ({
          ...s,
          multiEspPeers: s.multiEspPeers.map((p) =>
            p.id === id ? { ...p, autoReply: !p.autoReply } : p
          ),
        })),
      sendFromEspPeer: (id, payload) => {
        const peer = stateRef.current.multiEspPeers.find((p) => p.id === id);
        if (!peer) return;
        const vm = vmRef.current;
        if (vm) {
          if (peer.protocol === 'ESPNOW') vm.injectEspNowPacket(peer.macAddress, payload);
          else if (peer.protocol === 'MQTT') vm.injectMqttMessage(`peers/${peer.name}`, payload);
          else vm.injectLoraPacket(payload, -60);
        } else {
          handleWirelessEvent({
            packet: {
              protocol: peer.protocol,
              direction: 'RX',
              topicOrPeer: peer.name,
              payload,
            },
          });
        }
        setState((s) => ({
          ...s,
          multiEspPeers: s.multiEspPeers.map((p) =>
            p.id === id ? { ...p, lastPacket: payload, lastSeenMs: Date.now() } : p
          ),
        }));
      },
      setShowBluetoothRemote: (show) => setState((s) => ({ ...s, showBluetoothRemote: show })),
      applyBtRemoteInput: (clientId, inputs, sensors) => {
        const vm = vmRef.current;
        if (vm) {
          vm.setBtRemoteOverrides({
            digitalPins: inputs.digitalPins,
            analogPins: inputs.analogPins,
            ...(sensors
              ? {
                  micPct: sensors.micRmsPct,
                  accelX: sensors.accelX,
                  accelY: sensors.accelY,
                  accelZ: sensors.accelZ,
                  gyroX: sensors.gyroX,
                  gyroY: sensors.gyroY,
                  gyroZ: sensors.gyroZ,
                }
              : {}),
          });
        }

        setState((s) => {
          const hasSwitch = Object.keys(inputs.switches).length > 0;
          const hasBtn = Object.keys(inputs.buttons).length > 0;
          const hasSlider = Object.keys(inputs.sliders).length > 0;
          const hasPot = typeof inputs.potPct === 'number';
          const hasJoy = Boolean(inputs.joystick);
          const hasMic = typeof sensors?.micRmsPct === 'number';
          if (!hasSwitch && !hasBtn && !hasSlider && !hasPot && !hasJoy && !hasMic) {
            return {
              ...s,
              wireless: {
                ...s.wireless,
                btClassicConnected: true,
                btPairedPeer: clientId,
              },
            };
          }

          let switchIdx = 0;
          let btnIdx = 0;
          const switchVals = Object.values(inputs.switches);
          const btnVals = Object.values(inputs.buttons);
          const sliderVals = Object.values(inputs.sliders);
          const nextComps = s.components.map((c) => {
            if (c.defId === 'toggleswitch' && switchVals.length > 0) {
              const v = switchVals[switchIdx % switchVals.length];
              switchIdx += 1;
              return { ...c, params: { ...c.params, toggled: Boolean(v) } };
            }
            if (c.defId === 'pushbutton' && btnVals.length > 0) {
              const v = btnVals[btnIdx % btnVals.length];
              btnIdx += 1;
              return { ...c, runtimeState: { ...c.runtimeState, pressed: Boolean(v) } };
            }
            if (c.defId === 'potentiometer' && (hasPot || hasSlider)) {
              const pct = hasPot
                ? Math.max(0, Math.min(100, inputs.potPct ?? 0))
                : Math.round((Math.max(0, Math.min(255, sliderVals[0] ?? 0)) / 255) * 100);
              return { ...c, params: { ...c.params, knobPct: pct } };
            }
            if (c.defId === 'joystick_ky023' && inputs.joystick) {
              return {
                ...c,
                params: {
                  ...c.params,
                  joyX: Math.max(0, Math.min(100, inputs.joystick.x)),
                  joyY: Math.max(0, Math.min(100, inputs.joystick.y)),
                },
                runtimeState: { ...c.runtimeState, pressed: Boolean(inputs.joystick.pressed) },
              };
            }
            if (c.defId === 'mic_sound' && hasMic) {
              return {
                ...c,
                params: {
                  ...c.params,
                  soundLevelPct: Math.max(0, Math.min(100, sensors!.micRmsPct)),
                },
              };
            }
            return c;
          });
          return {
            ...s,
            components: nextComps,
            wireless: {
              ...s.wireless,
              btClassicConnected: true,
              btPairedPeer: clientId,
            },
          };
        });
      },
      getBtRemoteTelemetrySnapshot: (): BtRemoteTelemetrySnapshot => {
        const cur = stateRef.current;
        const gpio: Record<string, { val: number; pwm: number; mode: string }> = {};
        for (const [pin, st] of Object.entries(cur.pinStates)) {
          gpio[pin] = {
            val: st.digitalOut ? 1 : 0,
            pwm: Math.round((st.pwmDuty ?? 0) * 255),
            mode: st.mode,
          };
        }
        const totalMa = cur.components.reduce((acc, c) => acc + Math.max(0, c.runtimeState.currentMa ?? 0), 0);
        const maxTempC = cur.components.reduce((acc, c) => Math.max(acc, c.runtimeState.temperatureC ?? 25), 25);
        return {
          ts: Date.now(),
          simRunning: cur.simRunning && !cur.simPaused,
          simTimeMs: Math.round(cur.simTimeMs),
          boardId: cur.selectedBoardId,
          gpio,
          serialTail: cur.serialLines.slice(-6).map((ln) => ln.text),
          faultCount: cur.netlist.faults.length,
          totalCurrentMa: Number(totalMa.toFixed(1)),
          maxTempC: Number(maxTempC.toFixed(1)),
        };
      },

      storageFolderLinked,
      connectPhoneStorageFolder: async () => {
        const res = await connectAndCreatePhoneStorageFolder();
        if (res.connected) {
          setStorageFolderLinked(true);
          showToast(
            stateRef.current.lang === 'ms'
              ? `Folder storan dibuat & disambung: ${ANDROID_STORAGE_PATH}`
              : `Storage folder created & linked: ${ANDROID_STORAGE_PATH}`
          );
          return true;
        }
        if (res.error) {
          showToast(res.error);
        } else {
          showToast(
            stateRef.current.lang === 'ms'
              ? `Folder aplikasi aktif: ${ANDROID_STORAGE_PATH}`
              : `App folder ready: ${ANDROID_STORAGE_PATH}`
          );
        }
        return false;
      },
      saveSimulatorToApk: () => {
        persistCurrentSketch('APK');
        showToast(t.autoSaved);
      },
      saveSimulatorToStorageFolder: () => {
        persistCurrentSketch('STORAGE_ARDUINOSIM');
        showToast(
          stateRef.current.lang === 'ms'
            ? `Disimpan ke folder ${ANDROID_STORAGE_PATH}`
            : `Saved to folder ${ANDROID_STORAGE_PATH}`
        );
      },
      saveSketchToStorage: (sketch) => {
        const updated: SavedSketch = {
          ...sketch,
          saveLocation: 'STORAGE_ARDUINOSIM',
          storagePath: buildStorageFilePath(sketch.name),
          updatedAt: Date.now(),
        };
        setState((s) => {
          const next = s.savedSketches.map((item) => (item.id === sketch.id ? updated : item));
          localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(next));
          return {
            ...s,
            savedSketches: next,
            currentSaveLocation: s.sketchId === sketch.id ? 'STORAGE_ARDUINOSIM' : s.currentSaveLocation,
          };
        });
        void saveSketchToAndroidFolder(updated, {
          promptIfUnlinked: true,
          allowDownloadFallback: false,
        }).then((res) => {
          setStorageFolderLinked((prev) => prev || res.mode === 'DEVICE_FOLDER' || res.mode === 'ANDROID_BRIDGE');
        });
        showToast(
          stateRef.current.lang === 'ms'
            ? `Disimpan di storan (${updated.storagePath})`
            : `Saved to storage (${updated.storagePath})`
        );
      },
      exportSketchToDeviceStorage: async (sketchArg) => {
        const cur = stateRef.current;
        const target: SavedSketch = sketchArg ?? {
          id: cur.sketchId,
          name: cur.sketchName,
          boardId: cur.selectedBoardId,
          files: cur.files.map((f) => ({ ...f })),
          circuit: {
            components: cur.components.map((c) => ({ ...c })),
            wires: cur.wires.map((w) => ({ ...w })),
            notes: cur.notes.map((n) => ({ ...n })),
          },
          updatedAt: Date.now(),
          saveLocation: 'STORAGE_ARDUINOSIM',
          storagePath: buildStorageFilePath(cur.sketchName),
        };

        try {
          const res = await saveSketchToAndroidFolder(target, {
            promptIfUnlinked: true,
            allowDownloadFallback: true,
          });
          if (res.mode === 'DEVICE_FOLDER' || res.mode === 'ANDROID_BRIDGE') {
            setStorageFolderLinked(true);
          }

          // Record under STORAGE_ARDUINOSIM with canonical Android/ArduinoSim Droid path
          setState((s) => {
            const updatedTarget: SavedSketch = {
              ...target,
              saveLocation: 'STORAGE_ARDUINOSIM',
              storagePath: res.fullPath,
              updatedAt: Date.now(),
            };
            const exists = s.savedSketches.some((x) => x.id === updatedTarget.id);
            const next = exists
              ? s.savedSketches.map((x) => (x.id === updatedTarget.id ? updatedTarget : x))
              : [updatedTarget, ...s.savedSketches];
            localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(next));
            return { ...s, savedSketches: next };
          });
          showToast(
            cur.lang === 'ms'
              ? `Disimpan di ${res.fullPath}`
              : `Saved to ${res.fullPath}`
          );
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
          showToast(err instanceof Error ? err.message : 'Gagal menyimpan fail ke storan.');
        }
      },
      duplicateSimulator: () => {
        const cur = stateRef.current;
        const copyId = `sketch_${Date.now()}`;
        const copyName = `${cur.sketchName} (${cur.lang === 'ms' ? 'Salinan' : 'Copy'})`;
        const copyItem: SavedSketch = {
          id: copyId,
          name: copyName,
          boardId: cur.selectedBoardId,
          files: cur.files.map((f) => ({ ...f })),
          circuit: {
            components: cur.components.map((c) => ({ ...c, runtimeState: { ...c.runtimeState } })),
            wires: cur.wires.map((w) => ({ ...w })),
            notes: cur.notes.map((n) => ({ ...n })),
          },
          updatedAt: Date.now(),
          saveLocation: cur.currentSaveLocation === 'UNSAVED_DISCARDED' ? 'APK' : cur.currentSaveLocation,
          storagePath:
            cur.currentSaveLocation === 'STORAGE_ARDUINOSIM'
              ? buildStorageFilePath(copyName)
              : null,
        };
        if (copyItem.saveLocation === 'STORAGE_ARDUINOSIM') {
          void saveSketchToAndroidFolder(copyItem);
        }
        setState((s) => {
          const next = [copyItem, ...s.savedSketches];
          localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(next));
          return {
            ...s,
            sketchId: copyId,
            sketchName: copyName,
            savedSketches: next,
            hasUnsaved: false,
          };
        });
        showToast(cur.lang === 'ms' ? `Diduplikasi: ${copyName}` : `Duplicated: ${copyName}`);
      },
      duplicateSavedSketch: (sketch) => {
        const isMs = stateRef.current.lang === 'ms';
        const copyId = `sketch_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const copyName = `${sketch.name} (${isMs ? 'Salinan' : 'Copy'})`;
        const copyItem: SavedSketch = {
          ...sketch,
          id: copyId,
          name: copyName,
          files: sketch.files.map((f) => ({ ...f })),
          circuit: {
            components: sketch.circuit.components.map((c) => ({
              ...c,
              runtimeState: { ...c.runtimeState },
            })),
            wires: sketch.circuit.wires.map((w) => ({ ...w })),
            notes: (sketch.circuit.notes ?? []).map((n) => ({ ...n })),
          },
          updatedAt: Date.now(),
          saveLocation: sketch.saveLocation === 'UNSAVED_DISCARDED' ? 'APK' : sketch.saveLocation,
          storagePath:
            sketch.saveLocation === 'STORAGE_ARDUINOSIM'
              ? buildStorageFilePath(copyName)
              : sketch.storagePath ?? null,
        };
        if (copyItem.saveLocation === 'STORAGE_ARDUINOSIM') {
          void saveSketchToAndroidFolder(copyItem);
        }
        setState((s) => {
          const next = [copyItem, ...s.savedSketches];
          localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(next));
          return { ...s, savedSketches: next };
        });
        showToast(isMs ? `Fail diduplikasi: ${copyName}` : `File duplicated: ${copyName}`);
      },
      deleteSimulator: () => {
        stopSimulation();
        const cur = stateRef.current;
        const deletedName = cur.sketchName;
        void removeSketchFromStorageFolders(deletedName);
        const freshTitle = cur.lang === 'ms' ? 'Projek_Baru' : 'New_Project';
        const freshTemplate = `void setup() {\n  Serial.begin(9600);\n  pinMode(LED_BUILTIN, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(LED_BUILTIN, HIGH);\n  delay(500);\n  digitalWrite(LED_BUILTIN, LOW);\n  delay(500);\n}\n`;
        const freshFiles: SketchFileTab[] = [{ name: `${freshTitle}.ino`, content: freshTemplate }];
        setState((s) => {
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          lastFingerprintRef.current = computeCircuitFingerprint(freshFiles, board);
          const nextSaved = s.savedSketches.filter((sk) => sk.id !== s.sketchId);
          localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(nextSaved));
          return {
            ...s,
            activeScreen: 'MAIN_MENU',
            mainMenuSection: 'FILES',
            sketchId: `sketch_${Date.now()}`,
            sketchName: freshTitle,
            files: freshFiles,
            activeFileIndex: 0,
            savedSketches: nextSaved,
            components: [],
            wires: [],
            notes: [],
            circuitUndoStack: [],
            circuitRedoStack: [],
            netlist: solveCircuitNetlist(board, [], s.definitions, [], {}),
            pinStates: {},
            compileResult: null,
            serialLines: [],
            oscilloscopeSamples: [],
            wireless: { ...INITIAL_WIRELESS_STATE },
            hasUnsaved: false,
          };
        });
        showToast(
          cur.lang === 'ms'
            ? `Simulator dipadam: ${deletedName}`
            : `Simulator deleted: ${deletedName}`
        );
      },
      deleteSavedSketch: (sketchOrId) =>
        setState((s) => {
          const targetId = typeof sketchOrId === 'string' ? sketchOrId : sketchOrId.id;
          const victim = s.savedSketches.find((sk) => sk.id === targetId);
          if (victim) {
            void removeSketchFromStorageFolders(victim.name);
          }
          const next = s.savedSketches.filter((sk) => sk.id !== targetId);
          localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(next));
          return { ...s, savedSketches: next };
        }),
      exportCurrentSketchZip: async () => {
        const cur = stateRef.current;
        const zip = new JSZip();
        const folderName = sanitizeSketchFolderName(cur.sketchName, 'sketch');
        const folder = zip.folder(folderName);
        alignMainSketchFileWithFolder(cur.sketchName, cur.files).forEach((f) =>
          folder?.file(f.name, f.content)
        );
        folder?.file(
          'circuit.json',
          JSON.stringify(
            {
              boardId: cur.selectedBoardId,
              components: cur.components,
              wires: cur.wires,
              notes: cur.notes,
            },
            null,
            2
          )
        );
        const blob = await zip.generateAsync({ type: 'blob' });
        const fileName = `${cur.sketchName.replace(/\s+/g, '_')}.zip`;
        const saved = await saveOrShareExportedBlob({
          fileName,
          blob,
          mimeType: 'application/zip',
        });
        if (saved.ok) {
          showToast(
            cur.lang === 'ms'
              ? `Projek dieksport: ${saved.publicPath || fileName}`
              : `Project exported: ${saved.publicPath || fileName}`
          );
        } else if (saved.error) {
          showToast(saved.error);
        }
      },
      importSketchZip: async (file) => {
        try {
          const buf = await file.arrayBuffer();
          const zip = await JSZip.loadAsync(buf);
          const entryNames = Object.keys(zip.files).filter((k) => !zip.files[k].dir && !/(^|\/)__MACOSX(\/|$)/i.test(k));
          const hasProps = entryNames.some((n) => /(^|\/)library\.properties$/i.test(n));
          const hasSketchEntry =
            entryNames.some((n) => /\.(ino|pde|py)$/i.test(n) && !/\/examples\//i.test(n)) ||
            entryNames.some((n) => (n.split('/').pop() ?? n) === 'circuit.json');
          const hasHeaders = entryNames.some((n) => /\.(h|hpp)$/i.test(n));
          if (hasProps || (hasHeaders && !hasSketchEntry)) {
            const lib = await parseLibraryZip(file);
            const stored = await saveLibraryToStorageFolder(lib);
            const storedLib: ArduinoLibrary = {
              ...lib,
              folderPath: stored.folderPath || ANDROID_LIBRARIES_PATH,
            };
            setState((s) => ({
              ...s,
              libraries: [
                storedLib,
                ...s.libraries.filter(
                  (l) => l.id !== storedLib.id && l.name.toLowerCase() !== storedLib.name.toLowerCase()
                ),
              ],
            }));
            showToast(
              stateRef.current.lang === 'ms'
                ? `ZIP dikesan sebagai Library '${storedLib.name}' & dipasang!`
                : `ZIP detected as Library '${storedLib.name}' & installed!`
            );
            return;
          }

          const nextFiles: SketchFileTab[] = [];
          let circuitData: { boardId?: string; components?: PlacedComponent[]; wires?: WireConnection[]; notes?: CircuitNote[] } | null = null;
          for (const [path, entry] of Object.entries(zip.files)) {
            if (entry.dir) continue;
            const base = path.split('/').pop() ?? path;
            if (base === 'circuit.json') {
              circuitData = JSON.parse(await entry.async('text'));
            } else if (/\.(ino|cpp|c|h|hpp|py)$/i.test(base)) {
              nextFiles.push({ name: base, content: await entry.async('text') });
            }
          }
          if (nextFiles.length === 0) {
            showToast(stateRef.current.lang === 'ms' ? 'Tiada fail kod ditemui dalam ZIP.' : 'No code files found in ZIP.');
            return;
          }
          stopSimulation();
          setState((s) => {
            const bId = circuitData?.boardId ?? s.selectedBoardId;
            const board = s.boards.find((b) => b.id === bId) ?? s.boards[0];
            const comps = circuitData?.components ?? [];
            const wires = circuitData?.wires ?? [];
            const notes = circuitData?.notes ?? [];
            lastFingerprintRef.current = computeCircuitFingerprint(nextFiles, board);
            return {
              ...s,
              sketchId: `zip_${Date.now()}`,
              sketchName: file.name.replace(/\.zip$/i, ''),
              selectedBoardId: board.id,
              files: nextFiles,
              activeFileIndex: 0,
              components: comps,
              wires,
              notes,
              circuitUndoStack: [],
              circuitRedoStack: [],
              netlist: solveCircuitNetlist(board, comps, s.definitions, wires, {}),
              pinStates: {},
              compileResult: null,
              serialLines: [],
              oscilloscopeSamples: [],
              wireless: { ...INITIAL_WIRELESS_STATE },
              activeScreen: 'IDE',
              activeModal: null,
              hasUnsaved: true,
            };
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Gagal membaca projek ZIP.');
        }
      },
      importSimulatorFile: async (file) => {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.zip')) {
          const buf = await file.arrayBuffer();
          const zip = await JSZip.loadAsync(buf);
          const entryNames = Object.keys(zip.files).filter((k) => !zip.files[k].dir && !/(^|\/)__MACOSX(\/|$)/i.test(k));
          const hasProps = entryNames.some((n) => /(^|\/)library\.properties$/i.test(n));
          const hasSketchEntry =
            entryNames.some((n) => /\.(ino|pde|py)$/i.test(n) && !/\/examples\//i.test(n)) ||
            entryNames.some((n) => (n.split('/').pop() ?? n) === 'circuit.json');
          const hasHeaders = entryNames.some((n) => /\.(h|hpp)$/i.test(n));
          if (hasProps || (hasHeaders && !hasSketchEntry)) {
            try {
              const lib = await parseLibraryZip(file);
              const stored = await saveLibraryToStorageFolder(lib);
              const storedLib: ArduinoLibrary = {
                ...lib,
                folderPath: stored.folderPath || ANDROID_LIBRARIES_PATH,
              };
              setState((s) => ({
                ...s,
                libraries: [
                  storedLib,
                  ...s.libraries.filter(
                    (l) => l.id !== storedLib.id && l.name.toLowerCase() !== storedLib.name.toLowerCase()
                  ),
                ],
              }));
              showToast(
                stateRef.current.lang === 'ms'
                  ? `ZIP dikesan sebagai Library '${storedLib.name}' & dipasang!`
                  : `ZIP detected as Library '${storedLib.name}' & installed!`
              );
            } catch (err) {
              showToast(err instanceof Error ? err.message : t.zipInvalid);
            }
            return;
          }

          const nextFiles: SketchFileTab[] = [];
          let circuitData: { boardId?: string; components?: PlacedComponent[]; wires?: WireConnection[]; notes?: CircuitNote[] } | null = null;
          for (const [path, entry] of Object.entries(zip.files)) {
            if (entry.dir) continue;
            const base = path.split('/').pop() ?? path;
            if (base === 'circuit.json') {
              circuitData = JSON.parse(await entry.async('text'));
            } else if (/\.(ino|cpp|c|h|hpp|py)$/i.test(base)) {
              nextFiles.push({ name: base, content: await entry.async('text') });
            }
          }
          if (nextFiles.length === 0) {
            showToast(stateRef.current.lang === 'ms' ? 'Tiada fail kod ditemui dalam ZIP.' : 'No code files found in ZIP.');
            return;
          }
          stopSimulation();
          setState((s) => {
            const board = s.boards.find((b) => b.id === (circuitData?.boardId ?? s.selectedBoardId)) ?? s.boards[0];
            const comps = circuitData?.components ?? [];
            const wires = circuitData?.wires ?? [];
            const notes = circuitData?.notes ?? [];
            lastFingerprintRef.current = computeCircuitFingerprint(nextFiles, board);
            const imported: SavedSketch = {
              id: `import_${Date.now()}`,
              name: file.name.replace(/\.zip$/i, ''),
              boardId: board.id,
              files: nextFiles,
              circuit: { components: comps, wires, notes },
              updatedAt: Date.now(),
              saveLocation: 'STORAGE_ARDUINOSIM',
              storagePath: `${ANDROID_STORAGE_PATH}/${file.name}`,
            };
            void saveSketchToAndroidFolder(imported);
            const nextSaved = [imported, ...s.savedSketches];
            localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(nextSaved));
            return {
              ...s,
              sketchId: imported.id,
              sketchName: imported.name,
              selectedBoardId: board.id,
              files: nextFiles,
              activeFileIndex: 0,
              components: comps,
              wires,
              notes,
              circuitUndoStack: [],
              circuitRedoStack: [],
              netlist: solveCircuitNetlist(board, comps, s.definitions, wires, {}),
              pinStates: {},
              compileResult: null,
              serialLines: [],
              oscilloscopeSamples: [],
              wireless: { ...INITIAL_WIRELESS_STATE },
              savedSketches: nextSaved,
              currentSaveLocation: 'STORAGE_ARDUINOSIM',
              activeScreen: 'IDE',
              activeModal: null,
              hasUnsaved: false,
            };
          });
          return;
        }
        const text = await file.text();
        if (lower.endsWith('.json')) {
          try {
            const parsed = JSON.parse(text) as Partial<SavedSketch>;
            if (Array.isArray(parsed.files) && parsed.files.length > 0) {
              stopSimulation();
              setState((s) => {
                const board = s.boards.find((b) => b.id === (parsed.boardId ?? s.selectedBoardId)) ?? s.boards[0];
                const comps = parsed.circuit?.components ?? [];
                const wires = parsed.circuit?.wires ?? [];
                const notes = parsed.circuit?.notes ?? [];
                lastFingerprintRef.current = computeCircuitFingerprint(parsed.files!, board);
                const imported: SavedSketch = {
                  id: `import_${Date.now()}`,
                  name: parsed.name || file.name.replace(/\.arduinosim\.json$|\.json$/i, ''),
                  boardId: board.id,
                  files: parsed.files!,
                  circuit: { components: comps, wires, notes },
                  updatedAt: Date.now(),
                  saveLocation: 'STORAGE_ARDUINOSIM',
                  storagePath: `${ANDROID_STORAGE_PATH}/${file.name}`,
                };
                void saveSketchToAndroidFolder(imported);
                const nextSaved = [imported, ...s.savedSketches];
                localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(nextSaved));
                return {
                  ...s,
                  sketchId: imported.id,
                  sketchName: imported.name,
                  selectedBoardId: board.id,
                  files: imported.files,
                  activeFileIndex: 0,
                  components: comps,
                  wires,
                  notes,
                  circuitUndoStack: [],
                  circuitRedoStack: [],
                  netlist: solveCircuitNetlist(board, comps, s.definitions, wires, {}),
                  pinStates: {},
                  compileResult: null,
                  serialLines: [],
                  oscilloscopeSamples: [],
                  wireless: { ...INITIAL_WIRELESS_STATE },
                  savedSketches: nextSaved,
                  currentSaveLocation: 'STORAGE_ARDUINOSIM',
                  activeScreen: 'IDE',
                  activeModal: null,
                  hasUnsaved: false,
                };
              });
              return;
            }
          } catch {
            // fall through to toast
          }
          showToast(stateRef.current.lang === 'ms' ? 'Format fail JSON simulator tidak sah.' : 'Invalid simulator JSON file.');
          return;
        }
        // Raw .ino / .cpp / .py import -> synthesize board & circuit immediately
        stopSimulation();
        setState((s) => {
          const detected = detectBoardFromCode(text, [{ name: file.name, content: text }], s.boards, selectedBoard);
          const board =
            detected.confidence !== 'fallback'
              ? s.boards.find((b) => b.id === detected.boardId) ?? selectedBoard
              : s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const cleanName = file.name.replace(/\.(ino|cpp|c|h|py)$/i, '');
          const nextFiles = [{ name: file.name, content: text }];
          const synth = synthesizeCircuit(nextFiles, board, s.definitions);
          const comps = synth?.components ?? [];
          const wires = synth?.wires ?? [];
          lastAutoBoardCodeRef.current = text;
          lastFingerprintRef.current = `${board.id}::${computeCircuitFingerprint(nextFiles, board)}`;
          const imported: SavedSketch = {
            id: `ino_${Date.now()}`,
            name: cleanName,
            boardId: board.id,
            files: nextFiles,
            circuit: { components: comps, wires },
            updatedAt: Date.now(),
            saveLocation: 'STORAGE_ARDUINOSIM',
            storagePath: `${ANDROID_STORAGE_PATH}/${file.name}`,
          };
          void saveSketchToAndroidFolder(imported);
          const nextSaved = [imported, ...s.savedSketches];
          localStorage.setItem(STORAGE_SKETCHES_KEY, JSON.stringify(nextSaved));
          return {
            ...s,
            sketchId: imported.id,
            sketchName: imported.name,
            selectedBoardId: board.id,
            files: imported.files,
            activeFileIndex: 0,
            components: comps,
            wires,
            circuitUndoStack: [],
            circuitRedoStack: [],
            netlist: solveCircuitNetlist(board, comps, s.definitions, wires, {}),
            pinStates: {},
            compileResult: null,
            serialLines: [],
            oscilloscopeSamples: [],
            wireless: { ...INITIAL_WIRELESS_STATE },
            savedSketches: nextSaved,
            currentSaveLocation: 'STORAGE_ARDUINOSIM',
            activeScreen: 'IDE',
            activeModal: null,
            hasUnsaved: false,
          };
        });
      },
      importNativeProjectFile: async () => {
        const efs = getElectronFs();
        if (!efs?.openProjectFile) return false;
        const picked = await efs.openProjectFile();
        if (!picked) return false;
        let fileObj: File;
        if (picked.isBinary && picked.base64) {
          const binStr = atob(picked.base64);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
          fileObj = new File([bytes], picked.name, { type: 'application/zip' });
        } else {
          fileObj = new File([picked.text ?? ''], picked.name, { type: 'text/plain' });
        }
        await importSimulatorFileRef.current?.(fileObj);
        return true;
      },
      requestLoadExample: (example, targetBoardId, customName) => {
        if (stateRef.current.hasUnsaved) {
          setState((s) => ({
            ...s,
            pendingUnsavedAction: {
              type: 'LOAD_EXAMPLE',
              example,
              targetBoardId,
              customName,
            },
          }));
        } else {
          applyPendingAction({
            type: 'LOAD_EXAMPLE',
            example,
            targetBoardId,
            customName,
          });
        }
      },
      requestLoadRecent: (sketch) => {
        if (stateRef.current.hasUnsaved) {
          setState((s) => ({ ...s, pendingUnsavedAction: { type: 'LOAD_RECENT', sketch } }));
        } else {
          applyPendingAction({ type: 'LOAD_RECENT', sketch });
        }
      },
      requestCreateNewSketch: (rawName) => {
        if (stateRef.current.hasUnsaved) {
          setState((s) => ({ ...s, pendingUnsavedAction: { type: 'CREATE_NEW', rawName } }));
        } else {
          applyPendingAction({ type: 'CREATE_NEW', rawName });
        }
      },
      resolvePendingUnsaved: (saveFirst, location = 'APK') => {
        const pending = stateRef.current.pendingUnsavedAction;
        if (saveFirst) {
          persistCurrentSketch(location);
        } else if (stateRef.current.hasUnsaved) {
          persistCurrentSketch('UNSAVED_DISCARDED');
        }
        if (pending) applyPendingAction(pending);
      },
      dismissPendingUnsavedAction: () =>
        setState((s) => ({ ...s, pendingUnsavedAction: null })),

      refreshBoardPackageIndex: async () => {
        const isMs = stateRef.current.lang === 'ms';
        setRegistryBusy(true);
        try {
          const serialBridge = getElectronSerial();
          if (serialBridge?.coreUpdateIndex && (await hasNativeElectronCli())) {
            await serialBridge.coreUpdateIndex();
            const cliList = await serialBridge.coreListAll?.();
            if (cliList?.success) {
              const cliInstalledSet = new Set(
                (cliList.installed ?? []).map((p) => String(p.id || '').toLowerCase()).filter(Boolean)
              );
              setBoardPackages((prev) => {
                const next = prev.map((pkg) => {
                  const instCli = (cliList.installed ?? []).find(
                    (p) => String(p.id || '').toLowerCase() === pkg.id.toLowerCase()
                  );
                  const availCli = (cliList.available ?? []).find(
                    (p) => String(p.id || '').toLowerCase() === pkg.id.toLowerCase()
                  );
                  return {
                    ...pkg,
                    installed: cliInstalledSet.has(pkg.id.toLowerCase()),
                    installedVersion:
                      instCli?.installed_version || instCli?.installed || (cliInstalledSet.has(pkg.id.toLowerCase()) ? pkg.installedVersion : null),
                    latestVersion: availCli?.latest || instCli?.latest || pkg.latestVersion,
                    source: cliInstalledSet.has(pkg.id.toLowerCase()) ? ('CLI' as const) : pkg.source,
                  };
                });
                persistBoardPackages(next);
                return next;
              });
            }
          }
          const res = await refreshOnlineBoardPackageIndex(boardPackagesRef.current);
          setBoardPackages(res.packages);
          setBoardIndexUpdatedAt(Date.now());
          showToast(
            isMs
              ? `Indeks Board dikemas kini (${res.sourcesQueried} sumber rasmi, ${res.updatedCount} teras).`
              : `Board index updated (${res.sourcesQueried} official sources, ${res.updatedCount} cores).`
          );
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Gagal kemas kini indeks board.');
        } finally {
          setRegistryBusy(false);
        }
      },
      installBoardPackage: async (coreId, version) => {
        const isMs = stateRef.current.lang === 'ms';
        const serialBridge = getElectronSerial();
        if (serialBridge && (await hasNativeElectronCli())) {
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: true,
              logs: [...s.hardware.logs, `Memasang pakej board ${coreId}${version ? `@${version}` : ''}...`],
            },
          }));
          const res = await installBoardCoreViaElectron(version ? `${coreId}@${version}` : coreId);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              installedCores: res.installedCores ?? s.hardware.installedCores,
              logs: [...s.hardware.logs, res.stdout || res.stderr || `Core ${coreId} selesai.`],
            },
          }));
          if (!res.success) {
            showToast(res.stderr || `Gagal memasang ${coreId}.`);
            return;
          }
          void refreshHardwareDiagnostics();
        }
        setBoardPackages((prev) => {
          const next = prev.map((pkg) =>
            pkg.id === coreId
              ? {
                  ...pkg,
                  installed: true,
                  installedVersion: version || pkg.latestVersion,
                  source: serialBridge ? ('CLI' as const) : ('INDEX' as const),
                }
              : pkg
          );
          persistBoardPackages(next);
          return next;
        });
        showToast(
          isMs
            ? `Pakej board ${coreId} v${version || boardPackagesRef.current.find((p) => p.id === coreId)?.latestVersion || 'latest'} dipasang.`
            : `Board core ${coreId} installed.`
        );
      },
      upgradeBoardPackage: async (coreId) => {
        const isMs = stateRef.current.lang === 'ms';
        const serialBridge = getElectronSerial();
        if (serialBridge?.coreUpgrade && (await hasNativeElectronCli())) {
          const res = await serialBridge.coreUpgrade(coreId);
          if (!res.success) {
            showToast(res.stderr || `Gagal naik taraf ${coreId}.`);
            return;
          }
          void refreshHardwareDiagnostics();
        }
        setBoardPackages((prev) => {
          const next = prev.map((pkg) =>
            pkg.id === coreId
              ? { ...pkg, installed: true, installedVersion: pkg.latestVersion }
              : pkg
          );
          persistBoardPackages(next);
          return next;
        });
        showToast(isMs ? `Teras ${coreId} dikemas kini ke versi terkini.` : `Updated ${coreId} to latest.`);
      },
      removeBoardPackage: async (coreId) => {
        const isMs = stateRef.current.lang === 'ms';
        const serialBridge = getElectronSerial();
        if (serialBridge?.coreUninstall && (await hasNativeElectronCli())) {
          const res = await serialBridge.coreUninstall(coreId);
          if (!res.success) {
            showToast(res.stderr || `Gagal membuang ${coreId}.`);
            return;
          }
          void refreshHardwareDiagnostics();
        }
        setBoardPackages((prev) => {
          const next = prev.map((pkg) =>
            pkg.id === coreId ? { ...pkg, installed: false, installedVersion: null } : pkg
          );
          persistBoardPackages(next);
          return next;
        });
        showToast(isMs ? `Teras ${coreId} dinyahpasang.` : `Removed ${coreId}.`);
      },

      toggleInstallLibrary: (libId) => {
        const target = stateRef.current.libraries.find((l) => l.id === libId);
        if (!target) return;
        const willInstall = !target.installed;
        if (!willInstall) {
          void getElectronSerial()?.libUninstall?.(target.name);
          if (target.isCustomZip || target.isCustomCreated || target.source === 'REGISTRY' || target.source === 'GITHUB') {
            void removeLibraryFromStorageFolders(target.name);
          }
          setState((s) => ({
            ...s,
            libraries: s.libraries.map((l) => (l.id === libId ? { ...l, installed: false } : l)),
          }));
          return;
        }
        setState((s) => ({
          ...s,
          libraries: s.libraries.map((l) => (l.id === libId ? { ...l, installed: true } : l)),
        }));
        void resolveDependenciesForLib(target).then((depCount) => {
          if (depCount > 0) {
            showToast(
              stateRef.current.lang === 'ms'
                ? `${target.name} + ${depCount} dependensi dipasang automatik.`
                : `${target.name} + ${depCount} dependency(ies) installed automatically.`
            );
          }
        });
      },
      updateLibrary: (libId) => {
        const target = stateRef.current.libraries.find((l) => l.id === libId);
        if (!target) return;
        const nextVer = target.availableVersion ?? target.version;
        const regEntry = registryEntriesRef.current.find(
          (r) => r.name.toLowerCase() === target.name.toLowerCase()
        );
        if (regEntry) {
          void installRegistryEntryInternal(regEntry, regEntry.latestVersion);
          return;
        }
        void getElectronSerial()?.libUpgrade?.(target.name);
        setState((s) => ({
          ...s,
          libraries: s.libraries.map((l) =>
            l.id === libId ? { ...l, version: nextVer, availableVersion: null } : l
          ),
        }));
      },
      installMissingLibByHeader: (header) => {
        const existing = findLibraryForHeader(header, stateRef.current.libraries);
        if (existing) {
          setState((s) => ({
            ...s,
            libraries: s.libraries.map((l) =>
              l.id === existing.id ? { ...l, installed: true } : l
            ),
          }));
          void resolveDependenciesForLib(existing).then((depCount) => {
            if (depCount > 0) {
              showToast(
                stateRef.current.lang === 'ms'
                  ? `${existing.name} + ${depCount} dependensi dipasang.`
                  : `${existing.name} + ${depCount} dependency(ies) installed.`
              );
            }
          });
          return;
        }
        const regMatch = registryEntriesRef.current.find((r) =>
          r.headers.some((h) => matchesLibraryHeader([h], header))
        );
        if (regMatch) {
          void installRegistryEntryInternal(regMatch).then((res) => {
            if (res.ok) {
              showToast(
                stateRef.current.lang === 'ms'
                  ? `Dipasang dari Registry: ${regMatch.name}${res.installedDeps ? ` (+${res.installedDeps} dependensi)` : ''}`
                  : `Installed from Registry: ${regMatch.name}`
              );
            } else if (res.error) {
              showToast(res.error);
            }
          });
          return;
        }
        const baseName = header.split('/').pop() ?? header;
        const customLib: ArduinoLibrary = {
          id: `lib_${header.replace(/[^a-zA-Z0-9]/g, '_')}`,
          name: baseName.replace(/\.(h|hpp)$/i, ''),
          version: '1.0.0',
          author: 'Custom Header',
          category: 'Other',
          headers: [header],
          simStatus: 'STUB',
          descriptionMs: `Library terpasang untuk #include <${header}>.`,
          descriptionEn: `Installed library for #include <${header}>.`,
          installed: true,
        };
        setState((s) => ({ ...s, libraries: [...s.libraries, customLib] }));
      },
      refreshLibraryRegistryIndex: async () => {
        const isMs = stateRef.current.lang === 'ms';
        setRegistryBusy(true);
        try {
          const serialBridge = getElectronSerial();
          if (serialBridge?.libUpdateIndex && (await hasNativeElectronCli())) {
            void serialBridge.libUpdateIndex();
          }
          const res = await updateOfficialLibraryRegistryIndex();
          setRegistryEntries(res.entries);
          setRegistryUpdatedAt(Date.now());
          showToast(
            isMs
              ? `Indeks Registry Arduino rasmi dikemas kini (${res.count.toLocaleString()} library)!`
              : `Official Arduino Library Registry updated (${res.count.toLocaleString()} libraries)!`
          );
        } catch (err) {
          showToast(
            err instanceof Error
              ? err.message
              : isMs
              ? 'Gagal mengemas kini indeks Arduino Registry.'
              : 'Failed to update Arduino Registry index.'
          );
        } finally {
          setRegistryBusy(false);
        }
      },
      installRegistryLibrary: async (entry, version) => {
        setRegistryBusy(true);
        try {
          const res = await installRegistryEntryInternal(entry, version);
          if (res.ok) {
            showToast(
              stateRef.current.lang === 'ms'
                ? `${entry.name} v${version || entry.latestVersion} dipasang${res.installedDeps ? ` (+${res.installedDeps} dependensi)` : ''}!`
                : `Installed ${entry.name} v${version || entry.latestVersion}!`
            );
          }
          return { ok: res.ok, error: res.error };
        } finally {
          setRegistryBusy(false);
        }
      },
      switchLibraryVersion: async (libId, targetVersion) => {
        const target = stateRef.current.libraries.find((l) => l.id === libId);
        if (!target) return { ok: false, error: 'Library tidak ditemui.' };
        const regMatch = registryEntriesRef.current.find(
          (r) => r.name.toLowerCase() === target.name.toLowerCase()
        );
        if (regMatch && regMatch.releases[targetVersion]) {
          setRegistryBusy(true);
          try {
            const res = await installRegistryEntryInternal(regMatch, targetVersion);
            return { ok: res.ok, error: res.error };
          } finally {
            setRegistryBusy(false);
          }
        }
        const serialBridge = getElectronSerial();
        if (serialBridge?.libInstall && (await hasNativeElectronCli())) {
          const cliRes = await serialBridge.libInstall({ name: target.name, version: targetVersion });
          if (!cliRes.success) {
            return { ok: false, error: cliRes.stderr || 'Gagal menukar versi melalui arduino-cli.' };
          }
        }
        setState((s) => ({
          ...s,
          libraries: s.libraries.map((l) =>
            l.id === libId ? { ...l, version: targetVersion, installed: true } : l
          ),
        }));
        return { ok: true };
      },
      installLibraryFromUrlOrGit: async (url) => {
        const clean = url.trim();
        if (!/^https?:\/\//i.test(clean)) {
          return { ok: false, error: 'Masukkan URL GitHub / .ZIP yang sah (https://...).' };
        }
        setRegistryBusy(true);
        try {
          const downloaded = await downloadAndParseLibraryFromUrl(clean);
          const stored = await saveLibraryToStorageFolder(downloaded);
          const storedLib: ArduinoLibrary = {
            ...downloaded,
            folderPath: stored.folderPath || ANDROID_LIBRARIES_PATH,
          };
          upsertLibraryIntoState(storedLib);
          const depCount = await resolveDependenciesForLib(storedLib);
          const serialBridge = getElectronSerial();
          if (serialBridge?.libInstallGit && (await hasNativeElectronCli())) {
            void serialBridge.libInstallGit(clean);
          }
          showToast(
            stateRef.current.lang === 'ms'
              ? `Library '${storedLib.name}' dipasang dari URL${depCount ? ` (+${depCount} dependensi)` : ''}!`
              : `Installed '${storedLib.name}' from URL!`
          );
          return { ok: true };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return { ok: false, error: msg };
        } finally {
          setRegistryBusy(false);
        }
      },
      installLibraryDependencies: async (libIdOrName) => {
        const lib = stateRef.current.libraries.find(
          (l) => l.id === libIdOrName || l.name.toLowerCase() === libIdOrName.toLowerCase()
        );
        if (!lib) return 0;
        setRegistryBusy(true);
        try {
          return await resolveDependenciesForLib(lib);
        } finally {
          setRegistryBusy(false);
        }
      },
      installAllMissingWithDependencies: async () => {
        setRegistryBusy(true);
        let total = 0;
        try {
          const report = analyzeLibraryDependenciesAndConflicts({
            files: stateRef.current.files,
            libraries: stateRef.current.libraries,
            board: selectedBoard,
            registryEntries: registryEntriesRef.current,
          });
          for (const hdr of report.missingHeaders) {
            const localMatch = findLibraryForHeader(hdr, stateRef.current.libraries);
            if (localMatch) {
              setState((s) => ({
                ...s,
                libraries: s.libraries.map((l) =>
                  l.id === localMatch.id ? { ...l, installed: true } : l
                ),
              }));
              total += 1 + (await resolveDependenciesForLib(localMatch));
              continue;
            }
            const regMatch = registryEntriesRef.current.find((r) =>
              r.headers.some((h) => matchesLibraryHeader([h], hdr))
            );
            if (regMatch) {
              const res = await installRegistryEntryInternal(regMatch);
              if (res.ok) total += 1 + res.installedDeps;
            }
          }
          for (const dep of report.missingDependencies) {
            if (dep.inLocalDisabledId) {
              const localLib = stateRef.current.libraries.find((l) => l.id === dep.inLocalDisabledId);
              if (localLib && !localLib.installed) {
                setState((s) => ({
                  ...s,
                  libraries: s.libraries.map((l) =>
                    l.id === localLib.id ? { ...l, installed: true } : l
                  ),
                }));
                total += 1 + (await resolveDependenciesForLib(localLib));
              }
            } else if (dep.inRegistryName) {
              const regMatch = registryEntriesRef.current.find(
                (r) => r.name.toLowerCase() === dep.inRegistryName?.toLowerCase()
              );
              if (regMatch) {
                const res = await installRegistryEntryInternal(regMatch);
                if (res.ok) total += 1 + res.installedDeps;
              }
            }
          }
          if (total > 0) {
            showToast(
              stateRef.current.lang === 'ms'
                ? `${total} library & dependensi dipasang automatik.`
                : `${total} library & dependency item(s) installed automatically.`
            );
          }
          return total;
        } finally {
          setRegistryBusy(false);
        }
      },
      importLibraryZip: async (file) => {
        try {
          const lib = await parseLibraryZip(file);
          const stored = await saveLibraryToStorageFolder(lib);
          const storedLib: ArduinoLibrary = {
            ...lib,
            folderPath: stored.folderPath || ANDROID_LIBRARIES_PATH,
          };
          setState((s) => ({
            ...s,
            libraries: [
              storedLib,
              ...s.libraries.filter(
                (l) => l.id !== storedLib.id && l.name.toLowerCase() !== storedLib.name.toLowerCase()
              ),
            ],
          }));
          showToast(
            stateRef.current.lang === 'ms'
              ? `Library '${storedLib.name}' disimpan dalam folder libraries.`
              : `Library '${storedLib.name}' saved in libraries folder.`
          );
          return { ok: true, lib: storedLib };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : t.zipInvalid,
          };
        }
      },
      importLibraryFiles: async (files) => {
        try {
          const lib = await parseUploadedLibraryFiles(files);
          const stored = await saveLibraryToStorageFolder(lib);
          const storedLib: ArduinoLibrary = {
            ...lib,
            folderPath: stored.folderPath || ANDROID_LIBRARIES_PATH,
          };
          setState((s) => ({
            ...s,
            libraries: [
              storedLib,
              ...s.libraries.filter(
                (l) => l.id !== storedLib.id && l.name.toLowerCase() !== storedLib.name.toLowerCase()
              ),
            ],
          }));
          showToast(
            stateRef.current.lang === 'ms'
              ? `Library '${storedLib.name}' (.h/.cpp) disimpan ke folder libraries.`
              : `Library '${storedLib.name}' (.h/.cpp) saved to libraries folder.`
          );
          return { ok: true, lib: storedLib };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Fail .h/.hpp diperlukan.',
          };
        }
      },
      loadLibraryExample: (libId, exampleId) => {
        const lib = stateRef.current.libraries.find((l) => l.id === libId);
        if (!lib || !lib.examples || lib.examples.length === 0) return false;
        const chosen =
          (exampleId ? lib.examples.find((ex) => ex.id === exampleId) : lib.examples[0]) ??
          lib.examples[0];
        if (!chosen || chosen.files.length === 0) return false;
        stopSimulation();
        setState((s) => {
          const board = s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
          const synth = synthesizeCircuit(chosen.files, board, s.definitions);
          const comps = synth?.components ?? [];
          const wires = synth?.wires ?? [];
          lastFingerprintRef.current = computeCircuitFingerprint(chosen.files, board);
          return {
            ...s,
            sketchId: `libex_${Date.now()}`,
            sketchName: `${lib.name}_${chosen.titleEn.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            files: chosen.files.map((f) => ({ ...f })),
            activeFileIndex: 0,
            components: comps,
            wires,
            notes: [],
            circuitUndoStack: [],
            circuitRedoStack: [],
            netlist: solveCircuitNetlist(board, comps, s.definitions, wires, {}),
            pinStates: {},
            compileResult: null,
            serialLines: [],
            oscilloscopeSamples: [],
            wireless: { ...INITIAL_WIRELESS_STATE },
            activeScreen: 'IDE',
            activeModal: null,
            hasUnsaved: true,
          };
        });
        return true;
      },
      createOrUpdateCustomLibrary: async (params) => {
        const lib = createCustomLibraryObject(params);
        const stored = await saveLibraryToStorageFolder(lib);
        const storedLib: ArduinoLibrary = {
          ...lib,
          folderPath: stored.folderPath || ANDROID_LIBRARIES_PATH,
        };
        setState((s) => ({
          ...s,
          libraries: [
            storedLib,
            ...s.libraries.filter(
              (l) => l.id !== storedLib.id && l.name.toLowerCase() !== storedLib.name.toLowerCase()
            ),
          ],
        }));
        showToast(
          stateRef.current.lang === 'ms'
            ? `Library tersuai '${storedLib.name}' disimpan dalam folder yang sama!`
            : `Custom library '${storedLib.name}' saved in shared folder!`
        );
        return storedLib;
      },
      deleteCustomLibrary: (libId) => {
        const target = stateRef.current.libraries.find((l) => l.id === libId);
        if (target) {
          void removeLibraryFromStorageFolders(target.name);
        }
        setState((s) => ({
          ...s,
          libraries: s.libraries.filter((l) => l.id !== libId),
        }));
      },
      openLibraryInEditor: (libId) => {
        const lib = stateRef.current.libraries.find((l) => l.id === libId);
        if (!lib || !lib.files || lib.files.length === 0) return;
        const codeFiles = lib.files.filter((f) => /\.(h|hpp|cpp|c)$/i.test(f.name));
        if (codeFiles.length === 0) return;
        setState((s) => {
          const nextFiles = [...s.files];
          let firstIdx = s.activeFileIndex;
          codeFiles.forEach((cf, idx) => {
            const existingIdx = nextFiles.findIndex(
              (nf) => nf.name.toLowerCase() === cf.name.toLowerCase()
            );
            if (existingIdx >= 0) {
              nextFiles[existingIdx] = { name: cf.name, content: cf.content };
              if (idx === 0) firstIdx = existingIdx;
            } else {
              nextFiles.push({ name: cf.name, content: cf.content });
              if (idx === 0) firstIdx = nextFiles.length - 1;
            }
          });
          return {
            ...s,
            files: nextFiles,
            activeFileIndex: firstIdx,
            activeModal: null,
            paneView: s.paneView === 'CIRCUIT' ? 'SPLIT' : s.paneView,
          };
        });
      },
      registerCustomPlugin: (jsonStr, svgStr) => {
        try {
          const parsed = JSON.parse(jsonStr) as ComponentDefinition;
          if (!parsed.id || !parsed.name || !Array.isArray(parsed.pins)) {
            return { ok: false, error: 'JSON mesti mempunyai id, name, dan pins.' };
          }
          const def: ComponentDefinition = {
            ...parsed,
            nameMs: parsed.nameMs || parsed.name,
            category: parsed.category || 'Plugins',
            model: parsed.model || 'custom',
            width: parsed.width || 56,
            height: parsed.height || 44,
            params: parsed.params || {},
            svg: svgStr.trim(),
            isCustomPlugin: true,
          };
          setState((s) => {
            const custom = [def, ...s.definitions.filter((d) => d.isCustomPlugin && d.id !== def.id)];
            const auto = s.definitions.filter((d) => d.isAutoGenerated);
            localStorage.setItem(STORAGE_PLUGINS_KEY, JSON.stringify(custom));
            return {
              ...s,
              definitions: [...BUILTIN_COMPONENTS, ...custom, ...auto],
            };
          });
          return { ok: true, def };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'JSON tidak sah.' };
        }
      },
      deleteCustomPlugin: (pluginId) => {
        setState((s) => {
          const custom = s.definitions.filter((d) => d.isCustomPlugin && d.id !== pluginId);
          const auto = s.definitions.filter((d) => d.isAutoGenerated);
          localStorage.setItem(STORAGE_PLUGINS_KEY, JSON.stringify(custom));
          return {
            ...s,
            definitions: [...BUILTIN_COMPONENTS, ...custom, ...auto],
          };
        });
      },

      setLang: (lang) => setState((s) => ({ ...s, lang })),
      setTheme: (theme) => setState((s) => ({ ...s, theme })),
      setSyntaxTheme: (syntaxTheme) => setState((s) => ({ ...s, syntaxTheme })),
      updateCustomThemeColors: (patch) =>
        setState((s) => {
          const next: CustomThemeColors = { ...s.customThemeColors };
          for (const [k, v] of Object.entries(patch) as Array<[CustomThemeTokenKey, string | undefined]>) {
            if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim())) {
              next[k] = v.trim();
            } else if (v === undefined) {
              delete next[k];
            }
          }
          return { ...s, customThemeColors: next };
        }),
      resetCustomThemeColors: (group) =>
        setState((s) => {
          if (!group) {
            return { ...s, customThemeColors: {} };
          }
          const next: CustomThemeColors = { ...s.customThemeColors };
          for (const meta of CUSTOM_THEME_TOKENS) {
            if (meta.group === group) {
              delete next[meta.key];
            }
          }
          return { ...s, customThemeColors: next };
        }),
      setBreadboardColor: (breadboardColor) => setState((s) => ({ ...s, breadboardColor })),
      setShowComponentLabels: (showComponentLabels) =>
        setState((s) => ({ ...s, showComponentLabels })),
      toggleComponentLabels: () =>
        setState((s) => ({ ...s, showComponentLabels: !s.showComponentLabels })),
      setFontSize: (fontSize) => setState((s) => ({ ...s, fontSize })),
      setLayoutMode: (layoutMode) => setState((s) => ({ ...s, layoutMode })),
      setSimZoomPct: (pct) =>
        setState((s) => {
          const clamped = Math.max(25, Math.min(500, Math.round(pct)));
          return s.simZoomPct === clamped ? s : { ...s, simZoomPct: clamped };
        }),
      applyHeaderZoom: (action, pct) => {
        const cur = stateRef.current;
        if (cur.paneView === 'CODE') {
          let nextSize = cur.fontSize;
          if (action === 'IN') nextSize = Math.min(22, cur.fontSize + 1);
          else if (action === 'OUT') nextSize = Math.max(11, cur.fontSize - 1);
          else if (action === 'RESET') nextSize = 14;
          else if (action === 'SET' && typeof pct === 'number') {
            nextSize = Math.max(11, Math.min(22, Math.round((14 * pct) / 100)));
          }
          setState((s) => ({ ...s, fontSize: nextSize }));
          return;
        }
        window.dispatchEvent(
          new CustomEvent('arduinosim:canvas-zoom', {
            detail: { action, pct },
          })
        );
      },
      setBuzzerAudio: (buzzerAudio) => setState((s) => ({ ...s, buzzerAudio })),
      setSoundEffectsEnabled: (soundEffectsEnabled) => {
        tactileAudioEngine.setEnabled(soundEffectsEnabled);
        if (soundEffectsEnabled) {
          tactileAudioEngine.playToggleOn();
        }
        setState((s) => ({ ...s, soundEffectsEnabled }));
      },
      toggleSoundEffects: () => {
        const next = !stateRef.current.soundEffectsEnabled;
        tactileAudioEngine.setEnabled(next);
        if (next) {
          tactileAudioEngine.playToggleOn();
        }
        setState((s) => ({ ...s, soundEffectsEnabled: next }));
      },
      setAutoSaveEnabled: (autoSaveEnabled) => setState((s) => ({ ...s, autoSaveEnabled })),
      setAutoSaveIntervalSec: (autoSaveIntervalSec) =>
        setState((s) => ({
          ...s,
          autoSaveIntervalSec: Math.max(5, Math.min(300, autoSaveIntervalSec)),
        })),
      setGithubRepo: (githubRepo) =>
        setState((s) => ({ ...s, githubRepo: normalizeRepoSlug(githubRepo) })),
      checkForAppUpdates: async (repoOverride, opts) => {
        if (updateCheckInFlightRef.current) {
          await updateCheckInFlightRef.current;
          return;
        }
        const rawRepo = repoOverride ?? stateRef.current.githubRepo;
        const repo = normalizeRepoSlug(rawRepo);
        const silent = Boolean(opts?.silent);
        setState((s) => ({
          ...s,
          githubRepo: repo,
          updateChecking: true,
          updateError: null,
        }));
        let task: Promise<void> | null = null;
        task = (async () => {
          try {
            const info = await checkLatestRelease(repo, {
              token: stateRef.current.githubAuth.token,
            });
            setState((s) => {
              const isMs = s.lang === 'ms';
              const toast = silent
                ? s.statusMessage
                : info.hasUpdate
                ? isMs
                  ? `Kemas kini baharu ${info.latestTag} tersedia!`
                  : `New update ${info.latestTag} available!`
                : isMs
                ? `Anda sudah menggunakan versi terkini (${info.latestTag}).`
                : `You are on the latest version (${info.latestTag}).`;
              return {
                ...s,
                updateChecking: false,
                updateInfo: info,
                updateError: null,
                statusMessage: toast,
              };
            });
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'Gagal menyemak kemas kini.';
            setState((s) => ({
              ...s,
              updateChecking: false,
              updateError: msg,
              statusMessage: silent ? s.statusMessage : msg,
            }));
          } finally {
            if (updateCheckInFlightRef.current === task) {
              updateCheckInFlightRef.current = null;
            }
          }
        })();
        updateCheckInFlightRef.current = task;
        await task;
      },

      connectGithub: async (token, remember) => {
        setState((s) => ({
          ...s,
          githubAuth: { ...s.githubAuth, connecting: true, error: null },
        }));
        try {
          const { user, repos } = await connectGithubAccount(token);
          const defaultRepo =
            repos.find((r) => r.fullName === stateRef.current.githubAuth.selectedRepo)?.fullName ||
            repos[0]?.fullName ||
            '';
          const defaultBranch =
            repos.find((r) => r.fullName === defaultRepo)?.defaultBranch || 'main';
          const nextAuth: GithubAccountState = {
            token: token.trim(),
            rememberToken: remember,
            user,
            repos,
            selectedRepo: defaultRepo,
            branch: defaultBranch,
            connecting: false,
            uploading: false,
            error: null,
            lastUpload: null,
          };
          if (remember) {
            localStorage.setItem(STORAGE_GITHUB_KEY, JSON.stringify(nextAuth));
          } else {
            localStorage.removeItem(STORAGE_GITHUB_KEY);
          }
          setState((s) => ({ ...s, githubAuth: nextAuth }));
          showToast(
            stateRef.current.lang === 'ms'
              ? `Disambungkan ke GitHub (@${user.login})`
              : `Connected to GitHub (@${user.login})`
          );
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal menyambung akaun GitHub.';
          setState((s) => ({
            ...s,
            githubAuth: { ...s.githubAuth, connecting: false, error: msg },
          }));
          return false;
        }
      },
      disconnectGithub: () => {
        localStorage.removeItem(STORAGE_GITHUB_KEY);
        setState((s) => ({
          ...s,
          githubAuth: {
            token: '',
            rememberToken: true,
            user: null,
            repos: [],
            selectedRepo: '',
            branch: 'main',
            connecting: false,
            uploading: false,
            error: null,
            lastUpload: null,
          },
        }));
      },
      setGithubUploadTarget: (selectedRepo, branch) => {
        setState((s) => {
          const nextAuth = { ...s.githubAuth, selectedRepo, branch };
          if (nextAuth.rememberToken && nextAuth.token) {
            localStorage.setItem(STORAGE_GITHUB_KEY, JSON.stringify(nextAuth));
          }
          return { ...s, githubAuth: nextAuth };
        });
      },
      createGithubRepo: async (name, isPrivate) => {
        const cur = stateRef.current.githubAuth;
        if (!cur.token) return false;
        setState((s) => ({
          ...s,
          githubAuth: { ...s.githubAuth, connecting: true, error: null },
        }));
        try {
          const repo = await createGithubRepository(cur.token, name, isPrivate);
          setState((s) => {
            const nextAuth: GithubAccountState = {
              ...s.githubAuth,
              repos: [repo, ...s.githubAuth.repos],
              selectedRepo: repo.fullName,
              branch: repo.defaultBranch,
              connecting: false,
              error: null,
            };
            if (nextAuth.rememberToken) {
              localStorage.setItem(STORAGE_GITHUB_KEY, JSON.stringify(nextAuth));
            }
            return { ...s, githubAuth: nextAuth };
          });
          showToast(
            stateRef.current.lang === 'ms'
              ? `Repositori ${repo.fullName} berjaya dicipta.`
              : `Repository ${repo.fullName} created.`
          );
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal mencipta repositori.';
          setState((s) => ({
            ...s,
            githubAuth: { ...s.githubAuth, connecting: false, error: msg },
          }));
          return false;
        }
      },
      uploadSketchInoToGithub: async ({ sketch, fileName, includeAllFiles, folderPath, commitMessage }) => {
        const cur = stateRef.current;
        const auth = cur.githubAuth;
        if (!auth.token || !auth.selectedRepo) {
          setState((s) => ({
            ...s,
            githubAuth: {
              ...s.githubAuth,
              error:
                cur.lang === 'ms'
                  ? 'Sila sambungkan akaun GitHub dan pilih repositori dahulu.'
                  : 'Connect your GitHub account and select a repository first.',
            },
          }));
          return false;
        }
        const sourceFiles = sketch ? sketch.files : cur.files;
        const filesToUpload = includeAllFiles
          ? sourceFiles
          : sourceFiles.filter((f) => !fileName || f.name === fileName).slice(0, 1);

        if (filesToUpload.length === 0) {
          return false;
        }

        setState((s) => ({
          ...s,
          githubAuth: { ...s.githubAuth, uploading: true, error: null, lastUpload: null },
        }));

        try {
          const cleanFolder = folderPath.trim().replace(/^\/+|\/+$/g, '');
          let lastResult: GithubUploadResult | null = null;
          for (const f of filesToUpload) {
            const targetPath = cleanFolder ? `${cleanFolder}/${f.name}` : f.name;
            lastResult = await uploadFileToGithubRepo(
              auth.token,
              auth.selectedRepo,
              auth.branch || 'main',
              targetPath,
              f.content,
              commitMessage || `Upload ${f.name} from MicroControlSim`
            );
          }
          if (includeAllFiles) {
            const circuitPayload = JSON.stringify(
              {
                boardId: sketch ? sketch.boardId : cur.selectedBoardId,
                components: sketch ? sketch.circuit.components : cur.components,
                wires: sketch ? sketch.circuit.wires : cur.wires,
                notes: sketch ? sketch.circuit.notes ?? [] : cur.notes,
              },
              null,
              2
            );
            const circuitPath = cleanFolder ? `${cleanFolder}/circuit.json` : 'circuit.json';
            await uploadFileToGithubRepo(
              auth.token,
              auth.selectedRepo,
              auth.branch || 'main',
              circuitPath,
              circuitPayload,
              commitMessage || 'Upload circuit wiring from MicroControlSim'
            );
          }
          setState((s) => ({
            ...s,
            githubAuth: {
              ...s.githubAuth,
              uploading: false,
              error: null,
              lastUpload: lastResult,
            },
          }));
          showToast(
            cur.lang === 'ms'
              ? `Fail .ino berjaya dimuat naik ke ${auth.selectedRepo}`
              : `Uploaded .ino to ${auth.selectedRepo}`
          );
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Muat naik ke GitHub gagal.';
          setState((s) => ({
            ...s,
            githubAuth: { ...s.githubAuth, uploading: false, error: msg },
          }));
          return false;
        }
      },
      importInoFromGithub: async (repo, branch, filePath) => {
        const cur = stateRef.current;
        try {
          const content = await fetchGithubFileContent(cur.githubAuth.token, repo, branch, filePath);
          const baseName = filePath.split('/').pop() || 'Sketch.ino';
          const cleanName = baseName.replace(/\.(ino|cpp|c|h|py)$/i, '');
          stopSimulation();
          setState((s) => {
            const nextFiles = [{ name: baseName, content }];
            const detected = detectBoardFromCode(content, nextFiles, s.boards, selectedBoard);
            const board =
              detected.confidence !== 'fallback'
                ? s.boards.find((b) => b.id === detected.boardId) ?? selectedBoard
                : s.boards.find((b) => b.id === s.selectedBoardId) ?? s.boards[0];
            const synth = synthesizeCircuit(nextFiles, board, s.definitions);
            const comps = synth?.components ?? [];
            const wires = synth?.wires ?? [];
            lastAutoBoardCodeRef.current = content;
            lastFingerprintRef.current = `${board.id}::${computeCircuitFingerprint(nextFiles, board)}`;
            return {
              ...s,
              sketchId: `gh_${Date.now()}`,
              sketchName: cleanName,
              selectedBoardId: board.id,
              files: nextFiles,
              activeFileIndex: 0,
              components: comps,
              wires,
              netlist: solveCircuitNetlist(board, comps, s.definitions, wires, {}),
              pinStates: {},
              compileResult: null,
              serialLines: [],
              oscilloscopeSamples: [],
              wireless: { ...INITIAL_WIRELESS_STATE },
              activeScreen: 'IDE',
              activeModal: null,
              hasUnsaved: true,
            };
          });
          showToast(
            cur.lang === 'ms' ? `Fail '${baseName}' dimuat turun dari GitHub.` : `Loaded '${baseName}' from GitHub.`
          );
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal memuat turun fail dari GitHub.';
          setState((s) => ({
            ...s,
            githubAuth: { ...s.githubAuth, error: msg },
          }));
          return false;
        }
      },

      scanUsbPorts,
      refreshHardwareDiagnostics,
      installMissingCore: async (coreId: string) => {
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            isBusy: true,
            installingCoreId: coreId,
            progress: {
              phase: 'SYNC',
              pct: 25,
              message: `Memasang core ${coreId} melalui arduino-cli (mungkin mengambil masa beberapa minit)...`,
            },
            logs: [...s.hardware.logs, `Memasang board core ${coreId}...`],
          },
        }));
        try {
          const res = await installBoardCoreViaElectron(coreId);
          if (!res.success) {
            throw new Error(res.stderr || `Gagal memasang core ${coreId}.`);
          }
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              installingCoreId: null,
              missingCore: null,
              installedCores:
                res.installedCores && res.installedCores.length > 0
                  ? res.installedCores
                  : Array.from(new Set([...s.hardware.installedCores, coreId])),
              progress: {
                phase: 'DONE',
                pct: 100,
                message: `Core ${coreId} siap dipasang! Tekan Compile sekarang.`,
              },
              logs: [...s.hardware.logs, res.stdout || `Core ${coreId} berjaya dipasang.`],
            },
          }));
          void refreshHardwareDiagnostics();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              installingCoreId: null,
              progress: { phase: 'ERROR', pct: 0, message: msg },
              logs: [...s.hardware.logs, `ERR Core: ${msg}`],
            },
          }));
        }
      },
      setupEsp32Ready: async () => {
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            isBusy: true,
            installingCoreId: 'esp32:esp32',
            progress: {
              phase: 'SYNC',
              pct: 15,
              message: 'Menyemak pemacu USB ESP32 & core esp32:esp32...',
            },
            logs: [...s.hardware.logs, 'Memulakan persediaan ESP32 (pemacu + arduino-cli core install esp32:esp32)...'],
          },
        }));
        try {
          let driverMsg = '';
          if (stateRef.current.hardware.missingDriverHints.length > 0) {
            const hintJoined = stateRef.current.hardware.missingDriverHints.join(' · ');
            const drvRes = await runUsbDriverActionViaElectron('auto', hintJoined);
            driverMsg = drvRes.message || '';
            await scanUsbPorts(true);
          }

          const diag = await getNativeElectronDiagnostics();
          const currentCores = diag?.installedCores ?? stateRef.current.hardware.installedCores;
          let updatedCores = currentCores;
          let coreMsg = 'Core esp32:esp32 sudah sedia dipasang.';

          if (diag?.cliAvailable) {
            if (!currentCores.includes('esp32:esp32')) {
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  progress: {
                    phase: 'SYNC',
                    pct: 35,
                    message: 'Memasang core esp32:esp32 (memerlukan internet pada kali pertama)...',
                  },
                },
              }));
              const res = await installBoardCoreViaElectron('esp32:esp32');
              if (!res.success) {
                throw new Error(res.stderr || 'Gagal memasang core esp32:esp32.');
              }
              updatedCores =
                res.installedCores && res.installedCores.length > 0
                  ? res.installedCores
                  : Array.from(new Set([...currentCores, 'esp32:esp32']));
              coreMsg = 'Core esp32:esp32 berjaya dipasang!';
            }
          } else {
            throw new Error('arduino-cli belum ditemui pada sistem ini.');
          }

          await scanUsbPorts(true);
          await refreshHardwareDiagnostics();
          const combinedMsg = driverMsg ? `${coreMsg} ${driverMsg}` : `${coreMsg} Sedia untuk Compile & Upload.`;
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              installingCoreId: null,
              missingCore: null,
              installedCores: updatedCores,
              progress: {
                phase: 'DONE',
                pct: 100,
                message: combinedMsg,
              },
              logs: [...s.hardware.logs, combinedMsg],
            },
          }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          await refreshHardwareDiagnostics();
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              installingCoreId: null,
              progress: { phase: 'ERROR', pct: 0, message: msg },
              logs: [...s.hardware.logs, `ERR Persediaan ESP32: ${msg}`],
            },
          }));
        }
      },
      installUsbDriverAction: async (mode, hint) => {
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            isBusy: true,
            progress: {
              phase: 'SYNC',
              pct: 40,
              message:
                mode === 'open_devmgmt'
                  ? 'Membuka Windows Device Manager...'
                  : mode === 'open_download'
                  ? 'Membuka halaman muat turun pemacu rasmi...'
                  : mode === 'pick_file'
                  ? 'Memasang pemacu USB dari fail pilihan...'
                  : 'Mencari & memasang pemacu USB UART (CP210x / CH340)...',
            },
          },
        }));
        try {
          const res = await runUsbDriverActionViaElectron(mode, hint);
          await scanUsbPorts(true);
          await refreshHardwareDiagnostics();
          const msg = res.message || (res.ok ? 'Tindakan pemacu selesai.' : 'Pemasangan pemacu belum lengkap.');
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              progress: {
                phase: res.ok ? 'DONE' : 'ERROR',
                pct: res.ok ? 100 : 0,
                message: msg,
              },
              logs: [...s.hardware.logs, msg],
            },
          }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              progress: { phase: 'ERROR', pct: 0, message: msg },
              logs: [...s.hardware.logs, `ERR Pemacu: ${msg}`],
            },
          }));
        }
      },
      selectUsbPort: (portId: string) => {
        const cur = stateRef.current;
        const match = cur.hardware.usbDevices.find((d) => d.id === portId);
        if (!match) return;
        const webPort = getWebSerialPortById(portId);
        if (webPort) {
          activeUsbPortRef.current = webPort;
        } else if (match.source === 'ELECTRON_OS') {
          activeUsbPortRef.current = null;
        }
        void getElectronSerial()?.selectPortPreference?.(match.portPath || match.label);
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            selectedUsbPortId: match.id,
            connectedPortLabel: match.label,
            bridgePort: match.portPath || s.hardware.bridgePort,
            logs: [...s.hardware.logs, `Port dipilih: ${match.label}`],
          },
        }));
        if (cur.usbMonitorConnected) {
          void openUsbSerialMonitorConnection(cur.baudRate, portId).catch((err) => {
            showToast(err instanceof Error ? err.message : String(err));
          });
        }
      },
      refreshUsbDevices: async () => {
        try {
          const { port, id, brief } = await requestAndRegisterUsbSerialPort(
            stateRef.current.hardware.bridgePort || stateRef.current.hardware.connectedPortLabel || undefined
          );
          activeUsbPortRef.current = port;
          const detected = await listAllDetectedUsbPorts();
          const hasBrief = detected.some((d) => d.id === id);
          const finalDevices = hasBrief ? detected : [brief, ...detected];
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              selectedUsbPortId: id,
              connectedPortLabel: brief.label,
              bridgePort: brief.portPath || s.hardware.bridgePort,
              usbDevices: finalDevices,
              logs: [...s.hardware.logs, `Port USB disambung: ${brief.label}`],
            },
          }));
        } catch (err) {
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              logs: [...s.hardware.logs, `USB: ${err instanceof Error ? err.message : String(err)}`],
            },
          }));
        }
      },
      setBridgeUrl: (bridgeUrl) =>
        setState((s) => ({ ...s, hardware: { ...s.hardware, bridgeUrl } })),
      setBridgePort: (bridgePort) =>
        setState((s) => ({ ...s, hardware: { ...s.hardware, bridgePort } })),
      setUploadBaud: (uploadBaud) =>
        setState((s) => ({ ...s, hardware: { ...s.hardware, uploadBaud } })),
      setEspFlashOffset: (espFlashOffset) =>
        setState((s) => ({ ...s, hardware: { ...s.hardware, espFlashOffset } })),
      setFirmwareSource: (firmwareSource) =>
        setState((s) => ({ ...s, hardware: { ...s.hardware, firmwareSource } })),
      readBoardMemoryOtg: async () => {
        const prevMonitor = await disconnectMonitorForUpload();
        let readOk = false;
        try {
          let port =
            activeUsbPortRef.current ??
            getWebSerialPortById(stateRef.current.hardware.selectedUsbPortId);
          if (!port) {
            const picked = await requestAndRegisterUsbSerialPort(
              stateRef.current.hardware.bridgePort || undefined
            );
            port = picked.port;
            activeUsbPortRef.current = port;
          }
          setState((s) => ({ ...s, hardware: { ...s.hardware, isBusy: true } }));
          const report = await readBoardMemoryWebSerial(
            port,
            selectedBoard,
            stateRef.current.hardware.uploadBaud,
            (progress) => setState((s) => ({ ...s, hardware: { ...s.hardware, progress } }))
          );
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              memoryReport: report,
              logs: [...s.hardware.logs, `Dibaca: ${report.chipName} (${report.flashUsedBytes} B)`],
            },
          }));
          readOk = true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              progress: { phase: 'ERROR', pct: 0, message: msg },
              logs: [...s.hardware.logs, `ERR: ${msg}`],
            },
          }));
        } finally {
          if (readOk && prevMonitor.wasConnected) {
            reconnectMonitorAfterUpload(prevMonitor);
          }
        }
      },
      runHardwareVerifyOnly: () => {
        const res = verifyCode();
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            verifySnapshot: res.success ? `OK (${res.flashBytes} B)` : `${res.errors.length} error(s)`,
            progress: res.success
              ? { phase: 'DONE', pct: 33, message: `Semak Kod OK (${res.flashBytes} B Flash, ${res.sramBytes} B SRAM)` }
              : { phase: 'ERROR', pct: 0, message: res.errors[0]?.message ?? 'Ralat sintaks kod' },
            logs: [
              ...s.hardware.logs,
              res.success
                ? `Semak OK: ${res.flashBytes} B flash, ${res.sramBytes} B SRAM`
                : `Semak Gagal: ${res.errors[0]?.message ?? 'Ralat sintaks'}`,
            ],
          },
        }));
      },
      loadFirmwareFromFile: async (file) => {
        const name = file.name.toLowerCase();
        if (name.endsWith('.hex')) {
          const text = await file.text();
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              firmwareSource: 'FILE',
              compiledHex: text,
              compiledBin: null,
              customFileName: file.name,
              logs: [...s.hardware.logs, `Dimuat fail HEX: ${file.name} (${file.size} B)`],
            },
          }));
        } else {
          const bin = new Uint8Array(await file.arrayBuffer());
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              firmwareSource: 'FILE',
              compiledBin: bin,
              compiledHex: null,
              customFileName: file.name,
              logs: [...s.hardware.logs, `Dimuat fail BIN: ${file.name} (${bin.length} B)`],
            },
          }));
        }
      },
      runHardwareCompileOnly: async () => {
        setLastFailureDiagnosis(null);
        const verifyRes = verifyCodeWithOptions(true);
        if (!verifyRes.success) {
          tactileAudioEngine.playErrorAlert();
          const errMsg = verifyRes.errors[0]?.message ?? 'Terdapat ralat sintaks dalam kod.';
          const diag = diagnoseBuildOrUploadFailure(errMsg, { stage: 'COMPILE', fqbn: selectedBoard.fqbn });
          setLastFailureDiagnosis(diag);
          pushRecoveryLog('COMPILE', 'ERROR', errMsg);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              verifySnapshot: `${verifyRes.errors.length} error(s)`,
              progress: { phase: 'ERROR', pct: 0, message: `Semak kod gagal: ${errMsg}` },
              logs: [...s.hardware.logs, `ERR Semak: ${errMsg}`],
            },
          }));
          return;
        }

        pushRecoveryLog('VERIFY', 'OK', `Semak sintaks & memori lulus (${verifyRes.flashBytes} B Flash).`);
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            isBusy: true,
            missingCore: null,
            verifySnapshot: `OK (${verifyRes.flashBytes} B)`,
            progress: { phase: 'CONNECTING', pct: 25, message: `Mengompil untuk ${selectedBoard.name} (${selectedBoard.fqbn})...` },
          },
        }));
        try {
          const cur = stateRef.current;
          let { resp, via } = await compileViaNativeOrBridge(
            cur.hardware.bridgeUrl,
            selectedBoard,
            cur.files,
            cur.sketchName
          );
          if (!resp.success && resp.missingCore && (await hasNativeElectronCli())) {
            const neededCore = resp.missingCore;
            pushRecoveryLog('RECOVERY', 'WARN', `Core ${neededCore} hilang — memasang automatik.`);
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                missingCore: neededCore,
                progress: {
                  phase: 'SYNC',
                  pct: 35,
                  message: `Core ${neededCore} belum dipasang — memasang automatik sekarang...`,
                },
                logs: [...s.hardware.logs, `Auto-pasang core ${neededCore}...`],
              },
            }));
            const coreRes = await installBoardCoreViaElectron(neededCore);
            if (!coreRes.success) {
              throw new Error(coreRes.stderr || `Gagal memasang core ${neededCore}.`);
            }
            pushRecoveryLog('RECOVERY', 'FIXED', `Core ${neededCore} siap dipasang.`);
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                missingCore: null,
                installedCores:
                  coreRes.installedCores && coreRes.installedCores.length > 0
                    ? coreRes.installedCores
                    : Array.from(new Set([...s.hardware.installedCores, neededCore])),
                progress: {
                  phase: 'CONNECTING',
                  pct: 65,
                  message: `Core ${neededCore} siap! Menyambung semula compile ${selectedBoard.name}...`,
                },
                logs: [...s.hardware.logs, `Core ${neededCore} siap. Mengompil semula...`],
              },
            }));
            const retry = await compileViaNativeOrBridge(
              cur.hardware.bridgeUrl,
              selectedBoard,
              cur.files,
              cur.sketchName
            );
            resp = retry.resp;
            via = retry.via;
          }
          if (!resp.success && resp.stderr) {
            const firstDiag = diagnoseBuildOrUploadFailure(resp.stderr, { stage: 'COMPILE', fqbn: selectedBoard.fqbn });
            if (firstDiag.code === 'CORRUPT_CACHE' && (await hasNativeElectronCli())) {
              pushRecoveryLog('RECOVERY', 'WARN', 'Cache binaan / struktur library rosak dikesan — membaiki & mencuba compile semula.');
              await repairLibrariesViaElectron();
              await clearBuildCacheViaElectron();
              const cleanRetry = await compileViaNativeOrBridge(
                cur.hardware.bridgeUrl,
                selectedBoard,
                cur.files,
                cur.sketchName
              );
              resp = cleanRetry.resp;
              via = cleanRetry.via;
              if (resp.success) {
                pushRecoveryLog('RECOVERY', 'FIXED', 'Compile berjaya selepas pembersihan cache automatik.');
              }
            }
          }
          if (!resp.success) {
            const cliExists = await hasNativeElectronCli();
            const bridgeOnline = Boolean(cur.hardware.bridgeOnline);
            if (!cliExists && !bridgeOnline) {
              const offline = buildOfflineFirmwareArtifacts({
                board: selectedBoard,
                files: cur.files,
                sketchName: cur.sketchName,
                compileResult: verifyRes,
              });
              const offStats = recordBuildCacheStats('SIM', selectedBoard.fqbn, null, cur.files.length, 45);
              const coreLabel = resolveBoardCoreId(selectedBoard);
              pushRecoveryLog('FIRMWARE', 'OK', `Firmware luar talian dijana: ${offline.fileName} (${offline.flashBytes} B).`);
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  isBusy: false,
                  missingCore: null,
                  compiledHex: offline.hex,
                  compiledBin: offline.bin,
                  espFlashOffset: offline.flashOffset,
                  customFileName: offline.fileName,
                  buildCacheStats: offStats,
                  progress: {
                    phase: 'DONE',
                    pct: 100,
                    message: `Compile luar talian (${offline.format}): ${offline.fileName} (${offline.flashBytes} B)`,
                  },
                  logs: [
                    ...s.hardware.logs,
                    `Compile Luar Talian OK (${coreLabel}) -> ${offline.fileName} (${offline.flashBytes} B). Sedia untuk muat turun atau OTG.`,
                  ],
                },
              }));
              tactileAudioEngine.playCompileSuccess();
              return;
            }
            const failStats = resp.cacheStats
              ? recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1)
              : undefined;
            if (resp.missingCore || failStats) {
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  missingCore: resp.missingCore ?? s.hardware.missingCore,
                  buildCacheStats: failStats ?? s.hardware.buildCacheStats,
                },
              }));
            }
            throw new Error(resp.stderr || 'Kompilasi gagal.');
          }
          const bin = resp.binBase64 ? decodeBase64Bytes(resp.binBase64) : null;
          const cliStats = recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1);
          pushRecoveryLog('FIRMWARE', 'OK', `Firmware siap: ${resp.fileName ?? 'output'} (${via}).`);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              missingCore: null,
              compiledHex: resp.hex ?? null,
              compiledBin: bin,
              espFlashOffset: resp.binOffset ?? s.hardware.espFlashOffset,
              customFileName: resp.fileName ?? null,
              buildCacheStats: cliStats,
              progress: {
                phase: 'DONE',
                pct: 100,
                message: `Compile selesai (${via === 'ELECTRON_CLI' ? 'arduino-cli' : 'Bridge'}): ${resp.fileName ?? 'firmware'}`,
              },
              logs: [
                ...s.hardware.logs,
                resp.stdout || `Compile OK (${via === 'ELECTRON_CLI' ? 'arduino-cli tempatan' : 'Bridge'})`,
              ],
            },
          }));
          tactileAudioEngine.playCompileSuccess();
          void refreshHardwareDiagnostics();
        } catch (err) {
          tactileAudioEngine.playErrorAlert();
          const msg = err instanceof Error ? err.message : String(err);
          const diag = diagnoseBuildOrUploadFailure(msg, { stage: 'COMPILE', fqbn: selectedBoard.fqbn });
          setLastFailureDiagnosis(diag);
          pushRecoveryLog('COMPILE', 'ERROR', `${diag.titleMs}: ${msg.slice(0, 140)}`);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              progress: { phase: 'ERROR', pct: 0, message: msg },
              logs: [...s.hardware.logs, `ERR: ${msg}`],
            },
          }));
        }
      },
      runHardwareUpload: async (mode) => {
        const cur = stateRef.current;
        setState((s) => ({ ...s, hardware: { ...s.hardware, isBusy: true, missingCore: null } }));
        const prevMonitor = await disconnectMonitorForUpload();
        let uploadOk = false;
        try {
          const selectedBrief = cur.hardware.usbDevices.find((d) => d.id === cur.hardware.selectedUsbPortId);

          if (mode === 'avr_blink_test') {
            const port =
              activeUsbPortRef.current ??
              getWebSerialPortById(cur.hardware.selectedUsbPortId) ??
              (await requestAndRegisterUsbSerialPort(selectedBrief?.portPath || cur.hardware.bridgePort)).port;
            activeUsbPortRef.current = port;
            const parsed = parseIntelHex(getDiagnosticBlinkHex(selectedBoard));
            await flashAvrStk500v1WebSerial(port, parsed, cur.hardware.uploadBaud, (progress) =>
              setState((s) => ({ ...s, hardware: { ...s.hardware, progress } }))
            );
            setState((s) => ({ ...s, hardware: { ...s.hardware, isBusy: false } }));
            uploadOk = true;
            return;
          }

          if (mode === 'esp_probe_only') {
            const port =
              activeUsbPortRef.current ??
              getWebSerialPortById(cur.hardware.selectedUsbPortId) ??
              (await requestAndRegisterUsbSerialPort(selectedBrief?.portPath || cur.hardware.bridgePort)).port;
            activeUsbPortRef.current = port;
            await readBoardMemoryWebSerial(port, selectedBoard, 115200, (progress) =>
              setState((s) => ({ ...s, hardware: { ...s.hardware, progress } }))
            );
            setState((s) => ({ ...s, hardware: { ...s.hardware, isBusy: false } }));
            uploadOk = true;
            return;
          }

          const nativeCliReady = await hasNativeElectronCli();
          const targetPortPath = selectedBrief?.portPath || cur.hardware.bridgePort;
          if (
            cur.hardware.firmwareSource === 'BRIDGE_DIRECT' ||
            (nativeCliReady && selectedBrief?.source === 'ELECTRON_OS' && targetPortPath)
          ) {
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                progress: { phase: 'WRITE', pct: 60, message: `Memuat naik ke ${targetPortPath} melalui arduino-cli...` },
              },
            }));
            let { resp } = await uploadViaNativeOrBridge(
              cur.hardware.bridgeUrl,
              selectedBoard,
              cur.files,
              targetPortPath,
              cur.sketchName
            );
            if (!resp.success && resp.missingCore && nativeCliReady) {
              const neededCore = resp.missingCore;
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  missingCore: neededCore,
                  progress: {
                    phase: 'SYNC',
                    pct: 35,
                    message: `Core ${neededCore} belum dipasang — memasang automatik sebelum upload...`,
                  },
                  logs: [...s.hardware.logs, `Auto-pasang core ${neededCore}...`],
                },
              }));
              const coreRes = await installBoardCoreViaElectron(neededCore);
              if (!coreRes.success) {
                throw new Error(coreRes.stderr || `Gagal memasang core ${neededCore}.`);
              }
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  missingCore: null,
                  installedCores:
                    coreRes.installedCores && coreRes.installedCores.length > 0
                      ? coreRes.installedCores
                      : Array.from(new Set([...s.hardware.installedCores, neededCore])),
                  progress: {
                    phase: 'WRITE',
                    pct: 65,
                    message: `Core ${neededCore} siap! Memuat naik ke ${targetPortPath}...`,
                  },
                  logs: [...s.hardware.logs, `Core ${neededCore} siap. Menyambung muat naik...`],
                },
              }));
              const retry = await uploadViaNativeOrBridge(
                cur.hardware.bridgeUrl,
                selectedBoard,
                cur.files,
                targetPortPath,
                cur.sketchName
              );
              resp = retry.resp;
            }
            if (!resp.success) {
              const failStats = resp.cacheStats
                ? recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1)
                : undefined;
              if (resp.missingCore || failStats) {
                setState((s) => ({
                  ...s,
                  hardware: {
                    ...s.hardware,
                    missingCore: resp.missingCore ?? s.hardware.missingCore,
                    buildCacheStats: failStats ?? s.hardware.buildCacheStats,
                  },
                }));
              }
              throw new Error(resp.stderr || 'Muat naik gagal.');
            }
            const uploadedBin = resp.binBase64 ? decodeBase64Bytes(resp.binBase64) : null;
            const uploadCacheStats = resp.cacheStats
              ? recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1)
              : undefined;
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                isBusy: false,
                missingCore: null,
                compiledHex: resp.hex ?? s.hardware.compiledHex,
                compiledBin: uploadedBin ?? s.hardware.compiledBin,
                espFlashOffset: resp.binOffset ?? s.hardware.espFlashOffset,
                customFileName: resp.fileName ?? s.hardware.customFileName,
                buildCacheStats: uploadCacheStats ?? s.hardware.buildCacheStats,
                progress: { phase: 'DONE', pct: 100, message: `Muat naik ke ${targetPortPath} selesai!` },
                logs: [...s.hardware.logs, resp.stdout || `Upload OK -> ${targetPortPath}`],
              },
            }));
            void refreshHardwareDiagnostics();
            uploadOk = true;
            return;
          }

          let hex = cur.hardware.compiledHex;
          let bin = cur.hardware.compiledBin;
          let offset = cur.hardware.espFlashOffset;

          if (cur.hardware.firmwareSource === 'BRIDGE' && !hex && !bin) {
            let { resp } = await compileViaNativeOrBridge(
              cur.hardware.bridgeUrl,
              selectedBoard,
              cur.files,
              cur.sketchName
            );
            if (!resp.success && resp.missingCore && nativeCliReady) {
              const neededCore = resp.missingCore;
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  missingCore: neededCore,
                  progress: {
                    phase: 'SYNC',
                    pct: 35,
                    message: `Core ${neededCore} belum dipasang — memasang automatik sekarang...`,
                  },
                  logs: [...s.hardware.logs, `Auto-pasang core ${neededCore}...`],
                },
              }));
              const coreRes = await installBoardCoreViaElectron(neededCore);
              if (!coreRes.success) {
                throw new Error(coreRes.stderr || `Gagal memasang core ${neededCore}.`);
              }
              const retry = await compileViaNativeOrBridge(
                cur.hardware.bridgeUrl,
                selectedBoard,
                cur.files,
                cur.sketchName
              );
              resp = retry.resp;
            }
            if (!resp.success) {
              if (resp.missingCore) {
                setState((s) => ({
                  ...s,
                  hardware: { ...s.hardware, missingCore: resp.missingCore ?? null },
                }));
              }
              throw new Error(resp.stderr || 'Kompilasi gagal.');
            }
            hex = resp.hex ?? null;
            bin = resp.binBase64 ? decodeBase64Bytes(resp.binBase64) : null;
            offset = resp.binOffset ?? offset;
          }

          let port =
            activeUsbPortRef.current ??
            getWebSerialPortById(cur.hardware.selectedUsbPortId);
          if (!port) {
            const picked = await requestAndRegisterUsbSerialPort(selectedBrief?.portPath || cur.hardware.bridgePort);
            port = picked.port;
            activeUsbPortRef.current = port;
          }

          if (hex) {
            const parsed = parseIntelHex(hex);
            await flashAvrStk500v1WebSerial(port, parsed, cur.hardware.uploadBaud, (progress) =>
              setState((s) => ({ ...s, hardware: { ...s.hardware, progress } }))
            );
          } else if (bin) {
            await flashEspSlipWebSerial(port, bin, offset, (progress) =>
              setState((s) => ({ ...s, hardware: { ...s.hardware, progress } }))
            );
          } else {
            throw new Error('Tiada firmware .hex atau .bin. Tekan Compile dahulu atau muatkan fail .hex/.bin.');
          }
          setState((s) => ({ ...s, hardware: { ...s.hardware, isBusy: false } }));
          uploadOk = true;
        } catch (err) {
          tactileAudioEngine.playErrorAlert();
          const msg = err instanceof Error ? err.message : String(err);
          const diag = diagnoseBuildOrUploadFailure(msg, { stage: 'UPLOAD', fqbn: selectedBoard.fqbn });
          setLastFailureDiagnosis(diag);
          pushRecoveryLog('UPLOAD', 'ERROR', `${diag.titleMs}: ${msg.slice(0, 140)}`);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              progress: { phase: 'ERROR', pct: 0, message: msg },
              logs: [...s.hardware.logs, `ERR: ${msg}`],
            },
          }));
        } finally {
          if (uploadOk) {
            tactileAudioEngine.playCompileSuccess();
            setLastFailureDiagnosis(null);
            pushRecoveryLog('UPLOAD', 'OK', `Muat naik berjaya ke ${selectedBoard.name}.`);
          }
          if (uploadOk && prevMonitor.wasConnected) {
            reconnectMonitorAfterUpload(prevMonitor);
          }
        }
      },
      runVerifyCompileAndUpload: async () => {
        setLastFailureDiagnosis(null);
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            isBusy: true,
            missingCore: null,
            progress: { phase: 'SYNC', pct: 10, message: `1/3 Menyemak kod untuk ${selectedBoard.name}...` },
            logs: [...s.hardware.logs, `[1/3 Semak] Memulakan semakan kod (${selectedBoard.name})...`],
          },
        }));

        const verifyRes = verifyCodeWithOptions(true);
        if (!verifyRes.success) {
          tactileAudioEngine.playErrorAlert();
          const errMsg = verifyRes.errors[0]?.message ?? 'Terdapat ralat sintaks dalam kod.';
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              verifySnapshot: `${verifyRes.errors.length} error(s)`,
              progress: { phase: 'ERROR', pct: 0, message: `Semak gagal: ${errMsg}` },
              logs: [...s.hardware.logs, `ERR Semak: ${errMsg}`],
            },
          }));
          return;
        }

        const prevMonitor = await disconnectMonitorForUpload();
        let uploadOk = false;
        const cur = stateRef.current;
        const selectedBrief = cur.hardware.usbDevices.find((d) => d.id === cur.hardware.selectedUsbPortId);
        const nativeCliReady = await hasNativeElectronCli();
        const targetPortPath = selectedBrief?.portPath || cur.hardware.bridgePort;

        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            verifySnapshot: `OK (${verifyRes.flashBytes} B)`,
            progress: { phase: 'CONNECTING', pct: 35, message: `2/3 Mengompil kod (${selectedBoard.fqbn})...` },
            logs: [...s.hardware.logs, `[2/3 Compile] Mengompil untuk ${selectedBoard.fqbn}...`],
          },
        }));

        try {
          if (nativeCliReady && selectedBrief?.source === 'ELECTRON_OS' && targetPortPath) {
            let { resp } = await uploadViaNativeOrBridge(
              cur.hardware.bridgeUrl,
              selectedBoard,
              cur.files,
              targetPortPath,
              cur.sketchName
            );
            if (!resp.success && resp.missingCore) {
              const neededCore = resp.missingCore;
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  missingCore: neededCore,
                  progress: {
                    phase: 'SYNC',
                    pct: 40,
                    message: `Core ${neededCore} belum dipasang — memasang automatik sekarang...`,
                  },
                  logs: [...s.hardware.logs, `Auto-pasang core ${neededCore}...`],
                },
              }));
              const coreRes = await installBoardCoreViaElectron(neededCore);
              if (!coreRes.success) {
                throw new Error(coreRes.stderr || `Gagal memasang core ${neededCore}.`);
              }
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  missingCore: null,
                  installedCores:
                    coreRes.installedCores && coreRes.installedCores.length > 0
                      ? coreRes.installedCores
                      : Array.from(new Set([...s.hardware.installedCores, neededCore])),
                  progress: {
                    phase: 'WRITE',
                    pct: 70,
                    message: `Core ${neededCore} siap! Compile & Upload ke ${selectedBrief.label}...`,
                  },
                  logs: [...s.hardware.logs, `Core ${neededCore} siap. Compile & Upload semula...`],
                },
              }));
              const retry = await uploadViaNativeOrBridge(
                cur.hardware.bridgeUrl,
                selectedBoard,
                cur.files,
                targetPortPath,
                cur.sketchName
              );
              resp = retry.resp;
            }
            if (!resp.success) {
              const failStats = resp.cacheStats
                ? recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1)
                : undefined;
              if (resp.missingCore || failStats) {
                setState((s) => ({
                  ...s,
                  hardware: {
                    ...s.hardware,
                    missingCore: resp.missingCore ?? s.hardware.missingCore,
                    buildCacheStats: failStats ?? s.hardware.buildCacheStats,
                  },
                }));
              }
              throw new Error(resp.stderr || 'Compile/Upload arduino-cli gagal.');
            }
            const uploadedBin = resp.binBase64 ? decodeBase64Bytes(resp.binBase64) : null;
            const uploadCacheStats = resp.cacheStats
              ? recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1)
              : undefined;
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                isBusy: false,
                missingCore: null,
                compiledHex: resp.hex ?? s.hardware.compiledHex,
                compiledBin: uploadedBin ?? s.hardware.compiledBin,
                espFlashOffset: resp.binOffset ?? s.hardware.espFlashOffset,
                customFileName: resp.fileName ?? s.hardware.customFileName,
                buildCacheStats: uploadCacheStats ?? s.hardware.buildCacheStats,
                progress: { phase: 'DONE', pct: 100, message: `Selesai! Dimuat naik ke ${selectedBrief.label}` },
                logs: [...s.hardware.logs, `[3/3 Upload OK] ${resp.stdout || targetPortPath}`],
              },
            }));
            void refreshHardwareDiagnostics();
            uploadOk = true;
            return;
          }

          let hex = cur.hardware.compiledHex;
          let bin = cur.hardware.compiledBin;
          let offset = cur.hardware.espFlashOffset;

          if (!hex && !bin) {
            let { resp, via } = await compileViaNativeOrBridge(
              cur.hardware.bridgeUrl,
              selectedBoard,
              cur.files,
              cur.sketchName
            );
            if (!resp.success && resp.missingCore && nativeCliReady) {
              const neededCore = resp.missingCore;
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  missingCore: neededCore,
                  progress: {
                    phase: 'SYNC',
                    pct: 40,
                    message: `Core ${neededCore} belum dipasang — memasang automatik sekarang...`,
                  },
                  logs: [...s.hardware.logs, `Auto-pasang core ${neededCore}...`],
                },
              }));
              const coreRes = await installBoardCoreViaElectron(neededCore);
              if (!coreRes.success) {
                throw new Error(coreRes.stderr || `Gagal memasang core ${neededCore}.`);
              }
              const retry = await compileViaNativeOrBridge(
                cur.hardware.bridgeUrl,
                selectedBoard,
                cur.files,
                cur.sketchName
              );
              resp = retry.resp;
              via = retry.via;
            }
            if (!resp.success) {
              const bridgeOnline = Boolean(cur.hardware.bridgeOnline);
              if (!nativeCliReady && !bridgeOnline) {
                const offline = buildOfflineFirmwareArtifacts({
                  board: selectedBoard,
                  files: cur.files,
                  sketchName: cur.sketchName,
                  compileResult: verifyRes,
                });
                hex = offline.hex;
                bin = offline.bin;
                offset = offline.flashOffset;
                const offStats = recordBuildCacheStats('SIM', selectedBoard.fqbn, null, cur.files.length, 45);
                setState((s) => ({
                  ...s,
                  hardware: {
                    ...s.hardware,
                    compiledHex: hex,
                    compiledBin: bin,
                    espFlashOffset: offset,
                    customFileName: offline.fileName,
                    buildCacheStats: offStats,
                    progress: { phase: 'WRITE', pct: 60, message: `3/3 Memuat naik firmware luar talian (${offline.fileName})...` },
                    logs: [...s.hardware.logs, `[3/3 Upload] Firmware luar talian (${offline.fileName}, ${offline.flashBytes} B) siap.`],
                  },
                }));
              } else {
                const failStats = resp.cacheStats
                  ? recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1)
                  : undefined;
                if (resp.missingCore || failStats) {
                  setState((s) => ({
                    ...s,
                    hardware: {
                      ...s.hardware,
                      missingCore: resp.missingCore ?? s.hardware.missingCore,
                      buildCacheStats: failStats ?? s.hardware.buildCacheStats,
                    },
                  }));
                }
                throw new Error(resp.stderr || 'Kompilasi gagal.');
              }
            } else {
              hex = resp.hex ?? null;
              bin = resp.binBase64 ? decodeBase64Bytes(resp.binBase64) : null;
              offset = resp.binOffset ?? offset;
              const compileStats = recordBuildCacheStats('CLI', selectedBoard.fqbn, resp.cacheStats, cur.files.length, 1);
              setState((s) => ({
                ...s,
                hardware: {
                  ...s.hardware,
                  compiledHex: hex,
                  compiledBin: bin,
                  espFlashOffset: offset,
                  customFileName: resp.fileName ?? null,
                  buildCacheStats: compileStats,
                  progress: { phase: 'WRITE', pct: 60, message: `3/3 Memuat naik firmware (${via === 'ELECTRON_CLI' ? 'arduino-cli' : 'Bridge'})...` },
                  logs: [...s.hardware.logs, `[3/3 Upload] Firmware siap (${resp.fileName ?? 'hex/bin'}). Menghantar ke board...`],
                },
              }));
            }
          }

          if (cur.hardware.firmwareSource === 'BRIDGE_DIRECT' && targetPortPath) {
            const { resp } = await uploadViaNativeOrBridge(
              cur.hardware.bridgeUrl,
              selectedBoard,
              cur.files,
              targetPortPath,
              cur.sketchName
            );
            if (!resp.success) throw new Error(resp.stderr || 'Upload Bridge gagal.');
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                isBusy: false,
                progress: { phase: 'DONE', pct: 100, message: `Selesai! Dimuat naik ke ${targetPortPath}` },
                logs: [...s.hardware.logs, resp.stdout || `Upload OK -> ${targetPortPath}`],
              },
            }));
            uploadOk = true;
            return;
          }

          let port =
            activeUsbPortRef.current ??
            getWebSerialPortById(stateRef.current.hardware.selectedUsbPortId);
          if (!port) {
            const picked = await requestAndRegisterUsbSerialPort(selectedBrief?.portPath || cur.hardware.bridgePort);
            port = picked.port;
            activeUsbPortRef.current = port;
          }

          if (hex) {
            const parsed = parseIntelHex(hex);
            await flashAvrStk500v1WebSerial(port, parsed, stateRef.current.hardware.uploadBaud, (progress) =>
              setState((s) => ({ ...s, hardware: { ...s.hardware, progress } }))
            );
          } else if (bin) {
            await flashEspSlipWebSerial(port, bin, offset, (progress) =>
              setState((s) => ({ ...s, hardware: { ...s.hardware, progress } }))
            );
          } else {
            throw new Error('Tiada output .hex/.bin terhasil selepas compile.');
          }

          setState((s) => ({ ...s, hardware: { ...s.hardware, isBusy: false } }));
          uploadOk = true;
        } catch (err) {
          tactileAudioEngine.playErrorAlert();
          const msg = err instanceof Error ? err.message : String(err);
          const diag = diagnoseBuildOrUploadFailure(msg, { stage: 'UPLOAD', fqbn: selectedBoard.fqbn });
          setLastFailureDiagnosis(diag);
          pushRecoveryLog('UPLOAD', 'ERROR', `${diag.titleMs}: ${msg.slice(0, 140)}`);
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: false,
              progress: { phase: 'ERROR', pct: 0, message: msg },
              logs: [...s.hardware.logs, `ERR: ${msg}`],
            },
          }));
        } finally {
          if (uploadOk) {
            tactileAudioEngine.playCompileSuccess();
            setLastFailureDiagnosis(null);
            pushRecoveryLog('UPLOAD', 'OK', `Semak + Compile + Upload selesai untuk ${selectedBoard.name}.`);
          }
          if (uploadOk && prevMonitor.wasConnected) {
            reconnectMonitorAfterUpload(prevMonitor);
          }
        }
      },
      clearBuildCache: async () => {
        const isMs = stateRef.current.lang === 'ms';
        try {
          await repairLibrariesViaElectron();
          const res = await clearBuildCacheViaElectron();
          verifyCacheRef.current = {
            boardId: '',
            libsKey: '',
            fileHashes: {},
            fullKey: '',
            result: null,
          };
          buildCacheSessionRef.current = { hits: 0, misses: 0 };
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              compiledHex: null,
              compiledBin: null,
              customFileName: null,
              verifySnapshot: '',
              buildCacheStats: null,
              progress: {
                phase: 'DONE',
                pct: 100,
                message: isMs ? 'Cache build berjaya dibersihkan.' : 'Build cache cleared successfully.',
              },
              logs: [
                ...s.hardware.logs,
                res.message || (isMs ? 'Cache build berjaya dibersihkan.' : 'Build cache cleared.'),
              ],
            },
          }));
          showToast(
            isMs
              ? `Cache build berjaya dibersihkan${res.clearedPath ? ' (build-cache)' : ''}!`
              : 'Build cache cleared successfully!'
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast(isMs ? `Gagal membersihkan cache build: ${msg}` : `Failed to clear build cache: ${msg}`);
        }
      },
      exportFirmwareDownload: (format = 'auto') => {
        const cur = stateRef.current;
        const hw = cur.hardware;
        const isMs = cur.lang === 'ms';
        const baseName = sanitizeSketchFolderName(cur.sketchName, 'MicroControlSim_Firmware');
        let blob: Blob;
        let name: string;

        if (format === 'hex') {
          if (!hw.compiledHex) {
            showToast(
              isMs
                ? 'Tiada fail .hex hasil compile lagi. Sila tekan "2. Compile" dahulu.'
                : 'No compiled .hex file yet. Run "2. Compile" first.'
            );
            return;
          }
          blob = new Blob([hw.compiledHex], { type: 'text/plain' });
          name = `${baseName}.hex`;
        } else if (format === 'bin') {
          if (!hw.compiledBin) {
            showToast(
              isMs
                ? 'Tiada fail .bin hasil compile lagi. Sila tekan "2. Compile" dahulu.'
                : 'No compiled .bin file yet. Run "2. Compile" first.'
            );
            return;
          }
          blob = new Blob([new Uint8Array(hw.compiledBin)], { type: 'application/octet-stream' });
          name = `${baseName}.bin`;
        } else if (hw.compiledHex && hw.customFileName?.toLowerCase().endsWith('.hex')) {
          blob = new Blob([hw.compiledHex], { type: 'text/plain' });
          name = `${baseName}.hex`;
        } else if (hw.compiledBin) {
          const isRp = selectedBoard.family === 'rp2040' || selectedBoard.id.includes('pico');
          const alreadyUf2 =
            (hw.compiledBin.length >= 4 &&
              hw.compiledBin[0] === 0x55 &&
              hw.compiledBin[1] === 0x46 &&
              hw.compiledBin[2] === 0x32 &&
              hw.compiledBin[3] === 0x0a) ||
            Boolean(hw.customFileName?.toLowerCase().endsWith('.uf2'));
          const bytes = isRp && !alreadyUf2 ? buildRp2040Uf2(hw.compiledBin) : hw.compiledBin;
          blob = new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' });
          name = isRp || alreadyUf2 ? `${baseName}.uf2` : `${baseName}.bin`;
        } else {
          const hexText = hw.compiledHex || getDiagnosticBlinkHex(selectedBoard);
          blob = new Blob([hexText], { type: 'text/plain' });
          name = `${baseName}.hex`;
        }
        void saveOrShareExportedBlob({
          fileName: name,
          blob,
          mimeType: name.endsWith('.hex') ? 'text/plain' : 'application/octet-stream',
        }).then((saved) => {
          if (saved.ok) {
            showToast(
              isMs
                ? `Firmware dimuat turun: ${saved.publicPath || name}`
                : `Firmware downloaded: ${saved.publicPath || name}`
            );
          } else if (saved.error) {
            showToast(saved.error);
          }
        });
      },

      smartAudit,
      detectedHardwareProfile,
      validationReport,
      lastFailureDiagnosis,
      codeBackups,
      lastAutoRepairReport,
      buildRecoveryLogs,
      autoRepairBusy,

      runSmartAuditAndCompile: () => {
        const cur = stateRef.current;
        const res = verifyCode();
        const audit = runSmartCompileAudit({
          files: cur.files,
          board: selectedBoard,
          boards: cur.boards,
          libraries: cur.libraries,
          registryEntries: registryEntriesRef.current,
          lang: cur.lang,
        });
        pushRecoveryLog(
          'VERIFY',
          audit.errorCount === 0 ? 'OK' : 'WARN',
          `Smart Audit (${selectedBoard.name}): ${audit.errorCount} ralat, ${audit.warningCount} amaran, Flash ${res.flashBytes} B.`
        );
        void refreshHardwareDiagnostics();
        return audit;
      },

      runAutoRepairLoop: async () => {
        setAutoRepairBusy(true);
        try {
          const cur = stateRef.current;
          const res = await runIterativeAutoRepairAndVerify({
            initialFiles: cur.files,
            board: selectedBoard,
            boards: cur.boards,
            libraries: cur.libraries,
            registryEntries: registryEntriesRef.current,
            lang: cur.lang,
            onInstallHeaderOrDep: async ({ missingHeader, libName }) => {
              const latestLibs = stateRef.current.libraries;
              const match = missingHeader
                ? findLibraryForHeader(missingHeader, latestLibs)
                : latestLibs.find((l) => l.name.toLowerCase() === (libName || '').toLowerCase());
              if (match) {
                const updated = latestLibs.map((l) =>
                  l.id === match.id ? { ...l, installed: true } : l
                );
                setState((s) => ({ ...s, libraries: updated }));
                await resolveDependenciesForLib(match);
                return { installedName: match.name, updatedLibraries: stateRef.current.libraries };
              }
              const regMatch = registryEntriesRef.current.find(
                (r) =>
                  (missingHeader && r.headers.some((h) => matchesLibraryHeader([h], missingHeader))) ||
                  (libName && r.name.toLowerCase() === libName.toLowerCase())
              );
              if (regMatch) {
                const installRes = await installRegistryEntryInternal(regMatch);
                if (installRes.ok) {
                  return { installedName: regMatch.name, updatedLibraries: stateRef.current.libraries };
                }
              }
              return { installedName: null, updatedLibraries: stateRef.current.libraries };
            },
          });

          if (res.backup) {
            setCodeBackups((prev) => [res.backup!, ...prev].slice(0, 5));
          }
          const filesChanged = res.finalFiles.some(
            (f, idx) => f.content !== cur.files[idx]?.content
          );
          if (filesChanged) {
            setState((s) => ({
              ...s,
              files: res.finalFiles,
              compileResult: res.finalAudit.compileResult,
              hasUnsaved: true,
            }));
          } else {
            setState((s) => ({
              ...s,
              compileResult: res.finalAudit.compileResult,
            }));
          }

          setLastAutoRepairReport(res.report);
          for (const line of res.report.stepLogs) {
            pushRecoveryLog(
              'RECOVERY',
              res.report.verifiedClean ? 'FIXED' : 'WARN',
              line
            );
          }

          const isMs = cur.lang === 'ms';
          if (res.report.verifiedClean) {
            tactileAudioEngine.playCompileSuccess();
            showToast(
              isMs
                ? `Auto Repair selesai (${res.report.repairedCount} pembaikan, backup disimpan) & verifikasi lulus!`
                : `Auto Repair complete (${res.report.repairedCount} fixes, backup saved) & verified clean!`
            );
          } else if (res.report.userActionRequired.length > 0) {
            tactileAudioEngine.playErrorAlert();
            showToast(
              isMs
                ? `${res.report.repairedCount} isu dibaiki. ${res.report.userActionRequired.length} isu perlukan tindakan/pengesahan anda.`
                : `${res.report.repairedCount} fixed. ${res.report.userActionRequired.length} issue(s) need your confirmation.`
            );
          } else if (res.finalAudit.errorCount > 0) {
            tactileAudioEngine.playErrorAlert();
          }
          return res.report;
        } finally {
          setAutoRepairBusy(false);
        }
      },

      applySingleSmartFix: async (item, allowLogicChange = false) => {
        const cur = stateRef.current;
        const isMs = cur.lang === 'ms';

        if (item.actionType === 'INSTALL_LIBRARY') {
          if (item.missingHeader) {
            const existing = findLibraryForHeader(item.missingHeader, cur.libraries);
            if (existing) {
              setState((s) => ({
                ...s,
                libraries: s.libraries.map((l) =>
                  l.id === existing.id ? { ...l, installed: true } : l
                ),
              }));
              await resolveDependenciesForLib(existing);
            } else {
              const regMatch = registryEntriesRef.current.find((r) =>
                r.headers.some((h) => matchesLibraryHeader([h], item.missingHeader!))
              );
              if (regMatch) {
                await installRegistryEntryInternal(regMatch);
              }
            }
            pushRecoveryLog('DEPS', 'FIXED', `Dipasang library untuk ${item.missingHeader}.`);
            verifyCode();
            return true;
          }
          await resolveDependenciesForLib(
            cur.libraries.find((l) => l.name.toLowerCase() === (item.suggestedLibName || '').toLowerCase()) ??
              cur.libraries[0]
          );
          verifyCode();
          return true;
        }

        if (item.actionType === 'SWITCH_BOARD' && item.targetBoardId) {
          const targetBoard = cur.boards.find((b) => b.id === item.targetBoardId);
          if (targetBoard) {
            setState((s) => ({
              ...s,
              selectedBoardId: targetBoard.id,
              hasUnsaved: true,
            }));
            pushRecoveryLog('VERIFY', 'FIXED', `Board ditukar kepada ${targetBoard.name}.`);
            showToast(
              isMs ? `Board ditukar kepada ${targetBoard.name}.` : `Switched board to ${targetBoard.name}.`
            );
            return true;
          }
        }

        if (item.actionType === 'CLEAR_CACHE_RETRY') {
          await clearBuildCacheViaElectron();
          pushRecoveryLog('RECOVERY', 'FIXED', 'Cache binaan dibersihkan.');
          verifyCode();
          return true;
        }

        if (item.actionType === 'INSTALL_CORE') {
          const coreId = resolveBoardCoreId(selectedBoard);
          await installBoardCoreViaElectron(coreId);
          void refreshHardwareDiagnostics();
          return true;
        }

        if (item.actionType === 'REPAIR_CIRCUIT') {
          setState((s) => {
            const repaired = s.components.map((c) => ({
              ...c,
              runtimeState: { ...c.runtimeState, damaged: false, overheated: false, faultReason: null, temperatureC: 25 },
            }));
            const nl = solveCircuitNetlist(selectedBoard, repaired, s.definitions, s.wires, s.pinStates);
            return { ...s, components: repaired, netlist: nl };
          });
          pushRecoveryLog('VALIDATE', 'FIXED', 'Komponen litar dipulihkan dan disejukkan.');
          return true;
        }

        if (item.autoFix) {
          if (item.requiresLogicApproval && !allowLogicChange) {
            showToast(
              isMs
                ? 'Pembaikan ini mengubah logik program — sahkan dengan butang Sahkan Ubah Logik.'
                : 'This fix alters program logic — confirm explicitly to apply.'
            );
            return false;
          }
          const backup = createCodeSnapshotBackup(
            cur.files,
            `Backup sebelum baiki ${item.file}:${item.line}`,
            `Backup before fixing ${item.file}:${item.line}`
          );
          const nextFiles = applySmartAutoFixToFiles(cur.files, item.autoFix);
          if (!allowLogicChange) {
            const guard = verifyLogicPreservation({
              beforeFiles: cur.files,
              afterFiles: nextFiles,
              board: selectedBoard,
              libraries: cur.libraries,
            });
            if (!guard.preserved) {
              showToast(isMs ? guard.reasonMs : guard.reasonEn);
              return false;
            }
          }
          setCodeBackups((prev) => [backup, ...prev].slice(0, 5));
          const compiled = compileArduinoSketch(nextFiles, selectedBoard, cur.libraries);
          setState((s) => ({
            ...s,
            files: nextFiles,
            compileResult: compiled,
            hasUnsaved: true,
          }));
          pushRecoveryLog('RECOVERY', 'FIXED', `Dibaiki ${item.file}:${item.line} (${item.titleMs}).`);
          showToast(isMs ? `Dibaiki + backup asal disimpan.` : `Applied fix + backup saved.`);
          return true;
        }

        return false;
      },

      createCodeBackupSnapshot: (reasonMs, reasonEn) => {
        const cur = stateRef.current;
        const backup = createCodeSnapshotBackup(
          cur.files,
          reasonMs,
          reasonEn || reasonMs
        );
        setCodeBackups((prev) => [backup, ...prev].slice(0, 8));
        pushRecoveryLog('RECOVERY', 'OK', reasonMs);
        return backup;
      },

      restoreCodeBackup: (backupId) => {
        const cur = stateRef.current;
        const target = backupId
          ? codeBackups.find((b) => b.id === backupId)
          : codeBackups[0];
        if (!target) return false;
        const compiled = compileArduinoSketch(target.files, selectedBoard, cur.libraries);
        setState((s) => ({
          ...s,
          files: target.files.map((f) => ({ ...f })),
          compileResult: compiled,
          hasUnsaved: true,
        }));
        pushRecoveryLog('RECOVERY', 'OK', `Kod dipulihkan dari backup (${new Date(target.createdAt).toLocaleTimeString()}).`);
        showToast(
          cur.lang === 'ms'
            ? 'Kod asal berjaya dipulihkan daripada backup!'
            : 'Original code restored from backup!'
        );
        return true;
      },

      applyDetectedHardwareProfile: () => {
        const cur = stateRef.current;
        const profile = detectedHardwareProfile;
        // Preserve manual selectedBoardId — only tune upload baud / offset / COM path for the active board
        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            uploadBaud: profile.recommendedBaud,
            espFlashOffset: profile.espFlashOffset,
            bridgePort: profile.portPath || s.hardware.bridgePort,
          },
        }));
        pushRecoveryLog(
          'VALIDATE',
          'FIXED',
          `Tetapan port COM dikemas kini untuk board manual (${selectedBoard.name}): ${profile.recommendedBaud} baud.`
        );
        showToast(
          cur.lang === 'ms'
            ? `Tetapan COM digunakan (${profile.recommendedBaud} baud). Pemilihan board kekal manual: ${selectedBoard.name}`
            : `COM port settings applied (${profile.recommendedBaud} baud). Board remains manual: ${selectedBoard.name}`
        );
      },

      runBuildRecoveryAndRetry: async (target = 'compile') => {
        const diag = lastFailureDiagnosis;
        pushRecoveryLog('RECOVERY', 'WARN', `Memulakan Build Recovery (${diag?.code ?? 'CLEAN_RETRY'})...`);

        if (diag?.code === 'MISSING_CORE' || diag?.recoveryAction === 'INSTALL_CORE_RETRY') {
          const core = diag.missingCore || resolveBoardCoreId(selectedBoard);
          await installBoardCoreViaElectron(core);
        } else if (diag?.code === 'MISSING_HEADER' || diag?.code === 'SYNTAX_ERROR') {
          // Run full iterative repair + dependency resolution first
          const latest = await runIterativeAutoRepairAndVerify({
            initialFiles: stateRef.current.files,
            board: selectedBoard,
            boards: stateRef.current.boards,
            libraries: stateRef.current.libraries,
            registryEntries: registryEntriesRef.current,
            lang: stateRef.current.lang,
            onInstallHeaderOrDep: async ({ missingHeader, libName }) => {
              const latestLibs = stateRef.current.libraries;
              const match = missingHeader
                ? findLibraryForHeader(missingHeader, latestLibs)
                : latestLibs.find((l) => l.name.toLowerCase() === (libName || '').toLowerCase());
              if (match) {
                const updated = latestLibs.map((l) =>
                  l.id === match.id ? { ...l, installed: true } : l
                );
                setState((s) => ({ ...s, libraries: updated }));
                await resolveDependenciesForLib(match);
                return { installedName: match.name, updatedLibraries: stateRef.current.libraries };
              }
              const regMatch = registryEntriesRef.current.find(
                (r) =>
                  (missingHeader && r.headers.some((h) => matchesLibraryHeader([h], missingHeader))) ||
                  (libName && r.name.toLowerCase() === libName.toLowerCase())
              );
              if (regMatch) {
                const installRes = await installRegistryEntryInternal(regMatch);
                if (installRes.ok) {
                  return { installedName: regMatch.name, updatedLibraries: stateRef.current.libraries };
                }
              }
              return { installedName: null, updatedLibraries: stateRef.current.libraries };
            },
          });
          if (latest.backup) {
            setCodeBackups((prev) => [latest.backup!, ...prev].slice(0, 5));
          }
          setState((s) => ({ ...s, files: latest.finalFiles, compileResult: latest.finalAudit.compileResult }));
        } else if (diag?.code === 'ESP_SYNC_TIMEOUT' || diag?.code === 'AVR_STK500_SYNC') {
          // Lower baud rate for noisy CH340/USB-UART clones before retrying upload
          const fallbackBaud =
            selectedBoard.id === 'nano' ? 57600 : 115200;
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              uploadBaud: fallbackBaud,
              logs: [...s.hardware.logs, `[Build Recovery] Menurunkan baud kepada ${fallbackBaud} sebelum cuba semula...`],
            },
          }));
        }

        // Always repair broken library layouts & clear stale compile cache before retry
        await repairLibrariesViaElectron();
        await clearBuildCacheViaElectron();
        verifyCacheRef.current = {
          boardId: '',
          libsKey: '',
          fileHashes: {},
          fullKey: '',
          result: null,
        };
        setLastFailureDiagnosis(null);

        if (target === 'upload') {
          await refreshHardwareDiagnostics();
          // Re-verify & retry compile/upload via bridge/native path
          const cur = stateRef.current;
          const selectedBrief = cur.hardware.usbDevices.find((d) => d.id === cur.hardware.selectedUsbPortId);
          const targetPortPath = selectedBrief?.portPath || cur.hardware.bridgePort;
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: true,
              progress: { phase: 'CONNECTING', pct: 40, message: `Build Recovery: Mencuba semula muat naik (${targetPortPath})...` },
              logs: [...s.hardware.logs, `[Build Recovery] Mencuba semula muat naik...`],
            },
          }));
          try {
            const { resp } = await uploadViaNativeOrBridge(
              cur.hardware.bridgeUrl,
              selectedBoard,
              cur.files,
              targetPortPath,
              cur.sketchName
            );
            if (!resp.success) throw new Error(resp.stderr || 'Retry muat naik gagal.');
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                isBusy: false,
                progress: { phase: 'DONE', pct: 100, message: `Build Recovery berjaya! Dimuat naik ke ${targetPortPath}.` },
                logs: [...s.hardware.logs, `[Build Recovery OK] ${resp.stdout || targetPortPath}`],
              },
            }));
            pushRecoveryLog('UPLOAD', 'FIXED', `Build Recovery + Upload berjaya ke ${targetPortPath}.`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            setLastFailureDiagnosis(diagnoseBuildOrUploadFailure(msg, { stage: 'UPLOAD', fqbn: selectedBoard.fqbn, port: targetPortPath }));
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                isBusy: false,
                progress: { phase: 'ERROR', pct: 0, message: msg },
                logs: [...s.hardware.logs, `[Build Recovery ERR] ${msg}`],
              },
            }));
          }
          return;
        }

        // Compile retry (re-run native arduino-cli compile if Hardware Upload dialog / CLI is active)
        const verifyRes = verifyCode();
        if (!verifyRes.success) {
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              verifySnapshot: `${verifyRes.errors.length} error(s)`,
              progress: { phase: 'ERROR', pct: 0, message: verifyRes.errors[0]?.message || 'Semak gagal.' },
            },
          }));
          pushRecoveryLog('COMPILE', 'ERROR', `Build Recovery mendapati ralat baki: ${verifyRes.errors[0]?.message || ''}`);
          return;
        }

        const curAfterVerify = stateRef.current;
        const nativeOrBridgeActive =
          curAfterVerify.showHardwareUpload &&
          ((await hasNativeElectronCli()) || Boolean(curAfterVerify.hardware.bridgeOnline));

        if (nativeOrBridgeActive) {
          setState((s) => ({
            ...s,
            hardware: {
              ...s.hardware,
              isBusy: true,
              verifySnapshot: `OK (${verifyRes.flashBytes} B)`,
              progress: {
                phase: 'CONNECTING',
                pct: 35,
                message: `Build Recovery: Mengompil semula ${selectedBoard.name} (${selectedBoard.fqbn})...`,
              },
              logs: [...s.hardware.logs, `[Build Recovery] Library & cache dibersihkan. Mengompil semula...`],
            },
          }));
          try {
            const { resp, via } = await compileViaNativeOrBridge(
              curAfterVerify.hardware.bridgeUrl,
              selectedBoard,
              curAfterVerify.files,
              curAfterVerify.sketchName
            );
            if (!resp.success) {
              throw new Error(resp.stderr || 'Compile semula gagal.');
            }
            const hex = resp.hex ?? null;
            const bin = resp.binBase64 ? decodeBase64Bytes(resp.binBase64) : null;
            const fname = resp.fileName || (bin ? `${selectedBoard.id}.bin` : `${selectedBoard.id}.hex`);
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                isBusy: false,
                missingCore: null,
                compiledHex: hex,
                compiledBin: bin,
                espFlashOffset: resp.binOffset ?? s.hardware.espFlashOffset,
                customFileName: fname,
                progress: {
                  phase: 'DONE',
                  pct: 100,
                  message: `Build Recovery berjaya (${via}): ${fname}`,
                },
                logs: [...s.hardware.logs, `[Build Recovery OK] ${fname} sedia dimuat naik.`],
              },
            }));
            pushRecoveryLog('COMPILE', 'FIXED', `Build Recovery + Compile berjaya (${fname}).`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            setLastFailureDiagnosis(diagnoseBuildOrUploadFailure(msg, { stage: 'COMPILE', fqbn: selectedBoard.fqbn }));
            setState((s) => ({
              ...s,
              hardware: {
                ...s.hardware,
                isBusy: false,
                progress: { phase: 'ERROR', pct: 0, message: msg },
                logs: [...s.hardware.logs, `[Build Recovery ERR] ${msg}`],
              },
            }));
            pushRecoveryLog('COMPILE', 'ERROR', msg);
          }
          return;
        }

        setState((s) => ({
          ...s,
          hardware: {
            ...s.hardware,
            verifySnapshot: `OK (${verifyRes.flashBytes} B)`,
            progress: { phase: 'DONE', pct: 100, message: `Build Recovery: Cache dibersih & kompilasi berjaya (${verifyRes.flashBytes} B).` },
          },
        }));
        pushRecoveryLog('COMPILE', 'FIXED', `Build Recovery berjaya (${verifyRes.flashBytes} B).`);
      },

      clearFailureDiagnosis: () => setLastFailureDiagnosis(null),

      learningProgress,
      markLearningQuizScore: (lessonId, score, total) => {
        setLearningProgress((prev) => {
          const prevBest = prev.quizScores[lessonId]?.score ?? -1;
          const nextScore = score >= prevBest ? { score, total } : prev.quizScores[lessonId];
          const passedQuiz = total > 0 && score >= Math.ceil(total * 0.5);
          const alreadyCompleted = prev.completedLessonIds.includes(lessonId);
          const nextCompleted =
            passedQuiz && prev.passedChallengeIds.includes(lessonId) && !alreadyCompleted
              ? [...prev.completedLessonIds, lessonId]
              : prev.completedLessonIds;
          const next: LearningProgressState = {
            ...prev,
            quizScores: { ...prev.quizScores, [lessonId]: nextScore },
            completedLessonIds: nextCompleted,
          };
          persistLearningProgress(next);
          return next;
        });
      },
      markLearningChallengePassed: (lessonId) => {
        setLearningProgress((prev) => {
          const nextPassed = prev.passedChallengeIds.includes(lessonId)
            ? prev.passedChallengeIds
            : [...prev.passedChallengeIds, lessonId];
          const nextCompleted = prev.completedLessonIds.includes(lessonId)
            ? prev.completedLessonIds
            : [...prev.completedLessonIds, lessonId];
          const next: LearningProgressState = {
            ...prev,
            passedChallengeIds: nextPassed,
            completedLessonIds: nextCompleted,
          };
          persistLearningProgress(next);
          return next;
        });
      },
      markLearningLessonCompleted: (lessonId, completed = true) => {
        setLearningProgress((prev) => {
          const exists = prev.completedLessonIds.includes(lessonId);
          const nextCompleted = completed
            ? exists
              ? prev.completedLessonIds
              : [...prev.completedLessonIds, lessonId]
            : prev.completedLessonIds.filter((id) => id !== lessonId);
          const next: LearningProgressState = {
            ...prev,
            completedLessonIds: nextCompleted,
          };
          persistLearningProgress(next);
          return next;
        });
      },
      setLastLearningLessonId: (lessonId) => {
        setLearningProgress((prev) => {
          if (prev.lastLessonId === lessonId) return prev;
          const next: LearningProgressState = { ...prev, lastLessonId: lessonId };
          persistLearningProgress(next);
          return next;
        });
      },
      openLearningLessonInIde: ({ title, boardId, files, exampleId }) => {
        stopSimulation();
        const cur = stateRef.current;
        const board = cur.boards.find((b) => b.id === boardId) ?? cur.boards[0];
        const nextFiles = alignMainSketchFileWithFolder(
          title,
          files.map((f) => ({ ...f }))
        );
        const matchedExample = exampleId
          ? BUILTIN_EXAMPLES.find((ex) => ex.id === exampleId)
          : undefined;
        const circuitData = matchedExample
          ? {
              components: matchedExample.circuit.components.map((c) => ({
                ...c,
                params: { ...c.params },
                runtimeState: { ...c.runtimeState },
              })),
              wires: matchedExample.circuit.wires.map((w) => ({ ...w })),
              notes: (matchedExample.circuit.notes ?? []).map((n) => ({ ...n })),
            }
          : (() => {
              const synth = synthesizeCircuit(nextFiles, board, cur.definitions);
              return {
                components: synth?.components ?? [],
                wires: synth?.wires ?? [],
                notes: [] as CircuitNote[],
              };
            })();

        lastAutoBoardCodeRef.current = nextFiles.map((f) => f.content).join('\n');
        const fp = `${board.id}::${computeCircuitFingerprint(nextFiles, board)}`;
        lastFingerprintRef.current = fp;
        lastLabelSyncKeyRef.current = `${fp}::${circuitData.components
          .map((c) => `${c.instanceId}:${c.label ?? ''}`)
          .join(',')}`;

        const nl = solveCircuitNetlist(
          board,
          circuitData.components,
          cur.definitions,
          circuitData.wires,
          {}
        );
        const compileResult = compileArduinoSketch(nextFiles, board, cur.libraries);

        setState((s) => ({
          ...s,
          sketchId: `learn_${Date.now()}`,
          sketchName: title,
          selectedBoardId: board.id,
          files: nextFiles,
          activeFileIndex: 0,
          components: circuitData.components,
          wires: circuitData.wires,
          notes: circuitData.notes,
          circuitUndoStack: [],
          circuitRedoStack: [],
          netlist: nl,
          pinStates: {},
          compileResult,
          serialLines: [],
          oscilloscopeSamples: [],
          logicTransitions: [],
          busTraffic: [],
          wireless: { ...INITIAL_WIRELESS_STATE },
          hasUnsaved: true,
          activeScreen: 'IDE',
          paneView: 'SPLIT',
          activeModal: null,
          showTeaching: false,
          pendingUnsavedAction: null,
        }));

        showToast(
          cur.lang === 'ms'
            ? `Pelajaran "${title}" dimuatkan ke Editor & Simulator (${board.name}).`
            : `Loaded lesson "${title}" into Code Editor & Simulator (${board.name}).`
        );
      },

      uncertainConnections,
      dismissUncertainConnection: (id: string) => {
        setDismissedUncertainIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      },
      dismissAllUncertainConnections: () => {
        setDismissedUncertainIds((prev) => [
          ...new Set([...prev, ...uncertainConnections.map((u) => u.id)]),
        ]);
      },
      replaceUncertainComponent: (uncertainId: string, newDefId: string) => {
        const cur = stateRef.current;
        const targetItem = uncertainConnections.find((u) => u.id === uncertainId);
        if (!targetItem) return;
        const instMatch = uncertainId.match(/^unc_(?:pot|btn|led|hcsr04|volt)_(.+)$/);
        const instId = instMatch?.[1];
        const comp = instId ? cur.components.find((c) => c.instanceId === instId) : null;
        const newDef = cur.definitions.find((d) => d.id === newDefId);
        if (!comp || !newDef) return;
        setState((s) => {
          const nextComps = s.components.map((c) =>
            c.instanceId === comp.instanceId
              ? {
                  ...c,
                  defId: newDef.id,
                  label: `${newDef.name.split(' ')[0]}_${targetItem.pin}`,
                  syncKey: `confirmed_${newDef.id}_${targetItem.pin}`,
                }
              : c
          );
          const { nl, updatedComps } = recomputeStaticNetlist(
            selectedBoard,
            nextComps,
            s.definitions,
            s.wires,
            s.pinStates
          );
          return {
            ...s,
            components: updatedComps,
            netlist: nl,
            hasUnsaved: true,
          };
        });
        setDismissedUncertainIds((prev) =>
          prev.includes(uncertainId) ? prev : [...prev, uncertainId]
        );
        showToast(
          cur.lang === 'ms'
            ? `Komponen pin ${targetItem.pin} ditukar kepada ${newDef.name}.`
            : `Pin ${targetItem.pin} component swapped to ${newDef.name}.`
        );
      },

      virtualEsp32Files,
      saveVirtualEsp32File: (input) => {
        const cleanPath = sanitizeVirtualPath(input.path || input.name);
        const checksum =
          input.checksum ||
          computeFnv1aChecksum(input.dataUrl || input.textContent || `${input.name}:${input.sizeBytes}`);
        const entry: VirtualEsp32StorageFile = {
          id: `vesp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: input.name,
          path: cleanPath,
          mime: input.mime || 'application/octet-stream',
          sizeBytes: Math.max(0, Math.round(input.sizeBytes)),
          checksum,
          dataUrl: input.dataUrl,
          textContent: input.textContent,
          createdAt: Date.now(),
          sourceTransport: input.sourceTransport,
        };
        setVirtualEsp32Files((prev) => {
          const filtered = prev.filter((f) => f.path !== cleanPath);
          return [entry, ...filtered].slice(0, 32);
        });
        return entry;
      },
      deleteVirtualEsp32File: (id: string) => {
        setVirtualEsp32Files((prev) => prev.filter((f) => f.id !== id));
      },
      clearVirtualEsp32Files: () => {
        setVirtualEsp32Files([]);
      },
      renderVirtualImageToDisplay: async (file: VirtualEsp32StorageFile) => {
        if (!file.dataUrl || !file.mime.startsWith('image/')) return;
        const cur = stateRef.current;
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image decode failed'));
            img.src = file.dataUrl!;
          });
          const logicalW = 64;
          const logicalH = 48;
          const off = document.createElement('canvas');
          off.width = logicalW;
          off.height = logicalH;
          const octx = off.getContext('2d');
          if (!octx) return;
          octx.fillStyle = '#05070b';
          octx.fillRect(0, 0, logicalW, logicalH);
          const scale = Math.min(logicalW / Math.max(1, img.width), logicalH / Math.max(1, img.height));
          const dw = Math.max(1, Math.round(img.width * scale));
          const dh = Math.max(1, Math.round(img.height * scale));
          const dx = Math.floor((logicalW - dw) / 2);
          const dy = Math.floor((logicalH - dh) / 2);
          octx.drawImage(img, dx, dy, dw, dh);
          const raw = octx.getImageData(0, 0, logicalW, logicalH).data;
          const pixels: string[] = [];
          for (let i = 0; i < raw.length; i += 4) {
            const a = raw[i + 3];
            if (a < 20) {
              pixels.push('#05070b');
            } else {
              const r = raw[i].toString(16).padStart(2, '0');
              const g = raw[i + 1].toString(16).padStart(2, '0');
              const b = raw[i + 2].toString(16).padStart(2, '0');
              pixels.push(`#${r}${g}${b}`);
            }
          }

          setState((s) => {
            let comps = [...s.components];
            const hasTft = comps.some((c) => c.defId === 'tft_ili9341');
            const hasOled = comps.some((c) => c.defId === 'oled_ssd1306');
            if (!hasTft && !hasOled) {
              const tftDef = s.definitions.find((d) => d.id === 'tft_ili9341');
              if (tftDef) {
                const [x, y] = findFreeBreadboardPlacement(tftDef, comps, s.definitions);
                comps.push({
                  instanceId: `tft_${Date.now()}`,
                  defId: tftDef.id,
                  label: getNextAutoLabel(tftDef, comps, s.definitions),
                  x,
                  y,
                  rotation: 0,
                  params: { ...tftDef.params },
                  runtimeState: defaultRuntimeState(tftDef.params),
                });
              }
            }
            const nextComps = comps.map((c) => {
              if (c.defId === 'tft_ili9341') {
                return {
                  ...c,
                  runtimeState: {
                    ...c.runtimeState,
                    tftLines: [`FILE:${file.name.slice(0, 18)}`, `CRC:${file.checksum}`],
                    tftFrame: {
                      width: 64,
                      height: 48,
                      bgColor: '#05070b',
                      revision: (c.runtimeState.tftFrame?.revision ?? 0) + 1,
                      ops: [
                        { op: 'clear' as const, color: '#05070b' },
                        { op: 'rgbBitmap' as const, x: 0, y: 0, w: logicalW, h: logicalH, pixels },
                      ],
                    },
                  },
                };
              }
              if (c.defId === 'oled_ssd1306') {
                return {
                  ...c,
                  runtimeState: {
                    ...c.runtimeState,
                    oledLines: [`IMG: ${file.name.slice(0, 14)}`, `CRC ${file.checksum}`, `${Math.round(file.sizeBytes / 1024)}KB SPIFFS`],
                  },
                };
              }
              return c;
            });
            return { ...s, components: nextComps };
          });
          showToast(
            cur.lang === 'ms'
              ? `Imej "${file.name}" dipaparkan ke Virtual TFT / OLED.`
              : `Rendered "${file.name}" onto Virtual TFT / OLED display.`
          );
        } catch {
          showToast(
            cur.lang === 'ms'
              ? `Gagal menyahkod imej "${file.name}" untuk Virtual TFT.`
              : `Failed to decode "${file.name}" for Virtual TFT.`
          );
        }
      },

      clearStatusMessage,
    }),
    [
      exposedState,
      storageFolderLinked,
      selectedBoard,
      codeAnalysis,
      uncertainConnections,
      virtualEsp32Files,
      boardPackages,
      boardIndexUpdatedAt,
      registryEntries,
      registryUpdatedAt,
      registryBusy,
      dependencyReport,
      smartAudit,
      detectedHardwareProfile,
      validationReport,
      lastFailureDiagnosis,
      codeBackups,
      lastAutoRepairReport,
      buildRecoveryLogs,
      autoRepairBusy,
      learningProgress,
      t,
      verifyCode,
      runSimulator,
      pauseSimulation,
      stopSimulation,
      stepSimulation,
      stepSimulationLine,
      continueSimulationFromBreakpoint,
      toggleBreakpoint,
      resetSimulation,
      clearStatusMessage,
      persistCurrentSketch,
      applyPendingAction,
      scanUsbPorts,
      refreshHardwareDiagnostics,
      pushRecoveryLog,
      showToast,
      appendSerialLine,
      openUsbSerialMonitorConnection,
      closeUsbSerialMonitorConnection,
      disconnectMonitorForUpload,
      reconnectMonitorAfterUpload,
      handleWirelessEvent,
      recomputeStaticNetlist,
      upsertLibraryIntoState,
      installRegistryEntryInternal,
      resolveDependenciesForLib,
    ]
  );

  importSimulatorFileRef.current = value.importSimulatorFile;

  // Keep includes list evaluated cleanly if helper needed anywhere
  void detectIncludesInCode;

  return <IdeContext.Provider value={value}>{children}</IdeContext.Provider>;
};

export function useIde(): IdeContextValue {
  const ctx = useContext(IdeContext);
  if (!ctx) throw new Error('useIde must be used inside IdeProvider');
  return ctx;
}
