export type LanguageCode = 'ms' | 'en';
export type ThemeMode = 'DARK' | 'LIGHT' | 'BLACK_RED';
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
export type ActiveScreen = 'MAIN_MENU' | 'IDE';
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
  oledLines: string[];
  tftLines: string[];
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
  source: 'sim' | 'usb' | 'rx';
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
  label: string;
  vendorId?: number;
  productId?: number;
}

export interface HardwareUploadUiState {
  connectedPortLabel: string | null;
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
