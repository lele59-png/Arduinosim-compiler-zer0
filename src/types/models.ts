export type LanguageCode = 'ms' | 'en';
export type ThemeMode = 'DARK' | 'LIGHT';
export type SyntaxThemeId =
  | 'DEFAULT'
  | 'MONOKAI'
  | 'DRACULA'
  | 'SOLARIZED_DARK'
  | 'SOLARIZED_LIGHT'
  | 'NORD'
  | 'ONE_DARK';

export interface SyntaxThemeMeta {
  id: SyntaxThemeId;
  labelEn: string;
  labelMs: string;
  bgHex: string;
  textHex: string;
  keywordHex: string;
  functionHex: string;
  stringHex: string;
  commentHex: string;
  numberHex: string;
}

export const SYNTAX_THEME_OPTIONS: SyntaxThemeMeta[] = [
  {
    id: 'DEFAULT',
    labelEn: 'Studio Adaptive',
    labelMs: 'Asal Studio',
    bgHex: '#0d1522',
    textHex: '#e2e8f0',
    keywordHex: '#c084fc',
    functionHex: '#38bdf8',
    stringHex: '#34d399',
    commentHex: '#64748b',
    numberHex: '#fb923c',
  },
  {
    id: 'MONOKAI',
    labelEn: 'Monokai',
    labelMs: 'Monokai',
    bgHex: '#272822',
    textHex: '#f8f8f2',
    keywordHex: '#f92672',
    functionHex: '#a6e22e',
    stringHex: '#e6db74',
    commentHex: '#75715e',
    numberHex: '#ae81ff',
  },
  {
    id: 'DRACULA',
    labelEn: 'Dracula',
    labelMs: 'Dracula',
    bgHex: '#282a36',
    textHex: '#f8f8f2',
    keywordHex: '#ff79c6',
    functionHex: '#50fa7b',
    stringHex: '#f1fa8c',
    commentHex: '#6272a4',
    numberHex: '#bd93f9',
  },
  {
    id: 'SOLARIZED_DARK',
    labelEn: 'Solarized Dark',
    labelMs: 'Solarized Gelap',
    bgHex: '#002b36',
    textHex: '#93a1a1',
    keywordHex: '#859900',
    functionHex: '#268bd2',
    stringHex: '#2aa198',
    commentHex: '#586e75',
    numberHex: '#d33682',
  },
  {
    id: 'SOLARIZED_LIGHT',
    labelEn: 'Solarized Light',
    labelMs: 'Solarized Cerah',
    bgHex: '#fdf6e3',
    textHex: '#586e75',
    keywordHex: '#859900',
    functionHex: '#268bd2',
    stringHex: '#2aa198',
    commentHex: '#93a1a1',
    numberHex: '#d33682',
  },
  {
    id: 'NORD',
    labelEn: 'Nord',
    labelMs: 'Nord',
    bgHex: '#2e3440',
    textHex: '#eceff4',
    keywordHex: '#81a1c1',
    functionHex: '#88c0d0',
    stringHex: '#a3be8c',
    commentHex: '#616e88',
    numberHex: '#b48ead',
  },
  {
    id: 'ONE_DARK',
    labelEn: 'One Dark',
    labelMs: 'One Dark',
    bgHex: '#282c34',
    textHex: '#abb2bf',
    keywordHex: '#c678dd',
    functionHex: '#61afef',
    stringHex: '#98c379',
    commentHex: '#5c6370',
    numberHex: '#d19a66',
  },
];

export type BreadboardColor = 'WHITE' | 'BLACK' | 'BLUE' | 'GREEN';

export const BREADBOARD_COLOR_OPTIONS: Array<{
  id: BreadboardColor;
  labelEn: string;
  labelMs: string;
  swatchHex: string;
}> = [
  { id: 'WHITE', labelEn: 'White', labelMs: 'Putih', swatchHex: '#f1f5f9' },
  { id: 'BLACK', labelEn: 'Black', labelMs: 'Hitam', swatchHex: '#181c24' },
  { id: 'BLUE', labelEn: 'Blue', labelMs: 'Biru', swatchHex: '#1d4ed8' },
  { id: 'GREEN', labelEn: 'Green', labelMs: 'Hijau', swatchHex: '#15803d' },
];

export type LayoutMode = 'AUTO' | 'TABLET' | 'PHONE';
export type SimViewMode = 'VIEW_3D' | 'VIEW_2D';
export type ActivePane = 'CODE' | 'SPLIT' | 'CIRCUIT';
export type ActiveScreen = 'MAIN_MENU' | 'IDE' | 'AI_CHATBOT';
export type MainMenuSection = 'FILES' | 'SETTINGS' | 'UPDATES' | 'PLUGINS' | 'GITHUB' | 'EXAMPLES';
export type SaveLocation = 'APK' | 'STORAGE_ARDUINOSIM' | 'UNSAVED_DISCARDED';

export type ActiveModalType =
  | 'BOARDS'
  | 'LIBRARIES'
  | 'SKETCHES'
  | 'PLUGINS'
  | 'SETTINGS'
  | null;

export type SerialTab =
  | 'COMPILE'
  | 'MONITOR'
  | 'PLOTTER'
  | 'OSCILLOSCOPE'
  | 'BUS_SNIFFER'
  | 'I2C_TELEMETRY'
  | 'VIRTUAL_ESP32'
  | 'WIRELESS'
  | 'GPIO'
  | 'DEBUG'
  | 'STATS';
export type FirmwareSource = 'BRIDGE' | 'BRIDGE_DIRECT' | 'FILE';

export interface BoardUart {
  tx: string;
  rx: string;
}

export interface BoardI2c {
  sda: string;
  scl: string;
}

export interface BoardSpi {
  mosi: string;
  miso: string;
  sck: string;
  ss: string;
}

export interface BoardDimensionsMm {
  length: number;
  width: number;
  height: number;
  pcbThickness?: number;
}

export interface BoardDefinition {
  id: string;
  name: string;
  family: string;
  formFactor: string;
  pcbColor: string;
  usbType: string;
  hasBarrelJack?: boolean;
  antennaType: string;
  hasRfShield?: boolean;
  rfShieldLabel?: string | null;
  hasLedMatrix?: boolean;
  hasCameraModule?: boolean;
  hasMicroSd?: boolean;
  accuracy: string;
  accuracyNote?: string | null;
  dimensionsMm: BoardDimensionsMm;
  fqbn: string;
  mcu: string;
  clockHz: number;
  flashKB: number;
  sramKB: number;
  voltage: number;
  adcBits: number;
  ledBuiltin: string;
  digitalPins: string[];
  analogPins: string[];
  pwmPins: string[];
  dacPins: string[];
  i2c: BoardI2c;
  spi: BoardSpi;
  uart: BoardUart[];
  connectivity?: string[];
}

export type PinFunctionType =
  | 'POWER'
  | 'GROUND'
  | 'DIGITAL'
  | 'ANALOG'
  | 'INPUT'
  | 'OUTPUT'
  | 'BIDIRECTIONAL'
  | 'PWM'
  | 'I2C'
  | 'SPI'
  | 'UART'
  | 'PASSIVE'
  // lowercase aliases supported from custom JSON plugins
  | 'power'
  | 'ground'
  | 'digital'
  | 'analog'
  | 'input'
  | 'output'
  | 'bidirectional'
  | 'pwm'
  | 'i2c'
  | 'spi'
  | 'uart'
  | 'passive';

export interface ComponentPinDef {
  name: string;
  x: number;
  y: number;
  type: PinFunctionType;
  functions?: string[];
}

export interface ComponentDimensionsMm {
  length: number;
  width: number;
  height: number;
}

export interface ComponentParams {
  color?: string | null;
  forwardVoltage?: number | null;
  resistanceOhm?: number | null;
  maxOhm?: number | null;
  knobPct?: number | null;
  lightPct?: number | null;
  distanceCm?: number | null;
  maxDistanceCm?: number | null;
  noiseCm?: number | null;
  temperatureC?: number | null;
  humidityPct?: number | null;
  activeHigh?: boolean | null;
  activeLow?: boolean | null;
  active?: boolean | null;
  defaultFreqHz?: number | null;
  freqHz?: number | null;
  voltage?: number | null;
  railVoltage?: number | null;
  address?: string | null;
  cols?: number | null;
  rows?: number | null;
  widthPx?: number | null;
  heightPx?: number | null;
  polarized?: boolean | null;
  commonCathode?: boolean | null;
  commonAnode?: boolean | null;
  capacitanceUf?: number | null;
  voltageRating?: number | null;
  gainHfe?: number | null;
  vgsThreshold?: number | null;
  toggled?: boolean | null;
  minAngle?: number | null;
  maxAngle?: number | null;
  maxRpm?: number | null;
  stepsPerRev?: number | null;
  uid?: string | null;
  protocol?: string | null;
  baudRate?: number | null;
  motionDetected?: boolean | null;
  pressureHpa?: number | null;
  moisturePct?: number | null;
  soundLevelPct?: number | null;
  soundThresholdPct?: number | null;
  zenerVoltage?: number | null;
  inductanceUh?: number | null;
  stripCount?: number | null;
  dipMask?: number | null;
  rotaryPosition?: number | null;
  joyX?: number | null;
  joyY?: number | null;
  gasPpm?: number | null;
  flameDetected?: boolean | null;
  obstacleDetected?: boolean | null;
  waterLevelPct?: number | null;
  lux?: number | null;
  magneticDetected?: boolean | null;
  latitude?: number | null;
  longitude?: number | null;
  speedKmh?: number | null;
  satellites?: number | null;
  rtcYear?: number | null;
  rtcMonth?: number | null;
  rtcDay?: number | null;
  rtcHour?: number | null;
  rtcMinute?: number | null;
  rtcSecond?: number | null;
  outputVoltage?: number | null;
  capacityMah?: number | null;
  internalResistanceOhm?: number | null;
  maxTempC?: number | null;
  thermalResistanceCPerW?: number | null;
  loraFreqMhz?: number | null;
  gsmOperator?: string | null;
  weightGrams?: number | null;
  currentSensorMa?: number | null;
  busVoltageV?: number | null;
  adcVolts?: number | null;
  [key: string]: unknown;
}

export type SimCapability = 'SIMULATED' | 'VISUAL_ONLY' | 'HARDWARE_ONLY';

export interface ComponentDefinition {
  id: string;
  name: string;
  nameMs: string;
  category: string;
  model: string;
  width: number;
  height: number;
  pins: ComponentPinDef[];
  params: ComponentParams;
  svg?: string;
  isCustomPlugin?: boolean;
  isAutoGenerated?: boolean;
  simCapability?: SimCapability;
  capabilityNoteMs?: string;
  capabilityNoteEn?: string;
  dimensionsMm?: ComponentDimensionsMm | null;
  accuracy?: string;
  accuracyNote?: string | null;
}

export type DisplayDrawOp =
  | { op: 'clear'; color?: string }
  | { op: 'pixel'; x: number; y: number; color: string }
  | { op: 'line'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { op: 'rect'; x: number; y: number; w: number; h: number; color: string; fill?: boolean; r?: number }
  | { op: 'circle'; x: number; y: number; r: number; color: string; fill?: boolean }
  | {
      op: 'triangle';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x3: number;
      y3: number;
      color: string;
      fill?: boolean;
    }
  | { op: 'text'; x: number; y: number; text: string; size: number; color: string; bg?: string }
  | {
      op: 'bitmap';
      x: number;
      y: number;
      w: number;
      h: number;
      bytes: number[];
      color: string;
      bg?: string;
      msbFirst?: boolean;
    }
  | { op: 'rgbBitmap'; x: number; y: number; w: number; h: number; pixels: string[] };

export interface DisplayFrameBuffer {
  width: number;
  height: number;
  bgColor: string;
  inverted?: boolean;
  revision: number;
  ops: DisplayDrawOp[];
}

export interface ComponentRuntimeState {
  brightness: number;
  rgb: [number, number, number];
  pressed: boolean;
  toggled: boolean;
  knobPct: number;
  lightPct: number;
  distanceCm: number;
  temperatureC: number;
  humidityPct: number;
  pressureHpa?: number;
  moisturePct?: number;
  soundLevelPct?: number;
  soundThresholdPct?: number;
  motionDetected: boolean;
  rfidPresent: boolean;
  rfidUid: string;
  irCode: string | null;
  activeKey: string | null;
  angleDeg: number;
  rpm: number;
  relayClosed: boolean;
  buzzerOn: boolean;
  buzzerFreq: number;
  lcdLines: [string, string];
  lcdBacklight: boolean;
  lcdCustomChars?: number[][];
  oledLines: string[];
  oledFrame?: DisplayFrameBuffer;
  tftLines: string[];
  tftFrame?: DisplayFrameBuffer;
  sevenSegBits: number;
  currentMa: number;
  voltageDrop: number;
  matrixRows?: number[];
  gpsText?: string;
  joyX?: number;
  joyY?: number;
  rotaryPos?: number;
  rotaryPhaseA?: boolean;
  rotaryPhaseB?: boolean;
  dipStates?: boolean[];
  obstacleDetected?: boolean;
  flameDetected?: boolean;
  gasPpm?: number;
  waterLevelPct?: number;
  lux?: number;
  magneticDetected?: boolean;
  rtcTimestampMs?: number;
  gpsLat?: number;
  gpsLng?: number;
  gpsSats?: number;
  tm1637Digits?: number[];
  stripRgbs?: Array<[number, number, number]>;
  shiftRegByte?: number;
  sdActive?: boolean;
  laserOn?: boolean;
  regulatedVolts?: number;
  overheated?: boolean;
  damaged?: boolean;
  faultReason?: string | null;
  powerMw?: number;
  batteryPct?: number;
  capacityMah?: number;
  gsmRegistered?: boolean;
  gsmOperator?: string;
  gsmSignalRssi?: number;
  gsmLastSms?: string;
  gsmPhoneNumber?: string;
  gsmModemReady?: boolean;
  gsmActiveTx?: boolean;
  loraFreqMhz?: number;
  loraRssi?: number;
  loraLastPacket?: string;
  loraTxCount?: number;
  loraRxCount?: number;
  loraActiveTx?: boolean;
  weightGrams?: number;
  currentSensorMa?: number;
  busVoltageV?: number;
  adcVolts?: number;
}

export type StickyNoteColor = 'AMBER' | 'SKY' | 'EMERALD' | 'ROSE' | 'SLATE';

export const STICKY_NOTE_COLOR_OPTIONS: Array<{
  id: StickyNoteColor;
  labelEn: string;
  labelMs: string;
  bgHex: string;
  headerHex: string;
  borderHex: string;
  textHex: string;
}> = [
  {
    id: 'AMBER',
    labelEn: 'Yellow',
    labelMs: 'Kuning',
    bgHex: '#fef08a',
    headerHex: '#fde047',
    borderHex: '#ca8a04',
    textHex: '#1e293b',
  },
  {
    id: 'SKY',
    labelEn: 'Blue',
    labelMs: 'Biru',
    bgHex: '#bae6fd',
    headerHex: '#7dd3fc',
    borderHex: '#0284c7',
    textHex: '#0f172a',
  },
  {
    id: 'EMERALD',
    labelEn: 'Green',
    labelMs: 'Hijau',
    bgHex: '#bbf7d0',
    headerHex: '#86efac',
    borderHex: '#16a34a',
    textHex: '#0f172a',
  },
  {
    id: 'ROSE',
    labelEn: 'Pink',
    labelMs: 'Merah Jambu',
    bgHex: '#fecdd3',
    headerHex: '#fda4af',
    borderHex: '#e11d48',
    textHex: '#0f172a',
  },
  {
    id: 'SLATE',
    labelEn: 'Gray',
    labelMs: 'Kelabu',
    bgHex: '#e2e8f0',
    headerHex: '#cbd5e1',
    borderHex: '#475569',
    textHex: '#0f172a',
  },
];

export interface CircuitNote {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: StickyNoteColor;
}

export interface PlacedComponent {
  instanceId: string;
  defId: string;
  label?: string;
  groupId?: string;
  groupLabel?: string;
  x: number;
  y: number;
  rotation: number;
  scale?: number;
  syncKey?: string;
  userModifiedLayout?: boolean;
  userModifiedParams?: boolean;
  params: ComponentParams;
  runtimeState: ComponentRuntimeState;
}

export interface WireConnection {
  id: string;
  fromRef: string;
  toRef: string;
  color: string;
  autoRoute?: boolean;
  syncKey?: string;
  waypoints?: Array<[number, number]>;
}

export interface CircuitState {
  components: PlacedComponent[];
  wires: WireConnection[];
  notes?: CircuitNote[];
}

export type LibrarySimStatus = 'SIMULATED' | 'STUB' | 'UNSUPPORTED';

export interface ArduinoLibrary {
  id: string;
  name: string;
  version: string;
  author: string;
  category: string;
  headers: string[];
  simStatus: LibrarySimStatus;
  descriptionMs: string;
  descriptionEn: string;
  installed: boolean;
  availableVersion?: string | null;
  availableVersions?: string[];
  architectures?: string[];
  dependencies?: string[];
  license?: string;
  repositoryUrl?: string;
  website?: string;
  archiveUrl?: string;
  source?: 'BUILTIN' | 'REGISTRY' | 'GITHUB' | 'ZIP' | 'CUSTOM' | 'CLI';
  hardwareNoteMs?: string;
  hardwareNoteEn?: string;
  isCustomZip?: boolean;
  isCustomCreated?: boolean;
  folderPath?: string;
  files?: SketchFileTab[];
  examples?: Array<{
    id: string;
    titleMs: string;
    titleEn: string;
    files: SketchFileTab[];
  }>;
  sampleSnippet?: string;
}

export interface BoardCorePackage {
  id: string; // e.g. 'arduino:avr', 'esp32:esp32'
  name: string;
  maintainer: string;
  family: string;
  architectures: string[];
  installedVersion: string | null;
  latestVersion: string;
  availableVersions: string[];
  indexUrl?: string | null;
  boards: string[];
  installed: boolean;
  source: 'CLI' | 'INDEX' | 'BUILTIN';
  descriptionMs: string;
  descriptionEn: string;
}

export interface LibraryVersionConflict {
  kind: 'DUPLICATE_HEADER' | 'VERSION_MISMATCH';
  header?: string;
  libraryNames: string[];
  messageMs: string;
  messageEn: string;
}

export interface LibraryArchMismatch {
  libraryId: string;
  libraryName: string;
  supportedArchitectures: string[];
  boardArchitecture: string;
  boardName: string;
}

export interface DependencyDiagnosticReport {
  sketchIncludes: string[];
  missingHeaders: string[];
  missingDependencies: Array<{
    name: string;
    requiredBy: string;
    inLocalDisabledId?: string;
    inRegistryName?: string;
  }>;
  architectureMismatches: LibraryArchMismatch[];
  conflicts: LibraryVersionConflict[];
  simulatedLibraries: string[];
  stubLibraries: string[];
  hardwareOnlyLibraries: Array<{
    name: string;
    noteMs: string;
    noteEn: string;
  }>;
}

export interface SketchFileTab {
  name: string;
  content: string;
}

export interface SavedSketch {
  id: string;
  name: string;
  boardId: string;
  files: SketchFileTab[];
  circuit: CircuitState;
  updatedAt: number;
  saveLocation: SaveLocation;
  storagePath?: string | null;
}

export interface BuiltInExample {
  id: string;
  titleMs: string;
  titleEn: string;
  descriptionMs: string;
  descriptionEn: string;
  boardId: string;
  boardIds: string[];
  family: string;
  files: SketchFileTab[];
  circuit: CircuitState;
}

export interface CompileDiagnostic {
  severity: 'error' | 'warning';
  message: string;
  file: string;
  line: number;
  column: number;
  missingHeader?: string | null;
}

export interface CompileResult {
  success: boolean;
  language: 'cpp' | 'micropython';
  errors: CompileDiagnostic[];
  warnings: CompileDiagnostic[];
  flashBytes: number;
  flashMaxBytes: number;
  sramBytes: number;
  sramMaxBytes: number;
  missingLibraries: string[];
  includes: string[];
  program: unknown | null;
}

export type SmartCheckCategory =
  | 'SYNTAX'
  | 'SYMBOL'
  | 'HEADER'
  | 'DEPENDENCY'
  | 'ARCHITECTURE'
  | 'PIN_CONFLICT'
  | 'MEMORY'
  | 'COMPONENT'
  | 'HARDWARE'
  | 'UPLOAD';

export type SmartRepairActionType =
  | 'AUTO_FIX_LINE'
  | 'ADD_INCLUDE'
  | 'INSTALL_LIBRARY'
  | 'SWITCH_BOARD'
  | 'CLEAR_CACHE_RETRY'
  | 'INSTALL_CORE'
  | 'LOWER_BAUD_RETRY'
  | 'REPAIR_CIRCUIT'
  | 'USER_ACTION';

export interface SmartAuditAutoFix {
  id: string;
  fileName: string;
  targetLine: number;
  replacementLine?: string;
  insertAtTop?: string;
  insertAtEnd?: string;
  requiresLogicApproval?: boolean;
  preservesLogicNoteMs?: string;
  preservesLogicNoteEn?: string;
  previewBefore: string;
  previewAfter: string;
}

export interface SmartAuditItem {
  id: string;
  category: SmartCheckCategory;
  severity: 'error' | 'warning';
  file: string;
  line: number;
  column: number;
  titleMs: string;
  titleEn: string;
  messageMs: string;
  messageEn: string;
  rootCauseMs: string;
  rootCauseEn: string;
  actionType: SmartRepairActionType;
  actionLabelMs?: string;
  actionLabelEn?: string;
  requiresLogicApproval?: boolean;
  missingHeader?: string;
  suggestedLibName?: string;
  targetBoardId?: string;
  autoFix?: SmartAuditAutoFix;
}

export interface CodeSnapshotBackup {
  id: string;
  createdAt: number;
  reasonMs: string;
  reasonEn: string;
  files: SketchFileTab[];
}

export interface BuildRecoveryLogEntry {
  id: string;
  timestampMs: number;
  stage: 'VERIFY' | 'DEPS' | 'COMPILE' | 'FIRMWARE' | 'UPLOAD' | 'RECOVERY' | 'VALIDATE';
  status: 'OK' | 'WARN' | 'ERROR' | 'FIXED';
  message: string;
}

export interface DetectedHardwareProfile {
  boardId: string;
  boardName: string;
  fqbn: string;
  portPath: string | null;
  chipLabel: string;
  bootloader: string;
  uploadProtocol: string;
  recommendedBaud: number;
  espFlashOffset: number;
  via: 'USB_VID_PID' | 'CLI_BOARD_LIST' | 'CODE_HINT' | 'FALLBACK';
  confidence: 'high' | 'medium' | 'low';
  otgSupported: boolean;
  notesMs: string;
  notesEn: string;
}

export interface ValidationCheckItem {
  id: string;
  domain: 'HARDWARE' | 'SIMULATOR';
  severity: 'pass' | 'warning' | 'error';
  titleMs: string;
  titleEn: string;
  detailMs: string;
  detailEn: string;
  pinOrRef?: string;
  componentId?: string;
  boardIdSuggestion?: string;
}

export interface ValidationReport {
  checkedAt: number;
  hardwareReady: boolean;
  simulatorReady: boolean;
  hardwarePassCount: number;
  hardwareWarnCount: number;
  hardwareErrorCount: number;
  simPassCount: number;
  simWarnCount: number;
  simErrorCount: number;
  items: ValidationCheckItem[];
}

export interface FailureDiagnosis {
  code:
    | 'PORT_BUSY'
    | 'PORT_NOT_FOUND'
    | 'MISSING_DRIVER_CODE28'
    | 'ESP_SYNC_TIMEOUT'
    | 'AVR_STK500_SYNC'
    | 'MISSING_CORE'
    | 'MISSING_HEADER'
    | 'FLASH_OVERFLOW'
    | 'SRAM_OVERFLOW'
    | 'CORRUPT_CACHE'
    | 'SYNTAX_ERROR'
    | 'PERMISSION_DENIED'
    | 'UNKNOWN';
  stage: 'COMPILE' | 'FIRMWARE' | 'UPLOAD';
  titleMs: string;
  titleEn: string;
  rootCauseMs: string;
  rootCauseEn: string;
  recoveryAction:
    | 'CLEAR_CACHE_RETRY'
    | 'INSTALL_CORE_RETRY'
    | 'INSTALL_LIBS_RETRY'
    | 'AUTO_FIX_RETRY'
    | 'LOWER_BAUD_RETRY'
    | 'INSTALL_DRIVER'
    | 'USER_CHECK';
  recoveryLabelMs: string;
  recoveryLabelEn: string;
  missingCore?: string;
  missingHeader?: string;
}

export interface AutoRepairRunReport {
  timestampMs: number;
  iterations: number;
  repairedCount: number;
  installedLibraries: string[];
  addedIncludes: string[];
  clearedCache: boolean;
  verifiedClean: boolean;
  backupId: string | null;
  remainingItems: SmartAuditItem[];
  userActionRequired: SmartAuditItem[];
  stepLogs: string[];
}

export interface SerialLogLine {
  id: string;
  timestampMs: number;
  text: string;
  source: 'sim' | 'usb' | 'rx' | 'diagnostic';
}

export interface OscilloscopeSample {
  timeMs: number;
  voltages: Record<string, number>;
}

export interface LogicTransitionEvent {
  timeMs: number;
  pin: string;
  level: 0 | 1;
  source: 'digital' | 'pwm' | 'tone' | 'i2c' | 'spi';
}

export type BusProtocol = 'I2C' | 'SPI';
export type BusDirection = 'W' | 'R' | 'WR' | 'INIT';

export interface BusTrafficFrame {
  id: string;
  timeMs: number;
  protocol: BusProtocol;
  direction: BusDirection;
  addressHex: string;
  deviceName: string;
  registerHex?: string;
  registerName?: string;
  txBytes: number[];
  rxBytes: number[];
  ack: boolean;
  clockHz?: number;
  summary: string;
}

export interface WirelessPacket {
  id: string;
  timestampMs: number;
  protocol: 'WIFI' | 'HTTP' | 'MQTT' | 'WS' | 'BLE' | 'BT_CLASSIC' | 'ESPNOW' | 'LORA' | 'GSM' | 'TCP' | 'UDP';
  direction: 'TX' | 'RX' | 'SYS';
  topicOrPeer: string;
  payload: string;
}

export interface MultiEspPeerNode {
  id: string;
  name: string;
  macAddress: string;
  protocol: 'ESPNOW' | 'MQTT' | 'HTTP' | 'LORA';
  online: boolean;
  autoReply: boolean;
  lastPacket: string;
  lastSeenMs: number;
}

export interface DebugWatchVar {
  name: string;
  type: string;
  value: string;
  scope: 'global' | 'local';
}

export type McsWpModule =
  | 'SYSTEM'
  | 'FILE_TRANSFER'
  | 'GYRO_MOUSE'
  | 'MUSIC_PLAYER'
  | 'BOT_CONTROLLER'
  | 'GAME_CONTROLLER'
  | 'SERIAL_TERMINAL';

export type McsWpTransport = 'WIFI_WS' | 'RFCOMM' | 'BLE' | 'VIRTUAL' | 'COM';

export interface McsWpEnvelope<T = unknown> {
  version: '1.0';
  protocol: 'MCS-WP';
  sessionId: string;
  module: McsWpModule;
  type: string;
  sequenceNumber: number;
  timestamp: number;
  payload: T;
  checksum: string;
  ackRequired?: boolean;
}

export interface McsWpPacketLogEntry {
  id: string;
  direction: 'TX' | 'RX';
  transport: McsWpTransport;
  module: McsWpModule;
  type: string;
  seq: number;
  checksum: string;
  ackStatus: 'ACKED' | 'PENDING' | 'NACK' | 'NONE';
  retries: number;
  timestamp: number;
  summary: string;
}

export interface VirtualEsp32StorageFile {
  id: string;
  path: string;
  name: string;
  mime: string;
  sizeBytes: number;
  checksum: string;
  createdAt: number;
  sourceTransport: McsWpTransport | 'LOCAL';
  dataUrl?: string;
  textContent?: string;
}

export type BtRemoteMode = 'REMOTE_CONTROL' | 'REMOTE_SENSOR' | 'FULL_LAB';

export type BtRemotePacketType =
  | 'PAIR_REQ'
  | 'PAIR_ACK'
  | 'PING'
  | 'PONG'
  | 'SET_MODE'
  | 'INPUT_STATE'
  | 'SENSOR_FRAME'
  | 'HOST_TELEMETRY';

export interface BtRemoteProtocolPacket<T = unknown> {
  v: 1;
  type: BtRemotePacketType;
  seq: number;
  ts: number;
  deviceId: string;
  mode?: BtRemoteMode;
  payload: T;
}

export interface BtRemoteClientInfo {
  clientId: string;
  name: string;
  address: string;
  transport: 'RFCOMM' | 'BLE' | 'COM' | 'WIFI_WS' | 'VIRTUAL';
  mode: BtRemoteMode;
  connectedAt: number;
  lastHeartbeatAt: number;
  latencyMs: number;
  rxPackets: number;
  txPackets: number;
}

export interface BtRemoteInputState {
  switches: Record<string, boolean>;
  buttons: Record<string, boolean>;
  sliders: Record<string, number>;
  potPct?: number;
  joystick?: { x: number; y: number; pressed: boolean };
  digitalPins?: Record<string, number>;
  analogPins?: Record<string, number>;
}

export interface BtRemoteSensorPayload {
  accelX: number;
  accelY: number;
  accelZ: number;
  gyroX: number;
  gyroY: number;
  gyroZ: number;
  micRmsPct: number;
}

export interface BtRemoteTelemetrySnapshot {
  ts: number;
  simRunning: boolean;
  simTimeMs: number;
  boardId: string;
  gpio: Record<string, { val: number; pwm: number; mode: string }>;
  serialTail: string[];
  faultCount: number;
  totalCurrentMa: number;
  maxTempC: number;
}

export interface WirelessSimState {
  isSimulatedOnly: true;
  wifiMode: 'OFF' | 'STA' | 'AP' | 'AP_STA';
  wifiSsid: string;
  wifiIp: string;
  wifiConnected: boolean;
  mqttConnected: boolean;
  mqttBroker: string;
  mqttSubscriptions: string[];
  bleEnabled: boolean;
  bleDeviceName: string;
  btClassicConnected: boolean;
  btPairedPeer: string;
  espNowEnabled?: boolean;
  espNowMac?: string;
  espNowPeers?: MultiEspPeerNode[];
  httpServerPort?: number;
  httpRoutes?: string[];
  packets: WirelessPacket[];
}

export type PendingUnsavedAction =
  | {
      type: 'LOAD_EXAMPLE';
      example: BuiltInExample;
      targetBoardId?: string;
      customName?: string;
    }
  | { type: 'LOAD_RECENT'; sketch: SavedSketch }
  | { type: 'CREATE_NEW'; rawName: string };

export interface ReleaseSummaryEntry {
  tag: string;
  name: string;
  version: string;
  buildCode?: number | null;
  publishedAt?: string | null;
  notes: string;
  htmlUrl: string;
}

export interface ReleaseCommitSummary {
  sha: string;
  message: string;
  date?: string | null;
  url?: string;
}

export interface ReleaseUpdateInfo {
  repoSlug: string;
  installedVersionName: string;
  installedVersionCode: number;
  latestTag: string;
  latestVersionName: string;
  latestVersionCode?: number | null;
  hasUpdate: boolean;
  releaseUrl: string;
  apkDownloadUrl: string | null;
  exeDownloadUrl?: string | null;
  apkSha256Url?: string | null;
  exeSha256Url?: string | null;
  apkSha256?: string | null;
  exeSha256?: string | null;
  publishedAt?: string | null;
  releaseNotes: string;
  newerReleases?: ReleaseSummaryEntry[];
  recentCommits?: ReleaseCommitSummary[];
  checkedAt?: string;
  source?: 'GITHUB_API' | 'RAW_FALLBACK';
}

export interface BoardMemoryReport {
  chipName: string;
  signatureHex: string;
  protocol: string;
  bootloaderInfo: string;
  flashTotalBytes: number;
  flashUsedBytes: number;
  sramTotalBytes: number;
  sramDetail: string;
  flashHexPreview: string;
}

export interface UploadProgress {
  phase: 'IDLE' | 'CONNECTING' | 'SYNC' | 'ERASE' | 'WRITE' | 'VERIFY' | 'DONE' | 'ERROR';
  message: string;
  pct: number;
}

export interface UsbDeviceBrief {
  id: string;
  label: string;
  portPath?: string;
  vendorId?: number;
  productId?: number;
  manufacturer?: string;
  source: 'WEB_SERIAL' | 'ELECTRON_OS';
}

export interface BuildCacheStats {
  mode: 'FULL_HIT' | 'INCREMENTAL' | 'COLD';
  source: 'CLI' | 'SIM';
  hits: number;
  misses: number;
  hitRatePct: number;
  sessionHits: number;
  sessionMisses: number;
  sessionHitRatePct: number;
  durationMs: number;
  changedFiles: number;
  cachedFiles: number;
  coreCached: boolean;
  fqbn: string;
  updatedAt: number;
}

export interface HardwareUploadUiState {
  connectedPortLabel: string | null;
  selectedUsbPortId: string | null;
  bridgeUrl: string;
  bridgePort: string;
  uploadBaud: number;
  espFlashOffset: number;
  firmwareSource: FirmwareSource;
  compiledHex: string | null;
  compiledBin: Uint8Array | null;
  customFileName: string | null;
  verifySnapshot: string;
  isBusy: boolean;
  progress: UploadProgress | null;
  logs: string[];
  usbSupported: boolean;
  usbDevices: UsbDeviceBrief[];
  memoryReport: BoardMemoryReport | null;
  cliAvailable: boolean | null;
  cliPath: string | null;
  bridgeOnline: boolean | null;
  missingDriverHints: string[];
  missingCore: string | null;
  installingCoreId?: string | null;
  installedCores: string[];
  buildCacheStats: BuildCacheStats | null;
}

export function defaultRuntimeState(params?: ComponentParams): ComponentRuntimeState {
  return {
    brightness: 0,
    rgb: [0, 0, 0],
    pressed: false,
    toggled: Boolean(params?.toggled ?? false),
    knobPct: Number(params?.knobPct ?? 50),
    lightPct: Number(params?.lightPct ?? 60),
    distanceCm: Number(params?.distanceCm ?? 42),
    temperatureC: Number(params?.temperatureC ?? 28),
    humidityPct: Number(params?.humidityPct ?? 65),
    soundLevelPct: Number(params?.soundLevelPct ?? 25),
    soundThresholdPct: Number(params?.soundThresholdPct ?? 55),
    motionDetected: Boolean(params?.motionDetected ?? false),
    rfidPresent: false,
    rfidUid: String(params?.uid ?? 'A3 B4 19 0F'),
    irCode: null,
    activeKey: null,
    angleDeg: 90,
    rpm: 0,
    relayClosed: false,
    buzzerOn: false,
    buzzerFreq: Number(params?.defaultFreqHz ?? 0),
    lcdLines: ['', ''],
    lcdBacklight: true,
    oledLines: [],
    tftLines: [],
    sevenSegBits: 0,
    currentMa: 0,
    voltageDrop: 0,
    joyX: Number(params?.joyX ?? 50),
    joyY: Number(params?.joyY ?? 50),
    rotaryPos: Number(params?.rotaryPosition ?? 0),
    rotaryPhaseA: false,
    rotaryPhaseB: false,
    dipStates: [false, false, false, false],
    obstacleDetected: Boolean(params?.obstacleDetected ?? false),
    flameDetected: Boolean(params?.flameDetected ?? false),
    gasPpm: Number(params?.gasPpm ?? 180),
    waterLevelPct: Number(params?.waterLevelPct ?? 0),
    lux: Number(params?.lux ?? 450),
    magneticDetected: Boolean(params?.magneticDetected ?? false),
    gpsLat: Number(params?.latitude ?? 3.139),
    gpsLng: Number(params?.longitude ?? 101.6869),
    gpsSats: Number(params?.satellites ?? 7),
    tm1637Digits: [0, 0, 0, 0],
    stripRgbs: Array.from({ length: Number(params?.stripCount ?? 8) }, () => [0, 0, 0] as [number, number, number]),
    shiftRegByte: 0,
    sdActive: false,
    laserOn: false,
    regulatedVolts: 0,
    overheated: false,
    damaged: false,
    faultReason: null,
    powerMw: 0,
    batteryPct: 100,
    capacityMah: Number(params?.capacityMah ?? 1200),
    gsmRegistered: true,
    gsmOperator: String(params?.gsmOperator ?? 'SimNet-4G'),
    gsmSignalRssi: 24,
    gsmLastSms: '',
    gsmPhoneNumber: '+60123456789',
    gsmModemReady: false,
    loraFreqMhz: Number(params?.loraFreqMhz ?? 433),
    loraRssi: -58,
    loraLastPacket: '',
    loraTxCount: 0,
    loraRxCount: 0,
    weightGrams: Number(params?.weightGrams ?? 125.4),
    currentSensorMa: Number(params?.currentSensorMa ?? 420),
    busVoltageV: Number(params?.busVoltageV ?? 12.1),
    adcVolts: Number(params?.adcVolts ?? 1.65),
  };
}

export type CustomThemeGroup = 'WORKSPACE' | 'SYNTAX';

export type CustomThemeTokenKey =
  | '--ide-app-bg'
  | '--ide-panel-surface'
  | '--ide-header-surface'
  | '--ide-border-subtle'
  | '--ide-canvas-bench'
  | '--ide-accent'
  | '--syntax-editor-bg'
  | '--syntax-editor-text'
  | '--syntax-editor-caret'
  | '--syntax-gutter-bg'
  | '--prism-keyword'
  | '--prism-type'
  | '--prism-function'
  | '--prism-constant'
  | '--prism-macro'
  | '--prism-string'
  | '--prism-comment'
  | '--prism-number'
  | '--prism-operator';

export type CustomThemeColors = Partial<Record<CustomThemeTokenKey, string>>;

export interface CustomThemeTokenMeta {
  key: CustomThemeTokenKey;
  group: CustomThemeGroup;
  labelEn: string;
  labelMs: string;
  descEn: string;
  descMs: string;
}

export const CUSTOM_THEME_TOKENS: CustomThemeTokenMeta[] = [
  // Workspace Palette
  {
    key: '--ide-app-bg',
    group: 'WORKSPACE',
    labelEn: 'App Background',
    labelMs: 'Latar Belakang Aplikasi',
    descEn: 'Outer shell and root backdrop',
    descMs: 'Latar luar dan bingkai utama',
  },
  {
    key: '--ide-panel-surface',
    group: 'WORKSPACE',
    labelEn: 'Panel Surface',
    labelMs: 'Permukaan Panel',
    descEn: 'Cards, dialogs, console & sidebars',
    descMs: 'Kad, dialog, konsol & panel sisi',
  },
  {
    key: '--ide-header-surface',
    group: 'WORKSPACE',
    labelEn: 'Header & Toolbar Surface',
    labelMs: 'Permukaan Bar Alat',
    descEn: 'Top navigation, tab bars & headers',
    descMs: 'Navigasi atas, bar tab & pengepala',
  },
  {
    key: '--ide-border-subtle',
    group: 'WORKSPACE',
    labelEn: 'Subtle Borders',
    labelMs: 'Sempadan Halus',
    descEn: 'Dividers, outlines and split borders',
    descMs: 'Garis pemisah, sempadan dan bingkai',
  },
  {
    key: '--ide-canvas-bench',
    group: 'WORKSPACE',
    labelEn: 'Simulator Bench',
    labelMs: 'Meja Simulator',
    descEn: 'Breadboard & oscilloscope backdrop',
    descMs: 'Latar belakang breadboard & osiloskop',
  },
  {
    key: '--ide-accent',
    group: 'WORKSPACE',
    labelEn: 'Workspace Accent',
    labelMs: 'Warna Aksen Ruang Kerja',
    descEn: 'Highlights, active split bar & focus',
    descMs: 'Sorotan aktif, pemisah & fokus',
  },
  // Editor & Syntax Colors
  {
    key: '--syntax-editor-bg',
    group: 'SYNTAX',
    labelEn: 'Editor Background',
    labelMs: 'Latar Belakang Editor',
    descEn: 'Main code canvas background',
    descMs: 'Latar belakang kawasan kod utama',
  },
  {
    key: '--syntax-editor-text',
    group: 'SYNTAX',
    labelEn: 'Default Code Text',
    labelMs: 'Teks Kod Asas',
    descEn: 'Identifiers & plain source text',
    descMs: 'Pengecam & teks sumber biasa',
  },
  {
    key: '--syntax-editor-caret',
    group: 'SYNTAX',
    labelEn: 'Cursor / Caret',
    labelMs: 'Kursor Editor',
    descEn: 'Blinking text insertion cursor',
    descMs: 'Kursor taip berkelip dalam kod',
  },
  {
    key: '--syntax-gutter-bg',
    group: 'SYNTAX',
    labelEn: 'Line Number Gutter',
    labelMs: 'Lajur Nombor Baris',
    descEn: 'Left line number strip background',
    descMs: 'Latar belakang jalur nombor baris',
  },
  {
    key: '--prism-keyword',
    group: 'SYNTAX',
    labelEn: 'Keywords',
    labelMs: 'Kata Kunci',
    descEn: 'if, else, for, while, return, void',
    descMs: 'if, else, for, while, return, void',
  },
  {
    key: '--prism-type',
    group: 'SYNTAX',
    labelEn: 'Types & Classes',
    labelMs: 'Jenis Data & Kelas',
    descEn: 'int, float, uint8_t, String, bool',
    descMs: 'int, float, uint8_t, String, bool',
  },
  {
    key: '--prism-function',
    group: 'SYNTAX',
    labelEn: 'Functions & Methods',
    labelMs: 'Fungsi & Kaedah',
    descEn: 'setup, loop, pinMode, digitalWrite',
    descMs: 'setup, loop, pinMode, digitalWrite',
  },
  {
    key: '--prism-constant',
    group: 'SYNTAX',
    labelEn: 'Constants',
    labelMs: 'Pemalar',
    descEn: 'HIGH, LOW, OUTPUT, INPUT_PULLUP',
    descMs: 'HIGH, LOW, OUTPUT, INPUT_PULLUP',
  },
  {
    key: '--prism-macro',
    group: 'SYNTAX',
    labelEn: 'Preprocessor / Macros',
    labelMs: 'Prapemproses / Makro',
    descEn: '#include, #define, LED_BUILTIN',
    descMs: '#include, #define, LED_BUILTIN',
  },
  {
    key: '--prism-string',
    group: 'SYNTAX',
    labelEn: 'Strings & Chars',
    labelMs: 'Rentetan & Aksara',
    descEn: '"Hello Arduino", \'A\'',
    descMs: '"Hello Arduino", \'A\'',
  },
  {
    key: '--prism-comment',
    group: 'SYNTAX',
    labelEn: 'Comments',
    labelMs: 'Komen Kod',
    descEn: '// single-line and /* block */',
    descMs: '// komen sebaris dan /* blok */',
  },
  {
    key: '--prism-number',
    group: 'SYNTAX',
    labelEn: 'Numbers & Hex',
    labelMs: 'Nombor & Heks',
    descEn: '115200, 0xFF, 3.14',
    descMs: '115200, 0xFF, 3.14',
  },
  {
    key: '--prism-operator',
    group: 'SYNTAX',
    labelEn: 'Operators & Punctuation',
    labelMs: 'Pengendali & Tanda Baca',
    descEn: '= == && { } ( ) ;',
    descMs: '= == && { } ( ) ;',
  },
];

const BASE_WORKSPACE_TOKENS: Record<ThemeMode, Record<
  | '--ide-app-bg'
  | '--ide-panel-surface'
  | '--ide-header-surface'
  | '--ide-border-subtle'
  | '--ide-canvas-bench'
  | '--ide-accent',
  string
>> = {
  LIGHT: {
    '--ide-app-bg': '#f6faf7',
    '--ide-panel-surface': '#ffffff',
    '--ide-header-surface': '#edf7f0',
    '--ide-border-subtle': '#b7dfc4',
    '--ide-canvas-bench': '#eef6f0',
    '--ide-accent': '#16a34a',
  },
  DARK: {
    '--ide-app-bg': '#050507',
    '--ide-panel-surface': '#0d0d11',
    '--ide-header-surface': '#160a0d',
    '--ide-border-subtle': '#421720',
    '--ide-canvas-bench': '#060608',
    '--ide-accent': '#dc2626',
  },
};

const BASE_DEFAULT_SYNTAX_TOKENS: Record<ThemeMode, Record<
  | '--syntax-editor-bg'
  | '--syntax-editor-text'
  | '--syntax-editor-caret'
  | '--syntax-gutter-bg'
  | '--prism-keyword'
  | '--prism-type'
  | '--prism-function'
  | '--prism-constant'
  | '--prism-macro'
  | '--prism-string'
  | '--prism-comment'
  | '--prism-number'
  | '--prism-operator',
  string
>> = {
  LIGHT: {
    '--syntax-editor-bg': '#ffffff',
    '--syntax-editor-text': '#09090b',
    '--syntax-editor-caret': '#16a34a',
    '--syntax-gutter-bg': '#f0f9f2',
    '--prism-keyword': '#15803d',
    '--prism-type': '#047857',
    '--prism-function': '#0f766e',
    '--prism-constant': '#b45309',
    '--prism-macro': '#be123c',
    '--prism-string': '#166534',
    '--prism-comment': '#6b7280',
    '--prism-number': '#c2410c',
    '--prism-operator': '#374151',
  },
  DARK: {
    '--syntax-editor-bg': '#08080b',
    '--syntax-editor-text': '#ffffff',
    '--syntax-editor-caret': '#ef4444',
    '--syntax-gutter-bg': '#10080b',
    '--prism-keyword': '#f87171',
    '--prism-type': '#fca5a5',
    '--prism-function': '#ffffff',
    '--prism-constant': '#facc15',
    '--prism-macro': '#ef4444',
    '--prism-string': '#86efac',
    '--prism-comment': '#9ca3af',
    '--prism-number': '#fb923c',
    '--prism-operator': '#d4d4d8',
  },
};

const NAMED_SYNTAX_TOKENS: Record<Exclude<SyntaxThemeId, 'DEFAULT'>, Record<
  | '--syntax-editor-bg'
  | '--syntax-editor-text'
  | '--syntax-editor-caret'
  | '--syntax-gutter-bg'
  | '--prism-keyword'
  | '--prism-type'
  | '--prism-function'
  | '--prism-constant'
  | '--prism-macro'
  | '--prism-string'
  | '--prism-comment'
  | '--prism-number'
  | '--prism-operator',
  string
>> = {
  MONOKAI: {
    '--syntax-editor-bg': '#272822',
    '--syntax-editor-text': '#f8f8f2',
    '--syntax-editor-caret': '#f8f8f0',
    '--syntax-gutter-bg': '#20211c',
    '--prism-keyword': '#f92672',
    '--prism-type': '#66d9ef',
    '--prism-function': '#a6e22e',
    '--prism-constant': '#ae81ff',
    '--prism-macro': '#f92672',
    '--prism-string': '#e6db74',
    '--prism-comment': '#75715e',
    '--prism-number': '#ae81ff',
    '--prism-operator': '#f92672',
  },
  DRACULA: {
    '--syntax-editor-bg': '#282a36',
    '--syntax-editor-text': '#f8f8f2',
    '--syntax-editor-caret': '#ff79c6',
    '--syntax-gutter-bg': '#21222c',
    '--prism-keyword': '#ff79c6',
    '--prism-type': '#8be9fd',
    '--prism-function': '#50fa7b',
    '--prism-constant': '#bd93f9',
    '--prism-macro': '#ff79c6',
    '--prism-string': '#f1fa8c',
    '--prism-comment': '#6272a4',
    '--prism-number': '#bd93f9',
    '--prism-operator': '#ff79c6',
  },
  SOLARIZED_DARK: {
    '--syntax-editor-bg': '#002b36',
    '--syntax-editor-text': '#93a1a1',
    '--syntax-editor-caret': '#2aa198',
    '--syntax-gutter-bg': '#073642',
    '--prism-keyword': '#859900',
    '--prism-type': '#b58900',
    '--prism-function': '#268bd2',
    '--prism-constant': '#cb4b16',
    '--prism-macro': '#cb4b16',
    '--prism-string': '#2aa198',
    '--prism-comment': '#586e75',
    '--prism-number': '#d33682',
    '--prism-operator': '#93a1a1',
  },
  SOLARIZED_LIGHT: {
    '--syntax-editor-bg': '#fdf6e3',
    '--syntax-editor-text': '#586e75',
    '--syntax-editor-caret': '#268bd2',
    '--syntax-gutter-bg': '#eee8d5',
    '--prism-keyword': '#859900',
    '--prism-type': '#b58900',
    '--prism-function': '#268bd2',
    '--prism-constant': '#cb4b16',
    '--prism-macro': '#dc322f',
    '--prism-string': '#2aa198',
    '--prism-comment': '#93a1a1',
    '--prism-number': '#d33682',
    '--prism-operator': '#657b83',
  },
  NORD: {
    '--syntax-editor-bg': '#2e3440',
    '--syntax-editor-text': '#eceff4',
    '--syntax-editor-caret': '#88c0d0',
    '--syntax-gutter-bg': '#272c36',
    '--prism-keyword': '#81a1c1',
    '--prism-type': '#8fbcbb',
    '--prism-function': '#88c0d0',
    '--prism-constant': '#d08770',
    '--prism-macro': '#bf616a',
    '--prism-string': '#a3be8c',
    '--prism-comment': '#616e88',
    '--prism-number': '#b48ead',
    '--prism-operator': '#81a1c1',
  },
  ONE_DARK: {
    '--syntax-editor-bg': '#282c34',
    '--syntax-editor-text': '#abb2bf',
    '--syntax-editor-caret': '#528bff',
    '--syntax-gutter-bg': '#21252b',
    '--prism-keyword': '#c678dd',
    '--prism-type': '#e5c07b',
    '--prism-function': '#61afef',
    '--prism-constant': '#d19a66',
    '--prism-macro': '#e06c75',
    '--prism-string': '#98c379',
    '--prism-comment': '#5c6370',
    '--prism-number': '#d19a66',
    '--prism-operator': '#56b6c2',
  },
};

export function resolveBaseThemeColors(
  theme: ThemeMode,
  syntaxTheme: SyntaxThemeId
): Record<CustomThemeTokenKey, string> {
  const ws = BASE_WORKSPACE_TOKENS[theme] ?? BASE_WORKSPACE_TOKENS.DARK;
  const syn =
    syntaxTheme === 'DEFAULT'
      ? BASE_DEFAULT_SYNTAX_TOKENS[theme] ?? BASE_DEFAULT_SYNTAX_TOKENS.DARK
      : NAMED_SYNTAX_TOKENS[syntaxTheme] ?? BASE_DEFAULT_SYNTAX_TOKENS.DARK;
  return { ...ws, ...syn };
}

export interface CustomThemePreset {
  id: string;
  labelEn: string;
  labelMs: string;
  colors: Record<CustomThemeTokenKey, string>;
}

export const CUSTOM_THEME_PRESETS: CustomThemePreset[] = [
  {
    id: 'CYBER_TEAL',
    labelEn: 'Cyber Teal Lab',
    labelMs: 'Makmal Cyber Teal',
    colors: {
      '--ide-app-bg': '#071018',
      '--ide-panel-surface': '#0d1a26',
      '--ide-header-surface': '#122233',
      '--ide-border-subtle': '#1f3b54',
      '--ide-canvas-bench': '#060c14',
      '--ide-accent': '#14b8a6',
      '--syntax-editor-bg': '#09131d',
      '--syntax-editor-text': '#e2f1f8',
      '--syntax-editor-caret': '#2dd4bf',
      '--syntax-gutter-bg': '#070f17',
      '--prism-keyword': '#38bdf8',
      '--prism-type': '#2dd4bf',
      '--prism-function': '#a7f3d0',
      '--prism-constant': '#fbbf24',
      '--prism-macro': '#fb7185',
      '--prism-string': '#34d399',
      '--prism-comment': '#64748b',
      '--prism-number': '#f472b6',
      '--prism-operator': '#7dd3fc',
    },
  },
  {
    id: 'CRIMSON_FORGE',
    labelEn: 'Crimson Forge',
    labelMs: 'Tempa Merah Gelap',
    colors: {
      '--ide-app-bg': '#0a0709',
      '--ide-panel-surface': '#140e12',
      '--ide-header-surface': '#1d1218',
      '--ide-border-subtle': '#4a1d28',
      '--ide-canvas-bench': '#080507',
      '--ide-accent': '#f43f5e',
      '--syntax-editor-bg': '#100a0d',
      '--syntax-editor-text': '#f5e9ec',
      '--syntax-editor-caret': '#fb7185',
      '--syntax-gutter-bg': '#160d11',
      '--prism-keyword': '#fb7185',
      '--prism-type': '#f59e0b',
      '--prism-function': '#38bdf8',
      '--prism-constant': '#fde047',
      '--prism-macro': '#f43f5e',
      '--prism-string': '#4ade80',
      '--prism-comment': '#7e6870',
      '--prism-number': '#fb923c',
      '--prism-operator': '#fda4af',
    },
  },
  {
    id: 'SYNTHWAVE_NIGHT',
    labelEn: 'Synthwave Night',
    labelMs: 'Malam Synthwave',
    colors: {
      '--ide-app-bg': '#140f24',
      '--ide-panel-surface': '#1d1635',
      '--ide-header-surface': '#251c45',
      '--ide-border-subtle': '#3f2e6e',
      '--ide-canvas-bench': '#100c1d',
      '--ide-accent': '#e879f9',
      '--syntax-editor-bg': '#18122b',
      '--syntax-editor-text': '#f3e8ff',
      '--syntax-editor-caret': '#22d3ee',
      '--syntax-gutter-bg': '#130e22',
      '--prism-keyword': '#f472b6',
      '--prism-type': '#22d3ee',
      '--prism-function': '#a78bfa',
      '--prism-constant': '#facc15',
      '--prism-macro': '#fb7185',
      '--prism-string': '#34d399',
      '--prism-comment': '#7c6fa0',
      '--prism-number': '#fb923c',
      '--prism-operator': '#c084fc',
    },
  },
  {
    id: 'FOREST_PAPER',
    labelEn: 'Warm Paper & Pine',
    labelMs: 'Kertas Hangat & Pain',
    colors: {
      '--ide-app-bg': '#f4efe6',
      '--ide-panel-surface': '#fffcf5',
      '--ide-header-surface': '#ebe3d3',
      '--ide-border-subtle': '#d3c7b0',
      '--ide-canvas-bench': '#e5dccb',
      '--ide-accent': '#0f766e',
      '--syntax-editor-bg': '#fdfaf2',
      '--syntax-editor-text': '#292524',
      '--syntax-editor-caret': '#0f766e',
      '--syntax-gutter-bg': '#f2eadb',
      '--prism-keyword': '#9333ea',
      '--prism-type': '#0f766e',
      '--prism-function': '#1d4ed8',
      '--prism-constant': '#b45309',
      '--prism-macro': '#be123c',
      '--prism-string': '#15803d',
      '--prism-comment': '#8c8273',
      '--prism-number': '#c2410c',
      '--prism-operator': '#57534e',
    },
  },
];

export type LearningDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export type LearningCategory =
  | 'CPP_BASICS'
  | 'STRUCTURE_CONTROL'
  | 'COMPONENTS_SENSORS'
  | 'LIBRARIES_PROTOCOLS'
  | 'IOT_ESP32'
  | 'PROJECTS';

export interface LearningQuizQuestion {
  id: string;
  questionMs: string;
  questionEn: string;
  optionsMs: string[];
  optionsEn: string[];
  correctIndex: number;
  explanationMs: string;
  explanationEn: string;
}

export interface LearningCodingChallenge {
  promptMs: string;
  promptEn: string;
  starterCode: string;
  solutionCode: string;
  hintMs: string;
  hintEn: string;
  requiredPatterns: Array<{
    regexSource: string;
    descriptionMs: string;
    descriptionEn: string;
  }>;
  mustCompileClean: boolean;
}

export interface LearningWiringStep {
  step: number;
  fromLabel: string;
  toLabel: string;
  wireColor: string;
  noteMs: string;
  noteEn: string;
}

export interface LearningLesson {
  id: string;
  level: LearningDifficulty;
  category: LearningCategory;
  order: number;
  boardId: string;
  titleMs: string;
  titleEn: string;
  summaryMs: string;
  summaryEn: string;
  conceptsMs: string[];
  conceptsEn: string[];
  componentsNeeded: string[];
  librariesNeeded: string[];
  exampleId?: string;
  sketchFileName: string;
  code: string;
  lineExplanations: Record<number, { ms: string; en: string }>;
  wiringSteps?: LearningWiringStep[];
  quiz: LearningQuizQuestion[];
  challenge: LearningCodingChallenge;
}

export type CodeExplorerTokenKind =
  | 'HEADER'
  | 'LIFECYCLE'
  | 'FUNCTION'
  | 'CONTROL'
  | 'TYPE'
  | 'CONSTANT'
  | 'LIBRARY_API'
  | 'OBJECT';

export interface CodeExplorerTokenExplanation {
  token: string;
  kind: CodeExplorerTokenKind;
  signature?: string;
  summaryMs: string;
  summaryEn: string;
  lineNumbers: number[];
  exampleUsage: string;
}

export interface CodeExplorerAnalysis {
  headers: Array<{
    header: string;
    libraryName: string;
    installed: boolean;
    purposeMs: string;
    purposeEn: string;
    line: number;
  }>;
  functionsDeclared: Array<{
    name: string;
    returnType: string;
    params: string;
    line: number;
  }>;
  controlFlow: {
    ifCount: number;
    loopCount: number;
    switchCount: number;
  };
  symbols: CodeExplorerTokenExplanation[];
}

export interface LearningProgressState {
  completedLessonIds: string[];
  passedChallengeIds: string[];
  quizScores: Record<string, { score: number; total: number }>;
  lastLessonId: string | null;
}

