import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  AlignLeft,
  ArrowRight,
  BookOpen,
  Braces,
  Cable,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code2,
  Cpu,
  Eye,
  FileCode2,
  FolderOpen,
  FolderPlus,
  Lightbulb,
  ListOrdered,
  Loader2,
  MessageSquareCode,
  Palette,
  PanelLeft,
  Pencil,
  Plus,
  Redo2,
  Replace,
  Search,
  Settings,
  Undo2,
  Usb,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  analyzeSymbolAndSyntaxDiagnostics,
  applyCodeAutoFix,
  type CodeAutoFix,
  type UnifiedDiagnosticItem,
} from '../compiler/arduinoCompiler';
import { getExpectedMainSketchFileName } from '../hardware/webSerialAndUploader';
import { useIde } from '../state/useIdeStore';
import { SYNTAX_THEME_OPTIONS } from '../types/models';
import { formatArduinoCode } from './arduinoCodeFormatter';
import {
  highlightCodeLinesWithPrism,
  type HighlightTokenType,
} from './arduinoCppHighlighter';
import {
  buildAutocompleteSuggestions,
  countUnclosedBraces,
  CPP_ARDUINO_CATALOG,
  extractSketchSymbols,
  extractWordPrefixBeforeCursor,
  findMatchingBracket,
  getSuggestionCursorPos,
  isPositionInsideStringLiteral,
  toggleLineComment,
  type AutocompleteKind,
  type AutocompleteSuggestion,
} from './editorAutocomplete';
import {
  extractSelectionToConstant,
  extractSelectionToFunction,
  findIdentifierOccurrences,
  getSymbolAtCursor,
  isValidIdentifier,
  renameSymbolInCode,
  toggleDefineConstOnCurrentLine,
  wrapSelectionWithBlock,
} from './editorRefactor';
import { OllamaLiveCopilotStrip } from './OllamaLiveCopilotStrip';

interface EditorSuggestionItem {
  label: string;
  insertText: string;
  detail?: string;
  kind?: AutocompleteKind;
  cursorOffsetFromStart?: number;
  cursorBack?: number;
}

interface EditorSuggestionContext {
  triggerLabel: string;
  replaceStart: number;
  items: EditorSuggestionItem[];
}

interface UndoEntry {
  code: string;
  start: number;
  end: number;
}

const AUTO_PAIRS: Record<string, string> = {
  '(': ')',
  '{': '}',
  '[': ']',
  '"': '"',
  "'": "'",
};

const CLOSING_BRACKETS = new Set([')', '}', ']']);

interface QuickSnippetAction {
  id: string;
  label: string;
  template: string;
  placeholder?: string;
  statement?: boolean;
  detail: string;
  detailMs: string;
}

const ARDUINO_QUICK_SNIPPETS: QuickSnippetAction[] = [
  {
    id: 'pinMode',
    label: 'pinMode',
    template: 'pinMode(pin, OUTPUT);',
    placeholder: 'pin',
    statement: true,
    detail: 'Configure pin mode (OUTPUT / INPUT / INPUT_PULLUP)',
    detailMs: 'Tetapkan mod pin (OUTPUT / INPUT / INPUT_PULLUP)',
  },
  {
    id: 'digitalWrite',
    label: 'digitalWrite',
    template: 'digitalWrite(pin, HIGH);',
    placeholder: 'pin',
    statement: true,
    detail: 'Write HIGH or LOW to a digital pin',
    detailMs: 'Tulis HIGH atau LOW ke pin digital',
  },
  {
    id: 'digitalRead',
    label: 'digitalRead',
    template: 'digitalRead(pin)',
    placeholder: 'pin',
    statement: false,
    detail: 'Read digital state from a pin',
    detailMs: 'Baca status digital daripada pin',
  },
  {
    id: 'analogRead',
    label: 'analogRead',
    template: 'analogRead(A0)',
    placeholder: 'A0',
    statement: false,
    detail: 'Read analog voltage level on pin',
    detailMs: 'Baca aras voltan analog pada pin',
  },
  {
    id: 'analogWrite',
    label: 'analogWrite',
    template: 'analogWrite(pin, 128);',
    placeholder: 'pin',
    statement: true,
    detail: 'Output PWM duty cycle to pin',
    detailMs: 'Keluarkan kitar tugas PWM ke pin',
  },
  {
    id: 'serialPrintln',
    label: 'Serial.println',
    template: 'Serial.println(val);',
    placeholder: 'val',
    statement: true,
    detail: 'Print line to Serial Monitor',
    detailMs: 'Cetak baris ke Serial Monitor',
  },
  {
    id: 'delay',
    label: 'delay',
    template: 'delay(500);',
    placeholder: '500',
    statement: true,
    detail: 'Pause execution in milliseconds',
    detailMs: 'Jeda pelaksanaan dalam milisaat',
  },
];

const PYTHON_QUICK_SNIPPETS: QuickSnippetAction[] = [
  {
    id: 'pyPinOut',
    label: 'Pin.OUT',
    template: 'pin = Pin(2, Pin.OUT)',
    placeholder: '2',
    statement: true,
    detail: 'Configure GPIO output pin',
    detailMs: 'Tetapkan pin output GPIO',
  },
  {
    id: 'pyValueWrite',
    label: 'pin.value(1)',
    template: 'pin.value(1)',
    placeholder: '1',
    statement: true,
    detail: 'Set digital output state',
    detailMs: 'Tetapkan status output digital',
  },
  {
    id: 'pyValueRead',
    label: 'pin.value()',
    template: 'pin.value()',
    statement: false,
    detail: 'Read digital pin value',
    detailMs: 'Baca nilai pin digital',
  },
  {
    id: 'pyAdcRead',
    label: 'ADC.read',
    template: 'ADC(Pin(34)).read()',
    placeholder: '34',
    statement: false,
    detail: 'Read analog ADC channel',
    detailMs: 'Baca saluran analog ADC',
  },
  {
    id: 'pyPwm',
    label: 'PWM',
    template: 'PWM(Pin(2), freq=1000, duty=512)',
    placeholder: '2',
    statement: true,
    detail: 'Configure PWM signal',
    detailMs: 'Tetapkan isyarat PWM',
  },
  {
    id: 'pyPrint',
    label: 'print',
    template: 'print(val)',
    placeholder: 'val',
    statement: true,
    detail: 'Print value to REPL console',
    detailMs: 'Cetak nilai ke konsol REPL',
  },
  {
    id: 'pySleep',
    label: 'sleep_ms',
    template: 'time.sleep_ms(500)',
    placeholder: '500',
    statement: true,
    detail: 'Sleep in milliseconds',
    detailMs: 'Jeda dalam milisaat',
  },
];

const MEMBER_OPTIONS_BY_TYPE: Record<string, string[]> = {
  Serial: [
    'begin(115200);',
    'println(',
    'print(',
    'printf("%d\\n", ',
    'available()',
    'read()',
    "readStringUntil('\\n')",
    'write(',
    'flush();',
  ],
  WiFi: [
    'begin(ssid, password);',
    'mode(WIFI_STA);',
    'status() == WL_CONNECTED',
    'localIP()',
    'softAP(ssid, pass);',
    'RSSI()',
    'macAddress()',
    'disconnect();',
  ],
  ESP: [
    'restart();',
    'getFreeHeap()',
    'getChipModel()',
    'getCpuFreqMHz()',
    'deepSleep(1000000ULL);',
  ],
  Wire: [
    'begin();',
    'beginTransmission(0x3C);',
    'write(',
    'endTransmission();',
    'requestFrom(addr, qty);',
    'available()',
    'read()',
  ],
  SPI: [
    'begin();',
    'beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));',
    'transfer(',
    'endTransaction();',
    'setFrequency(',
  ],
  Adafruit_SSD1306: [
    'begin(SSD1306_SWITCHCAPVCC, 0x3C)',
    'clearDisplay();',
    'display();',
    'setTextSize(1);',
    'setTextColor(WHITE);',
    'setCursor(0, 0);',
    'println(',
    'drawBitmap(',
    'fillCircle(',
    'drawRect(',
  ],
  TFT_eSPI: [
    'init();',
    'fillScreen(TFT_BLACK);',
    'setTextColor(TFT_WHITE, TFT_BLACK);',
    'setCursor(0, 0);',
    'drawString(',
    'drawRGBBitmap(',
    'fillCircle(',
    'drawRect(',
  ],
  LiquidCrystal_I2C: [
    'init();',
    'backlight();',
    'clear();',
    'setCursor(0, 0);',
    'print(',
    'createChar(',
  ],
  Servo: [
    'attach(pin);',
    'write(90);',
    'writeMicroseconds(1500);',
    'read()',
    'attached()',
    'detach();',
  ],
  DHT: [
    'begin();',
    'readTemperature()',
    'readHumidity()',
    'computeHeatIndex(t, h, false)',
  ],
  Adafruit_NeoPixel: [
    'begin();',
    'show();',
    'clear();',
    'setPixelColor(0, strip.Color(255, 0, 0));',
    'setBrightness(50);',
    'Color(255, 0, 0)',
  ],
  EEPROM: [
    'begin(512);',
    'read(0)',
    'write(0, val);',
    'commit();',
    'get(0, data);',
    'put(0, data);',
  ],
  Preferences: [
    'begin("app", false);',
    'putInt("key", 0);',
    'getInt("key", 0)',
    'putString("key", "val");',
    'getString("key", "")',
    'end();',
  ],
  WiFiClient: [
    'connect(host, port)',
    'connected()',
    'available()',
    'read()',
    'print(',
    'println(',
    'stop();',
  ],
  PubSubClient: [
    'setServer(broker, 1883);',
    'setCallback(callback);',
    'connect("esp32Client")',
    'connected()',
    'publish("topic", "msg");',
    'subscribe("topic");',
    'loop();',
  ],
  HTTPClient: ['begin(url);', 'GET()', 'POST(payload)', 'getString()', 'end();'],
  String: [
    'length()',
    'trim();',
    'toInt()',
    'toFloat()',
    'c_str()',
    'indexOf(',
    'substring(',
    'equals(',
    'startsWith(',
  ],
  LittleFS: [
    'begin(true)',
    'open("/data.txt", "r")',
    'open("/data.txt", "w")',
    'exists("/data.txt")',
    'remove("/data.txt")',
  ],
  SPIFFS: [
    'begin(true)',
    'open("/data.txt", "r")',
    'exists("/data.txt")',
    'format()',
  ],
  SD: [
    'begin(SS)',
    'open("/log.txt", FILE_WRITE)',
    'exists("/log.txt")',
    'mkdir("/logs")',
  ],
  File: [
    'available()',
    'read()',
    'readString()',
    'println(',
    'print(',
    'close();',
    'size()',
  ],
  WebServer: [
    'on("/", handleRoot);',
    'begin();',
    'handleClient();',
    'send(200, "text/plain", "OK");',
    'arg("plain")',
  ],
  BluetoothSerial: [
    'begin("ESP32_BT");',
    'available()',
    'read()',
    'println(',
    'print(',
    'hasClient()',
  ],
  JsonDocument: [
    'clear();',
    '["sensor"] = ',
    'as<String>()',
    'containsKey("key")',
  ],
  RTC_DS3231: [
    'begin()',
    'now()',
    'lostPower()',
    'adjust(DateTime(F(__DATE__), F(__TIME__)));',
  ],
  DateTime: ['year()', 'month()', 'day()', 'hour()', 'minute()', 'second()'],
  MFRC522: [
    'PCD_Init();',
    'PICC_IsNewCardPresent()',
    'PICC_ReadCardSerial()',
    'PICC_HaltA();',
  ],
  HX711: [
    'begin(doutPin, sckPin);',
    'is_ready()',
    'tare();',
    'get_units(10)',
    'set_scale(',
  ],
  IPAddress: ['toString()'],
  std: ['string', 'vector<', 'min(', 'max(', 'to_string('],
};

const INSTANCE_NAME_TO_TYPE: Record<string, string> = {
  Serial: 'Serial',
  Serial1: 'Serial',
  Serial2: 'Serial',
  SerialBT: 'BluetoothSerial',
  WiFi: 'WiFi',
  ESP: 'ESP',
  Wire: 'Wire',
  Wire1: 'Wire',
  SPI: 'SPI',
  LittleFS: 'LittleFS',
  SPIFFS: 'SPIFFS',
  SD: 'SD',
  display: 'Adafruit_SSD1306',
  oled: 'Adafruit_SSD1306',
  tft: 'TFT_eSPI',
  lcd: 'LiquidCrystal_I2C',
  servo: 'Servo',
  myServo: 'Servo',
  dht: 'DHT',
  strip: 'Adafruit_NeoPixel',
  pixels: 'Adafruit_NeoPixel',
  EEPROM: 'EEPROM',
  prefs: 'Preferences',
  preferences: 'Preferences',
  client: 'WiFiClient',
  mqtt: 'PubSubClient',
  http: 'HTTPClient',
  server: 'WebServer',
  doc: 'JsonDocument',
  rtc: 'RTC_DS3231',
  rfid: 'MFRC522',
  mfrc522: 'MFRC522',
  scale: 'HX711',
  file: 'File',
};

const PAREN_ARGS_BY_CALLEE: Record<string, string[]> = {
  pinMode: ['LED_BUILTIN, OUTPUT', '2, OUTPUT', '4, INPUT_PULLUP', '13, INPUT'],
  digitalWrite: ['LED_BUILTIN, HIGH', 'LED_BUILTIN, LOW', '2, HIGH', '2, LOW'],
  digitalRead: ['PIN_BTN', '4', '2'],
  analogRead: ['34', 'A0', '35'],
  analogWrite: ['2, 128', '2, 255', '2, 0'],
  ledcAttach: ['2, 5000, 8', 'pin, freq, 8'],
  ledcWrite: ['2, 128', '2, 255', '2, 0'],
  delay: ['1000', '500', '100', '10'],
  delayMicroseconds: ['10', '50', '100'],
  'Serial.begin': ['115200', '9600', '57600', '38400'],
  'Serial.println': ['"Siap!"', 'analogRead(A0)', 'WiFi.localIP()', 'millis()'],
  'Serial.print': ['"Nilai: "', 'val'],
  'Serial.printf': ['"Nilai: %d\\n", val', '"Suhu: %.2f C\\n", temp', '"Status: %s\\n", msg'],
  'WiFi.begin': ['"NamaWiFi", "KataLaluan"', 'ssid, password'],
  'Wire.begin': ['21, 22', ''],
  if: [
    'Serial.available() > 0',
    'digitalRead(PIN) == LOW',
    'WiFi.status() == WL_CONNECTED',
    'millis() - prevMs >= 1000',
  ],
  while: ['WiFi.status() != WL_CONNECTED', 'Serial.available() > 0', 'true'],
  for: ['int i = 0; i < 10; i++', 'int i = 0; i <= 255; i += 5'],
};

function tokenClassName(type: HighlightTokenType): string {
  switch (type) {
    case 'keyword':
      return 'text-[var(--prism-keyword)]';
    case 'type':
      return 'text-[var(--prism-type)]';
    case 'api':
      return 'text-[var(--prism-function)]';
    case 'constant':
      return 'text-[var(--prism-constant)]';
    case 'preproc':
      return 'text-[var(--prism-macro)]';
    case 'string':
      return 'text-[var(--prism-string)]';
    case 'comment':
      return 'text-[var(--prism-comment)]';
    case 'number':
      return 'text-[var(--prism-number)]';
    case 'operator':
      return 'text-[var(--prism-operator)]';
    case 'match':
      return 'bg-amber-400/40 text-amber-950 dark:text-amber-100 rounded-xs';
    default:
      return '';
  }
}

function kindBadgeMeta(kind?: AutocompleteKind): { text: string; cls: string } {
  switch (kind) {
    case 'format':
      return { text: '%fmt', cls: 'bg-amber-500/20 text-amber-400' };
    case 'serial':
      return { text: 'Serial', cls: 'bg-emerald-500/20 text-emerald-400' };
    case 'keyword':
      return { text: 'kw', cls: 'bg-purple-500/20 text-purple-300' };
    case 'type':
      return { text: 'type', cls: 'bg-sky-500/20 text-sky-300' };
    case 'preproc':
      return { text: '#prep', cls: 'bg-pink-500/20 text-pink-300' };
    case 'library':
      return { text: 'lib', cls: 'bg-indigo-500/20 text-indigo-300' };
    case 'symbol':
      return { text: 'sym', cls: 'bg-cyan-500/20 text-cyan-300' };
    default:
      return { text: 'fn', cls: 'bg-[#00979D]/20 text-teal-300' };
  }
}

function fileBadgeColor(name: string): string {
  const low = name.toLowerCase();
  if (low.endsWith('.ino')) return '#00979D';
  if (low.endsWith('.h') || low.endsWith('.hpp')) return '#a855f7';
  if (low.endsWith('.cpp') || low.endsWith('.c')) return '#3b82f6';
  if (low.endsWith('.py')) return '#f59e0b';
  return '#64748b';
}

function splitLineTokensForBracketHighlight(
  spans: Array<{ type: HighlightTokenType; text: string }>,
  lineStartOffset: number,
  activeOffset: number | null,
  partnerOffset: number | null,
  matched: boolean
): Array<{
  type: HighlightTokenType;
  text: string;
  bracketRole: 'active' | 'partner' | null;
  matched: boolean;
}> {
  if (activeOffset === null && partnerOffset === null) {
    return spans.map((sp) => ({ ...sp, bracketRole: null, matched }));
  }

  const out: Array<{
    type: HighlightTokenType;
    text: string;
    bracketRole: 'active' | 'partner' | null;
    matched: boolean;
  }> = [];

  let offset = lineStartOffset;
  for (const sp of spans) {
    const start = offset;
    const end = offset + sp.text.length;
    offset = end;

    const points: Array<{ at: number; role: 'active' | 'partner' }> = [];
    if (activeOffset !== null && activeOffset >= start && activeOffset < end) {
      points.push({ at: activeOffset, role: 'active' });
    }
    if (
      partnerOffset !== null &&
      partnerOffset !== activeOffset &&
      partnerOffset >= start &&
      partnerOffset < end
    ) {
      points.push({ at: partnerOffset, role: 'partner' });
    }

    if (points.length === 0) {
      out.push({ ...sp, bracketRole: null, matched });
      continue;
    }

    points.sort((a, b) => a.at - b.at);
    let cursor = start;
    for (const pt of points) {
      if (pt.at > cursor) {
        out.push({
          type: sp.type,
          text: sp.text.slice(cursor - start, pt.at - start),
          bracketRole: null,
          matched,
        });
      }
      out.push({
        type: sp.type,
        text: sp.text[pt.at - start],
        bracketRole: pt.role,
        matched,
      });
      cursor = pt.at + 1;
    }
    if (cursor < end) {
      out.push({
        type: sp.type,
        text: sp.text.slice(cursor - start),
        bracketRole: null,
        matched,
      });
    }
  }

  return out;
}

export const CodeEditorPane: React.FC = () => {
  const {
    state,
    t,
    selectedBoard,
    codeAnalysis,
    selectFileTab,
    addSketchFile,
    renameSketchFile,
    syncMainFileWithFolder,
    deleteSketchFile,
    updateFileCode,
    jumpToCodeLine,
    toggleBreakpoint,
    applyDetectedHardware,
    setPaneView,
    verifyCode,
    runVerifyCompileAndUpload,
    setActiveModal,
    setShowHardwareUpload,
    setShowThemeCustomizer,
    setShowSyntaxThemePreview,
    setSyntaxTheme,
    setFontSize,
  } = useIde();

  const selectedUsbLabel = useMemo(() => {
    const dev = state.hardware.usbDevices.find(
      (d) => d.id === state.hardware.selectedUsbPortId
    );
    return dev?.portPath || dev?.label || state.hardware.connectedPortLabel || null;
  }, [
    state.hardware.usbDevices,
    state.hardware.selectedUsbPortId,
    state.hardware.connectedPortLabel,
  ]);

  const activeFile = state.files[state.activeFileIndex] ?? state.files[0];
  const mainFile = state.files[0];
  const code = useMemo(() => (activeFile?.content ?? '').replace(/\r\n?/g, '\n'), [activeFile?.content]);
  const isPython = Boolean(activeFile?.name.toLowerCase().endsWith('.py'));
  const isMs = state.lang === 'ms';

  const expectedMainFileName = useMemo(
    () => getExpectedMainSketchFileName(state.sketchName, mainFile?.name),
    [state.sketchName, mainFile?.name]
  );
  const hasMainFileMismatch = Boolean(
    mainFile &&
      !mainFile.name.toLowerCase().endsWith('.py') &&
      mainFile.name !== expectedMainFileName
  );

  const [showAddFile, setShowAddFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [editingTabIdx, setEditingTabIdx] = useState<number | null>(null);
  const [editingTabName, setEditingTabName] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [showReplaceRow, setShowReplaceRow] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const [foldedStarts, setFoldedStarts] = useState<number[]>([]);
  const [showHardwareInspector, setShowHardwareInspector] = useState(false);
  const [showIdeExplorer, setShowIdeExplorer] = useState(false);
  const [showEditorSettings, setShowEditorSettings] = useState(false);
  const [quickFixLine, setQuickFixLine] = useState<number | null>(null);
  const [formatBadge, setFormatBadge] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState<boolean>(() => {
    try {
      return localStorage.getItem('arduinosim_line_numbers') !== 'false';
    } catch {
      return true;
    }
  });
  const [showQuickActions, setShowQuickActions] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('arduinosim_quick_actions_open');
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });
  const [recentQuickActionId, setRecentQuickActionId] = useState<string | null>(null);
  const quickActionTimerRef = useRef<number | null>(null);

  // Refactor Panel State
  const [showRefactorBar, setShowRefactorBar] = useState(false);
  const [renameTarget, setRenameTarget] = useState('');
  const [renameNewName, setRenameNewName] = useState('');
  const [renameAllFiles, setRenameAllFiles] = useState(false);
  const [extractNameDraft, setExtractNameDraft] = useState('helperTask');
  const [refactorFeedback, setRefactorFeedback] = useState<string | null>(null);

  // Autocomplete Popup State (start dismissed so plain line clicks never jump the editor height)
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);
  const [popupDismissed, setPopupDismissed] = useState(true);
  const [scrollState, setScrollState] = useState({ top: 0, left: 0 });
  const [editorViewportSize, setEditorViewportSize] = useState({ w: 480, h: 320 });

  const undoStackRef = useRef<UndoEntry[]>([]);
  const redoStackRef = useRef<UndoEntry[]>([]);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const handledKeyDownAutoPairRef = useRef(false);
  const lastHandledJumpTokenRef = useRef<number | null>(null);
  const linesRef = useRef<string[]>([]);
  const lineHeightPxRef = useRef(21);
  const popupNavigatedRef = useRef(false);
  const formatTimerRef = useRef<number | null>(null);
  const refactorFeedbackTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const editorSettingsRef = useRef<HTMLDivElement | null>(null);
  const editorSettingsBtnRef = useRef<HTMLButtonElement | null>(null);

  const activeSyntaxThemeMeta = useMemo(
    () =>
      SYNTAX_THEME_OPTIONS.find((opt) => opt.id === state.syntaxTheme) ??
      SYNTAX_THEME_OPTIONS[0],
    [state.syntaxTheme]
  );

  useEffect(() => {
    if (!showEditorSettings) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        editorSettingsRef.current &&
        !editorSettingsRef.current.contains(target) &&
        editorSettingsBtnRef.current &&
        !editorSettingsBtnRef.current.contains(target)
      ) {
        setShowEditorSettings(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowEditorSettings(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showEditorSettings]);

  useEffect(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    pendingSelectionRef.current = null;
    handledKeyDownAutoPairRef.current = false;
    setFoldedStarts([]);
    setQuickFixLine(null);
    setPopupDismissed(true);
  }, [state.activeFileIndex, state.sketchId]);

  const lines = useMemo(() => code.split('\n'), [code]);
  linesRef.current = lines;
  const fileBreakpointsSet = useMemo(
    () => new Set(state.breakpointsByFile[activeFile?.name ?? ''] ?? []),
    [state.breakpointsByFile, activeFile?.name]
  );
  const lineStartOffsets = useMemo(() => {
    const out: number[] = [];
    let pos = 0;
    for (const ln of lines) {
      out.push(pos);
      pos += ln.length + 1;
    }
    return out;
  }, [lines]);

  const highlightedLines = useMemo(
    () =>
      highlightCodeLinesWithPrism(
        code,
        isPython,
        showFindBar ? findQuery : '',
        findCaseSensitive
      ),
    [code, isPython, showFindBar, findQuery, findCaseSensitive]
  );
  const lineHeightPx = Math.round(state.fontSize * 1.5);
  lineHeightPxRef.current = lineHeightPx;
  const charWidthPx = useMemo(() => state.fontSize * 0.6015, [state.fontSize]);

  const matchingBracket = useMemo(
    () => findMatchingBracket(code, cursorPos, isPython),
    [code, cursorPos, isPython]
  );

  const findMatches = useMemo(() => {
    if (!showFindBar || !findQuery) return [] as Array<{ start: number; end: number }>;
    const hay = findCaseSensitive ? code : code.toLowerCase();
    const needle = findCaseSensitive ? findQuery : findQuery.toLowerCase();
    const out: Array<{ start: number; end: number }> = [];
    let pos = hay.indexOf(needle, 0);
    while (pos !== -1) {
      out.push({ start: pos, end: pos + findQuery.length });
      pos = hay.indexOf(needle, pos + Math.max(1, needle.length));
      if (out.length >= 2000) break;
    }
    return out;
  }, [code, findCaseSensitive, findQuery, showFindBar]);

  useEffect(() => {
    if (findMatches.length === 0) {
      setActiveMatchIdx(0);
    } else if (activeMatchIdx >= findMatches.length) {
      setActiveMatchIdx(0);
    }
  }, [activeMatchIdx, findMatches.length]);

  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (overlayRef.current) {
      overlayRef.current.scrollTop = ta.scrollTop;
      overlayRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
    setScrollState((prev) =>
      prev.top === ta.scrollTop && prev.left === ta.scrollLeft
        ? prev
        : { top: ta.scrollTop, left: ta.scrollLeft }
    );
  }, []);

  // Measure editor container size so floating autocomplete popup stays inside bounds
  useEffect(() => {
    const el = editorContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const ent of entries) {
        setEditorViewportSize({
          w: Math.round(ent.contentRect.width),
          h: Math.round(ent.contentRect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Synchronously restore selection range right after React commits controlled textarea value
  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const ta = textareaRef.current;
    if (pending && ta) {
      const clampedStart = Math.max(0, Math.min(code.length, pending.start));
      const clampedEnd = Math.max(clampedStart, Math.min(code.length, pending.end));
      ta.setSelectionRange(clampedStart, clampedEnd);
      pendingSelectionRef.current = null;
      setCursorPos(clampedStart);
      setSelectionRange({ start: clampedStart, end: clampedEnd });
    }
    syncScroll();
  }, [code, syncScroll]);

  const syncCursorFromTextarea = useCallback(
    (ta: HTMLTextAreaElement | null, dismissAutocomplete = false) => {
      if (!ta) return;
      if (dismissAutocomplete) {
        setPopupDismissed(true);
      }
      const s = ta.selectionStart ?? 0;
      const e = ta.selectionEnd ?? s;
      setCursorPos((prev) => (prev === s ? prev : s));
      setSelectionRange((prev) =>
        prev.start === s && prev.end === e ? prev : { start: s, end: e }
      );
    },
    []
  );

  // Keep cursorPos & bracket-pair highlight synced across mouse, touch, keyboard, and IME selection changes
  useEffect(() => {
    const onSelectionChange = () => {
      const ta = textareaRef.current;
      if (!ta || document.activeElement !== ta) return;
      syncCursorFromTextarea(ta, false);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [syncCursorFromTextarea]);

  const revealMatchAt = useCallback(
    (idx: number, focusTextarea = false) => {
      if (findMatches.length === 0) return;
      const safeIdx =
        ((idx % findMatches.length) + findMatches.length) % findMatches.length;
      const match = findMatches[safeIdx];
      setActiveMatchIdx(safeIdx);
      const ta = textareaRef.current;
      if (!ta) return;
      const before = code.slice(0, match.start);
      const targetLineIdx = before.split('\n').length - 1;
      ta.scrollTop = Math.max(0, targetLineIdx * lineHeightPx - 64);
      syncScroll();
      setCursorPos(match.start);
      setSelectionRange({ start: match.start, end: match.end });
      if (focusTextarea) {
        ta.focus();
      }
      ta.setSelectionRange(match.start, match.end);
    },
    [code, findMatches, lineHeightPx, syncScroll]
  );

  const navigateMatch = useCallback(
    (delta: 1 | -1) => {
      if (findMatches.length === 0) return;
      revealMatchAt(activeMatchIdx + delta, false);
    },
    [activeMatchIdx, findMatches.length, revealMatchAt]
  );

  // Jump to line on compiler diagnostic click (fires strictly once per jump token)
  useEffect(() => {
    if (!state.jumpToLine || state.jumpToLine.line <= 0) return;
    if (lastHandledJumpTokenRef.current === state.jumpToLine.token) return;
    lastHandledJumpTokenRef.current = state.jumpToLine.token;
    const ta = textareaRef.current;
    if (!ta) return;
    const curLines = linesRef.current;
    const targetIdx = Math.min(curLines.length - 1, Math.max(0, state.jumpToLine.line - 1));
    let offset = 0;
    for (let i = 0; i < targetIdx; i++) offset += curLines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(offset, offset);
    setCursorPos(offset);
    setSelectionRange({ start: offset, end: offset });
    ta.scrollTop = Math.max(0, targetIdx * lineHeightPxRef.current - 40);
    syncScroll();
  }, [state.jumpToLine, syncScroll]);

  const applyCodeUpdate = useCallback(
    (rawNextCode: string, nextCursorStart?: number, nextCursorEnd?: number) => {
      const nextCode = rawNextCode.replace(/\r\n?/g, '\n');
      setPopupDismissed(false);
      popupNavigatedRef.current = false;
      const curStart = textareaRef.current?.selectionStart ?? cursorPos;
      const curEnd = textareaRef.current?.selectionEnd ?? curStart;

      if (nextCursorStart !== undefined) {
        const cStart = Math.max(0, Math.min(nextCode.length, nextCursorStart));
        const cEnd = Math.max(
          cStart,
          Math.min(nextCode.length, nextCursorEnd ?? cStart)
        );
        if (nextCode === code) {
          if (textareaRef.current) {
            textareaRef.current.setSelectionRange(cStart, cEnd);
          }
          setCursorPos(cStart);
          setSelectionRange({ start: cStart, end: cEnd });
          return;
        }
        pendingSelectionRef.current = { start: cStart, end: cEnd };
        setCursorPos(cStart);
        setSelectionRange({ start: cStart, end: cEnd });
      }

      if (nextCode !== code) {
        undoStackRef.current = [
          ...undoStackRef.current.slice(-49),
          { code, start: curStart, end: curEnd },
        ];
        redoStackRef.current = [];
        updateFileCode(state.activeFileIndex, nextCode);
      }
    },
    [code, cursorPos, state.activeFileIndex, updateFileCode]
  );

  const insertIncludeHeader = useCallback(
    (headerName: string) => {
      const directive = `#include <${headerName}>`;
      if (code.includes(directive) || code.includes(`#include "${headerName}"`)) {
        return;
      }
      const next = `${directive}\n${code}`;
      applyCodeUpdate(next, directive.length + 1);
    },
    [applyCodeUpdate, code]
  );

  const quickSnippetActions = useMemo(
    () => (isPython ? PYTHON_QUICK_SNIPPETS : ARDUINO_QUICK_SNIPPETS),
    [isPython]
  );

  const toggleQuickActionsBar = useCallback(() => {
    setShowQuickActions((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('arduinosim_quick_actions_open', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (quickActionTimerRef.current !== null) {
        window.clearTimeout(quickActionTimerRef.current);
      }
    };
  }, []);

  const insertQuickSnippet = useCallback(
    (action: QuickSnippetAction) => {
      const ta = textareaRef.current;
      const start = ta?.selectionStart ?? selectionRange.start;
      const end = ta?.selectionEnd ?? selectionRange.end;
      const selectedText = code.slice(start, end);
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const beforeOnLine = code.slice(lineStart, start);
      const lineIndent = beforeOnLine.match(/^(\s*)/)?.[1] ?? '';

      let snippetBody = action.template;
      let targetToken = action.placeholder;

      const trimmedSel = selectedText.trim();
      if (trimmedSel && !selectedText.includes('\n') && action.placeholder) {
        const phIdx = action.template.indexOf(action.placeholder);
        if (phIdx !== -1) {
          snippetBody =
            action.template.slice(0, phIdx) +
            trimmedSel +
            action.template.slice(phIdx + action.placeholder.length);
          targetToken = trimmedSel;
        }
      }

      const trimmedBefore = beforeOnLine.trimEnd();
      const shouldStartNewLine =
        Boolean(action.statement) &&
        start === end &&
        trimmedBefore.length > 0 &&
        /[;{}:\])]$/.test(trimmedBefore);

      const prefix = shouldStartNewLine ? `\n${lineIndent}` : '';
      const insertion = `${prefix}${snippetBody}`;
      const nextCode = `${code.slice(0, start)}${insertion}${code.slice(end)}`;

      let nextSelStart = start + insertion.length;
      let nextSelEnd = nextSelStart;
      if (targetToken) {
        const tokIdx = snippetBody.indexOf(targetToken);
        if (tokIdx !== -1) {
          nextSelStart = start + prefix.length + tokIdx;
          nextSelEnd = nextSelStart + targetToken.length;
        }
      }

      applyCodeUpdate(nextCode, nextSelStart, nextSelEnd);
      setRecentQuickActionId(action.id);
      if (quickActionTimerRef.current !== null) {
        window.clearTimeout(quickActionTimerRef.current);
      }
      quickActionTimerRef.current = window.setTimeout(() => {
        setRecentQuickActionId(null);
        quickActionTimerRef.current = null;
      }, 450);

      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    },
    [applyCodeUpdate, code, selectionRange.end, selectionRange.start]
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    const curStart = textareaRef.current?.selectionStart ?? cursorPos;
    const curEnd = textareaRef.current?.selectionEnd ?? curStart;
    redoStackRef.current = [
      ...redoStackRef.current,
      { code, start: curStart, end: curEnd },
    ];
    pendingSelectionRef.current = { start: prev.start, end: prev.end };
    setCursorPos(prev.start);
    setSelectionRange({ start: prev.start, end: prev.end });
    updateFileCode(state.activeFileIndex, prev.code);
  }, [code, cursorPos, state.activeFileIndex, updateFileCode]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    const curStart = textareaRef.current?.selectionStart ?? cursorPos;
    const curEnd = textareaRef.current?.selectionEnd ?? curStart;
    undoStackRef.current = [
      ...undoStackRef.current,
      { code, start: curStart, end: curEnd },
    ];
    pendingSelectionRef.current = { start: next.start, end: next.end };
    setCursorPos(next.start);
    setSelectionRange({ start: next.start, end: next.end });
    updateFileCode(state.activeFileIndex, next.code);
  }, [code, cursorPos, state.activeFileIndex, updateFileCode]);

  const handleFormatCode = useCallback(() => {
    const ta = textareaRef.current;
    const curPos = ta?.selectionStart ?? cursorPos;
    const origPrefix = code.slice(0, Math.max(0, Math.min(code.length, curPos)));
    const nonWsTarget = origPrefix.replace(/\s/g, '').length;
    const formatted = formatArduinoCode(code, isPython);

    let nextCursor = 0;
    if (nonWsTarget === 0) {
      const firstNonWs = formatted.search(/\S/);
      nextCursor = firstNonWs === -1 ? 0 : firstNonWs;
    } else {
      let seen = 0;
      nextCursor = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        if (!/\s/.test(formatted[i])) {
          seen++;
          if (seen === nonWsTarget) {
            nextCursor = i + 1;
            break;
          }
        }
      }
    }

    applyCodeUpdate(formatted, nextCursor);
    setFormatBadge(true);
    if (formatTimerRef.current !== null) {
      window.clearTimeout(formatTimerRef.current);
    }
    formatTimerRef.current = window.setTimeout(() => {
      setFormatBadge(false);
      formatTimerRef.current = null;
    }, 1400);
  }, [applyCodeUpdate, code, cursorPos, isPython]);

  const handleToggleLineComment = useCallback(() => {
    const ta = textareaRef.current;
    const start = ta?.selectionStart ?? selectionRange.start;
    const end = ta?.selectionEnd ?? selectionRange.end;
    const res = toggleLineComment(code, start, end, isPython);
    applyCodeUpdate(res.nextCode, res.nextSelStart, res.nextSelEnd);
    ta?.focus();
  }, [applyCodeUpdate, code, isPython, selectionRange.end, selectionRange.start]);

  const jumpToMatchingBracket = useCallback(() => {
    if (!matchingBracket || matchingBracket.partnerOffset === null) return;
    const ta = textareaRef.current;
    if (!ta) return;
    const target = matchingBracket.partnerOffset;
    const targetLineIdx = Math.max(0, (matchingBracket.partnerLine ?? 1) - 1);
    ta.focus();
    ta.setSelectionRange(target, target);
    setCursorPos(target);
    setSelectionRange({ start: target, end: target });
    ta.scrollTop = Math.max(0, targetLineIdx * lineHeightPx - 64);
    syncScroll();
  }, [lineHeightPx, matchingBracket, syncScroll]);

  const showRefactorNotice = useCallback((msg: string) => {
    setRefactorFeedback(msg);
    if (refactorFeedbackTimerRef.current !== null) {
      window.clearTimeout(refactorFeedbackTimerRef.current);
    }
    refactorFeedbackTimerRef.current = window.setTimeout(() => {
      setRefactorFeedback(null);
      refactorFeedbackTimerRef.current = null;
    }, 2600);
  }, []);

  const openRefactorPanel = useCallback(() => {
    const ta = textareaRef.current;
    const start = ta?.selectionStart ?? selectionRange.start;
    const end = ta?.selectionEnd ?? selectionRange.end;
    const sym = getSymbolAtCursor(code, start, end);
    if (sym) {
      setRenameTarget(sym.symbol);
      setRenameNewName(sym.symbol);
    } else {
      setRenameTarget('');
      setRenameNewName('');
    }
    setShowRefactorBar(true);
    window.requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }, [code, selectionRange.end, selectionRange.start]);

  // Global keyboard shortcuts scoped to CodeEditorPane (Find, Replace, Format, F2 Refactor, Bracket Jump)
  useEffect(() => {
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (state.activeScreen !== 'IDE') return;
      if (
        state.activeModal ||
        state.showKeyboardShortcuts ||
        state.showThemeCustomizer ||
        state.showSyntaxThemePreview ||
        state.showHardwareUpload ||
        state.showTeaching
      ) {
        return;
      }
      const k = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (k === 'f' || k === 'h')) {
        e.preventDefault();
        if (state.paneView === 'CIRCUIT') {
          setPaneView('SPLIT');
        }
        const ta = textareaRef.current;
        if (ta) {
          const sel = code.slice(ta.selectionStart ?? 0, ta.selectionEnd ?? 0);
          if (sel && !sel.includes('\n') && sel.length <= 80) {
            setFindQuery(sel);
          }
        }
        setShowFindBar(true);
        if (k === 'h') setShowReplaceRow(true);
        window.requestAnimationFrame(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        });
        return;
      }

      if (e.key === 'F2' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (state.paneView === 'CIRCUIT') setPaneView('SPLIT');
        openRefactorPanel();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '\\' || e.code === 'Backslash')) {
        if (matchingBracket && matchingBracket.partnerOffset !== null) {
          e.preventDefault();
          jumpToMatchingBracket();
        }
        return;
      }

      if (
        (e.shiftKey && e.altKey && !e.ctrlKey && !e.metaKey && k === 'f') ||
        ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && k === 't')
      ) {
        e.preventDefault();
        handleFormatCode();
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown);
    };
  }, [
    code,
    handleFormatCode,
    jumpToMatchingBracket,
    matchingBracket,
    openRefactorPanel,
    setPaneView,
    state.activeModal,
    state.activeScreen,
    state.paneView,
    state.showHardwareUpload,
    state.showKeyboardShortcuts,
    state.showSyntaxThemePreview,
    state.showThemeCustomizer,
    state.showTeaching,
  ]);

  useEffect(() => {
    return () => {
      if (formatTimerRef.current !== null) window.clearTimeout(formatTimerRef.current);
      if (refactorFeedbackTimerRef.current !== null) window.clearTimeout(refactorFeedbackTimerRef.current);
    };
  }, []);

  const { cursorLine, cursorCol } = useMemo(() => {
    const pos = Math.max(0, Math.min(code.length, cursorPos));
    const before = code.slice(0, pos);
    const ln = (before.match(/\n/g)?.length ?? 0) + 1;
    const lastNl = before.lastIndexOf('\n');
    const col = pos - lastNl;
    return { cursorLine: ln, cursorCol: col };
  }, [code, cursorPos]);

  const { declaredVarTypes, sketchSymbols } = useMemo(() => {
    const map: Record<string, string> = { ...INSTANCE_NAME_TO_TYPE };
    const combinedCode = state.files.map((f) => f.content).join('\n');
    const typePattern =
      /\b(Servo|LiquidCrystal_I2C|LiquidCrystal|Adafruit_SSD1306|Adafruit_ILI9341|Adafruit_ST7735|TFT_eSPI|DHT|Adafruit_NeoPixel|Preferences|WiFiClient|PubSubClient|HTTPClient|WebServer|BluetoothSerial|HardwareSerial|JsonDocument|StaticJsonDocument|RTC_DS3231|MFRC522|HX711|File|IPAddress|String)\s+([A-Za-z_][A-Za-z0-9_]*)\b/g;
    let m: RegExpExecArray | null;
    while ((m = typePattern.exec(combinedCode)) !== null) {
      const rawType = m[1];
      const varName = m[2];
      if (rawType === 'HardwareSerial') map[varName] = 'Serial';
      else if (rawType === 'LiquidCrystal') map[varName] = 'LiquidCrystal_I2C';
      else if (rawType === 'Adafruit_ILI9341' || rawType === 'Adafruit_ST7735') map[varName] = 'TFT_eSPI';
      else if (rawType === 'StaticJsonDocument') map[varName] = 'JsonDocument';
      else map[varName] = rawType;
    }

    return {
      declaredVarTypes: map,
      sketchSymbols: extractSketchSymbols(combinedCode),
    };
  }, [state.files]);

  const installedHeaderNames = useMemo(() => {
    const installedFromMgr = state.libraries.flatMap((lib) =>
      lib.installed ? lib.headers : []
    );
    const baseHeaders = [
      'Arduino.h',
      'WiFi.h',
      'Wire.h',
      'SPI.h',
      'HTTPClient.h',
      'WebServer.h',
      'LittleFS.h',
      'SPIFFS.h',
      'SD.h',
      'EEPROM.h',
      'Preferences.h',
      'BluetoothSerial.h',
      'Servo.h',
      'ESP32Servo.h',
      'LiquidCrystal_I2C.h',
      'Adafruit_SSD1306.h',
      'Adafruit_GFX.h',
      'TFT_eSPI.h',
      'DHT.h',
      'Adafruit_NeoPixel.h',
      'ArduinoJson.h',
      'RTClib.h',
      'MFRC522.h',
      'FastLED.h',
      'OneWire.h',
      'DallasTemperature.h',
    ];
    return Array.from(new Set([...installedFromMgr, ...baseHeaders]));
  }, [state.libraries]);

  const fullAutocompleteCatalog = useMemo<AutocompleteSuggestion[]>(() => {
    const libSuggestions: AutocompleteSuggestion[] = [];
    state.libraries.forEach((lib) => {
      if (!lib.installed) return;
      lib.headers.forEach((h) => {
        libSuggestions.push({
          insert: `#include <${h}>`,
          kind: 'library',
          detail: `Library ${lib.name}`,
        });
      });
      if (lib.isCustomCreated || (lib.files && lib.files.length > 0)) {
        const cleanCls = lib.name.replace(/[^A-Za-z0-9_]/g, '');
        if (cleanCls) {
          libSuggestions.push({
            insert: cleanCls,
            kind: 'library',
            detail: `Kelas tersuai ${lib.name}`,
          });
        }
      }
    });
    return [...sketchSymbols, ...CPP_ARDUINO_CATALOG, ...libSuggestions];
  }, [sketchSymbols, state.libraries]);

  const suggestionContext = useMemo<EditorSuggestionContext | null>(() => {
    const pos = Math.max(0, Math.min(code.length, cursorPos));
    const before = code.slice(0, pos);
    const after = code.slice(pos);
    const currentLineStart = before.lastIndexOf('\n') + 1;
    const lineBeforeCursor = before.slice(currentLineStart);

    // 0. Format specifier / bare '%' trigger (works inside Serial.printf("% and outside strings!)
    const wordPrefix = extractWordPrefixBeforeCursor(before);
    if (wordPrefix.startsWith('%')) {
      const percentItems = buildAutocompleteSuggestions({
        wordPrefix,
        beforeCursor: before,
        catalog: fullAutocompleteCatalog,
      });
      if (percentItems.length > 0) {
        const insideStr = isPositionInsideStringLiteral(before);
        return {
          triggerLabel: insideStr ? "Format Serial '%'" : "Serial Monitor '%'",
          replaceStart: pos - wordPrefix.length,
          items: percentItems.map((item) => ({
            label: item.label ?? item.insert,
            insertText: item.insert,
            detail: item.detail,
            kind: item.kind,
            cursorOffsetFromStart: item.cursorOffsetFromStart,
            cursorBack: item.cursorBack,
          })),
        };
      }
    }

    if (isPython) {
      const pyImportMatch = lineBeforeCursor.match(
        /(?:^|\s)(?:from\s+machine\s+import|import)\s*([A-Za-z0-9_]*)$/
      );
      if (pyImportMatch) {
        const typed = pyImportMatch[1].toLowerCase();
        const pyMods = [
          'machine',
          'time',
          'Pin',
          'PWM',
          'ADC',
          'I2C',
          'SPI',
          'network',
          'dht',
          'neopixel',
        ];
        const items = pyMods
          .filter((m) => !typed || m.toLowerCase().startsWith(typed))
          .slice(0, 8)
          .map((m) => ({ label: m, insertText: m, kind: 'library' as AutocompleteKind }));
        if (items.length > 0) {
          return {
            triggerLabel: 'MicroPython import',
            replaceStart: pos - pyImportMatch[1].length,
            items,
          };
        }
      }
      const pyDotMatch = lineBeforeCursor.match(
        /([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]*)$/
      );
      if (pyDotMatch) {
        const [, objName, prefix] = pyDotMatch;
        const mapByObj: Record<string, string[]> = {
          time: ['sleep(1)', 'sleep_ms(500)', 'ticks_ms()', 'ticks_diff('],
          machine: ['Pin(', 'PWM(', 'ADC(', 'I2C(', 'reset()'],
          Pin: ['OUT', 'IN', 'PULL_UP'],
          led: ['on()', 'off()', 'value(1)', 'value(0)', 'toggle()'],
          pwm: ['freq(5000)', 'duty_u16(32768)', 'deinit()'],
          adc: ['read_u16()', 'read()'],
        };
        const opts = mapByObj[objName] ?? ['on()', 'off()', 'value(', 'read()', 'sleep('];
        const low = prefix.toLowerCase();
        const items = opts
          .filter((o) => !low || o.toLowerCase().startsWith(low))
          .slice(0, 8)
          .map((o) => ({ label: `.${o}`, insertText: o, kind: 'arduino' as AutocompleteKind }));
        if (items.length > 0) {
          return {
            triggerLabel: `${objName}.`,
            replaceStart: pos - prefix.length,
            items,
          };
        }
      }
    }

    // 1. #include <...>
    const incAngleMatch = lineBeforeCursor.match(/#\s*include\s*<([^>\n]*)$/);
    if (incAngleMatch) {
      const typed = incAngleMatch[1].trim().toLowerCase();
      const hasClosingAngle = after.startsWith('>');
      const startsWithHits = installedHeaderNames.filter(
        (h) => !typed || h.toLowerCase().startsWith(typed)
      );
      const containsHits = typed
        ? installedHeaderNames.filter(
            (h) => !h.toLowerCase().startsWith(typed) && h.toLowerCase().includes(typed)
          )
        : [];
      const filtered = [...startsWithHits, ...containsHits].slice(0, 8).map((h) => ({
        label: `<${h}>`,
        insertText: hasClosingAngle ? h : `${h}>`,
        kind: 'library' as AutocompleteKind,
        detail: 'Header Library',
      }));
      if (filtered.length > 0) {
        return {
          triggerLabel: isMs ? "Simbol '#include <'" : "Symbol '#include <'",
          replaceStart: pos - incAngleMatch[1].length,
          items: filtered,
        };
      }
    }

    // 2. #include "..."
    const incQuoteMatch = lineBeforeCursor.match(/#\s*include\s*"([^"\n]*)$/);
    if (incQuoteMatch) {
      const typed = incQuoteMatch[1].trim().toLowerCase();
      const hasClosingQuote = after.startsWith('"');
      const localHeaders = state.files
        .map((f) => f.name)
        .filter((n) => /\.(h|hpp)$/i.test(n) && (!typed || n.toLowerCase().includes(typed)))
        .slice(0, 6)
        .map((h) => ({
          label: `"${h}"`,
          insertText: hasClosingQuote ? h : `${h}"`,
          kind: 'symbol' as AutocompleteKind,
          detail: 'Fail header projek',
        }));
      if (localHeaders.length > 0) {
        return {
          triggerLabel: isMs ? 'Simbol \'"\'' : 'Symbol \'"\'',
          replaceStart: pos - incQuoteMatch[1].length,
          items: localHeaders,
        };
      }
    }

    // 2b. #include <space>
    const incSpaceMatch = lineBeforeCursor.match(/^\s*#\s*include\s+([A-Za-z0-9_.]*)$/);
    if (incSpaceMatch) {
      const typed = incSpaceMatch[1].toLowerCase();
      const localItems = state.files
        .map((f) => f.name)
        .filter((n) => /\.(h|hpp)$/i.test(n) && (!typed || n.toLowerCase().includes(typed)))
        .slice(0, 3)
        .map((h) => ({
          label: `"${h}"`,
          insertText: `"${h}"`,
          kind: 'symbol' as AutocompleteKind,
        }));
      const sysItems = installedHeaderNames
        .filter((h) => !typed || h.toLowerCase().includes(typed))
        .slice(0, 8)
        .map((h) => ({
          label: `<${h}>`,
          insertText: `<${h}>`,
          kind: 'library' as AutocompleteKind,
        }));
      const combined = [...localItems, ...sysItems].slice(0, 8);
      if (combined.length > 0) {
        return {
          triggerLabel: '#include',
          replaceStart: pos - incSpaceMatch[1].length,
          items: combined,
        };
      }
    }

    // 3. Preprocessor '#'
    const hashMatch = lineBeforeCursor.match(/^\s*(#[A-Za-z_]*)$/);
    if (hashMatch) {
      const hashItems = buildAutocompleteSuggestions({
        wordPrefix: hashMatch[1],
        beforeCursor: before,
        catalog: fullAutocompleteCatalog,
      });
      if (hashItems.length > 0) {
        return {
          triggerLabel: isMs ? "Simbol '#'" : "Symbol '#'",
          replaceStart: pos - hashMatch[1].length,
          items: hashItems.map((i) => ({
            label: i.label ?? i.insert,
            insertText: i.insert,
            detail: i.detail,
            kind: i.kind,
            cursorOffsetFromStart: i.cursorOffsetFromStart,
            cursorBack: i.cursorBack,
          })),
        };
      }
    }

    // 4. Chained member calls foo().
    const chainedMatch = lineBeforeCursor.match(
      /([A-Za-z_][A-Za-z0-9_.]*)\([^)\n]*\)\s*\.([A-Za-z0-9_]*)$/
    );
    if (chainedMatch) {
      const [, callee, memberPrefix] = chainedMatch;
      const chainType = callee.endsWith('localIP')
        ? 'IPAddress'
        : callee.endsWith('now')
        ? 'DateTime'
        : callee.endsWith('open')
        ? 'File'
        : 'String';
      const candidates = MEMBER_OPTIONS_BY_TYPE[chainType] ?? MEMBER_OPTIONS_BY_TYPE.String;
      const lowPrefix = memberPrefix.toLowerCase();
      const items = candidates
        .filter((c) => !lowPrefix || c.toLowerCase().startsWith(lowPrefix))
        .slice(0, 8)
        .map((c) => ({
          label: `.${c}`,
          insertText: c,
          kind: 'arduino' as AutocompleteKind,
          detail: chainType,
        }));
      if (items.length > 0) {
        return {
          triggerLabel: `${callee}().`,
          replaceStart: pos - memberPrefix.length,
          items,
        };
      }
    }

    // 4b. Member / scope: '.', '->', '::'
    const memberMatch = lineBeforeCursor.match(
      /([A-Za-z_][A-Za-z0-9_]*)\s*(\.|->|::)([A-Za-z0-9_]*)$/
    );
    if (memberMatch) {
      const [, objName, op, memberPrefix] = memberMatch;
      const mappedType = declaredVarTypes[objName] ?? objName;
      const candidates =
        MEMBER_OPTIONS_BY_TYPE[mappedType] ??
        MEMBER_OPTIONS_BY_TYPE[objName] ?? [
          'begin();',
          'available()',
          'read()',
          'write(',
          'print(',
          'println(',
          'length()',
          'clear();',
        ];
      const lowPrefix = memberPrefix.toLowerCase();
      const items = candidates
        .filter((c) => !lowPrefix || c.toLowerCase().startsWith(lowPrefix))
        .slice(0, 10)
        .map((c) => ({
          label: `${op}${c}`,
          insertText: c,
          kind: (mappedType === 'Serial' ? 'serial' : 'arduino') as AutocompleteKind,
          detail: mappedType,
        }));
      if (items.length > 0) {
        return {
          triggerLabel: `${objName}${op}`,
          replaceStart: pos - memberPrefix.length,
          items,
        };
      }
    }

    // 5. Function / statement opening parenthesis '('
    const parenMatch = lineBeforeCursor.match(/([A-Za-z_][A-Za-z0-9_.]*)\s*\(\s*$/);
    if (parenMatch) {
      const callee = parenMatch[1];
      const known =
        PAREN_ARGS_BY_CALLEE[callee] ??
        PAREN_ARGS_BY_CALLEE[callee.split('.').pop() || ''] ?? [
          'HIGH',
          'LOW',
          'OUTPUT',
          'INPUT',
          'INPUT_PULLUP',
          'LED_BUILTIN',
          'true',
          'false',
        ];
      return {
        triggerLabel: `${callee}(`,
        replaceStart: pos,
        items: known.slice(0, 7).map((arg) => ({
          label: arg,
          insertText: arg,
          kind: 'arduino' as AutocompleteKind,
        })),
      };
    }

    // 6. Standard C++/Arduino keywords, Serial, types, & sketch symbols
    if (wordPrefix) {
      const built = buildAutocompleteSuggestions({
        wordPrefix,
        beforeCursor: before,
        catalog: fullAutocompleteCatalog,
      });
      if (built.length > 0) {
        return {
          triggerLabel: t.autocompleteHint,
          replaceStart: pos - wordPrefix.length,
          items: built.map((item) => ({
            label: item.label ?? item.insert,
            insertText: item.insert,
            detail: item.detail,
            kind: item.kind,
            cursorOffsetFromStart: item.cursorOffsetFromStart,
            cursorBack: item.cursorBack,
          })),
        };
      }
    }

    // 7. Comparison / assignment / brace hints when right after operator
    const opMatch = lineBeforeCursor.match(/(==|!=|&&|\|\||<<|>>|<=|>=|=)\s*$/);
    if (opMatch) {
      const sym = opMatch[1];
      let opts: string[] = [];
      if (sym === '==' || sym === '!=') {
        opts = ['HIGH', 'LOW', 'WL_CONNECTED', '0', 'true', 'false', 'nullptr'];
      } else if (sym === '=') {
        opts = ['HIGH;', 'LOW;', '0;', 'true;', 'false;', 'digitalRead(', 'analogRead(', 'millis();'];
      } else if (sym === '&&' || sym === '||') {
        opts = [
          'digitalRead(PIN) == LOW',
          'Serial.available() > 0',
          'WiFi.status() == WL_CONNECTED',
          'millis() - lastMs >= 1000',
        ];
      } else if (sym === '<<' || sym === '>>') {
        opts = ['1', '4', '8', '16', '(1 << 0)'];
      } else if (sym === '<=' || sym === '>=') {
        opts = ['0', '10', '255', '1023', '4095', '1000'];
      }
      if (opts.length > 0) {
        return {
          triggerLabel: isMs ? `Simbol '${sym}'` : `Symbol '${sym}'`,
          replaceStart: pos,
          items: opts.map((o) => ({ label: o, insertText: o, kind: 'keyword' as AutocompleteKind })),
        };
      }
    }

    return null;
  }, [
    code,
    cursorPos,
    declaredVarTypes,
    fullAutocompleteCatalog,
    installedHeaderNames,
    isMs,
    isPython,
    state.files,
    t.autocompleteHint,
  ]);

  useEffect(() => {
    setSelectedSuggestionIdx(0);
    popupNavigatedRef.current = false;
  }, [suggestionContext?.triggerLabel, suggestionContext?.items[0]?.label]);

  const applySuggestionItem = useCallback(
    (sugg: EditorSuggestionItem) => {
      if (!suggestionContext) return;
      const ta = textareaRef.current;
      const curPos = ta?.selectionStart ?? cursorPos;
      const start = Math.max(0, Math.min(curPos, suggestionContext.replaceStart));

      // Compute current line indent so multi-line snippets align neatly
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentIndent = code.slice(lineStart, start).match(/^(\s*)/)?.[1] ?? '';

      let insertText = sugg.insertText;
      let cursorOffsetFromStart = sugg.cursorOffsetFromStart;

      if (insertText.includes('\n') && currentIndent.length > 0) {
        const rawLines = insertText.split('\n');
        const targetCursorRaw = getSuggestionCursorPos(0, {
          insert: insertText,
          kind: sugg.kind || 'symbol',
          cursorOffsetFromStart: sugg.cursorOffsetFromStart,
          cursorBack: sugg.cursorBack,
        });
        let addedBeforeCursor = 0;
        let running = 0;
        const indentedLines = rawLines.map((ln, idx) => {
          if (idx > 0 && targetCursorRaw >= running) {
            addedBeforeCursor += currentIndent.length;
          }
          running += ln.length + 1;
          return idx === 0 ? ln : `${currentIndent}${ln}`;
        });
        insertText = indentedLines.join('\n');
        cursorOffsetFromStart = targetCursorRaw + addedBeforeCursor;
      }

      const nextCursor = getSuggestionCursorPos(start, {
        insert: insertText,
        kind: sugg.kind || 'symbol',
        cursorOffsetFromStart,
        cursorBack: sugg.cursorBack,
      });

      const next = `${code.slice(0, start)}${insertText}${code.slice(curPos)}`;
      applyCodeUpdate(next, nextCursor);
      setPopupDismissed(true);
      ta?.focus();
    },
    [applyCodeUpdate, code, cursorPos, suggestionContext]
  );

  // Floating caret-anchored popup position (strictly clamped within editor viewport)
  const floatingPopupCoords = useMemo(() => {
    if (!suggestionContext || popupDismissed || suggestionContext.items.length === 0) {
      return null;
    }
    const paddingLeft = 12;
    const paddingTop = 8;
    const rawLeft = paddingLeft + (cursorCol - 1) * charWidthPx - scrollState.left;
    const caretTop = paddingTop + (cursorLine - 1) * lineHeightPx - scrollState.top;
    const popupWidth = Math.min(350, Math.max(210, editorViewportSize.w - 16));
    const left = Math.max(8, Math.min(Math.max(8, editorViewportSize.w - popupWidth - 8), rawLeft));
    const visibleCount = Math.min(8, suggestionContext.items.length);
    const estPopupH = Math.min(212, visibleCount * 28 + 34);
    const spaceBelow = editorViewportSize.h - (caretTop + lineHeightPx);
    const placeAbove = spaceBelow < estPopupH && caretTop > estPopupH + 6;
    const rawTop = placeAbove
      ? caretTop - estPopupH - 2
      : caretTop + lineHeightPx + 2;
    const maxTop = Math.max(4, editorViewportSize.h - estPopupH - 4);
    const top = Math.max(4, Math.min(maxTop, rawTop));
    return { left, top, width: popupWidth };
  }, [
    charWidthPx,
    cursorCol,
    cursorLine,
    editorViewportSize.h,
    editorViewportSize.w,
    lineHeightPx,
    popupDismissed,
    scrollState.left,
    scrollState.top,
    suggestionContext,
  ]);

  const deferredFilesForDiag = useDeferredValue(state.files);
  const liveDiagnostics = useMemo(
    () =>
      analyzeSymbolAndSyntaxDiagnostics(
        deferredFilesForDiag,
        selectedBoard,
        state.libraries,
        state.lang
      ),
    [deferredFilesForDiag, selectedBoard, state.libraries, state.lang]
  );

  const fileDiagnostics = useMemo<UnifiedDiagnosticItem[]>(() => {
    const name = activeFile?.name ?? '';
    const merged: UnifiedDiagnosticItem[] = liveDiagnostics.items.filter(
      (item) => item.file === name || item.file === 'sketch'
    );
    const seen = new Set(merged.map((m) => `${m.line}:${m.message}`));
    const seenMsgs = new Set(merged.map((m) => m.message));

    for (const e of state.compileResult?.errors ?? []) {
      if (
        (e.file === name || e.file === 'sketch') &&
        !seen.has(`${e.line}:${e.message}`) &&
        !seenMsgs.has(e.message)
      ) {
        seen.add(`${e.line}:${e.message}`);
        seenMsgs.add(e.message);
        merged.push({
          id: `comp_err_${e.line}_${e.message}`,
          category: 'SYNTAX',
          severity: 'error',
          file: e.file,
          line: e.line,
          column: e.column,
          title: isMs ? 'Ralat Kompilasi' : 'Compile Error',
          message: e.message,
        });
      }
    }
    for (const w of state.compileResult?.warnings ?? []) {
      if ((w.file === name || w.file === 'sketch') && !seen.has(`${w.line}:${w.message}`)) {
        seen.add(`${w.line}:${w.message}`);
        merged.push({
          id: `comp_warn_${w.line}_${w.message}`,
          category: 'OTHER',
          severity: 'warning',
          file: w.file,
          line: w.line,
          column: w.column,
          title: isMs ? 'Amaran Logik' : 'Logic Warning',
          message: w.message,
        });
      }
    }
    return merged;
  }, [
    activeFile?.name,
    isMs,
    liveDiagnostics.items,
    state.compileResult?.errors,
    state.compileResult?.warnings,
  ]);

  const { lineDiagnosticsMap, errorLineSet, warningLineSet, topDiagnostic, allFileFixes } =
    useMemo(() => {
      const byLine = new Map<number, UnifiedDiagnosticItem[]>();
      const errs = new Set<number>();
      const warns = new Set<number>();
      const fixes: CodeAutoFix[] = [];
      const seenFixKeys = new Set<string>();
      for (const d of fileDiagnostics) {
        const ln = Math.max(1, d.line);
        const list = byLine.get(ln) ?? [];
        list.push(d);
        byLine.set(ln, list);
        if (d.severity === 'error') errs.add(ln);
        else warns.add(ln);
        if (d.autoFix) {
          const fk = `${d.autoFix.targetLine}:${
            d.autoFix.insertAtEnd ? 'EOF' : d.autoFix.replacementLine
          }`;
          if (!seenFixKeys.has(fk)) {
            seenFixKeys.add(fk);
            fixes.push(d.autoFix);
          }
        }
      }
      const firstErr =
        fileDiagnostics.find((d) => d.severity === 'error' && d.autoFix) ??
        fileDiagnostics.find((d) => d.severity === 'error') ??
        fileDiagnostics[0] ??
        null;
      return {
        lineDiagnosticsMap: byLine,
        errorLineSet: errs,
        warningLineSet: warns,
        topDiagnostic: firstErr,
        allFileFixes: fixes,
      };
    }, [fileDiagnostics]);

  const activeQuickFixItems = useMemo(() => {
    if (quickFixLine === null) return [] as UnifiedDiagnosticItem[];
    return (lineDiagnosticsMap.get(quickFixLine) ?? []).filter((d) => Boolean(d.autoFix));
  }, [lineDiagnosticsMap, quickFixLine]);

  useEffect(() => {
    if (quickFixLine !== null && activeQuickFixItems.length === 0) {
      setQuickFixLine(null);
    }
  }, [activeQuickFixItems.length, quickFixLine]);

  const handleApplyAutoFix = useCallback(
    (fix: CodeAutoFix) => {
      const { nextCode, nextCursor } = applyCodeAutoFix(code, fix);
      applyCodeUpdate(nextCode, nextCursor);
      setQuickFixLine(null);
      textareaRef.current?.focus();
    },
    [applyCodeUpdate, code]
  );

  const handleApplyAllAutoFixes = useCallback(() => {
    if (allFileFixes.length === 0) return;
    const lineFixes = allFileFixes
      .filter((f) => !f.insertAtEnd)
      .sort((a, b) => b.targetLine - a.targetLine);
    const eofFixes = allFileFixes.filter((f) => f.insertAtEnd);

    let nextCode = code;
    let lastCursor = cursorPos;
    const seenLines = new Set<number>();
    for (const fix of lineFixes) {
      if (seenLines.has(fix.targetLine)) continue;
      seenLines.add(fix.targetLine);
      const res = applyCodeAutoFix(nextCode, fix);
      nextCode = res.nextCode;
      lastCursor = res.nextCursor;
    }
    for (const fix of eofFixes) {
      const res = applyCodeAutoFix(nextCode, fix);
      nextCode = res.nextCode;
      lastCursor = res.nextCursor;
    }
    applyCodeUpdate(nextCode, lastCursor);
    setQuickFixLine(null);
    textareaRef.current?.focus();
  }, [allFileFixes, applyCodeUpdate, code, cursorPos]);

  const foldableEnds = useMemo(() => {
    const map = new Map<number, number>();
    const stack: number[] = [];
    lines.forEach((txt, idx) => {
      const ln = idx + 1;
      for (const ch of txt) {
        if (ch === '{') stack.push(ln);
        else if (ch === '}') {
          const start = stack.pop();
          if (start && ln > start) map.set(start, ln);
        }
      }
    });
    return map;
  }, [lines]);

  const hiddenLinesSet = useMemo(() => {
    const set = new Set<number>();
    for (const start of foldedStarts) {
      const end = foldableEnds.get(start);
      if (end) {
        for (let ln = start + 1; ln <= end; ln++) set.add(ln);
      }
    }
    return set;
  }, [foldedStarts, foldableEnds]);

  const installedCustomOrZipLibs = useMemo(
    () =>
      state.libraries.filter(
        (l) => l.installed && (l.isCustomCreated || (l.files && l.files.length > 0))
      ),
    [state.libraries]
  );

  const installedBuiltinLibs = useMemo(
    () =>
      state.libraries.filter(
        (l) => l.installed && !l.isCustomCreated && (!l.files || l.files.length === 0)
      ),
    [state.libraries]
  );

  // Live Refactor occurrence count for current rename target
  const renameOccurrenceCount = useMemo(() => {
    if (!showRefactorBar || !renameTarget || !isValidIdentifier(renameTarget)) return 0;
    if (!renameAllFiles) {
      return findIdentifierOccurrences(code, renameTarget, isPython).length;
    }
    return state.files.reduce(
      (sum, f) =>
        sum +
        findIdentifierOccurrences(
          f.content,
          renameTarget,
          f.name.toLowerCase().endsWith('.py')
        ).length,
      0
    );
  }, [code, isPython, renameAllFiles, renameTarget, showRefactorBar, state.files]);

  const handleRenameSymbol = () => {
    const oldSym = renameTarget.trim();
    const newSym = renameNewName.trim();
    if (!isValidIdentifier(oldSym) || !isValidIdentifier(newSym)) {
      showRefactorNotice(
        isMs
          ? 'Nama pengecam tidak sah atau menggunakan kata kunci terhad.'
          : 'Invalid identifier name or reserved keyword.'
      );
      return;
    }
    if (oldSym === newSym) {
      showRefactorNotice(isMs ? 'Nama baharu sama dengan nama asal.' : 'New name is unchanged.');
      return;
    }

    if (!renameAllFiles) {
      const res = renameSymbolInCode(code, oldSym, newSym, cursorPos, isPython);
      if (res.count === 0) {
        showRefactorNotice(
          isMs ? `Tiada padanan "${oldSym}" ditemui.` : `No occurrences of "${oldSym}" found.`
        );
        return;
      }
      applyCodeUpdate(res.nextCode, res.nextCursor);
      setRenameTarget(newSym);
      showRefactorNotice(
        isMs
          ? `Dinamakan semula ${res.count} tempat (${oldSym} → ${newSym}).`
          : `Renamed ${res.count} occurrences (${oldSym} → ${newSym}).`
      );
      textareaRef.current?.focus();
      return;
    }

    let totalRenamed = 0;
    let activeUpdated = false;
    state.files.forEach((f, idx) => {
      const pyFile = f.name.toLowerCase().endsWith('.py');
      const res = renameSymbolInCode(
        f.content,
        oldSym,
        newSym,
        idx === state.activeFileIndex ? cursorPos : 0,
        pyFile
      );
      if (res.count > 0) {
        totalRenamed += res.count;
        if (idx === state.activeFileIndex) {
          activeUpdated = true;
          applyCodeUpdate(res.nextCode, res.nextCursor);
        } else {
          updateFileCode(idx, res.nextCode);
        }
      }
    });

    if (totalRenamed === 0) {
      showRefactorNotice(
        isMs ? `Tiada padanan "${oldSym}" dalam semua fail.` : `No matches for "${oldSym}".`
      );
      return;
    }
    setRenameTarget(newSym);
    showRefactorNotice(
      isMs
        ? `Dinamakan semula ${totalRenamed} tempat merentas semua fail.`
        : `Renamed ${totalRenamed} occurrences across all files.`
    );
    if (!activeUpdated) {
      textareaRef.current?.focus();
    } else {
      textareaRef.current?.focus();
    }
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col bg-[var(--syntax-editor-bg)] overflow-hidden">
      {/* Arduino IDE 2.x Classic Toolbar Strip (horizontally scrollable on narrow panes) */}
      <div
        onWheel={(e) => {
          const el = e.currentTarget;
          if (el.scrollWidth <= el.clientWidth + 2) return;
          const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          if (delta !== 0) el.scrollLeft += delta;
        }}
        className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] overflow-x-auto no-scrollbar"
      >
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          {/* Verify (Check ✓) round Arduino button */}
          <button
            type="button"
            onClick={() => verifyCode()}
            disabled={state.hardware.isBusy}
            title={isMs ? 'Semak / Verify Kod (Arduino IDE)' : 'Verify / Compile Sketch'}
            className="h-7 w-7 rounded-full bg-[#00979D] hover:bg-[#007f85] disabled:opacity-50 text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer shrink-0"
          >
            {state.hardware.isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-4 h-4 stroke-[2.5]" />
            )}
          </button>

          {/* Upload (ArrowRight ➔) round Arduino button */}
          <button
            type="button"
            onClick={() => void runVerifyCompileAndUpload()}
            disabled={state.hardware.isBusy}
            title={
              isMs
                ? 'Semak, Compile & Muat Naik ke Board (USB)'
                : 'Verify, Compile & Upload to Board'
            }
            className="h-7 w-7 rounded-full border border-[#00979D]/60 bg-[#00979D]/12 hover:bg-[#00979D] text-[#00979D] hover:text-white disabled:opacity-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {state.hardware.isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            )}
          </button>

          {/* Board & Port quick status */}
          <button
            type="button"
            onClick={() => setShowHardwareUpload(true)}
            title={isMs ? 'Pilih Board & Port USB' : 'Select Board & USB Port'}
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-[#00979D]/60 flex items-center gap-1.5 text-[11px] min-w-0 max-w-[230px] cursor-pointer shrink-0"
          >
            <Cpu className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
            <span className="font-semibold truncate">{selectedBoard.name}</span>
            {selectedUsbLabel && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-code text-emerald-500 shrink-0">
                <Usb className="w-3 h-3" />
                {selectedUsbLabel}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowIdeExplorer((v) => !v)}
            title={
              isMs
                ? 'Panel Sketsa & Folder Libraries'
                : 'Toggle Sketchbook & Libraries Folder'
            }
            className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
              showIdeExplorer
                ? 'bg-[#00979D] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {isMs ? 'Folder & Lib' : 'Files & Libs'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('LIBRARIES')}
            title={
              isMs
                ? 'Urus Library (.zip & Buat Sendiri)'
                : 'Library Manager (.zip & Custom)'
            }
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] hover:border-[#00979D]/60 text-slate-600 dark:text-slate-300 hover:text-[#00979D] flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#00979D]" />
            <span className="hidden sm:inline">Libraries</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSyntaxThemePreview(true)}
            aria-label={isMs ? 'Pratonton & Uji Tema Sintaks' : 'Preview & Test Syntax Themes'}
            title={isMs ? 'Pratonton & Uji Tema Sintaks' : 'Preview & Test Syntax Themes'}
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] hover:border-[#00979D]/60 text-slate-600 dark:text-slate-300 hover:text-[#00979D] flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
            <span className="hidden lg:inline">{isMs ? 'Uji Tema' : 'Preview Themes'}</span>
          </button>

          <button
            ref={editorSettingsBtnRef}
            type="button"
            onClick={() => setShowEditorSettings((v) => !v)}
            aria-expanded={showEditorSettings}
            aria-label={isMs ? 'Tetapan Editor & Tema Sintaks' : 'Editor Settings & Syntax Theme'}
            title={
              isMs
                ? `Tetapan Editor · Tema: ${activeSyntaxThemeMeta.labelMs}`
                : `Editor Settings · Theme: ${activeSyntaxThemeMeta.labelEn}`
            }
            className={`h-7 px-2 rounded border flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
              showEditorSettings
                ? 'bg-[#00979D] border-[#00979D] text-white'
                : 'border-[var(--ide-border-subtle)] hover:border-[#00979D]/60 text-slate-600 dark:text-slate-300 hover:text-[#00979D]'
            }`}
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline truncate max-w-[96px]">
              {isMs ? activeSyntaxThemeMeta.labelMs : activeSyntaxThemeMeta.labelEn}
            </span>
            <Settings className="w-3 h-3 opacity-75 shrink-0" />
          </button>
        </div>
      </div>

      {/* Editor Settings & Syntax Highlighting Theme Switcher Popover */}
      {showEditorSettings && (
        <div
          ref={editorSettingsRef}
          role="dialog"
          aria-label={isMs ? 'Tetapan Editor Kod' : 'Code Editor Settings'}
          className="absolute top-10 right-2.5 z-40 w-[min(420px,calc(100%-20px))] max-h-[calc(100%-52px)] overflow-y-auto rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl p-3 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--ide-border-subtle)]">
            <div className="flex items-center gap-2 min-w-0">
              <Palette className="w-4 h-4 text-[#00979D] shrink-0" />
              <div className="min-w-0">
                <div className="font-bold text-xs leading-tight">
                  {isMs ? 'Tetapan Editor & Tema Sintaks' : 'Editor Settings & Syntax Theme'}
                </div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                  {isMs ? 'Aktif:' : 'Active:'}{' '}
                  <span className="font-mono-code font-semibold text-[#00979D]">
                    {isMs ? activeSyntaxThemeMeta.labelMs : activeSyntaxThemeMeta.labelEn}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowEditorSettings(false)}
              aria-label={t.close}
              className="h-7 w-7 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {isMs ? 'Tema Penyerlahan Sintaks' : 'Syntax Highlighting Theme'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {SYNTAX_THEME_OPTIONS.map((opt) => {
                const active = state.syntaxTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSyntaxTheme(opt.id)}
                    className={`text-left rounded-lg border p-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#00979D] ring-1 ring-[#00979D]/40 bg-[#00979D]/10'
                        : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[#00979D]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <span className="text-[11px] font-semibold truncate">
                        {isMs ? opt.labelMs : opt.labelEn}
                      </span>
                      {active ? (
                        <span className="w-4 h-4 rounded-full bg-[#00979D] text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      ) : (
                        <span className="flex items-center gap-0.5 shrink-0">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: opt.keywordHex }}
                          />
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: opt.functionHex }}
                          />
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: opt.stringHex }}
                          />
                        </span>
                      )}
                    </div>

                    <div
                      data-syntax-theme={opt.id}
                      className="rounded border border-slate-500/25 bg-[var(--syntax-editor-bg)] text-[var(--syntax-editor-text)] px-2 py-1 font-mono-code text-[10px] leading-snug overflow-hidden"
                    >
                      <div className="truncate">
                        <span className="text-[var(--prism-keyword)] font-semibold">void </span>
                        <span className="text-[var(--prism-function)]">loop</span>
                        <span className="text-[var(--prism-operator)]">() {'{ '}</span>
                        <span className="text-[var(--prism-function)]">delay</span>
                        <span className="text-[var(--prism-operator)]">(</span>
                        <span className="text-[var(--prism-number)]">500</span>
                        <span className="text-[var(--prism-operator)]">); {'}'}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-[var(--prism-string)]">&quot;Arduino&quot;</span>
                        <span className="text-[var(--prism-comment)] italic"> // LED</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowEditorSettings(false);
                setShowSyntaxThemePreview(true);
              }}
              className="w-full h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[#00979D]/60 text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 text-[11px] font-semibold cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
                <span>
                  {isMs
                    ? 'Buka Penguji & Pratonton Tema Sintaks...'
                    : 'Open Syntax Theme Previewer & Tester...'}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowEditorSettings(false);
                setShowThemeCustomizer(true);
              }}
              className="w-full h-8 px-2.5 rounded-lg border border-[#00979D]/45 bg-[#00979D]/10 hover:bg-[#00979D]/20 text-[#00979D] flex items-center justify-between gap-2 text-[11px] font-semibold cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isMs
                    ? 'Sesuaikan Warna Sintaks & Ruang Kerja...'
                    : 'Customize Syntax & Workspace Colors...'}
                </span>
              </span>
              {Object.keys(state.customThemeColors).length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#00979D] text-white text-[10px] font-mono-code">
                  {Object.keys(state.customThemeColors).length}
                </span>
              )}
            </button>
          </div>

          <div className="pt-2 border-t border-[var(--ide-border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                {isMs ? 'Saiz Fon:' : 'Font Size:'}
              </span>
              <button
                type="button"
                onClick={() => setFontSize(Math.max(11, state.fontSize - 1))}
                disabled={state.fontSize <= 11}
                className="h-6 w-6 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] disabled:opacity-40 font-mono-code font-bold cursor-pointer"
                aria-label={isMs ? 'Kecilkan fon' : 'Decrease font size'}
              >
                -
              </button>
              <span className="w-10 text-center font-mono-code text-[11px] font-semibold tabular-nums">
                {state.fontSize}px
              </span>
              <button
                type="button"
                onClick={() => setFontSize(Math.min(22, state.fontSize + 1))}
                disabled={state.fontSize >= 22}
                className="h-6 w-6 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] disabled:opacity-40 font-mono-code font-bold cursor-pointer"
                aria-label={isMs ? 'Besarkan fon' : 'Increase font size'}
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowLineNumbers((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem('arduinosim_line_numbers', String(next));
                  } catch {
                    // ignore storage errors
                  }
                  return next;
                });
              }}
              aria-pressed={showLineNumbers}
              className={`h-7 px-2.5 rounded-lg border flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                showLineNumbers
                  ? 'border-[#00979D] bg-[#00979D]/15 text-[#00979D]'
                  : 'border-[var(--ide-border-subtle)] text-slate-500 hover:border-[#00979D]/60'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>{isMs ? 'Nombor Baris' : 'Line Numbers'}</span>
            </button>
          </div>
        </div>
      )}

      {/* File Tabs + Undo/Redo/Comment/Refactor/Tab/Format/Lines/Find (scrollable horizontally) */}
      <div className="shrink-0 flex items-center gap-1 px-2 py-0.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)]">
        <div
          onWheel={(e) => {
            const el = e.currentTarget;
            if (el.scrollWidth <= el.clientWidth + 2) return;
            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (delta !== 0) el.scrollLeft += delta;
          }}
          className="flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto"
        >
          {state.files.map((tab, idx) => {
            const selected = idx === state.activeFileIndex;
            const isEditing = editingTabIdx === idx;
            const isMismatchedMain = idx === 0 && hasMainFileMismatch;
            return (
              <div
                key={`${tab.name}_${idx}`}
                className={`h-7 px-2.5 flex items-center gap-1.5 text-xs font-mono-code shrink-0 cursor-pointer border-x border-t-2 transition-colors ${
                  selected
                    ? 'bg-[var(--syntax-editor-bg)] border-x-[var(--ide-border-subtle)] border-t-[#00979D] text-[#00979D] font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                onClick={() => {
                  if (!isEditing) selectFileTab(idx);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTabIdx(idx);
                  setEditingTabName(tab.name);
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isMismatchedMain ? '#f59e0b' : fileBadgeColor(tab.name),
                  }}
                />
                {isEditing ? (
                  <input
                    type="text"
                    autoFocus
                    value={editingTabName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setEditingTabName(e.target.value)}
                    onBlur={() => {
                      if (editingTabName.trim() && editingTabName.trim() !== tab.name) {
                        renameSketchFile(idx, editingTabName);
                      }
                      setEditingTabIdx(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (editingTabName.trim() && editingTabName.trim() !== tab.name) {
                          renameSketchFile(idx, editingTabName);
                        }
                        setEditingTabIdx(null);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingTabIdx(null);
                      }
                    }}
                    className="w-32 h-5 px-1 rounded border border-[#00979D] bg-[var(--ide-editor-bg)] text-xs font-mono-code text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                ) : (
                  <>
                    <span className={isMismatchedMain ? 'text-amber-500' : ''}>{tab.name}</span>
                    {selected && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTabIdx(idx);
                          setEditingTabName(tab.name);
                        }}
                        title={isMs ? 'Namakan semula fail tab' : 'Rename file tab'}
                        className="opacity-70 hover:opacity-100 hover:text-amber-500 cursor-pointer"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </>
                )}
                {idx > 0 && state.files.length > 1 && !isEditing && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSketchFile(idx);
                    }}
                    className="hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setShowAddFile((v) => !v)}
            className="h-7 px-2 rounded text-xs text-[#00979D] hover:bg-[#00979D]/10 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.addFile}</span>
          </button>
        </div>

        <div
          onWheel={(e) => {
            const el = e.currentTarget;
            if (el.scrollWidth <= el.clientWidth + 2) return;
            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (delta !== 0) el.scrollLeft += delta;
          }}
          className="flex items-center gap-0.5 max-w-[65%] overflow-x-auto shrink-0"
        >
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStackRef.current.length === 0}
            title={t.undo}
            className="h-7 w-7 rounded flex items-center justify-center text-slate-500 disabled:opacity-35 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 shrink-0 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStackRef.current.length === 0}
            title={t.redo}
            className="h-7 w-7 rounded flex items-center justify-center text-slate-500 disabled:opacity-35 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 shrink-0 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleToggleLineComment}
            title={isMs ? 'Komen / Nyahkomen Baris (Ctrl+/)' : 'Toggle Line Comment (Ctrl+/)'}
            className="h-7 px-1.5 rounded flex items-center gap-1 text-[11px] font-mono-code font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 shrink-0 cursor-pointer"
          >
            <MessageSquareCode className="w-3.5 h-3.5" />
            <span>{isPython ? '#' : '//'}</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (showRefactorBar) setShowRefactorBar(false);
              else openRefactorPanel();
            }}
            title={
              isMs
                ? 'Refactor & Rename Simbol (F2)'
                : 'Refactor & Rename Symbol (F2)'
            }
            className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
              showRefactorBar
                ? 'bg-violet-500/20 text-violet-400'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Refactor</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const ta = textareaRef.current;
              const start = ta?.selectionStart ?? cursorPos;
              const end = ta?.selectionEnd ?? start;
              if (end > start && code.slice(start, end).includes('\n')) {
                const blockStart = code.lastIndexOf('\n', start - 1) + 1;
                const rawEnd = code[end - 1] === '\n' ? end - 1 : end;
                const lineEndIdx = code.indexOf('\n', rawEnd);
                const blockEnd = lineEndIdx === -1 ? code.length : lineEndIdx;
                const blockLines = code.slice(blockStart, blockEnd).split('\n');
                const indented = blockLines.map((ln) => `  ${ln}`).join('\n');
                const next = `${code.slice(0, blockStart)}${indented}${code.slice(blockEnd)}`;
                applyCodeUpdate(next, end + blockLines.length * 2);
              } else {
                const next = `${code.slice(0, start)}  ${code.slice(end)}`;
                applyCodeUpdate(next, start + 2);
              }
              ta?.focus();
            }}
            title={isMs ? 'Masuk Tab Inden (Tab / Shift+Tab)' : 'Insert Tab Indent (Tab / Shift+Tab)'}
            className="h-7 px-2 rounded flex items-center justify-center text-[11px] font-mono-code font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 shrink-0 cursor-pointer"
          >
            <span>⇥ Tab</span>
          </button>

          <button
            type="button"
            onClick={handleFormatCode}
            title={
              isMs
                ? 'Auto Format Kod (Ctrl+T / Shift+Alt+F)'
                : 'Auto Format (Ctrl+T / Shift+Alt+F)'
            }
            className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
              formatBadge
                ? 'bg-emerald-500/20 text-emerald-500'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            <AlignLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {formatBadge ? (isMs ? 'Diformat' : 'Formatted') : 'Format'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowLineNumbers((prev) => {
                const next = !prev;
                try {
                  localStorage.setItem('arduinosim_line_numbers', String(next));
                } catch {
                  // ignore storage errors
                }
                return next;
              });
            }}
            title={
              isMs
                ? showLineNumbers
                  ? 'Sembunyikan Nombor Baris'
                  : 'Paparkan Nombor Baris'
                : showLineNumbers
                ? 'Hide Line Numbers'
                : 'Show Line Numbers'
            }
            aria-pressed={showLineNumbers}
            className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
              showLineNumbers
                ? 'bg-[#00979D]/15 text-[#00979D]'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{isMs ? 'Baris' : 'Lines'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowFindBar((v) => {
                const next = !v;
                if (next) {
                  window.requestAnimationFrame(() => {
                    findInputRef.current?.focus();
                    findInputRef.current?.select();
                  });
                }
                return next;
              });
            }}
            title={`${t.findReplace} (Ctrl+F / Ctrl+H)`}
            className={`h-7 w-7 rounded flex items-center justify-center shrink-0 cursor-pointer ${
              showFindBar
                ? 'bg-[#00979D]/15 text-[#00979D]'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Add File Bar */}
      {showAddFile && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newFileName.trim()) {
              addSketchFile(newFileName);
              setNewFileName('');
              setShowAddFile(false);
            }
          }}
          className="shrink-0 px-2.5 py-1.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] flex items-center gap-2 text-xs"
        >
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder={t.newFilePrompt}
            className="flex-1 h-7 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
          />
          <button
            type="submit"
            className="h-7 px-3 rounded bg-[#00979D] hover:bg-[#007f85] text-white font-semibold cursor-pointer"
          >
            {t.create}
          </button>
        </form>
      )}

      {/* Refactor Toolbar & Rename Panel */}
      {showRefactorBar && (
        <div className="shrink-0 px-2.5 py-1.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] space-y-1.5 text-xs max-h-48 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-violet-400 text-[11px] shrink-0">
              {isMs ? 'Rename Simbol (F2):' : 'Rename Symbol (F2):'}
            </span>
            <input
              type="text"
              value={renameTarget}
              onChange={(e) => setRenameTarget(e.target.value)}
              placeholder={isMs ? 'Nama asal...' : 'Old name...'}
              className="w-28 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code focus:outline-none focus:border-violet-500"
            />
            <span className="text-slate-400">→</span>
            <input
              ref={renameInputRef}
              type="text"
              value={renameNewName}
              onChange={(e) => setRenameNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleRenameSymbol();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setShowRefactorBar(false);
                  textareaRef.current?.focus();
                }
              }}
              placeholder={isMs ? 'Nama baharu...' : 'New name...'}
              className="w-32 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code focus:outline-none focus:border-violet-500"
            />
            <span className="px-1.5 py-0.5 rounded bg-slate-500/15 font-mono-code text-[10.5px] text-slate-400 shrink-0">
              {renameOccurrenceCount}×
            </span>
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-400 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={renameAllFiles}
                onChange={(e) => setRenameAllFiles(e.target.checked)}
                className="accent-violet-500"
              />
              <span>{isMs ? 'Semua tab' : 'All tabs'}</span>
            </label>
            <button
              type="button"
              onClick={handleRenameSymbol}
              className="h-7 px-2.5 rounded bg-violet-600 hover:bg-violet-500 text-white font-semibold cursor-pointer shrink-0"
            >
              {isMs ? 'Tukar Nama' : 'Rename'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowRefactorBar(false);
                textareaRef.current?.focus();
              }}
              className="ml-auto h-7 w-7 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-400 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <input
              type="text"
              value={extractNameDraft}
              onChange={(e) => setExtractNameDraft(e.target.value)}
              placeholder="helperTask"
              title={isMs ? 'Nama fungsi / pemalar untuk ekstrak' : 'Function / const name'}
              className="w-28 h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-[11px] shrink-0"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const ta = textareaRef.current;
                const s = ta?.selectionStart ?? selectionRange.start;
                const en = ta?.selectionEnd ?? selectionRange.end;
                const res = extractSelectionToFunction(
                  code,
                  s,
                  en,
                  extractNameDraft.trim() || 'helperTask',
                  isPython
                );
                if (!res) {
                  showRefactorNotice(
                    isMs
                      ? 'Pilih baris kod dan pastikan nama fungsi sah.'
                      : 'Select code lines and provide a valid function name.'
                  );
                  return;
                }
                applyCodeUpdate(res.nextCode, res.nextCursor);
                showRefactorNotice(
                  isMs
                    ? `Diekstrak ke fungsi "${extractNameDraft.trim() || 'helperTask'}".`
                    : `Extracted to function "${extractNameDraft.trim() || 'helperTask'}".`
                );
                ta?.focus();
              }}
              className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-violet-500 text-[11px] font-medium shrink-0 cursor-pointer"
            >
              {isMs ? 'Ekstrak Fungsi' : 'Extract Function'}
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const ta = textareaRef.current;
                const s = ta?.selectionStart ?? selectionRange.start;
                const en = ta?.selectionEnd ?? selectionRange.end;
                const res = extractSelectionToConstant(
                  code,
                  s,
                  en,
                  extractNameDraft.trim() || 'CONST_VAL',
                  'const',
                  isPython
                );
                if (!res) {
                  showRefactorNotice(
                    isMs
                      ? 'Pilih nilai/ungkapan terlebih dahulu untuk ekstrak const.'
                      : 'Select a value/expression first to extract const.'
                  );
                  return;
                }
                applyCodeUpdate(res.nextCode, res.nextCursor);
                showRefactorNotice(
                  isMs ? 'Pemalar const berjaya diekstrak.' : 'Extracted constant.'
                );
                ta?.focus();
              }}
              className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-violet-500 text-[11px] font-medium shrink-0 cursor-pointer"
            >
              {isMs ? 'Ekstrak const' : 'Extract const'}
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const ta = textareaRef.current;
                const s = ta?.selectionStart ?? selectionRange.start;
                const en = ta?.selectionEnd ?? selectionRange.end;
                const res = wrapSelectionWithBlock(code, s, en, 'if');
                applyCodeUpdate(res.nextCode, res.nextCursor);
                ta?.focus();
              }}
              className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-violet-500 text-[11px] font-mono-code shrink-0 cursor-pointer"
            >
              Wrap if
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const ta = textareaRef.current;
                const s = ta?.selectionStart ?? selectionRange.start;
                const en = ta?.selectionEnd ?? selectionRange.end;
                const res = wrapSelectionWithBlock(code, s, en, 'for');
                applyCodeUpdate(res.nextCode, res.nextCursor);
                ta?.focus();
              }}
              className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-violet-500 text-[11px] font-mono-code shrink-0 cursor-pointer"
            >
              Wrap for
            </button>
            {!isPython && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const res = toggleDefineConstOnCurrentLine(code, cursorPos);
                  if (!res) {
                    showRefactorNotice(
                      isMs
                        ? 'Letak kursor pada baris #define atau const untuk tukar.'
                        : 'Place cursor on a #define or const line to convert.'
                    );
                    return;
                  }
                  applyCodeUpdate(res.nextCode, res.nextCursor);
                  textareaRef.current?.focus();
                }}
                className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-violet-500 text-[11px] font-mono-code shrink-0 cursor-pointer"
              >
                #define ↔ const
              </button>
            )}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const ta = textareaRef.current;
                const s = ta?.selectionStart ?? selectionRange.start;
                const en = ta?.selectionEnd ?? selectionRange.end;
                const sym = getSymbolAtCursor(code, s, en)?.symbol || 'val';
                const nlIdx = code.indexOf('\n', en);
                const insertAt = nlIdx === -1 ? code.length : nlIdx;
                const lineStart = code.lastIndexOf('\n', s - 1) + 1;
                const indent = code.slice(lineStart, s).match(/^(\s*)/)?.[1] ?? '';
                const stmt = isPython
                  ? `\n${indent}print("${sym}:", ${sym})`
                  : `\n${indent}Serial.printf("${sym}: %d\\n", (int)${sym});`;
                const next = `${code.slice(0, insertAt)}${stmt}${code.slice(insertAt)}`;
                applyCodeUpdate(next, insertAt + stmt.length);
                ta?.focus();
              }}
              className="h-6 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-[#00979D] text-[#00979D] text-[11px] font-mono-code shrink-0 cursor-pointer"
            >
              + Serial Debug
            </button>

            {refactorFeedback && (
              <span className="text-[11px] text-emerald-400 font-medium shrink-0 ml-1">
                {refactorFeedback}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Find & Replace Bar */}
      {showFindBar && (
        <div className="shrink-0 px-2.5 py-1.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowReplaceRow((v) => !v)}
              title={isMs ? 'Tunjuk / Sembunyi Ganti' : 'Toggle Replace (Ctrl+H)'}
              className={`h-7 w-7 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                showReplaceRow
                  ? 'bg-[#00979D]/15 border-[#00979D]/50 text-[#00979D]'
                  : 'border-[var(--ide-border-subtle)] text-slate-500 hover:text-slate-200'
              }`}
            >
              <Replace className="w-3.5 h-3.5" />
            </button>

            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setActiveMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setShowFindBar(false);
                  textareaRef.current?.focus();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  navigateMatch(e.shiftKey ? -1 : 1);
                }
              }}
              placeholder={t.findPlaceholder}
              className="flex-1 min-w-32 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code focus:outline-none focus:border-[#00979D]"
            />

            <span className="px-2 py-0.5 rounded bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] font-mono-code text-[11px] tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
              {findQuery
                ? findMatches.length > 0
                  ? `${activeMatchIdx + 1}/${findMatches.length}`
                  : '0/0'
                : '0/0'}
            </span>

            <button
              type="button"
              onClick={() => setFindCaseSensitive((v) => !v)}
              title={isMs ? 'Peka huruf besar/kecil' : 'Match case'}
              className={`h-7 px-2 rounded border font-mono-code font-bold cursor-pointer shrink-0 ${
                findCaseSensitive
                  ? 'bg-[#00979D] border-[#00979D] text-white'
                  : 'border-[var(--ide-border-subtle)] text-slate-500 hover:text-slate-200'
              }`}
            >
              Aa
            </button>

            <button
              type="button"
              disabled={findMatches.length === 0}
              onClick={() => navigateMatch(-1)}
              title={
                isMs ? 'Padanan Sebelumnya (Shift+Enter)' : 'Previous match (Shift+Enter)'
              }
              className="h-7 w-7 rounded border border-[var(--ide-border-subtle)] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={findMatches.length === 0}
              onClick={() => navigateMatch(1)}
              title={isMs ? 'Padanan Seterusnya (Enter)' : 'Next match (Enter)'}
              className="h-7 w-7 rounded border border-[var(--ide-border-subtle)] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowFindBar(false);
                textareaRef.current?.focus();
              }}
              title={`${t.close} (Esc)`}
              className="h-7 w-7 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {showReplaceRow && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setShowFindBar(false);
                    textareaRef.current?.focus();
                  }
                }}
                placeholder={t.replacePlaceholder}
                className="flex-1 min-w-32 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code focus:outline-none focus:border-[#00979D]"
              />
              <button
                type="button"
                disabled={findMatches.length === 0}
                onClick={() => {
                  if (!findQuery || findMatches.length === 0) return;
                  const targetMatch = findMatches[activeMatchIdx] ?? findMatches[0];
                  const next =
                    code.slice(0, targetMatch.start) +
                    replaceQuery +
                    code.slice(targetMatch.end);
                  applyCodeUpdate(next, targetMatch.start + replaceQuery.length);
                }}
                className="h-7 px-2.5 rounded bg-slate-200/70 dark:bg-slate-800/70 disabled:opacity-40 font-semibold cursor-pointer"
              >
                {t.replaceOne}
              </button>
              <button
                type="button"
                disabled={findMatches.length === 0}
                onClick={() => {
                  if (!findQuery || findMatches.length === 0) return;
                  let rebuilt = '';
                  let last = 0;
                  for (const m of findMatches) {
                    rebuilt += code.slice(last, m.start) + replaceQuery;
                    last = m.end;
                  }
                  rebuilt += code.slice(last);
                  applyCodeUpdate(rebuilt, 0);
                }}
                className="h-7 px-2.5 rounded bg-[#00979D] hover:bg-[#007f85] disabled:opacity-40 text-white font-semibold cursor-pointer"
              >
                {t.replaceAll}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Sketch File Name Mismatch Warning */}
      {hasMainFileMismatch && (
        <div className="shrink-0 w-full px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/35 text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
            <span className="truncate font-mono-code">
              {isMs
                ? `Amaran: Tab pertama ("${mainFile?.name}") berbeza daripada nama folder ("${expectedMainFileName}"). Fail utama sketch mesti mengikut nama folder.`
                : `Warning: First tab ("${mainFile?.name}") differs from folder name ("${expectedMainFileName}"). Main sketch file must match the folder name.`}
            </span>
          </div>
          <button
            type="button"
            onClick={syncMainFileWithFolder}
            className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] shrink-0 cursor-pointer"
          >
            {isMs ? `Betulkan → ${expectedMainFileName}` : `Rename to ${expectedMainFileName}`}
          </button>
        </div>
      )}

      {/* Live Syntax & Compiler Diagnostic Banner with Auto-Fix Lightbulb */}
      {topDiagnostic && (
        <div
          className={`shrink-0 w-full px-3 py-1 border-b flex items-center justify-between gap-2 text-xs font-mono-code ${
            topDiagnostic.severity === 'error'
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-500'
              : 'bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400'
          }`}
        >
          <button
            type="button"
            onClick={() => jumpToCodeLine(topDiagnostic.line)}
            title={
              topDiagnostic.exampleFix
                ? `${isMs ? 'Contoh:' : 'Fix:'} ${topDiagnostic.exampleFix}`
                : undefined
            }
            className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
          >
            {topDiagnostic.severity === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {t.errorAtLine} {topDiagnostic.line}: [{topDiagnostic.title}]{' '}
              {topDiagnostic.message}
            </span>
          </button>

          {topDiagnostic.autoFix && (
            <button
              type="button"
              onClick={() => handleApplyAutoFix(topDiagnostic.autoFix!)}
              title={`${topDiagnostic.autoFix.description}\n${topDiagnostic.autoFix.previewAfter}`}
              className="shrink-0 px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-sans font-bold text-[11px] flex items-center gap-1 shadow-xs cursor-pointer transition-colors"
            >
              <Lightbulb className="w-3.5 h-3.5 fill-amber-950/20" />
              <span>{isMs ? 'Baiki' : 'Quick Fix'}</span>
            </button>
          )}
        </div>
      )}

      {/* Workspace Row: Optional Sketchbook/Libraries Sidebar + Line Gutter + Highlight Overlay + Textarea */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {showIdeExplorer && (
          <aside className="w-52 sm:w-56 shrink-0 bg-[var(--ide-panel-surface)] border-r border-[var(--ide-border-subtle)] flex flex-col overflow-y-auto text-xs">
            <div className="px-2.5 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[10px] text-slate-400">
                {isMs ? 'Ruang Kerja Arduino' : 'Arduino Workspace'}
              </span>
              <button
                type="button"
                onClick={() => setShowIdeExplorer(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-2 space-y-1 border-b border-[var(--ide-border-subtle)]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span className="flex items-center gap-1.5 truncate">
                  <FolderOpen className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
                  <span className="truncate">{state.sketchName}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddFile(true)}
                  title={t.addFile}
                  className="text-[#00979D] hover:text-teal-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="pl-2 space-y-0.5">
                {state.files.map((f, idx) => (
                  <button
                    key={`${f.name}-${idx}`}
                    type="button"
                    onClick={() => selectFileTab(idx)}
                    className={`w-full px-2 py-1 rounded flex items-center gap-1.5 font-mono-code text-[11px] text-left cursor-pointer ${
                      idx === state.activeFileIndex
                        ? 'bg-[#00979D]/20 text-[#00979D] font-semibold'
                        : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                    }`}
                  >
                    <FileCode2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  libraries/ ({installedCustomOrZipLibs.length + installedBuiltinLibs.length})
                </span>
                <button
                  type="button"
                  onClick={() => setActiveModal('LIBRARIES')}
                  title={isMs ? 'Import .ZIP / Buat Library' : 'Import .ZIP / Create Library'}
                  className="text-[#00979D] hover:text-teal-300 flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                  <span>{isMs ? 'Urus' : 'Manage'}</span>
                </button>
              </div>

              {installedCustomOrZipLibs.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] text-amber-400 font-semibold">
                    {isMs ? 'Tersuai / .ZIP (Folder Sama)' : 'Custom / .ZIP (Shared Folder)'}
                  </div>
                  {installedCustomOrZipLibs.map((lib) => {
                    const primaryHeader = lib.headers[0] ?? `${lib.name}.h`;
                    return (
                      <div
                        key={lib.id}
                        className="p-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/50 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-[11px] truncate">{lib.name}</span>
                          <button
                            type="button"
                            onClick={() => insertIncludeHeader(primaryHeader)}
                            className="px-1.5 py-0.5 rounded bg-[#00979D]/20 hover:bg-[#00979D] text-[#00979D] hover:text-white text-[9px] font-mono-code cursor-pointer shrink-0"
                            title={`#include <${primaryHeader}>`}
                          >
                            +#include
                          </button>
                        </div>
                        {lib.files && lib.files.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {lib.files
                              .filter((lf) => /\.(h|hpp|cpp|c)$/i.test(lf.name))
                              .map((lf) => (
                                <span
                                  key={lf.name}
                                  className="text-[9px] font-mono-code text-slate-400"
                                >
                                  {lf.name}
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-0.5">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isMs ? 'Library Terbina / GFX' : 'Built-in / GFX Libraries'}
                </div>
                {installedBuiltinLibs.map((lib) => {
                  const primaryHeader = lib.headers[0];
                  return (
                    <div
                      key={lib.id}
                      className="flex items-center justify-between gap-1 px-1.5 py-1 rounded hover:bg-slate-800/35"
                    >
                      <span className="truncate text-[11px] text-slate-300">{lib.name}</span>
                      {primaryHeader && (
                        <button
                          type="button"
                          onClick={() => insertIncludeHeader(primaryHeader)}
                          className="text-[9px] font-mono-code text-[#00979D] hover:underline shrink-0 cursor-pointer"
                        >
                          +#include
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        )}

        {/* Gutter */}
        {showLineNumbers && (
          <div
            ref={gutterRef}
            className="w-16 shrink-0 bg-[var(--syntax-gutter-bg)] border-r border-[var(--ide-border-subtle)] py-2 select-none overflow-hidden font-mono-code"
            style={{ fontSize: `${Math.max(10, state.fontSize - 1)}px` }}
          >
            {lines.map((_, idx) => {
              const ln = idx + 1;
              const isHiddenBody = hiddenLinesSet.has(ln);
              const isSim = state.activeSimLine === ln;
              const isPausedBp = state.pausedAtBreakpointLine === ln;
              const hasBreakpoint = fileBreakpointsSet.has(ln);
              const isErr = errorLineSet.has(ln);
              const isWarn = !isErr && warningLineSet.has(ln);
              const lineDiags = lineDiagnosticsMap.get(ln);
              const lineFixes = lineDiags?.filter((d) => Boolean(d.autoFix)) ?? [];
              const hasAutoFix = lineFixes.length > 0;
              const isQuickFixOpen = quickFixLine === ln;
              const diagTooltip = lineDiags
                ?.map(
                  (d) =>
                    `${d.title}: ${d.message}${
                      d.autoFix
                        ? `\n${isMs ? 'Cadangan' : 'Fix'}: ${d.autoFix.previewAfter}`
                        : d.exampleFix
                        ? `\n${isMs ? 'Contoh' : 'Example'}: ${d.exampleFix}`
                        : ''
                    }`
                )
                .join('\n---\n');
              const hasFold = foldableEnds.has(ln);
              const isFolded = foldedStarts.includes(ln);

              return (
                <div
                  key={ln}
                  style={{ height: `${lineHeightPx}px`, lineHeight: `${lineHeightPx}px` }}
                  title={diagTooltip}
                  className={`px-1 flex items-center justify-between gap-0.5 ${
                    isPausedBp
                      ? 'bg-rose-500/30 text-rose-300 font-bold'
                      : isSim
                      ? 'bg-[#00979D]/25 text-[#00979D] font-bold'
                      : isErr
                      ? 'bg-rose-500/20 text-rose-500 font-bold'
                      : isWarn
                      ? 'bg-amber-500/15 text-amber-500 font-semibold'
                      : ln === cursorLine
                      ? 'bg-slate-500/10 text-slate-700 dark:text-slate-200 font-semibold'
                      : isHiddenBody
                      ? 'text-slate-400/40 dark:text-slate-500/40'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {hasAutoFix ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setQuickFixLine((prev) => (prev === ln ? null : ln));
                      }}
                      title={
                        isMs
                          ? `Cadangan pembetulan automatik (${lineFixes[0].autoFix?.title}) · Klik atau Ctrl+.`
                          : `Auto-fix available (${lineFixes[0].autoFix?.title}) · Click or Ctrl+.`
                      }
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        isQuickFixOpen
                          ? 'bg-amber-400 text-slate-950 shadow-xs'
                          : 'bg-amber-500/20 hover:bg-amber-400 text-amber-400 hover:text-slate-950'
                      }`}
                    >
                      <Lightbulb className="w-3 h-3 fill-current" />
                    </button>
                  ) : isErr ? (
                    <AlertCircle className="w-3 h-3 shrink-0 text-rose-500" />
                  ) : isWarn ? (
                    <AlertTriangle className="w-3 h-3 shrink-0 text-amber-500" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => activeFile && toggleBreakpoint(activeFile.name, ln)}
                      title={isMs ? `Togol breakpoint baris ${ln}` : `Toggle breakpoint at line ${ln}`}
                      className="w-4 h-4 flex items-center justify-center shrink-0 cursor-pointer group"
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full transition-all ${
                          hasBreakpoint
                            ? isPausedBp
                              ? 'bg-amber-400 ring-2 ring-rose-500'
                              : 'bg-rose-500'
                            : 'bg-transparent group-hover:bg-rose-500/40'
                        }`}
                      />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => activeFile && toggleBreakpoint(activeFile.name, ln)}
                    title={isMs ? `Klik untuk togol breakpoint baris ${ln}` : `Click to toggle breakpoint line ${ln}`}
                    className="w-5 text-right cursor-pointer hover:text-rose-400"
                  >
                    {ln}
                  </button>
                  {hasFold ? (
                    <button
                      type="button"
                      onClick={() =>
                        setFoldedStarts((prev) =>
                          prev.includes(ln) ? prev.filter((x) => x !== ln) : [...prev, ln]
                        )
                      }
                      title={isFolded ? t.unfoldBlock : t.foldBlock}
                      className="p-0.5 hover:text-[#00979D] cursor-pointer"
                    >
                      {isFolded ? (
                        <ChevronRight className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  ) : (
                    <span className="w-3" />
                  )}
                </div>
              );
            })}
            <div className="h-14 shrink-0" aria-hidden="true" />
          </div>
        )}

        {/* Highlight Backdrop + Editable Textarea + Floating Caret Autocomplete */}
        <div ref={editorContainerRef} className="relative flex-1 min-w-0 h-full overflow-hidden">
          <div
            ref={overlayRef}
            aria-hidden="true"
            className="absolute inset-0 font-mono-code whitespace-pre pointer-events-none overflow-hidden text-[var(--syntax-editor-text)]"
            style={{
              fontSize: `${state.fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
              fontVariantLigatures: 'none',
              fontKerning: 'none',
              letterSpacing: '0px',
              tabSize: 2,
            }}
          >
            <div className="min-w-full w-max box-border pt-2 pb-14 px-3 pr-8">
              {lines.map((_, idx) => {
                const ln = idx + 1;
                const isHiddenBody = hiddenLinesSet.has(ln);
                const isSim = state.activeSimLine === ln;
                const isErr = errorLineSet.has(ln);
                const isWarn = !isErr && warningLineSet.has(ln);
                const isCurrentLn = ln === cursorLine;
                const spans = highlightedLines[idx] ?? [];
                const renderedSpans = splitLineTokensForBracketHighlight(
                  spans,
                  lineStartOffsets[idx] ?? 0,
                  matchingBracket?.activeOffset ?? null,
                  matchingBracket?.partnerOffset ?? null,
                  matchingBracket?.matched ?? true
                );
                return (
                  <div
                    key={ln}
                    style={{ height: `${lineHeightPx}px`, lineHeight: `${lineHeightPx}px` }}
                    className={`overflow-hidden ${
                      isSim
                        ? 'bg-[#00979D]/12 rounded-xs'
                        : isErr
                        ? 'bg-rose-500/12 rounded-xs underline decoration-wavy decoration-rose-500/70'
                        : isWarn
                        ? 'bg-amber-500/10 rounded-xs underline decoration-wavy decoration-amber-500/60'
                        : isCurrentLn
                        ? 'bg-slate-500/6 rounded-xs'
                        : ''
                    } ${isHiddenBody ? 'opacity-35' : ''}`}
                  >
                    {renderedSpans.length === 0
                      ? ' '
                      : renderedSpans.map((sp, sIdx) => {
                          const bracketCls =
                            sp.bracketRole !== null
                              ? sp.matched
                                ? 'bg-teal-400/35 text-[var(--syntax-editor-text)] rounded-[2px] shadow-[inset_0_0_0_1.5px_rgba(20,184,166,0.95)]'
                                : 'bg-rose-500/35 text-[var(--syntax-editor-text)] rounded-[2px] shadow-[inset_0_0_0_1.5px_rgba(244,63,94,0.95)]'
                              : '';
                          const spanCls =
                            sp.bracketRole !== null ? bracketCls : tokenClassName(sp.type);
                          return (
                            <span key={sIdx} className={spanCls}>
                              {sp.text}
                            </span>
                          );
                        })}
                  </div>
                );
              })}
            </div>
          </div>

          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => {
              const ta = e.currentTarget;
              const nextVal = ta.value;
              const caretStart = ta.selectionStart ?? nextVal.length;
              const caretEnd = ta.selectionEnd ?? caretStart;
              const nativeInput = e.nativeEvent as InputEvent | undefined;
              const wasKeyDownAutoPaired = handledKeyDownAutoPairRef.current;
              handledKeyDownAutoPairRef.current = false;

              // IME / virtual-keyboard auto-pair fallback for (, {, [
              if (
                !wasKeyDownAutoPaired &&
                nativeInput?.inputType === 'insertText' &&
                caretStart === caretEnd &&
                caretStart > 0 &&
                (nativeInput.data === '(' ||
                  nativeInput.data === '{' ||
                  nativeInput.data === '[')
              ) {
                const openCh = nativeInput.data;
                const closeCh = AUTO_PAIRS[openCh];
                if (closeCh && nextVal[caretStart - 1] === openCh) {
                  const paired = `${nextVal.slice(0, caretStart)}${closeCh}${nextVal.slice(caretStart)}`;
                  applyCodeUpdate(paired, caretStart, caretStart);
                  return;
                }
              }

              applyCodeUpdate(nextVal, caretStart, caretEnd);
            }}
            onMouseDown={() => setPopupDismissed(true)}
            onMouseUp={(e) => {
              const el = e.currentTarget;
              syncCursorFromTextarea(el, true);
              window.requestAnimationFrame(() => syncCursorFromTextarea(textareaRef.current, true));
            }}
            onTouchEnd={(e) => {
              const el = e.currentTarget;
              window.requestAnimationFrame(() => syncCursorFromTextarea(el, true));
            }}
            onClick={(e) => syncCursorFromTextarea(e.currentTarget, true)}
            onFocus={(e) => syncCursorFromTextarea(e.currentTarget, true)}
            onSelect={(e) => syncCursorFromTextarea(e.currentTarget, false)}
            onKeyUp={(e) => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') {
                syncCursorFromTextarea(e.currentTarget, true);
              } else {
                syncCursorFromTextarea(e.currentTarget, false);
              }
            }}
            onKeyDown={(e) => {
              const ta = e.currentTarget;
              const start = ta.selectionStart ?? 0;
              const end = ta.selectionEnd ?? start;
              const hasSelection = end > start;

              // Ctrl+/ or Cmd+/ Line Comment Toggle
              if (
                (e.ctrlKey || e.metaKey) &&
                !e.altKey &&
                (e.key === '/' ||
                  e.key === '?' ||
                  e.code === 'Slash' ||
                  e.code === 'NumpadDivide')
              ) {
                e.preventDefault();
                handleToggleLineComment();
                return;
              }

              // Ctrl+. Quick Fix Popover
              if ((e.ctrlKey || e.metaKey) && e.key === '.') {
                const cursorFixes = (lineDiagnosticsMap.get(cursorLine) ?? []).filter((d) =>
                  Boolean(d.autoFix)
                );
                if (cursorFixes.length > 0) {
                  e.preventDefault();
                  setQuickFixLine((prev) => (prev === cursorLine ? null : cursorLine));
                  return;
                }
              }

              // Ctrl+Space Force Apply Suggestion
              if (
                (e.ctrlKey || e.metaKey) &&
                e.code === 'Space' &&
                suggestionContext &&
                suggestionContext.items.length > 0
              ) {
                e.preventDefault();
                setPopupDismissed(false);
                const picked =
                  suggestionContext.items[selectedSuggestionIdx] ??
                  suggestionContext.items[0];
                if (picked) applySuggestionItem(picked);
                return;
              }

              // Autocomplete Keyboard Navigation
              if (suggestionContext && suggestionContext.items.length > 0 && !popupDismissed) {
                const len = suggestionContext.items.length;
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setPopupDismissed(true);
                  return;
                }
                if (e.key === 'ArrowDown' || (e.altKey && e.key === 'ArrowRight')) {
                  e.preventDefault();
                  popupNavigatedRef.current = true;
                  setSelectedSuggestionIdx((prev) => (prev + 1) % len);
                  return;
                }
                if (e.key === 'ArrowUp' || (e.altKey && e.key === 'ArrowLeft')) {
                  e.preventDefault();
                  popupNavigatedRef.current = true;
                  setSelectedSuggestionIdx((prev) => (prev - 1 + len) % len);
                  return;
                }
              } else if (
                e.altKey &&
                (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
                suggestionContext &&
                suggestionContext.items.length > 1
              ) {
                e.preventDefault();
                const len = suggestionContext.items.length;
                setSelectedSuggestionIdx((prev) =>
                  e.key === 'ArrowRight' ? (prev + 1) % len : (prev - 1 + len) % len
                );
                return;
              }

              // Tab / Shift+Tab
              if (e.key === 'Tab') {
                e.preventDefault();
                if (!e.shiftKey) {
                  const hasReplaceableToken =
                    !hasSelection &&
                    suggestionContext &&
                    suggestionContext.items.length > 0 &&
                    suggestionContext.replaceStart < start &&
                    !popupDismissed;
                  if (hasReplaceableToken) {
                    const picked =
                      suggestionContext.items[selectedSuggestionIdx] ??
                      suggestionContext.items[0];
                    if (picked) {
                      applySuggestionItem(picked);
                      return;
                    }
                  }
                }

                if (e.shiftKey || (hasSelection && code.slice(start, end).includes('\n'))) {
                  const blockStart = code.lastIndexOf('\n', start - 1) + 1;
                  const rawEnd = hasSelection && code[end - 1] === '\n' ? end - 1 : end;
                  const lineEndIdx = code.indexOf('\n', rawEnd);
                  const blockEnd = lineEndIdx === -1 ? code.length : lineEndIdx;
                  const blockLines = code.slice(blockStart, blockEnd).split('\n');
                  let firstLineDelta = 0;
                  let totalDelta = 0;

                  const updatedLines = blockLines.map((ln, lnIdx) => {
                    if (e.shiftKey) {
                      const rm = ln.startsWith('  ')
                        ? 2
                        : ln.startsWith('\t') || ln.startsWith(' ')
                        ? 1
                        : 0;
                      if (lnIdx === 0) firstLineDelta = -rm;
                      totalDelta -= rm;
                      return ln.slice(rm);
                    }
                    if (lnIdx === 0) firstLineDelta = 2;
                    totalDelta += 2;
                    return `  ${ln}`;
                  });

                  const next = `${code.slice(0, blockStart)}${updatedLines.join('\n')}${code.slice(
                    blockEnd
                  )}`;
                  const nextSelStart = Math.max(blockStart, start + firstLineDelta);
                  const nextSelEnd = Math.max(nextSelStart, end + totalDelta);
                  applyCodeUpdate(next, nextSelStart, nextSelEnd);
                  return;
                }

                const next = `${code.slice(0, start)}  ${code.slice(end)}`;
                applyCodeUpdate(next, start + 2);
                return;
              }

              // Empty Pair Backspace: delete both characters in (), {}, [], "", ''
              if (e.key === 'Backspace' && !hasSelection && start > 0 && !e.ctrlKey && !e.metaKey) {
                const pair = `${code[start - 1]}${code[start] ?? ''}`;
                if (
                  pair === '()' ||
                  pair === '{}' ||
                  pair === '[]' ||
                  pair === '""' ||
                  pair === "''"
                ) {
                  e.preventDefault();
                  const next = `${code.slice(0, start - 1)}${code.slice(start + 1)}`;
                  applyCodeUpdate(next, start - 1);
                  return;
                }
              }

              // Auto-Pair (, {, [, ", ' (with selection wrap & quote skip-over)
              if (
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey &&
                AUTO_PAIRS[e.key]
              ) {
                const closeCh = AUTO_PAIRS[e.key];
                const isQuote = e.key === '"' || e.key === "'";

                if (hasSelection) {
                  e.preventDefault();
                  handledKeyDownAutoPairRef.current = true;
                  const wrapped = `${e.key}${code.slice(start, end)}${closeCh}`;
                  const next = `${code.slice(0, start)}${wrapped}${code.slice(end)}`;
                  applyCodeUpdate(next, start + 1, end + 1);
                  return;
                }

                if (isQuote && code[start] === e.key) {
                  e.preventDefault();
                  handledKeyDownAutoPairRef.current = true;
                  ta.setSelectionRange(start + 1, start + 1);
                  setCursorPos(start + 1);
                  setSelectionRange({ start: start + 1, end: start + 1 });
                  return;
                }

                const prevCh = start > 0 ? code[start - 1] : '';
                if (prevCh === '\\') {
                  return;
                }
                if (e.key === "'" && /[A-Za-z0-9_]/.test(prevCh)) {
                  return;
                }

                e.preventDefault();
                handledKeyDownAutoPairRef.current = true;
                const next = `${code.slice(0, start)}${e.key}${closeCh}${code.slice(end)}`;
                applyCodeUpdate(next, start + 1);
                return;
              }

              // Closer skip-over or smart brace dedent for ), }, ]
              if (!e.ctrlKey && !e.metaKey && !e.altKey && CLOSING_BRACKETS.has(e.key) && !hasSelection) {
                if (code[start] === e.key) {
                  e.preventDefault();
                  ta.setSelectionRange(start + 1, start + 1);
                  setCursorPos(start + 1);
                  setSelectionRange({ start: start + 1, end: start + 1 });
                  return;
                }

                if (e.key === '}' && !isPython) {
                  const lineStart = code.lastIndexOf('\n', start - 1) + 1;
                  const beforeOnLine = code.slice(lineStart, start);
                  if (/^[ \t]+$/.test(beforeOnLine)) {
                    e.preventDefault();
                    let depth = 1;
                    let targetIndent = beforeOnLine.slice(2);
                    for (let i = lineStart - 1; i >= 0; i--) {
                      const ch = code[i];
                      if (ch === '}') depth++;
                      else if (ch === '{') {
                        depth--;
                        if (depth === 0) {
                          const openLineStart = code.lastIndexOf('\n', i - 1) + 1;
                          const m = code.slice(openLineStart, i).match(/^([ \t]*)/);
                          targetIndent = m ? m[1] : '';
                          break;
                        }
                      }
                    }
                    const next = `${code.slice(0, lineStart)}${targetIndent}}${code.slice(end)}`;
                    applyCodeUpdate(next, lineStart + targetIndent.length + 1);
                    return;
                  }
                }
              }

              // Smart Enter: accept navigated or inside-string % format OR auto-indent + auto-close {}
              if (e.key === 'Enter' && !hasSelection) {
                if (
                  suggestionContext &&
                  suggestionContext.items.length > 0 &&
                  !popupDismissed &&
                  (popupNavigatedRef.current ||
                    suggestionContext.triggerLabel.startsWith('Format'))
                ) {
                  e.preventDefault();
                  const picked =
                    suggestionContext.items[selectedSuggestionIdx] ??
                    suggestionContext.items[0];
                  if (picked) {
                    applySuggestionItem(picked);
                    return;
                  }
                }

                e.preventDefault();
                const lineStart = code.lastIndexOf('\n', start - 1) + 1;
                const currentLineText = code.slice(lineStart, start);
                const indentMatch = currentLineText.match(/^(\s*)/);
                const baseIndent = indentMatch ? indentMatch[1] : '';
                const trimmedLine = currentLineText.trimEnd();
                const prevNonSpace = trimmedLine.slice(-1);
                const afterWsMatch = code.slice(start).match(/^[ \t]*(?=\})/);
                const nextNonWsChar = code.slice(start).trimStart()[0];

                if (prevNonSpace === '{' && nextNonWsChar === '}') {
                  const rightConsume = afterWsMatch ? afterWsMatch[0].length : 0;
                  const insert = `\n${baseIndent}  \n${baseIndent}`;
                  const next = `${code.slice(0, start)}${insert}${code.slice(
                    start + rightConsume
                  )}`;
                  applyCodeUpdate(next, start + 1 + baseIndent.length + 2);
                  return;
                }

                if (!isPython && prevNonSpace === '{') {
                  const unclosedOverall = countUnclosedBraces(code);
                  const unclosedBefore = countUnclosedBraces(code.slice(0, start));
                  if (unclosedOverall > 0 || unclosedBefore > 0) {
                    const insert = `\n${baseIndent}  \n${baseIndent}}`;
                    const next = `${code.slice(0, start)}${insert}${code.slice(end)}`;
                    applyCodeUpdate(next, start + 1 + baseIndent.length + 2);
                    return;
                  }
                }

                const shouldIncrease =
                  prevNonSpace === '{' ||
                  (isPython && prevNonSpace === ':') ||
                  (!isPython && /^(case\b.*:|default\s*:)$/i.test(trimmedLine.trim()));
                const extra = shouldIncrease ? '  ' : '';
                const insert = `\n${baseIndent}${extra}`;
                const next = `${code.slice(0, start)}${insert}${code.slice(end)}`;
                applyCodeUpdate(next, start + insert.length);
              }
            }}
            onScroll={syncScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="relative z-10 w-full h-full pt-2 pb-14 px-3 pr-8 bg-transparent text-transparent caret-[var(--syntax-editor-caret)] font-mono-code whitespace-pre resize-none focus:outline-none overflow-auto selection:bg-[#00979D]/25"
            style={{
              fontSize: `${state.fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
              fontVariantLigatures: 'none',
              fontKerning: 'none',
              letterSpacing: '0px',
              tabSize: 2,
            }}
          />

          {/* Floating Cursor-Anchored Autocomplete Dropdown (shows on %, #, ., keywords, Serial, etc.) */}
          {floatingPopupCoords && suggestionContext && (
            <div
              style={{
                left: `${floatingPopupCoords.left}px`,
                top: `${floatingPopupCoords.top}px`,
                width: `${floatingPopupCoords.width}px`,
              }}
              className="absolute z-30 rounded-lg border border-[#00979D]/45 bg-[var(--ide-panel-surface)]/98 shadow-2xl backdrop-blur-md overflow-hidden text-xs"
            >
              <div className="px-2 py-1 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] flex items-center justify-between gap-2 text-[10px] font-mono-code text-slate-400">
                <span className="truncate font-semibold text-[#00979D]">
                  {suggestionContext.triggerLabel}
                </span>
                <span className="shrink-0">↑↓ / Tab · Esc</span>
              </div>
              <div className="max-h-44 overflow-y-auto py-0.5">
                {suggestionContext.items.slice(0, 8).map((sugg, sIdx) => {
                  const active = sIdx === selectedSuggestionIdx;
                  const badge = kindBadgeMeta(sugg.kind);
                  return (
                    <button
                      key={`float_${sugg.label}_${sIdx}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setSelectedSuggestionIdx(sIdx)}
                      onClick={() => applySuggestionItem(sugg)}
                      className={`w-full px-2 py-1 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#00979D]/25 text-slate-950 dark:text-white'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1 py-0.2 rounded text-[9.5px] font-mono-code font-bold shrink-0 ${badge.cls}`}
                        >
                          {badge.text}
                        </span>
                        <span className="font-mono-code text-[11px] truncate">
                          {sugg.label}
                        </span>
                      </span>
                      {sugg.detail && (
                        <span className="text-[10px] text-slate-400 truncate max-w-[125px] shrink-0">
                          {sugg.detail}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lightbulb Auto-Fix Suggestion Popover */}
          {activeQuickFixItems.length > 0 && quickFixLine !== null && (
            <div className="absolute right-3 top-2 z-30 w-[min(360px,calc(100%-24px))] rounded-lg border border-amber-500/45 bg-[var(--ide-panel-surface)]/98 shadow-2xl backdrop-blur-md p-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--ide-border-subtle)]">
                <div className="flex items-center gap-1.5 font-bold text-amber-500">
                  <Lightbulb className="w-4 h-4 fill-amber-400/30 shrink-0" />
                  <span>
                    {isMs
                      ? `Pembetulan Automatik (Baris ${quickFixLine})`
                      : `Auto Quick Fix (Line ${quickFixLine})`}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {allFileFixes.length > 1 && (
                    <button
                      type="button"
                      onClick={handleApplyAllAutoFixes}
                      className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-semibold cursor-pointer"
                    >
                      {isMs
                        ? `Baiki Semua (${allFileFixes.length})`
                        : `Fix All (${allFileFixes.length})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuickFixLine(null)}
                    className="p-0.5 rounded text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {activeQuickFixItems.map((diag) => {
                  const fix = diag.autoFix!;
                  return (
                    <div
                      key={fix.id}
                      className="rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/85 p-2 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {fix.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {fix.description}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleApplyAutoFix(fix)}
                          className="shrink-0 px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Lightbulb className="w-3 h-3 fill-amber-950/25" />
                          <span>{isMs ? 'Baiki' : 'Apply'}</span>
                        </button>
                      </div>

                      <div className="font-mono-code text-[10.5px] rounded overflow-hidden border border-[var(--ide-border-subtle)]">
                        <div className="px-2 py-0.5 bg-rose-500/12 text-rose-500 truncate">
                          - {fix.previewBefore}
                        </div>
                        <div className="px-2 py-0.5 bg-emerald-500/15 text-emerald-500 font-semibold truncate">
                          + {fix.previewAfter}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Floating Quick-Actions Snippet Toolbar */}
          <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-20 flex justify-end">
            {showQuickActions ? (
              <div
                role="toolbar"
                aria-label={isMs ? 'Bar Tindakan Pantas Kod' : 'Floating Quick Snippet Toolbar'}
                onWheel={(e) => {
                  const el = e.currentTarget;
                  if (el.scrollWidth <= el.clientWidth + 2) return;
                  const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
                  if (delta !== 0) {
                    el.scrollLeft += delta;
                    e.stopPropagation();
                  }
                }}
                className="pointer-events-auto flex items-center gap-1 max-w-full overflow-x-auto no-scrollbar rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]/95 backdrop-blur-md shadow-lg px-1.5 py-1"
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={toggleQuickActionsBar}
                  title={isMs ? 'Kecilkan bar tindakan pantas' : 'Collapse quick-actions toolbar'}
                  aria-label={isMs ? 'Kecilkan bar tindakan pantas' : 'Collapse quick-actions toolbar'}
                  className="h-7 px-2 rounded-md bg-[#00979D]/15 text-[#00979D] hover:bg-[#00979D]/25 flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{isMs ? 'Pantas' : 'Snippets'}</span>
                  <ChevronRight className="w-3 h-3 shrink-0 opacity-75" />
                </button>

                <span className="h-4 w-px bg-[var(--ide-border-subtle)] shrink-0" aria-hidden="true" />

                {quickSnippetActions.map((action) => {
                  const isRecent = recentQuickActionId === action.id;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertQuickSnippet(action)}
                      title={`${isMs ? action.detailMs : action.detail}\n${action.template}`}
                      className={`h-7 px-2.5 rounded-md border font-mono-code text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isRecent
                          ? 'bg-[#00979D] border-[#00979D] text-white'
                          : 'bg-[var(--ide-editor-bg)]/85 border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200 hover:border-[#00979D] hover:text-[#00979D] dark:hover:text-teal-300'
                      }`}
                    >
                      {action.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={toggleQuickActionsBar}
                title={
                  isMs
                    ? 'Buka bar tindakan pantas (pinMode, digitalWrite, analogRead)'
                    : 'Open quick-actions snippet toolbar (pinMode, digitalWrite, analogRead)'
                }
                aria-label={isMs ? 'Buka bar tindakan pantas' : 'Open quick-actions snippet toolbar'}
                className="pointer-events-auto h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]/95 backdrop-blur-md shadow-lg text-[#00979D] hover:border-[#00979D] flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>{isMs ? 'Pantas' : 'Snippets'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Autocomplete Chips Strip (scrollable horizontally for touch & quick access) */}
      {suggestionContext && suggestionContext.items.length > 0 && !popupDismissed && (
        <div
          onWheel={(e) => {
            const el = e.currentTarget;
            if (el.scrollWidth <= el.clientWidth + 2) return;
            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (delta !== 0) el.scrollLeft += delta;
          }}
          className="shrink-0 px-2.5 py-1 bg-[var(--ide-panel-surface)] border-t border-[var(--ide-border-subtle)] flex items-center gap-1.5 overflow-x-auto text-xs"
        >
          <span className="text-[10.5px] font-mono-code font-semibold px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-500 dark:text-slate-300 shrink-0">
            {suggestionContext.triggerLabel}
          </span>
          {suggestionContext.items.map((sugg, sIdx) => {
            const isSelected = sIdx === selectedSuggestionIdx;
            return (
              <button
                key={`${suggestionContext.triggerLabel}-${sugg.label}-${sIdx}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applySuggestionItem(sugg)}
                title={sugg.detail}
                className={`px-2 py-0.5 rounded font-mono-code shrink-0 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#00979D] text-white font-semibold'
                    : 'bg-[#00979D]/20 hover:bg-[#00979D]/35 text-[#00979D] dark:text-teal-300'
                }`}
              >
                {sugg.label}
              </button>
            );
          })}
          <span className="ml-auto text-[10px] font-mono-code text-slate-400 shrink-0 hidden sm:inline">
            Ctrl+Space / Tab
          </span>
        </div>
      )}

      {/* .EXE-Only Live Offline Ollama 7B Advisor Strip */}
      <OllamaLiveCopilotStrip
        code={code}
        fileName={activeFile?.name ?? 'sketch.ino'}
        activeFileIndex={state.activeFileIndex}
        cursorLine={cursorLine}
        fileErrors={fileDiagnostics
          .filter((d) => d.severity === 'error')
          .map((d) => ({ line: d.line, message: d.message }))}
        onApplyFixedCode={(nextCode) =>
          applyCodeUpdate(nextCode, Math.min(cursorPos, nextCode.length))
        }
      />

      {/* Instant Hardware & Wiring Detection Strip */}
      <div className="shrink-0 bg-[var(--ide-panel-surface)] border-t border-[var(--ide-border-subtle)] text-xs">
        <div className="px-2.5 py-1 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setShowHardwareInspector((v) => !v)}
            className="flex items-center gap-1.5 min-w-0 text-left hover:text-[#00979D] cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
            <span className="font-semibold truncate text-[11px]">
              {codeAnalysis.recommendedBoard.boardName}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-600 dark:text-slate-300 shrink-0">
              {codeAnalysis.components.length} {isMs ? 'komponen' : 'parts'} ·{' '}
              {codeAnalysis.wiringSteps.length} {isMs ? 'wayar' : 'wires'}
            </span>
            {showHardwareInspector ? (
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            ) : (
              <ChevronRight className="w-3 h-3 shrink-0 opacity-70" />
            )}
          </button>

          <button
            type="button"
            onClick={() => applyDetectedHardware(true)}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#00979D] hover:bg-[#007f85] text-white text-[10px] font-semibold cursor-pointer"
            title={
              isMs
                ? 'Tukar board & bina litar automatik mengikut kod'
                : 'Switch board & build circuit automatically from code'
            }
          >
            <Wand2 className="w-3 h-3" />
            <span>{isMs ? 'Bina Litar' : 'Build Circuit'}</span>
          </button>
        </div>

        {showHardwareInspector && (
          <div className="px-3 pb-2 pt-1.5 border-t border-[var(--ide-border-subtle)] max-h-44 overflow-y-auto space-y-2 bg-slate-950/30">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">
                {isMs ? 'Board Dikesan:' : 'Detected Board:'}{' '}
                <strong className="text-[#00979D]">{codeAnalysis.recommendedBoard.boardName}</strong>
              </span>
              <span className="text-[10px] text-slate-400">
                {isMs
                  ? codeAnalysis.recommendedBoard.reasonMs
                  : codeAnalysis.recommendedBoard.reasonEn}
              </span>
            </div>

            {codeAnalysis.components.length === 0 ? (
              <div className="text-[11px] text-slate-400">
                {isMs
                  ? 'Taip atau tampal kod baru (contoh: DHT, OLED, TFT, LCD, Servo, LED, tone) untuk mengesan komponen & sambungan secara automatik.'
                  : 'Type or paste code (e.g., DHT, OLED, TFT, LCD, Servo, LED, tone) to detect components and wiring automatically.'}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {codeAnalysis.components.map((c) => (
                    <span
                      key={c.defId}
                      className="px-2 py-0.5 rounded bg-[#00979D]/15 border border-[#00979D]/30 text-[#00979D] dark:text-teal-300 text-[10px] font-semibold"
                    >
                      {c.name}
                      {c.count > 1 ? ` ×${c.count}` : ''}
                    </span>
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Cable className="w-3 h-3" />
                    <span>{isMs ? 'Panduan Sambungan Wayar' : 'Pin Wiring Guide'}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {codeAnalysis.wiringSteps.map((w, idx) => (
                      <div
                        key={`${w.componentDefId}-${w.componentPin}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-900/50 border border-slate-800/70 text-[10px] font-mono-code"
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: w.wireColor }}
                          />
                          <span className="truncate text-slate-200">
                            {w.componentName.split(' ')[0]}.{w.componentPin}
                          </span>
                        </span>
                        <span className="text-teal-400 shrink-0 font-semibold">
                          → {w.boardPin}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Status Footer (scrollable horizontally if narrow) */}
      <div className="shrink-0 px-3 py-1 bg-[var(--ide-header-surface)] border-t border-[var(--ide-border-subtle)] flex items-center justify-between gap-2 text-[11px] font-mono-code text-slate-500 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <span>
            {t.lineLabel} {cursorLine}, {t.colLabel} {cursorCol} ·{' '}
            {isPython ? 'MicroPython' : 'Arduino C++'}
          </span>

          {matchingBracket && (
            <button
              type="button"
              onClick={jumpToMatchingBracket}
              disabled={!matchingBracket.matched}
              title={
                matchingBracket.matched
                  ? isMs
                    ? `Pasangan ${matchingBracket.activeChar}${matchingBracket.partnerChar} di Baris ${matchingBracket.partnerLine} · Klik atau Ctrl+\\ untuk lompat`
                    : `Pair ${matchingBracket.activeChar}${matchingBracket.partnerChar} at Line ${matchingBracket.partnerLine} · Click or Ctrl+\\ to jump`
                  : isMs
                  ? `Kurungan '${matchingBracket.activeChar}' tiada penutup/pembuka`
                  : `Unmatched '${matchingBracket.activeChar}' bracket`
              }
              className={`px-1.5 py-0.2 rounded inline-flex items-center gap-1 text-[10px] shrink-0 ${
                matchingBracket.matched
                  ? 'bg-teal-500/15 text-teal-400 hover:bg-teal-500/25 cursor-pointer'
                  : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              <Braces className="w-3 h-3" />
              <span>
                {matchingBracket.matched
                  ? `${matchingBracket.activeChar} B${matchingBracket.activeLine} ↔ ${matchingBracket.partnerChar} B${matchingBracket.partnerLine}`
                  : isMs
                  ? `${matchingBracket.activeChar} tiada pasangan`
                  : `${matchingBracket.activeChar} unmatched`}
              </span>
            </button>
          )}
        </div>

        <span
          className={`shrink-0 ${
            state.hasUnsaved
              ? 'text-amber-500 font-semibold'
              : state.autoSaveEnabled
              ? 'text-emerald-500'
              : 'text-slate-400'
          }`}
        >
          {state.hasUnsaved
            ? t.unsaved
            : !state.autoSaveEnabled
            ? isMs
              ? 'Auto-simpan: Mati'
              : 'Auto-save: Off'
            : state.lastSavedAt
            ? `${t.autoSaved} · ${new Date(state.lastSavedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}`
            : activeFile?.name ?? ''}
        </span>
      </div>
    </div>
  );
};
