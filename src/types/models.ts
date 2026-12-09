export type LanguageCode = 'ms' | 'en';
export type ThemeMode = 'DARK' | 'LIGHT' | 'BLACK_RED';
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

export type SerialTab = 'COMPILE' | 'MONITOR' | 'PLOTTER' | 'OSCILLOSCOPE' | 'WIRELESS';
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
  [key: string]: unknown;
}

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
  x: number;
  y: number;
  rotation: number;
  scale?: number;
  params: ComponentParams;
  runtimeState: ComponentRuntimeState;
}

export interface WireConnection {
  id: string;
  fromRef: string;
  toRef: string;
  color: string;
  autoRoute?: boolean;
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
  isCustomZip?: boolean;
  isCustomCreated?: boolean;
  folderPath?: string;
  files?: SketchFileTab[];
  sampleSnippet?: string;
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

export interface WirelessPacket {
  id: string;
  timestampMs: number;
  protocol: 'WIFI' | 'HTTP' | 'MQTT' | 'WS' | 'BLE' | 'BT_CLASSIC';
  direction: 'TX' | 'RX' | 'SYS';
  topicOrPeer: string;
  payload: string;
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
  publishedAt?: string | null;
  releaseNotes: string;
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
  };
}
