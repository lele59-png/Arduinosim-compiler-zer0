import type { ASTNode, ClassDefPayload, CompiledProgramPayload } from '../compiler/arduinoCompiler';
import type {
  BoardDefinition,
  BusTrafficFrame,
  DebugWatchVar,
  DisplayDrawOp,
  DisplayFrameBuffer,
  LogicTransitionEvent,
  PlacedComponent,
  WirelessPacket,
} from '../types/models';
import type { BuzzerState, LcdDisplayState } from './componentBehavior';
import { rgb565ToCss } from './displayRenderer';
import type { BoardPinElectricalState, NetlistResult } from './netlistSolver';

export interface WirelessSimEvent {
  wifiMode?: 'OFF' | 'STA' | 'AP' | 'AP_STA';
  wifiSsid?: string;
  wifiIp?: string;
  wifiConnected?: boolean;
  mqttConnected?: boolean;
  mqttBroker?: string;
  mqttSubscribe?: string;
  bleEnabled?: boolean;
  bleDeviceName?: string;
  btClassicConnected?: boolean;
  btPairedPeer?: string;
  espNowEnabled?: boolean;
  espNowMac?: string;
  httpServerPort?: number;
  httpRoutes?: string[];
  packet?: Omit<WirelessPacket, 'id' | 'timestampMs'>;
}

export interface SimulatorHardwareBridge {
  board: BoardDefinition;
  getNetlist(): NetlistResult;
  getComponents(): PlacedComponent[];
  onSerialPrint(chunk: StringOrStr, isNewline: boolean): void;
  consumeSerialByte(): number;
  serialAvailable(): number;
  onWirelessEvent?(ev: WirelessSimEvent): void;
}

type StringOrStr = string;

interface FunctionRefValue {
  __isFnRef: true;
  name: string;
}

function isFnRef(v: unknown): v is FunctionRefValue {
  return Boolean(v && typeof v === 'object' && (v as FunctionRefValue).__isFnRef);
}

interface ArduinoObjectInstance {
  __isArduinoObj: true;
  className: string;
  pin?: string;
  pins: string[];
  cols: number;
  rows: number;
  cursorCol: number;
  cursorRow: number;
  meta: Record<string, unknown>;
}

interface SlicePointer {
  __isSlicePtr: true;
  arr: unknown[];
  offset: number;
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {
  constructor(public value: unknown) {}
}

function isArduinoObject(v: unknown): v is ArduinoObjectInstance {
  return Boolean(v && typeof v === 'object' && (v as ArduinoObjectInstance).__isArduinoObj);
}

function isSlicePointer(v: unknown): v is SlicePointer {
  return Boolean(v && typeof v === 'object' && (v as SlicePointer).__isSlicePtr);
}

const ARDUINO_COLOR_CONSTANTS: Record<string, number> = {
  BLACK: 0x0000,
  WHITE: 0xffff,
  INVERSE: 2,
  SSD1306_BLACK: 0x0000,
  SSD1306_WHITE: 0xffff,
  SSD1306_INVERSE: 2,
  TFT_BLACK: 0x0000,
  TFT_NAVY: 0x000f,
  TFT_DARKGREEN: 0x03e0,
  TFT_DARKCYAN: 0x03ef,
  TFT_MAROON: 0x7800,
  TFT_PURPLE: 0x780f,
  TFT_OLIVE: 0x7be0,
  TFT_LIGHTGREY: 0xd69a,
  TFT_DARKGREY: 0x7bef,
  TFT_BLUE: 0x001f,
  TFT_GREEN: 0x07e0,
  TFT_CYAN: 0x07ff,
  TFT_RED: 0xf800,
  TFT_MAGENTA: 0xf81f,
  TFT_YELLOW: 0xffe0,
  TFT_WHITE: 0xffff,
  TFT_ORANGE: 0xfda0,
  TFT_GREENYELLOW: 0xb7e0,
  TFT_PINK: 0xfe19,
  ILI9341_BLACK: 0x0000,
  ILI9341_NAVY: 0x000f,
  ILI9341_DARKGREEN: 0x03e0,
  ILI9341_DARKCYAN: 0x03ef,
  ILI9341_MAROON: 0x7800,
  ILI9341_PURPLE: 0x780f,
  ILI9341_OLIVE: 0x7be0,
  ILI9341_LIGHTGREY: 0xc618,
  ILI9341_DARKGREY: 0x7bef,
  ILI9341_BLUE: 0x001f,
  ILI9341_GREEN: 0x07e0,
  ILI9341_CYAN: 0x07ff,
  ILI9341_RED: 0xf800,
  ILI9341_MAGENTA: 0xf81f,
  ILI9341_YELLOW: 0xffe0,
  ILI9341_WHITE: 0xffff,
  ILI9341_ORANGE: 0xfd20,
  ILI9341_GREENYELLOW: 0xafe5,
  ILI9341_PINK: 0xf81f,
};

const ARDUINO_NOTE_CONSTANTS: Record<string, number> = {
  NOTE_C3: 131,
  NOTE_CS3: 139,
  NOTE_D3: 147,
  NOTE_DS3: 156,
  NOTE_E3: 165,
  NOTE_F3: 175,
  NOTE_FS3: 185,
  NOTE_G3: 196,
  NOTE_GS3: 208,
  NOTE_A3: 220,
  NOTE_AS3: 233,
  NOTE_B3: 247,
  NOTE_C4: 262,
  NOTE_CS4: 277,
  NOTE_D4: 294,
  NOTE_DS4: 311,
  NOTE_E4: 330,
  NOTE_F4: 349,
  NOTE_FS4: 370,
  NOTE_G4: 392,
  NOTE_GS4: 415,
  NOTE_A4: 440,
  NOTE_AS4: 466,
  NOTE_B4: 494,
  NOTE_C5: 523,
  NOTE_CS5: 554,
  NOTE_D5: 587,
  NOTE_DS5: 622,
  NOTE_E5: 659,
  NOTE_F5: 698,
  NOTE_FS5: 740,
  NOTE_G5: 784,
  NOTE_GS5: 831,
  NOTE_A5: 880,
  NOTE_AS5: 932,
  NOTE_B5: 988,
  NOTE_C6: 1047,
  NOTE_D6: 1175,
  NOTE_E6: 1319,
  NOTE_F6: 1397,
  NOTE_G6: 1568,
  NOTE_A6: 1760,
  NOTE_B6: 1976,
  NOTE_C7: 2093,
};

export class ArduinoVM {
  running = false;
  paused = false;
  simTimeMs = 0;
  currentLine = 1;
  setupDone = false;

  pinStates: Record<string, BoardPinElectricalState> = {};
  servoAnglesByPin: Record<string, number> = {};
  buzzerStateByPin: Record<string, BuzzerState> = {};
  lcdI2cState: LcdDisplayState = { lines: ['', ''], backlight: false };
  lcdI2cCustomChars: number[][] = [];
  lcdParallelState: LcdDisplayState = { lines: ['', ''], backlight: false };
  lcdParallelCustomChars: number[][] = [];
  oledLines: string[] = [];
  oledFrame: DisplayFrameBuffer = {
    width: 128,
    height: 64,
    bgColor: '#020617',
    inverted: false,
    revision: 0,
    ops: [],
  };
  tftLines: string[] = [];
  tftFrame: DisplayFrameBuffer = {
    width: 320,
    height: 240,
    bgColor: '#020617',
    revision: 0,
    ops: [],
  };
  neopixelRgb: [number, number, number] = [0, 0, 0];
  neopixelStripRgbs: Array<[number, number, number]> = [];
  matrixRows: number[] = [0, 0, 0, 0, 0, 0, 0, 0];
  tm1637Digits: number[] = [0, 0, 0, 0];
  shiftRegByDataPin: Record<string, number> = {};
  sdActiveUntilMs = 0;
  private sdFiles: Record<string, { content: string; cursor: number }> = {};

  // Debugger & Breakpoint state
  breakpoints = new Set<number>();
  pausedOnBreakpoint = false;
  stepLineMode = false;
  onBreakpointHit?: (line: number) => void;
  private stepStartLine = 0;
  private lastBreakLine = -1;
  private lastScopes: Map<string, unknown>[] = [];
  private builtinGlobalKeys = new Set<string>();

  // Advanced IoT, GSM, LoRa & Multi-ESP32 peer state
  gsmState = {
    registered: true,
    operator: 'Maxis 4G (Virtual)',
    rssi: 24,
    lastSms: '',
    phoneNumber: '+60123456789',
    modemReady: true,
    txPulseUntilMs: 0,
  };
  private gsmRxBuffer = '';
  private gsmAwaitingSmsBody = false;
  private gsmPendingPhone = '';

  loraState = {
    freqMhz: 433,
    rssi: -64,
    lastPacket: '',
    txCount: 0,
    rxCount: 0,
    txPulseUntilMs: 0,
  };
  private loraRxQueue: Array<{ payload: string; rssi: number }> = [];
  private loraActiveRxPacket = '';
  private loraActiveRxRssi = -64;

  private mqttCallbacks: string[] = [];
  private mqttSubTopics = new Set<string>();
  private mqttRxQueue: Array<{ topic: string; payload: string }> = [];
  private httpRoutes: Record<string, string> = {};
  private httpRequestQueue: Array<{ method: string; path: string; body?: string }> = [];
  private currentHttpResponse: { code: number; mime: string; body: string } | null = null;
  private espNowPeers: string[] = [];
  private espNowSendCbName = '';
  private espNowRecvCbName = '';
  private espNowRxQueue: Array<{ mac: string; payload: string }> = [];

  // Windows EXE <-> Android Offline Bluetooth Remote live pin/sensor overrides
  btInputOverrides: {
    digitalPins: Record<string, number>;
    analogPins: Record<string, number>;
    micPct?: number;
    accelX?: number;
    accelY?: number;
    accelZ?: number;
    gyroX?: number;
    gyroY?: number;
    gyroZ?: number;
  } = { digitalPins: {}, analogPins: {} };

  private ast: Extract<ASTNode, { kind: 'Program' }>;
  private defines: Record<string, string>;
  private language: 'cpp' | 'micropython';
  private classDefs: Record<string, ClassDefPayload>;
  private globalEnv = new Map<string, unknown>();
  private functions = new Map<string, Extract<ASTNode, { kind: 'FuncDecl' }>>();
  private activeIter: Generator<void, void, unknown> | null = null;
  private waitUntilMs = 0;
  private serialLineBuffer = '';
  private oledCursorRow = 0;
  private oledCursorX = 0;
  private oledCursorY = 0;
  private oledTextSize = 1;
  private oledTextColor = '#38bdf8';
  private oledTextBg: string | undefined = undefined;
  private oledPendingOps: DisplayDrawOp[] = [];
  private tftCursorX = 0;
  private tftCursorY = 0;
  private tftTextSize = 2;
  private tftTextColor = '#ffffff';
  private tftTextBg: string | undefined = undefined;
  private toneUntilMsByPin: Record<string, number> = {};
  private rfidConsumeLatch = false;
  private btRxQueue: number[] = [];
  private ledcChannelPins: Record<number, { pin: string; maxDuty: number }> = {};
  private pendingLogicTransitions: LogicTransitionEvent[] = [];
  private pendingBusFrames: Array<Omit<BusTrafficFrame, 'id'>> = [];
  private lastLogicLevelByPin: Record<string, 0 | 1> = {};
  private i2cLastRegByAddr: Record<number, number> = {};
  private activeInstanceStack: Array<{
    inst: ArduinoObjectInstance;
    cls: ClassDefPayload;
    fieldScope: Map<string, unknown>;
  }> = [];

  constructor(payload: CompiledProgramPayload, private bridge: SimulatorHardwareBridge) {
    this.ast = payload.ast;
    this.defines = payload.defines;
    this.language = payload.language;
    this.classDefs = payload.classes ?? {};
    this.reset();
  }

  reset(): void {
    this.simTimeMs = 0;
    this.waitUntilMs = 0;
    this.activeInstanceStack = [];
    this.setupDone = false;
    this.currentLine = 1;
    this.serialLineBuffer = '';
    this.oledCursorRow = 0;
    this.oledCursorX = 0;
    this.oledCursorY = 0;
    this.oledTextSize = 1;
    this.oledTextColor = '#38bdf8';
    this.oledTextBg = undefined;
    this.oledPendingOps = [];
    this.tftCursorX = 0;
    this.tftCursorY = 0;
    this.tftTextSize = 2;
    this.tftTextColor = '#ffffff';
    this.tftTextBg = undefined;
    this.toneUntilMsByPin = {};
    this.rfidConsumeLatch = false;
    this.btRxQueue = [];
    this.ledcChannelPins = {};
    this.pendingLogicTransitions = [];
    this.pendingBusFrames = [];
    this.lastLogicLevelByPin = {};
    this.i2cLastRegByAddr = {};
    this.pinStates = {};
    this.servoAnglesByPin = {};
    this.buzzerStateByPin = {};
    this.lcdI2cState = { lines: ['', ''], backlight: false };
    this.lcdI2cCustomChars = [];
    this.lcdParallelState = { lines: ['', ''], backlight: false };
    this.lcdParallelCustomChars = [];
    this.oledLines = [];
    this.oledFrame = {
      width: 128,
      height: 64,
      bgColor: '#020617',
      inverted: false,
      revision: 0,
      ops: [],
    };
    this.tftLines = [];
    this.tftFrame = {
      width: 320,
      height: 240,
      bgColor: '#020617',
      revision: 0,
      ops: [],
    };
    this.neopixelRgb = [0, 0, 0];
    this.neopixelStripRgbs = [];
    this.matrixRows = [0, 0, 0, 0, 0, 0, 0, 0];
    this.tm1637Digits = [0, 0, 0, 0];
    this.shiftRegByDataPin = {};
    this.sdActiveUntilMs = 0;
    this.sdFiles = {};
    this.pausedOnBreakpoint = false;
    this.stepLineMode = false;
    this.lastBreakLine = -1;
    this.lastScopes = [];
    this.gsmState = {
      registered: true,
      operator: 'Maxis 4G (Virtual)',
      rssi: 24,
      lastSms: '',
      phoneNumber: '+60123456789',
      modemReady: true,
      txPulseUntilMs: 0,
    };
    this.gsmRxBuffer = '';
    this.gsmAwaitingSmsBody = false;
    this.gsmPendingPhone = '';
    this.loraState = {
      freqMhz: 433,
      rssi: -64,
      lastPacket: '',
      txCount: 0,
      rxCount: 0,
      txPulseUntilMs: 0,
    };
    this.loraRxQueue = [];
    this.loraActiveRxPacket = '';
    this.loraActiveRxRssi = -64;
    this.mqttCallbacks = [];
    this.mqttSubTopics.clear();
    this.mqttRxQueue = [];
    this.httpRoutes = {};
    this.httpRequestQueue = [];
    this.currentHttpResponse = null;
    this.espNowPeers = [];
    this.espNowSendCbName = '';
    this.espNowRecvCbName = '';
    this.espNowRxQueue = [];
    this.globalEnv.clear();
    this.functions.clear();

    // Standard Arduino constants
    this.globalEnv.set('HIGH', 1);
    this.globalEnv.set('LOW', 0);
    this.globalEnv.set('INPUT', 0);
    this.globalEnv.set('OUTPUT', 1);
    this.globalEnv.set('INPUT_PULLUP', 2);
    this.globalEnv.set('DEC', 10);
    this.globalEnv.set('HEX', 16);
    this.globalEnv.set('OCT', 8);
    this.globalEnv.set('BIN', 2);
    const lbNum = Number(this.bridge.board.ledBuiltin);
    this.globalEnv.set(
      'LED_BUILTIN',
      Number.isNaN(lbNum) ? this.bridge.board.ledBuiltin : lbNum
    );
    this.globalEnv.set('DHT11', 11);
    this.globalEnv.set('DHT22', 22);
    this.globalEnv.set('SSD1306_SWITCHCAPVCC', 2);
    this.globalEnv.set('U8G2_R0', 0);
    this.globalEnv.set('U8G2_R1', 1);
    this.globalEnv.set('U8G2_R2', 2);
    this.globalEnv.set('U8G2_R3', 3);
    this.globalEnv.set('WL_CONNECTED', 3);
    this.globalEnv.set('WIFI_STA', 1);
    this.globalEnv.set('WIFI_AP', 2);
    this.globalEnv.set('WIFI_AP_STA', 3);
    this.globalEnv.set('ESP_OK', 0);
    this.globalEnv.set('ESP_NOW_SEND_SUCCESS', 0);
    this.globalEnv.set('HTTP_GET', 1);
    this.globalEnv.set('HTTP_POST', 2);

    for (const [k, v] of Object.entries(ARDUINO_COLOR_CONSTANTS)) {
      this.globalEnv.set(k, v);
    }
    for (const [k, v] of Object.entries(ARDUINO_NOTE_CONSTANTS)) {
      this.globalEnv.set(k, v);
    }

    // Built-in virtual library objects usable without explicit var decls
    this.globalEnv.set('WiFi', this.makeObj('WiFiClass', []));
    this.globalEnv.set('BLEDevice', this.makeObj('BLEDeviceClass', []));
    this.globalEnv.set('LoRa', this.makeObj('LoRaClass', []));
    this.globalEnv.set('Wire', this.makeObj('TwoWire', []));
    this.globalEnv.set('Wire1', this.makeObj('TwoWire', []));
    this.globalEnv.set('SPI', this.makeObj('SPIClass', []));
    this.globalEnv.set('SD', this.makeObj('SDClass', []));
    this.globalEnv.set('EEPROM', this.makeObj('EEPROMClass', []));
    this.globalEnv.set('Serial1', this.makeObj('HardwareSerial', ['1']));
    this.globalEnv.set('Serial2', this.makeObj('HardwareSerial', ['2']));
    this.globalEnv.set('AUTOMATIC', 1);
    this.globalEnv.set('MANUAL', 0);
    this.globalEnv.set('DIRECT', 0);
    this.globalEnv.set('REVERSE', 1);
    this.globalEnv.set('FILE_WRITE', 1);
    this.globalEnv.set('FILE_READ', 0);
    this.globalEnv.set('MSBFIRST', 1);
    this.globalEnv.set('LSBFIRST', 0);
    this.globalEnv.set('SPI_MODE0', 0);
    this.globalEnv.set('SPI_MODE1', 1);
    this.globalEnv.set('SPI_MODE2', 2);
    this.globalEnv.set('SPI_MODE3', 3);
    this.globalEnv.set('Pin', {
      __isPinFactory: true,
      OUT: 1,
      IN: 0,
      PULL_UP: 2,
    });

    for (const aPin of this.bridge.board.analogPins) {
      this.globalEnv.set(aPin, aPin);
    }
    for (const dPin of this.bridge.board.dacPins) {
      if (dPin && /^[A-Za-z_]/.test(dPin)) {
        this.globalEnv.set(dPin, dPin);
      }
    }
    // Track built-in globals so debugger Watch Variables only display user variables
    this.builtinGlobalKeys = new Set(this.globalEnv.keys());

    // Multi-pass #define resolution so chained aliases (e.g. #define LED LED_BUILTIN) resolve cleanly
    const pendingDefines = Object.entries(this.defines);
    for (let pass = 0; pass < 3; pass++) {
      for (const [k, rawVal] of pendingDefines) {
        const v = rawVal.trim();
        if (this.globalEnv.has(v)) {
          this.globalEnv.set(k, this.globalEnv.get(v));
          continue;
        }
        const n = Number(v);
        if (!Number.isNaN(n) && v.length > 0) {
          this.globalEnv.set(k, n);
        } else if (v.startsWith("'") && v.endsWith("'") && v.length === 3) {
          this.globalEnv.set(k, v[1]);
        } else {
          this.globalEnv.set(k, v.replace(/^"|"$/g, ''));
        }
      }
    }

    for (const node of this.ast.body) {
      if (node.kind === 'FuncDecl') {
        this.functions.set(node.name, node);
      }
    }

    this.activeIter = this.mainCoroutine();
  }

  setBreakpoints(lines: number[]): void {
    this.breakpoints = new Set(lines.filter((n) => Number.isFinite(n) && n > 0));
  }

  continueFromBreakpoint(): void {
    this.lastBreakLine = this.currentLine;
    this.pausedOnBreakpoint = false;
    this.stepLineMode = false;
    this.paused = false;
    this.running = true;
  }

  stepLine(): void {
    if (!this.activeIter) return;
    this.pausedOnBreakpoint = false;
    this.stepLineMode = true;
    this.stepStartLine = this.currentLine;
    this.lastBreakLine = this.currentLine;
    this.paused = false;
    if (this.waitUntilMs > this.simTimeMs) {
      this.simTimeMs = this.waitUntilMs;
    }
    for (let i = 0; i < 400; i++) {
      const res = this.activeIter.next();
      if (res.done) {
        this.running = false;
        break;
      }
      if (this.currentLine !== this.stepStartLine || this.waitUntilMs > this.simTimeMs) {
        break;
      }
    }
    this.stepLineMode = false;
    this.paused = true;
  }

  getWatchVariables(): DebugWatchVar[] {
    const out: DebugWatchVar[] = [];
    const formatVal = (v: unknown): { value: string; type: string } => {
      if (v === null || v === undefined) return { value: 'null', type: 'void' };
      if (typeof v === 'boolean') return { value: v ? 'true' : 'false', type: 'bool' };
      if (typeof v === 'number') {
        return {
          value: Number.isInteger(v) ? String(v) : v.toFixed(3),
          type: Number.isInteger(v) ? 'int' : 'float',
        };
      }
      if (typeof v === 'string') return { value: `"${v.slice(0, 40)}"`, type: 'String' };
      if (Array.isArray(v)) {
        return {
          value: `[${v.slice(0, 6).map((x) => String(x)).join(', ')}${v.length > 6 ? ', …' : ''}]`,
          type: `array[${v.length}]`,
        };
      }
      if (isArduinoObject(v)) return { value: `<${v.className}>`, type: v.className };
      return { value: String(v).slice(0, 32), type: typeof v };
    };

    for (const [k, v] of this.globalEnv.entries()) {
      if (this.builtinGlobalKeys.has(k) || isArduinoObject(v) || isFnRef(v)) continue;
      if (k in this.defines) continue;
      const fmt = formatVal(v);
      out.push({ name: k, value: fmt.value, type: fmt.type, scope: 'global' });
      if (out.length >= 28) break;
    }

    for (let i = this.lastScopes.length - 1; i >= 1 && out.length < 44; i--) {
      const sc = this.lastScopes[i];
      if (!sc || sc === this.globalEnv) continue;
      for (const [k, v] of sc.entries()) {
        if (k === 'this' || isArduinoObject(v) || isFnRef(v)) continue;
        const fmt = formatVal(v);
        out.push({ name: k, value: fmt.value, type: fmt.type, scope: 'local' });
        if (out.length >= 44) break;
      }
    }
    return out;
  }

  setBtRemoteOverrides(patch: {
    digitalPins?: Record<string, number>;
    analogPins?: Record<string, number>;
    micPct?: number;
    accelX?: number;
    accelY?: number;
    accelZ?: number;
    gyroX?: number;
    gyroY?: number;
    gyroZ?: number;
  }): void {
    this.btInputOverrides = {
      ...this.btInputOverrides,
      ...patch,
      digitalPins: patch.digitalPins ?? this.btInputOverrides.digitalPins,
      analogPins: patch.analogPins ?? this.btInputOverrides.analogPins,
    };
  }

  injectGsmIncomingSms(sender: string, body: string): void {
    const line = `\r\n+CMT: "${sender}","","26/12/10,10:00:00+32"\r\n${body}\r\n`;
    this.gsmRxBuffer += line;
    this.gsmState.lastSms = `${sender}: ${body}`;
    this.gsmState.phoneNumber = sender;
    this.gsmState.txPulseUntilMs = this.simTimeMs + 900;
    this.bridge.onWirelessEvent?.({
      packet: {
        protocol: 'GSM',
        direction: 'RX',
        topicOrPeer: sender,
        payload: body,
      },
    });
  }

  injectLoraPacket(payload: string, rssi = -62): void {
    this.loraRxQueue.push({ payload, rssi });
    this.loraState.rxCount += 1;
    this.loraState.rssi = rssi;
    this.loraState.lastPacket = payload;
    this.loraState.txPulseUntilMs = this.simTimeMs + 600;
    this.bridge.onWirelessEvent?.({
      packet: {
        protocol: 'LORA',
        direction: 'RX',
        topicOrPeer: `${this.loraState.freqMhz}MHz (${rssi}dBm)`,
        payload,
      },
    });
  }

  injectMqttMessage(topic: string, payload: string): void {
    this.mqttRxQueue.push({ topic, payload });
    this.bridge.onWirelessEvent?.({
      packet: {
        protocol: 'MQTT',
        direction: 'RX',
        topicOrPeer: topic,
        payload,
      },
    });
  }

  injectHttpRequest(method: string, path: string, body = ''): void {
    this.httpRequestQueue.push({ method: method.toUpperCase(), path, body });
    this.bridge.onWirelessEvent?.({
      packet: {
        protocol: 'HTTP',
        direction: 'RX',
        topicOrPeer: path,
        payload: `${method.toUpperCase()} ${path}${body ? ` | ${body}` : ''}`,
      },
    });
  }

  injectEspNowPacket(mac: string, payload: string): void {
    this.espNowRxQueue.push({ mac, payload });
    this.bridge.onWirelessEvent?.({
      packet: {
        protocol: 'ESPNOW',
        direction: 'RX',
        topicOrPeer: mac,
        payload,
      },
    });
  }

  getGsmRuntimeState() {
    return {
      gsmRegistered: this.gsmState.registered,
      gsmOperator: this.gsmState.operator,
      gsmSignalRssi: this.gsmState.rssi,
      gsmLastSms: this.gsmState.lastSms,
      gsmPhoneNumber: this.gsmState.phoneNumber,
      gsmModemReady: this.gsmState.modemReady || this.simTimeMs < this.gsmState.txPulseUntilMs,
      gsmActiveTx: this.simTimeMs < this.gsmState.txPulseUntilMs,
    };
  }

  getLoraRuntimeState() {
    return {
      loraFreqMhz: this.loraState.freqMhz,
      loraRssi: this.loraState.rssi,
      loraLastPacket: this.loraState.lastPacket,
      loraTxCount: this.loraState.txCount,
      loraRxCount: this.loraState.rxCount,
      loraActiveTx: this.simTimeMs < this.loraState.txPulseUntilMs,
    };
  }

  private makeObj(className: string, pins: string[], cols = 16, rows = 2): ArduinoObjectInstance {
    return {
      __isArduinoObj: true,
      className,
      pins,
      pin: pins[0],
      cols,
      rows,
      cursorCol: 0,
      cursorRow: 0,
      meta: {},
    };
  }

  consumeLogicTransitions(): LogicTransitionEvent[] {
    if (this.pendingLogicTransitions.length === 0) return [];
    const out = this.pendingLogicTransitions;
    this.pendingLogicTransitions = [];
    return out;
  }

  consumeBusTraffic(): Array<Omit<BusTrafficFrame, 'id'>> {
    if (this.pendingBusFrames.length === 0) return [];
    const out = this.pendingBusFrames;
    this.pendingBusFrames = [];
    return out;
  }

  private recordLogicPin(
    pin: string,
    level: 0 | 1,
    source: LogicTransitionEvent['source'],
    force = false
  ): void {
    const prev = this.lastLogicLevelByPin[pin];
    if (!force && prev === level) return;
    this.lastLogicLevelByPin[pin] = level;
    if (this.pendingLogicTransitions.length >= 480) {
      this.pendingLogicTransitions.shift();
    }
    this.pendingLogicTransitions.push({
      timeMs: this.simTimeMs,
      pin,
      level,
      source,
    });
  }

  private resolveI2cDeviceInfo(addr: number): {
    deviceName: string;
    comp?: PlacedComponent;
    ack: boolean;
  } {
    const comps = this.bridge.getComponents();
    if (addr === 0x76 || addr === 0x77) {
      const c = comps.find((x) => x.defId === 'bme280' || x.defId === 'auto_bmp280');
      return { deviceName: c?.defId === 'auto_bmp280' ? 'BMP280' : 'BME280', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x44 || addr === 0x45) {
      const c = comps.find((x) => x.defId === 'auto_sht31');
      return { deviceName: 'SHT31 Temp/Hum', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x29) {
      const c = comps.find((x) => x.defId === 'auto_vl53l0x');
      return { deviceName: 'VL53L0X ToF', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x68 || addr === 0x69) {
      const rtc = comps.find((x) => x.defId === 'rtc_ds3231');
      const mpu = comps.find((x) => x.defId === 'mpu6050');
      if (rtc && !mpu) {
        return { deviceName: 'DS3231 RTC', comp: rtc, ack: true };
      }
      const c = mpu ?? rtc;
      return { deviceName: mpu ? 'MPU6050' : 'DS3231 RTC', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x3c || addr === 0x3d) {
      const c = comps.find((x) => x.defId === 'oled_ssd1306');
      return { deviceName: 'SSD1306 OLED', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x27 || addr === 0x3f) {
      const c = comps.find((x) => x.defId === 'lcd_i2c');
      return { deviceName: 'PCF8574 LCD1602', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x23 || addr === 0x5c) {
      const c = comps.find((x) => x.defId === 'bh1750');
      return { deviceName: 'BH1750 Light', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x48 || addr === 0x49) {
      const c = comps.find((x) => x.defId === 'auto_ads1115');
      return { deviceName: 'ADS1115 ADC', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    if (addr === 0x40 || addr === 0x41) {
      const c = comps.find((x) => x.defId === 'auto_ina219');
      return { deviceName: 'INA219 Power', comp: c, ack: Boolean(c) || comps.length === 0 };
    }
    return { deviceName: `I2C_0x${addr.toString(16).toUpperCase().padStart(2, '0')}`, ack: true };
  }

  private readVirtualI2cRegisters(addr: number, startReg: number, count: number): number[] {
    const comps = this.bridge.getComponents();
    const out: number[] = [];
    if (addr === 0x23 || addr === 0x5c) {
      const bh = comps.find((c) => c.defId === 'bh1750');
      const lux = Number(bh?.runtimeState.lux ?? bh?.params.lux ?? 450);
      const raw = Math.max(0, Math.min(65535, Math.round(lux * 1.2)));
      const bytes = [(raw >> 8) & 0xff, raw & 0xff];
      for (let i = 0; i < count; i++) out.push(bytes[i % 2]);
      return out;
    }
    if (addr === 0x76 || addr === 0x77) {
      const bme = comps.find((c) => c.defId === 'bme280');
      const tempC = Number(bme?.runtimeState.temperatureC ?? bme?.params.temperatureC ?? 27.5);
      const humPct = Number(bme?.runtimeState.humidityPct ?? bme?.params.humidityPct ?? 58);
      const pressHpa = Number(bme?.runtimeState.pressureHpa ?? bme?.params.pressureHpa ?? 1013.2);
      const rawP = Math.max(0, Math.round(pressHpa * 256)) & 0xfffff;
      const rawT = Math.max(0, Math.round((tempC + 40) * 5120)) & 0xfffff;
      const rawH = Math.max(0, Math.round(humPct * 512)) & 0xffff;
      for (let i = 0; i < count; i++) {
        const reg = (startReg + i) & 0xff;
        if (reg === 0xd0) out.push(0x60); // CHIP_ID
        else if (reg === 0xf3) out.push(0x00); // STATUS
        else if (reg === 0xf7) out.push((rawP >> 12) & 0xff);
        else if (reg === 0xf8) out.push((rawP >> 4) & 0xff);
        else if (reg === 0xf9) out.push((rawP << 4) & 0xf0);
        else if (reg === 0xfa) out.push((rawT >> 12) & 0xff);
        else if (reg === 0xfb) out.push((rawT >> 4) & 0xff);
        else if (reg === 0xfc) out.push((rawT << 4) & 0xf0);
        else if (reg === 0xfd) out.push((rawH >> 8) & 0xff);
        else if (reg === 0xfe) out.push(rawH & 0xff);
        else out.push(0x00);
      }
      return out;
    }
    if (addr === 0x68 || addr === 0x69) {
      const rtc = comps.find((c) => c.defId === 'rtc_ds3231');
      const mpu = comps.find((c) => c.defId === 'mpu6050');
      if (rtc && (!mpu || startReg <= 0x12)) {
        const d = new Date();
        const bcd = (n: number) => ((Math.floor(n / 10) & 0x0f) << 4) | (n % 10);
        const rtcRegs: Record<number, number> = {
          0x00: bcd(d.getSeconds()),
          0x01: bcd(d.getMinutes()),
          0x02: bcd(d.getHours()),
          0x03: d.getDay() + 1,
          0x04: bcd(d.getDate()),
          0x05: bcd(d.getMonth() + 1),
          0x06: bcd(d.getFullYear() % 100),
        };
        for (let i = 0; i < count; i++) {
          const reg = (startReg + i) & 0xff;
          out.push(rtcRegs[reg] ?? 0x00);
        }
        return out;
      }
      const tempC = Number(mpu?.runtimeState.temperatureC ?? mpu?.params.temperatureC ?? 28.4);
      const ax =
        this.btInputOverrides.accelX !== undefined
          ? Math.round(this.btInputOverrides.accelX * 16384)
          : Math.round(Math.sin(this.simTimeMs / 650) * 2400);
      const ay =
        this.btInputOverrides.accelY !== undefined
          ? Math.round(this.btInputOverrides.accelY * 16384)
          : Math.round(Math.cos(this.simTimeMs / 750) * 1800);
      const az =
        this.btInputOverrides.accelZ !== undefined
          ? Math.round(this.btInputOverrides.accelZ * 16384)
          : 16384;
      const rawT = Math.round((tempC - 36.53) * 340);
      const gx =
        this.btInputOverrides.gyroX !== undefined
          ? Math.round(this.btInputOverrides.gyroX * 131)
          : Math.round(Math.cos(this.simTimeMs / 500) * 420);
      const gy =
        this.btInputOverrides.gyroY !== undefined
          ? Math.round(this.btInputOverrides.gyroY * 131)
          : Math.round(Math.sin(this.simTimeMs / 550) * 310);
      const gz =
        this.btInputOverrides.gyroZ !== undefined
          ? Math.round(this.btInputOverrides.gyroZ * 131)
          : Math.round(Math.sin(this.simTimeMs / 900) * 140);
      const regs16: Record<number, number> = {
        0x3b: ax,
        0x3d: ay,
        0x3f: az,
        0x41: rawT,
        0x43: gx,
        0x45: gy,
        0x47: gz,
      };
      for (let i = 0; i < count; i++) {
        const reg = (startReg + i) & 0xff;
        if (reg === 0x75) {
          out.push(0x68); // WHO_AM_I
        } else {
          const baseEven = reg & ~1;
          if (regs16[baseEven] !== undefined) {
            const word = regs16[baseEven] & 0xffff;
            out.push(reg % 2 === 1 ? (word >> 8) & 0xff : word & 0xff);
          } else {
            out.push(0x00);
          }
        }
      }
      return out;
    }
    if (addr === 0x3c || addr === 0x3d) {
      for (let i = 0; i < count; i++) out.push(i === 0 ? 0x06 : 0x00);
      return out;
    }
    for (let i = 0; i < count; i++) {
      out.push((startReg + i) & 0xff);
    }
    return out;
  }

  private describeKnownRegister(addrOrDevice: number | string, reg: number): string | undefined {
    const r = reg & 0xff;
    if (addrOrDevice === 0x76 || addrOrDevice === 0x77 || addrOrDevice === 'BME280') {
      const map: Record<number, string> = {
        0xd0: 'CHIP_ID',
        0xe0: 'RESET',
        0xf2: 'CTRL_HUM',
        0xf3: 'STATUS',
        0xf4: 'CTRL_MEAS',
        0xf5: 'CONFIG',
        0xf7: 'PRESS_MSB',
        0xf8: 'PRESS_LSB',
        0xf9: 'PRESS_XLSB',
        0xfa: 'TEMP_MSB',
        0xfb: 'TEMP_LSB',
        0xfd: 'HUM_MSB',
        0xfe: 'HUM_LSB',
      };
      return map[r];
    }
    if (addrOrDevice === 0x68 || addrOrDevice === 0x69 || addrOrDevice === 'MPU6050') {
      const map: Record<number, string> = {
        0x19: 'SMPLRT_DIV',
        0x1a: 'CONFIG',
        0x1b: 'GYRO_CONFIG',
        0x1c: 'ACCEL_CONFIG',
        0x3b: 'ACCEL_XOUT_H',
        0x3d: 'ACCEL_YOUT_H',
        0x3f: 'ACCEL_ZOUT_H',
        0x41: 'TEMP_OUT_H',
        0x43: 'GYRO_XOUT_H',
        0x6b: 'PWR_MGMT_1',
        0x75: 'WHO_AM_I',
      };
      return map[r];
    }
    if (addrOrDevice === 0x3c || addrOrDevice === 0x3d || addrOrDevice === 'SSD1306 OLED') {
      return r === 0x00 ? 'CMD_STREAM' : r === 0x40 ? 'GDDRAM_DATA' : undefined;
    }
    if (addrOrDevice === 'MFRC522') {
      const regAddr = (r >> 1) & 0x3f;
      const map: Record<number, string> = {
        0x01: 'CommandReg',
        0x04: 'ComIrqReg',
        0x09: 'FIFODataReg',
        0x0a: 'FIFOLevelReg',
        0x14: 'TxControlReg',
        0x37: 'VersionReg',
      };
      return map[regAddr] ?? map[r];
    }
    if (addrOrDevice === 'ILI9341' || addrOrDevice === 'ST7735') {
      const map: Record<number, string> = {
        0x01: 'SWRESET',
        0x11: 'SLPOUT',
        0x29: 'DISPON',
        0x2a: 'CASET',
        0x2b: 'PASET',
        0x2c: 'RAMWR',
        0x36: 'MADCTL',
      };
      return map[r];
    }
    return undefined;
  }

  private emitBusFrame(frame: Omit<BusTrafficFrame, 'id' | 'timeMs'>): void {
    if (this.pendingBusFrames.length >= 160) {
      this.pendingBusFrames.shift();
    }
    this.pendingBusFrames.push({
      ...frame,
      timeMs: this.simTimeMs,
    });

    // Also pulse I2C or SPI hardware pins in Logic Analyzer stream
    if (frame.protocol === 'I2C') {
      const sda = this.bridge.board.i2c.sda;
      const scl = this.bridge.board.i2c.scl;
      this.recordLogicPin(scl, 0, 'i2c', true);
      this.recordLogicPin(sda, frame.direction === 'R' ? 1 : 0, 'i2c', true);
      this.recordLogicPin(scl, 1, 'i2c', true);
      this.recordLogicPin(sda, 1, 'i2c', true);
    } else {
      const { sck, mosi, miso, ss } = this.bridge.board.spi;
      this.recordLogicPin(ss, 0, 'spi', true);
      this.recordLogicPin(sck, 1, 'spi', true);
      this.recordLogicPin(mosi, frame.txBytes.length > 0 && (frame.txBytes[0] & 1) ? 1 : 0, 'spi', true);
      this.recordLogicPin(miso, frame.rxBytes.length > 0 && (frame.rxBytes[0] & 1) ? 1 : 0, 'spi', true);
      this.recordLogicPin(sck, 0, 'spi', true);
      this.recordLogicPin(ss, 1, 'spi', true);
    }
  }

  tick(deltaMs: number): void {
    if (!this.activeIter || !this.running || this.paused) return;
    this.simTimeMs += deltaMs;

    // Auto-expire timed tone(pin, freq, duration) calls even while blocked on delay()
    for (const [pin, untilMs] of Object.entries(this.toneUntilMsByPin)) {
      if (this.simTimeMs >= untilMs) {
        delete this.toneUntilMsByPin[pin];
        this.buzzerStateByPin[pin] = { on: false, freq: 0 };
        if (this.pinStates[pin]) {
          this.pinStates[pin] = { ...this.pinStates[pin], digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.recordLogicPin(pin, 0, 'tone');
        }
      }
    }

    if (this.simTimeMs < this.waitUntilMs) return;

    let budget = 2500;
    while (budget-- > 0) {
      if (this.simTimeMs < this.waitUntilMs) break;
      const res = this.activeIter.next();
      if (res.done) {
        this.running = false;
        break;
      }
    }
  }

  stepOnce(): void {
    if (!this.activeIter) return;
    if (this.waitUntilMs > this.simTimeMs) {
      this.simTimeMs = this.waitUntilMs;
    }
    for (let i = 0; i < 40; i++) {
      const res = this.activeIter.next();
      if (res.done || this.waitUntilMs > this.simTimeMs) break;
    }
  }

  private *mainCoroutine(): Generator<void, void, unknown> {
    const baseScopes = [this.globalEnv];
    if (this.language === 'micropython') {
      for (const node of this.ast.body) {
        if (node.kind !== 'FuncDecl') {
          yield* this.execStmt(node, baseScopes);
        }
      }
      this.setupDone = true;
      return;
    }

    for (const node of this.ast.body) {
      if (node.kind === 'VarDecl') {
        yield* this.execVarDecl(node, baseScopes);
      }
    }

    const setupFn = this.functions.get('setup');
    if (setupFn) {
      yield* this.execBlock(setupFn.body, baseScopes);
    }
    this.setupDone = true;

    const loopFn = this.functions.get('loop');
    while (loopFn) {
      yield* this.execBlock(loopFn.body, baseScopes);
      if (this.waitUntilMs <= this.simTimeMs) {
        this.waitUntilMs = this.simTimeMs + 16;
      }
      yield;
    }
  }

  private lookup(name: string, scopes: Map<string, unknown>[]): unknown {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return scopes[i].get(name);
    }
    return undefined;
  }

  private assignVar(name: string, value: unknown, scopes: Map<string, unknown>[]): void {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) {
        scopes[i].set(name, value);
        return;
      }
    }
    scopes[scopes.length - 1].set(name, value);
  }

  private *execBlock(
    statements: ASTNode[],
    scopes: Map<string, unknown>[]
  ): Generator<void, void, unknown> {
    const local = new Map<string, unknown>();
    const nextScopes = [...scopes, local];
    for (const st of statements) {
      yield* this.execStmt(st, nextScopes);
    }
  }

  private *execVarDecl(
    node: Extract<ASTNode, { kind: 'VarDecl' }>,
    scopes: Map<string, unknown>[]
  ): Generator<void, void, unknown> {
    const target = scopes[scopes.length - 1];
    // Strip qualifiers like `const`, `static`, `PROGMEM` to inspect actual type token
    const baseType = node.dataType.split(/\s+/).pop() || node.dataType;

    const customCls = this.classDefs[baseType] ?? this.classDefs[node.dataType];
    if (customCls) {
      const inst = this.makeObj(customCls.name, []);
      for (const f of customCls.fields) {
        inst.meta[f.name] = f.init ? yield* this.evalExpr(f.init, scopes) : 0;
      }
      if (node.ctorArgs) {
        const evalArgs: unknown[] = [];
        for (const a of node.ctorArgs) {
          evalArgs.push(yield* this.evalExpr(a, scopes));
        }
        inst.pins = evalArgs.map((a) => this.asPinString(a));
        inst.pin = inst.pins[0];
        const ctor =
          customCls.constructors.find((c) => c.params.length === evalArgs.length) ??
          customCls.constructors[0];
        if (ctor) {
          const ctorScope = new Map<string, unknown>();
          ctor.params.forEach((p, idx) => ctorScope.set(p.name, evalArgs[idx] ?? 0));
          yield* this.execInstanceBlock(ctor.body, inst, customCls, [this.globalEnv, ctorScope]);
        }
      }
      target.set(node.name, inst);
      return;
    }

    if (node.ctorArgs) {
      const evaluatedArgs: unknown[] = [];
      for (const a of node.ctorArgs) {
        evaluatedArgs.push(yield* this.evalExpr(a, scopes));
      }
      const pins = evaluatedArgs.map((a) => this.asPinString(a));
      const cols = this.asNumber(evaluatedArgs[1]) > 0 ? Math.trunc(this.asNumber(evaluatedArgs[1])) : 16;
      const rows = this.asNumber(evaluatedArgs[2]) > 0 ? Math.trunc(this.asNumber(evaluatedArgs[2])) : 2;
      target.set(node.name, this.makeObj(baseType, pins, cols, rows));
      return;
    }

    if (node.isArray) {
      const fillVal = baseType === 'String' ? '' : 0;
      const arr: unknown[] = [];
      if (node.arraySize) {
        const rawSz = yield* this.evalExpr(node.arraySize, scopes);
        const sz = Math.max(0, Math.min(8192, Math.trunc(this.asNumber(rawSz))));
        for (let i = 0; i < sz; i++) arr.push(fillVal);
      }
      if (node.arrayElements) {
        for (let i = 0; i < node.arrayElements.length; i++) {
          const val = yield* this.evalExpr(node.arrayElements[i], scopes);
          if (i < arr.length) arr[i] = val;
          else arr.push(val);
        }
      }
      target.set(node.name, arr);
      return;
    }

    if (node.init) {
      target.set(node.name, yield* this.evalExpr(node.init, scopes));
    } else if (
      [
        'Servo',
        'LiquidCrystal_I2C',
        'LiquidCrystal',
        'Adafruit_SSD1306',
        'Adafruit_ILI9341',
        'TFT_eSPI',
        'Adafruit_ST7735',
        'U8g2',
        'U8G2_SSD1306_128X64_NONAME_F_HW_I2C',
        'U8G2_SSD1306_128X64_1_HW_I2C',
        'U8G2_SSD1306_128X64_NONAME_1_HW_I2C',
        'Adafruit_BME280',
        'Adafruit_NeoPixel',
        'Adafruit_MPU6050',
        'DHT',
        'MFRC522',
        'Keypad',
        'IRrecv',
        'WiFiClient',
        'PubSubClient',
        'HTTPClient',
        'BluetoothSerial',
        'WebSocketsClient',
        'LedControl',
        'TM1637Display',
        'OneWire',
        'DallasTemperature',
        'RTC_DS3231',
        'RTC_DS1307',
        'DateTime',
        'BH1750',
        'SDClass',
        'File',
        'TinyGPSPlus',
        'Encoder',
        'SoftwareSerial',
        'HardwareSerial',
        'LoRaClass',
        'WiFiServer',
        'WiFiUDP',
        'WebServer',
        'ESP8266WebServer',
        'Stepper',
        'AccelStepper',
        'PID',
        'ESP32Servo',
        'Adafruit_BMP280',
        'Adafruit_SHT31',
        'Adafruit_VL53L0X',
        'Adafruit_ADS1115',
        'Adafruit_ADS1015',
        'Adafruit_INA219',
        'HX711',
        'Preferences',
        'Adafruit_PN532',
        'MCP_CAN',
        'Audio',
      ].includes(baseType)
    ) {
      const obj = this.makeObj(baseType, []);
      if (baseType === 'TinyGPSPlus') {
        obj.meta.location = this.makeObj('TinyGPSLocation', []);
        obj.meta.satellites = this.makeObj('TinyGPSInteger', []);
        obj.meta.speed = this.makeObj('TinyGPSSpeed', []);
        obj.meta.time = this.makeObj('TinyGPSTime', []);
      }
      target.set(node.name, obj);
    } else {
      target.set(node.name, baseType === 'String' ? '' : 0);
    }
  }

  private *execStmt(node: ASTNode, scopes: Map<string, unknown>[]): Generator<void, void, unknown> {
    this.currentLine = node.line;
    this.lastScopes = scopes;
    if (this.lastBreakLine !== -1 && node.line !== this.lastBreakLine) {
      this.lastBreakLine = -1;
    }
    if (
      !this.stepLineMode &&
      node.kind !== 'Block' &&
      this.breakpoints.has(node.line) &&
      this.lastBreakLine !== node.line
    ) {
      this.pausedOnBreakpoint = true;
      this.paused = true;
      this.lastBreakLine = node.line;
      this.onBreakpointHit?.(node.line);
      yield;
    }
    switch (node.kind) {
      case 'Block':
        yield* this.execBlock(node.statements, scopes);
        return;
      case 'VarDecl':
        yield* this.execVarDecl(node, scopes);
        return;
      case 'ExprStmt':
        yield* this.evalExpr(node.expression, scopes);
        return;
      case 'Assign':
        yield* this.evalExpr(node, scopes);
        return;
      case 'If': {
        const cond = yield* this.evalExpr(node.test, scopes);
        if (this.isTruthy(cond)) {
          yield* this.execStmt(node.consequent, scopes);
        } else if (node.alternate) {
          yield* this.execStmt(node.alternate, scopes);
        }
        return;
      }
      case 'For': {
        const loopScope = new Map<string, unknown>();
        const loopScopes = [...scopes, loopScope];
        if (node.rangeVar && node.rangeIter) {
          const iterVal = yield* this.evalExpr(node.rangeIter, loopScopes);
          const list = Array.isArray(iterVal) ? iterVal : [];
          let guard = 0;
          for (const item of list) {
            if (guard++ > 50000) break;
            loopScope.set(node.rangeVar, item);
            try {
              yield* this.execStmt(node.body, loopScopes);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          return;
        }
        if (node.init) {
          yield* this.execStmt(node.init, loopScopes);
        }
        let guard = 0;
        while (guard++ < 50000) {
          if (node.test) {
            const cond = yield* this.evalExpr(node.test, loopScopes);
            if (!this.isTruthy(cond)) break;
          }
          try {
            yield* this.execStmt(node.body, loopScopes);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) {
              // proceed to update
            } else {
              throw sig;
            }
          }
          if (node.update) {
            yield* this.evalExpr(node.update, loopScopes);
          }
        }
        return;
      }
      case 'While': {
        let guard = 0;
        let innerTicks = 0;
        while (guard++ < 50000) {
          if (!(node.doWhile && guard === 1)) {
            const cond = yield* this.evalExpr(node.test, scopes);
            if (!this.isTruthy(cond)) break;
          }
          try {
            yield* this.execStmt(node.body, scopes);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) {
              if (node.doWhile) {
                const condAfter = yield* this.evalExpr(node.test, scopes);
                if (!this.isTruthy(condAfter)) break;
              }
              continue;
            }
            throw sig;
          }
          if (++innerTicks % 64 === 0 && this.waitUntilMs <= this.simTimeMs) {
            this.waitUntilMs = this.simTimeMs + 1;
            yield;
          }
        }
        return;
      }
      case 'Break':
        throw new BreakSignal();
      case 'Continue':
        throw new ContinueSignal();
      case 'Return': {
        const val = node.argument ? yield* this.evalExpr(node.argument, scopes) : undefined;
        throw new ReturnSignal(val);
      }
    }
  }

  private *evalExpr(node: ASTNode, scopes: Map<string, unknown>[]): Generator<void, unknown, unknown> {
    this.currentLine = node.line;
    switch (node.kind) {
      case 'Literal':
        return node.value;
      case 'ArrayLiteral': {
        const out: unknown[] = [];
        for (const el of node.elements) out.push(yield* this.evalExpr(el, scopes));
        return out;
      }
      case 'Identifier': {
        const found = this.lookup(node.name, scopes);
        if (found !== undefined) return found;
        if (this.functions.has(node.name)) {
          const fnRef: FunctionRefValue = { __isFnRef: true, name: node.name };
          return fnRef;
        }
        return 0;
      }
      case 'Index': {
        const target = yield* this.evalExpr(node.obj, scopes);
        const idx = Math.trunc(this.asNumber(yield* this.evalExpr(node.index, scopes)));
        if (Array.isArray(target)) return idx >= 0 && idx < target.length ? target[idx] : 0;
        if (typeof target === 'string') return idx >= 0 && idx < target.length ? target[idx] : '';
        return 0;
      }
      case 'Member': {
        const base = yield* this.evalExpr(node.obj, scopes);
        if (isArduinoObject(base)) {
          const active = this.activeInstanceStack.find((e) => e.inst === base);
          if (active && active.fieldScope.has(node.property)) {
            return active.fieldScope.get(node.property) ?? 0;
          }
          if (node.property in base.meta) return base.meta[node.property];
          return 0;
        }
        if (base && typeof base === 'object') {
          const rec = base as Record<string, unknown>;
          if (node.property in rec) return rec[node.property];
        }
        return 0;
      }
      case 'Unary': {
        if (node.operator === '++' || node.operator === '--') {
          const delta = node.operator === '++' ? 1 : -1;
          if (node.argument.kind === 'Identifier') {
            const cur = this.asNumber(this.lookup(node.argument.name, scopes));
            const next = cur + delta;
            this.assignVar(node.argument.name, next, scopes);
            return node.prefix ? next : cur;
          }
          if (node.argument.kind === 'Index') {
            const arr = yield* this.evalExpr(node.argument.obj, scopes);
            const idx = Math.trunc(this.asNumber(yield* this.evalExpr(node.argument.index, scopes)));
            if (Array.isArray(arr) && idx >= 0 && idx < arr.length) {
              const cur = this.asNumber(arr[idx]);
              const next = cur + delta;
              arr[idx] = next;
              return node.prefix ? next : cur;
            }
          }
          if (node.argument.kind === 'Member') {
            const base = yield* this.evalExpr(node.argument.obj, scopes);
            const prop = node.argument.property;
            if (isArduinoObject(base)) {
              const active = this.activeInstanceStack.find((e) => e.inst === base);
              const cur = this.asNumber(
                active && active.fieldScope.has(prop)
                  ? active.fieldScope.get(prop)
                  : base.meta[prop]
              );
              const next = cur + delta;
              base.meta[prop] = next;
              if (active) active.fieldScope.set(prop, next);
              return node.prefix ? next : cur;
            }
            if (base && typeof base === 'object') {
              const rec = base as Record<string, unknown>;
              const cur = this.asNumber(rec[prop]);
              const next = cur + delta;
              rec[prop] = next;
              return node.prefix ? next : cur;
            }
          }
          return 0;
        }
        if (node.operator === '&') {
          if (node.argument.kind === 'Index') {
            const arr = yield* this.evalExpr(node.argument.obj, scopes);
            const idx = Math.trunc(this.asNumber(yield* this.evalExpr(node.argument.index, scopes)));
            if (Array.isArray(arr)) {
              const slicePtr: SlicePointer = { __isSlicePtr: true, arr, offset: Math.max(0, idx) };
              return slicePtr;
            }
          }
          return yield* this.evalExpr(node.argument, scopes);
        }
        const argVal = yield* this.evalExpr(node.argument, scopes);
        if (node.operator === '-') return -this.asNumber(argVal);
        if (node.operator === '+') return this.asNumber(argVal);
        if (node.operator === '!') return !this.isTruthy(argVal);
        if (node.operator === '~') return ~Math.trunc(this.asNumber(argVal));
        return argVal;
      }
      case 'Binary': {
        if (node.operator === '&&') {
          const l = yield* this.evalExpr(node.left, scopes);
          if (!this.isTruthy(l)) return false;
          return this.isTruthy(yield* this.evalExpr(node.right, scopes));
        }
        if (node.operator === '||') {
          const l = yield* this.evalExpr(node.left, scopes);
          if (this.isTruthy(l)) return true;
          return this.isTruthy(yield* this.evalExpr(node.right, scopes));
        }
        const l = yield* this.evalExpr(node.left, scopes);
        const r = yield* this.evalExpr(node.right, scopes);
        if (node.operator === '+') {
          if (typeof l === 'string' || typeof r === 'string') {
            return `${this.asArduinoString(l)}${this.asArduinoString(r)}`;
          }
          return this.asNumber(l) + this.asNumber(r);
        }
        let nl = this.asNumber(l);
        let nr = this.asNumber(r);
        if (
          node.operator === '<' ||
          node.operator === '<=' ||
          node.operator === '>' ||
          node.operator === '>='
        ) {
          if (typeof l === 'string' && l.length === 1 && typeof r === 'string' && r.length === 1) {
            nl = l.charCodeAt(0);
            nr = r.charCodeAt(0);
          } else if (typeof l === 'string' && l.length === 1 && typeof r === 'number') {
            nl = l.charCodeAt(0);
          } else if (typeof l === 'number' && typeof r === 'string' && r.length === 1) {
            nr = r.charCodeAt(0);
          }
        }
        switch (node.operator) {
          case '-':
            return nl - nr;
          case '*':
            return nl * nr;
          case '/':
            return nr === 0 ? 0 : nl / nr;
          case '%':
            return nr === 0 ? 0 : Math.trunc(nl) % Math.trunc(nr);
          case '<':
            return nl < nr;
          case '<=':
            return nl <= nr;
          case '>':
            return nl > nr;
          case '>=':
            return nl >= nr;
          case '==':
            return this.valuesEqual(l, r);
          case '!=':
            return !this.valuesEqual(l, r);
          case '&':
            return Math.trunc(nl) & Math.trunc(nr);
          case '|':
            return Math.trunc(nl) | Math.trunc(nr);
          case '^':
            return Math.trunc(nl) ^ Math.trunc(nr);
          case '<<':
            return Math.trunc(nl) << Math.trunc(nr);
          case '>>':
            return Math.trunc(nl) >> Math.trunc(nr);
          default:
            return 0;
        }
      }
      case 'Ternary': {
        const c = yield* this.evalExpr(node.test, scopes);
        return this.isTruthy(c)
          ? yield* this.evalExpr(node.consequent, scopes)
          : yield* this.evalExpr(node.alternate, scopes);
      }
      case 'Assign': {
        const rhs = yield* this.evalExpr(node.right, scopes);
        const computeAssign = (prev: unknown): unknown => {
          if (node.operator === '=') return rhs;
          if (node.operator === '+=' && (typeof prev === 'string' || typeof rhs === 'string')) {
            return `${this.asArduinoString(prev)}${this.asArduinoString(rhs)}`;
          }
          const a = this.asNumber(prev);
          const b = this.asNumber(rhs);
          switch (node.operator) {
            case '+=':
              return a + b;
            case '-=':
              return a - b;
            case '*=':
              return a * b;
            case '/=':
              return b === 0 ? 0 : a / b;
            case '%=':
              return b === 0 ? 0 : Math.trunc(a) % Math.trunc(b);
            default:
              return rhs;
          }
        };
        if (node.left.kind === 'Identifier') {
          const prev = this.lookup(node.left.name, scopes);
          const next = computeAssign(prev);
          this.assignVar(node.left.name, next, scopes);
          return next;
        }
        if (node.left.kind === 'Index') {
          const arr = yield* this.evalExpr(node.left.obj, scopes);
          const idx = Math.trunc(this.asNumber(yield* this.evalExpr(node.left.index, scopes)));
          if (Array.isArray(arr) && idx >= 0 && idx < arr.length) {
            const next = computeAssign(arr[idx]);
            arr[idx] = next;
            return next;
          }
        }
        if (node.left.kind === 'Member') {
          const base = yield* this.evalExpr(node.left.obj, scopes);
          const prop = node.left.property;
          if (isArduinoObject(base)) {
            const active = this.activeInstanceStack.find((e) => e.inst === base);
            const prev =
              active && active.fieldScope.has(prop) ? active.fieldScope.get(prop) : base.meta[prop] ?? 0;
            const next = computeAssign(prev);
            base.meta[prop] = next;
            if (active) active.fieldScope.set(prop, next);
            return next;
          }
          if (base && typeof base === 'object') {
            const rec = base as Record<string, unknown>;
            const next = computeAssign(rec[prop] ?? 0);
            rec[prop] = next;
            return next;
          }
        }
        return rhs;
      }
      case 'Call':
        return yield* this.evalCall(node, scopes);
      default:
        return 0;
    }
  }

  private *evalCall(
    node: Extract<ASTNode, { kind: 'Call' }>,
    scopes: Map<string, unknown>[]
  ): Generator<void, unknown, unknown> {
    const args: unknown[] = [];
    for (const a of node.args) {
      args.push(yield* this.evalExpr(a, scopes));
    }

    if (node.callee.kind === 'Member') {
      const method = node.callee.property;
      if (node.callee.obj.kind === 'Identifier') {
        const objName = node.callee.obj.name;
        if (objName === 'Serial') {
          return this.handleSerialCall(method, args);
        }
        if (objName === 'time' || objName === 'utime') {
          if (method === 'sleep') {
            this.waitUntilMs = this.simTimeMs + Math.max(0, this.asNumber(args[0]) * 1000);
            yield;
            return 0;
          }
          if (method === 'sleep_ms') {
            this.waitUntilMs = this.simTimeMs + Math.max(0, this.asNumber(args[0]));
            yield;
            return 0;
          }
          if (method === 'ticks_ms') return Math.round(this.simTimeMs);
        }
      }

      const rawObj = yield* this.evalExpr(node.callee.obj, scopes);
      if (typeof rawObj === 'string') {
        if (method === 'length') return rawObj.length;
        if (method === 'toInt') return parseInt(rawObj.trim(), 10) || 0;
        if (method === 'toFloat') return parseFloat(rawObj.trim()) || 0;
        if (method === 'trim') return rawObj.trim();
        if (method === 'c_str') return rawObj;
        if (method === 'equals') return rawObj === this.asArduinoString(args[0]);
        if (method === 'equalsIgnoreCase') {
          return rawObj.toLowerCase() === this.asArduinoString(args[0]).toLowerCase();
        }
        if (method === 'startsWith') return rawObj.startsWith(this.asArduinoString(args[0]));
        if (method === 'endsWith') return rawObj.endsWith(this.asArduinoString(args[0]));
        if (method === 'indexOf') {
          const needle = this.asArduinoString(args[0]);
          const from = args.length >= 2 ? Math.trunc(this.asNumber(args[1])) : 0;
          return rawObj.indexOf(needle, from);
        }
        if (method === 'substring') {
          const from = Math.max(0, Math.trunc(this.asNumber(args[0])));
          const to = args.length >= 2 ? Math.trunc(this.asNumber(args[1])) : rawObj.length;
          return rawObj.substring(from, to);
        }
        if (method === 'toLowerCase') return rawObj.toLowerCase();
        if (method === 'toUpperCase') return rawObj.toUpperCase();
        return 0;
      }
      if (isArduinoObject(rawObj)) {
        const customCls = this.classDefs[rawObj.className];
        if (customCls && customCls.methods[method]) {
          const fnDecl = customCls.methods[method];
          const fnScope = new Map<string, unknown>();
          fnDecl.params.forEach((p, idx) => fnScope.set(p.name, args[idx] ?? 0));
          try {
            yield* this.execInstanceBlock(fnDecl.body, rawObj, customCls, [this.globalEnv, fnScope]);
          } catch (sig) {
            if (sig instanceof ReturnSignal) return sig.value;
            throw sig;
          }
          return 0;
        }
        return yield* this.handleLibraryMethod(rawObj, method, args);
      }
      return 0;
    }

    if (node.callee.kind === 'Identifier') {
      const fn = node.callee.name;
      switch (fn) {
        case 'Pin': {
          const pin = this.asPinString(args[0]);
          const modeNum = this.asNumber(args[1]);
          const mode = modeNum === 1 ? 'OUTPUT' : modeNum === 2 ? 'INPUT_PULLUP' : 'INPUT';
          this.pinStates[pin] = { mode, digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.recordLogicPin(pin, 0, 'digital');
          return this.makeObj('MicroPythonPin', [pin]);
        }
        case 'PWM': {
          const pArg = args[0];
          const pin = isArduinoObject(pArg) ? pArg.pin ?? '0' : this.asPinString(pArg);
          this.pinStates[pin] = { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.recordLogicPin(pin, 0, 'pwm');
          return this.makeObj('MicroPythonPWM', [pin]);
        }
        case 'ADC': {
          const pArg = args[0];
          const pin = isArduinoObject(pArg) ? pArg.pin ?? 'A0' : this.asPinString(pArg);
          return this.makeObj('MicroPythonADC', [pin]);
        }
        case 'print': {
          const line = args.map((a) => this.asArduinoString(a)).join(' ');
          this.bridge.onSerialPrint(line, true);
          return 0;
        }
        case 'range': {
          let start = 0;
          let stop = 0;
          let step = 1;
          if (args.length === 1) stop = Math.trunc(this.asNumber(args[0]));
          else if (args.length >= 2) {
            start = Math.trunc(this.asNumber(args[0]));
            stop = Math.trunc(this.asNumber(args[1]));
            if (args.length >= 3) step = Math.trunc(this.asNumber(args[2])) || 1;
          }
          const out: number[] = [];
          if (step > 0) for (let i = start; i < stop && out.length < 5000; i += step) out.push(i);
          else if (step < 0) for (let i = start; i > stop && out.length < 5000; i += step) out.push(i);
          return out;
        }
        case 'len': {
          const v = args[0];
          return Array.isArray(v) || typeof v === 'string' ? v.length : 0;
        }
        case 'pinMode': {
          const pin = this.asPinString(args[0]);
          const modeNum = Math.trunc(this.asNumber(args[1]));
          const mode = modeNum === 1 ? 'OUTPUT' : modeNum === 2 ? 'INPUT_PULLUP' : 'INPUT';
          const prev = this.pinStates[pin] ?? { mode: 'INPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, mode };
          return 0;
        }
        case 'digitalWrite': {
          const pin = this.asPinString(args[0]);
          const valInt = this.isTruthy(args[1]) ? 1 : 0;
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, digitalOut: valInt, pwmDuty: valInt !== 0 ? 1 : 0 };
          this.recordLogicPin(pin, valInt ? 1 : 0, 'digital');
          return 0;
        }
        case 'digitalRead': {
          const pin = this.asPinString(args[0]);
          if (pin in this.btInputOverrides.digitalPins) {
            return this.btInputOverrides.digitalPins[pin] ? 1 : 0;
          }
          const net = this.bridge.getNetlist();
          const v = net.getBoardPinInputVoltage(pin);
          const st = this.pinStates[pin];
          if (v !== null) return v >= 1.8 ? 1 : 0;
          if (st?.mode === 'INPUT_PULLUP') return 1;
          return 0;
        }
        case 'analogRead': {
          const pin = this.asPinString(args[0]);
          if (pin in this.btInputOverrides.analogPins) {
            return Math.min(1023, Math.max(0, Math.round(this.btInputOverrides.analogPins[pin])));
          }
          const net = this.bridge.getNetlist();
          const v = net.getBoardPinInputVoltage(pin);
          if (v === null) return 0;
          const boardV = Math.max(0.1, this.bridge.board.voltage);
          const clamped = Math.min(boardV, Math.max(0, v));
          return Math.round((clamped / boardV) * 1023);
        }
        case 'analogWrite': {
          const pin = this.asPinString(args[0]);
          const raw = Math.min(255, Math.max(0, this.asNumber(args[1])));
          const duty = raw / 255;
          const isDacPin = this.bridge.board.dacPins.includes(pin);
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = {
            ...prev,
            mode: 'OUTPUT',
            digitalOut: raw > 127 ? 1 : 0,
            pwmDuty: duty,
            analogOutVoltage: isDacPin
              ? Math.round(duty * this.bridge.board.voltage * 1000) / 1000
              : null,
          };
          this.recordLogicPin(pin, raw > 0 ? 1 : 0, 'pwm');
          return 0;
        }
        case 'dacWrite': {
          const pin = this.asPinString(args[0]);
          const raw = Math.min(255, Math.max(0, this.asNumber(args[1])));
          const duty = raw / 255;
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = {
            ...prev,
            mode: 'OUTPUT',
            digitalOut: raw > 127 ? 1 : 0,
            pwmDuty: duty,
            analogOutVoltage: Math.round(duty * this.bridge.board.voltage * 1000) / 1000,
          };
          this.recordLogicPin(pin, raw > 127 ? 1 : 0, 'pwm');
          return 0;
        }
        case 'ledcSetup': {
          const ch = Math.trunc(this.asNumber(args[0]));
          const resBits = Math.min(16, Math.max(1, Math.trunc(this.asNumber(args[2] ?? 8))));
          const maxDuty = Math.max(1, (1 << resBits) - 1);
          const existing = this.ledcChannelPins[ch];
          this.ledcChannelPins[ch] = { pin: existing?.pin ?? String(ch), maxDuty };
          return this.asNumber(args[1] ?? 5000);
        }
        case 'ledcAttachPin': {
          const pin = this.asPinString(args[0]);
          const ch = Math.trunc(this.asNumber(args[1]));
          const existing = this.ledcChannelPins[ch];
          this.ledcChannelPins[ch] = { pin, maxDuty: existing?.maxDuty ?? 255 };
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT' };
          return 1;
        }
        case 'ledcAttach': {
          const pin = this.asPinString(args[0]);
          const resBits = Math.min(16, Math.max(1, Math.trunc(this.asNumber(args[2] ?? 8))));
          const maxDuty = Math.max(1, (1 << resBits) - 1);
          const chKey = Number.isNaN(Number(pin)) ? -1 : Math.trunc(Number(pin));
          if (chKey >= 0) {
            this.ledcChannelPins[chKey] = { pin, maxDuty };
          }
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT' };
          return 1;
        }
        case 'ledcWrite': {
          const chOrPin = Math.trunc(this.asNumber(args[0]));
          const mapping = this.ledcChannelPins[chOrPin];
          const pin = mapping?.pin ?? this.asPinString(args[0]);
          const maxDuty = mapping?.maxDuty ?? 255;
          const raw = Math.min(maxDuty, Math.max(0, this.asNumber(args[1])));
          const duty = raw / maxDuty;
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = {
            ...prev,
            mode: 'OUTPUT',
            digitalOut: duty > 0.5 ? 1 : 0,
            pwmDuty: duty,
          };
          this.recordLogicPin(pin, duty > 0 ? 1 : 0, 'pwm');
          return 0;
        }
        case 'ledcWriteTone': {
          const chOrPin = Math.trunc(this.asNumber(args[0]));
          const mapping = this.ledcChannelPins[chOrPin];
          const pin = mapping?.pin ?? this.asPinString(args[0]);
          const freq = this.asNumber(args[1]);
          if (freq > 0) {
            this.buzzerStateByPin[pin] = { on: true, freq };
            const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
            this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 1, pwmDuty: 0.5, toneFreq: freq };
            this.recordLogicPin(pin, 1, 'tone');
          } else {
            this.buzzerStateByPin[pin] = { on: false, freq: 0 };
            if (this.pinStates[pin]) {
              this.pinStates[pin] = { ...this.pinStates[pin], digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
            }
            this.recordLogicPin(pin, 0, 'tone');
          }
          return freq;
        }
        case 'tone': {
          const pin = this.asPinString(args[0]);
          const freq = this.asNumber(args[1]) > 0 ? this.asNumber(args[1]) : 1000;
          const duration = args.length >= 3 ? this.asNumber(args[2]) : 0;
          this.buzzerStateByPin[pin] = { on: true, freq };
          if (duration > 0) {
            this.toneUntilMsByPin[pin] = this.simTimeMs + duration;
          } else {
            delete this.toneUntilMsByPin[pin];
          }
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 1, pwmDuty: 0.5, toneFreq: freq };
          this.recordLogicPin(pin, 1, 'tone');
          return 0;
        }
        case 'noTone': {
          const pin = this.asPinString(args[0]);
          delete this.toneUntilMsByPin[pin];
          this.buzzerStateByPin[pin] = { on: false, freq: 0 };
          if (this.pinStates[pin]) {
            this.pinStates[pin] = { ...this.pinStates[pin], digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          }
          this.recordLogicPin(pin, 0, 'tone');
          return 0;
        }
        case 'shiftOut': {
          const dataPin = this.asPinString(args[0]);
          const clockPin = this.asPinString(args[1]);
          const val = Math.trunc(this.asNumber(args[3])) & 0xff;
          this.shiftRegByDataPin[dataPin] = val;
          this.recordLogicPin(clockPin, 1, 'spi', true);
          this.recordLogicPin(dataPin, val & 1 ? 1 : 0, 'spi', true);
          this.recordLogicPin(clockPin, 0, 'spi', true);
          return 0;
        }
        case 'SPISettings': {
          const clockHz = this.asNumber(args[0]) || 4000000;
          return { clockHz };
        }
        case 'pgm_read_byte':
        case 'pgm_read_word':
        case 'pgm_read_dword': {
          const v = args[0];
          if (isSlicePointer(v)) return v.arr[v.offset] ?? 0;
          return v ?? 0;
        }
        case 'F': {
          return this.asArduinoString(args[0]);
        }
        case 'pulseIn': {
          const echoPin = this.asPinString(args[0]);
          const net = this.bridge.getNetlist();
          const us = this.bridge
            .getComponents()
            .find((c) => c.defId === 'hcsr04' && net.getBoardPinForCompPin(c.instanceId, 'ECHO') === echoPin);
          if (us) {
            return Math.round((us.runtimeState.distanceCm * 2) / 0.034);
          }
          return 0;
        }
        case 'delay': {
          const ms = Math.max(0, this.asNumber(args[0]));
          this.waitUntilMs = this.simTimeMs + ms;
          yield;
          return 0;
        }
        case 'delayMicroseconds': {
          const us = Math.max(0, this.asNumber(args[0]));
          if (us >= 500) {
            this.waitUntilMs = this.simTimeMs + us / 1000;
            yield;
          }
          return 0;
        }
        case 'millis':
          return Math.round(this.simTimeMs);
        case 'micros':
          return Math.round(this.simTimeMs * 1000);
        case 'map': {
          const x = this.asNumber(args[0]);
          const inMin = this.asNumber(args[1]);
          const inMax = this.asNumber(args[2]);
          const outMin = this.asNumber(args[3]);
          const outMax = this.asNumber(args[4]);
          if (inMax === inMin) return outMin;
          return Math.round(((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin);
        }
        case 'constrain':
          return Math.max(
            this.asNumber(args[1]),
            Math.min(this.asNumber(args[2]), this.asNumber(args[0]))
          );
        case 'min':
          return Math.min(this.asNumber(args[0]), this.asNumber(args[1]));
        case 'max':
          return Math.max(this.asNumber(args[0]), this.asNumber(args[1]));
        case 'abs':
          return Math.abs(this.asNumber(args[0]));
        case 'sqrt':
          return Math.sqrt(Math.max(0, this.asNumber(args[0])));
        case 'pow':
          return Math.pow(this.asNumber(args[0]), this.asNumber(args[1]));
        case 'sin':
          return Math.sin(this.asNumber(args[0]));
        case 'cos':
          return Math.cos(this.asNumber(args[0]));
        case 'random': {
          if (args.length <= 1) {
            const bound = Math.max(1, Math.trunc(this.asNumber(args[0])));
            return Math.floor(Math.random() * bound);
          }
          const mn = Math.trunc(this.asNumber(args[0]));
          const mx = Math.trunc(this.asNumber(args[1]));
          return mx <= mn ? mn : mn + Math.floor(Math.random() * (mx - mn));
        }
        case 'String':
          return this.asArduinoString(args[0]);
        case 'int':
          return Math.trunc(this.asNumber(args[0]));
        case 'float':
          return this.asNumber(args[0]);
        case 'printf': {
          const fmt = this.asArduinoString(args[0]);
          const formatted = this.formatPrintf(fmt, args.slice(1));
          this.emitSerialChunk(formatted);
          return formatted.length;
        }
        case 'sprintf': {
          const fmt = this.asArduinoString(args[1]);
          const formatted = this.formatPrintf(fmt, args.slice(2));
          if (node.args[0]?.kind === 'Identifier') {
            this.assignVar(node.args[0].name, formatted, scopes);
          }
          return formatted.length;
        }
        case 'snprintf': {
          const maxLen = Math.max(0, Math.trunc(this.asNumber(args[1])));
          const fmt = this.asArduinoString(args[2]);
          let formatted = this.formatPrintf(fmt, args.slice(3));
          if (maxLen > 0 && formatted.length >= maxLen) {
            formatted = formatted.slice(0, maxLen - 1);
          }
          if (node.args[0]?.kind === 'Identifier') {
            this.assignVar(node.args[0].name, formatted, scopes);
          }
          return formatted.length;
        }
        case 'esp_now_init': {
          const mac = `EC:62:60:${Math.floor(10 + Math.random() * 80).toString(16).toUpperCase()}:A1:01`;
          this.bridge.onWirelessEvent?.({
            espNowEnabled: true,
            espNowMac: mac,
            packet: {
              protocol: 'ESPNOW',
              direction: 'SYS',
              topicOrPeer: mac,
              payload: 'ESP-NOW stack initialized',
            },
          });
          return 0; // ESP_OK
        }
        case 'esp_now_add_peer': {
          const peerMac = this.asArduinoString(args[0]) || 'FF:FF:FF:FF:FF:FF';
          if (!this.espNowPeers.includes(peerMac)) this.espNowPeers.push(peerMac);
          this.bridge.onWirelessEvent?.({
            espNowEnabled: true,
            packet: {
              protocol: 'ESPNOW',
              direction: 'SYS',
              topicOrPeer: peerMac,
              payload: `Added ESP-NOW peer ${peerMac}`,
            },
          });
          return 0;
        }
        case 'esp_now_register_send_cb': {
          this.espNowSendCbName = isFnRef(args[0]) ? args[0].name : this.asArduinoString(args[0]);
          return 0;
        }
        case 'esp_now_register_recv_cb': {
          this.espNowRecvCbName = isFnRef(args[0]) ? args[0].name : this.asArduinoString(args[0]);
          return 0;
        }
        case 'esp_now_send': {
          const peerMac = this.asArduinoString(args[0]) || this.espNowPeers[0] || 'FF:FF:FF:FF:FF:FF';
          const payloadStr = Array.isArray(args[1])
            ? args[1].map((n) => String.fromCharCode(Math.trunc(this.asNumber(n)) & 0xff)).join('')
            : this.asArduinoString(args[1]);
          this.bridge.onWirelessEvent?.({
            espNowEnabled: true,
            packet: {
              protocol: 'ESPNOW',
              direction: 'TX',
              topicOrPeer: peerMac,
              payload: payloadStr,
            },
          });
          const sendFn = this.espNowSendCbName ? this.functions.get(this.espNowSendCbName) : undefined;
          if (sendFn) {
            const sc = new Map<string, unknown>();
            if (sendFn.params[0]) sc.set(sendFn.params[0].name, peerMac);
            if (sendFn.params[1]) sc.set(sendFn.params[1].name, 0);
            try {
              yield* this.execBlock(sendFn.body, [this.globalEnv, sc]);
            } catch (sig) {
              if (!(sig instanceof ReturnSignal)) throw sig;
            }
          }
          // Process any pending incoming ESP-NOW frames right after TX
          while (this.espNowRxQueue.length > 0 && this.espNowRecvCbName) {
            const pkt = this.espNowRxQueue.shift()!;
            const recvFn = this.functions.get(this.espNowRecvCbName);
            if (recvFn) {
              const sc = new Map<string, unknown>();
              if (recvFn.params[0]) sc.set(recvFn.params[0].name, pkt.mac);
              if (recvFn.params[1]) sc.set(recvFn.params[1].name, pkt.payload);
              if (recvFn.params[2]) sc.set(recvFn.params[2].name, pkt.payload.length);
              try {
                yield* this.execBlock(recvFn.body, [this.globalEnv, sc]);
              } catch (sig) {
                if (!(sig instanceof ReturnSignal)) throw sig;
              }
            }
          }
          return 0;
        }
        default: {
          const activeCtx = this.activeInstanceStack[this.activeInstanceStack.length - 1];
          if (activeCtx && activeCtx.cls.methods[fn]) {
            const methodDecl = activeCtx.cls.methods[fn];
            const fnScope = new Map<string, unknown>();
            methodDecl.params.forEach((p, idx) => {
              fnScope.set(p.name, args[idx] ?? 0);
            });
            try {
              yield* this.execInstanceBlock(
                methodDecl.body,
                activeCtx.inst,
                activeCtx.cls,
                [this.globalEnv, fnScope]
              );
            } catch (sig) {
              if (sig instanceof ReturnSignal) return sig.value;
              throw sig;
            }
            return 0;
          }
          const userFn = this.functions.get(fn);
          if (userFn) {
            const fnScope = new Map<string, unknown>();
            userFn.params.forEach((p, idx) => {
              fnScope.set(p.name, args[idx] ?? 0);
            });
            try {
              yield* this.execBlock(userFn.body, [this.globalEnv, fnScope]);
            } catch (sig) {
              if (sig instanceof ReturnSignal) return sig.value;
              throw sig;
            }
            return 0;
          }
          return 0;
        }
      }
    }
    return 0;
  }

  private formatSerialValue(val: unknown, fmtArg?: unknown): string {
    if (val === undefined || val === null) return '';
    if (fmtArg !== undefined && typeof val === 'number') {
      const fmt = Math.trunc(this.asNumber(fmtArg));
      if (Number.isInteger(val)) {
        if (fmt === 16) return (val >>> 0).toString(16).toUpperCase();
        if (fmt === 2) return (val >>> 0).toString(2);
        if (fmt === 8) return (val >>> 0).toString(8);
        if (fmt === 10) return String(val);
      }
      if (!Number.isInteger(val) && fmt >= 0 && fmt <= 10) {
        return val.toFixed(fmt);
      }
    }
    return this.asArduinoString(val);
  }

  private formatPrintf(fmt: string, args: unknown[]): string {
    let argIdx = 0;
    return fmt.replace(
      /%([-+ 0#]*)(\d*|\*)(?:\.(\d+|\*))?(?:ll|hh|l|h|z)?([%diuoxXbBfFeEgGcsSp])/g,
      (_match, flags: string, rawW: string, rawP: string, spec: string) => {
        if (spec === '%') return '%';
        let width = 0;
        if (rawW === '*') {
          width = Math.max(0, Math.trunc(this.asNumber(args[argIdx++])));
        } else if (rawW) {
          width = parseInt(rawW, 10) || 0;
        }
        let prec: number | null = null;
        if (rawP === '*') {
          prec = Math.max(0, Math.trunc(this.asNumber(args[argIdx++])));
        } else if (rawP !== undefined && rawP !== '') {
          prec = parseInt(rawP, 10);
        }

        const val = args[argIdx++];
        const leftAlign = flags.includes('-');
        const zeroPad = !leftAlign && flags.includes('0');
        const forcePlus = flags.includes('+');
        const spaceSign = flags.includes(' ');
        const altForm = flags.includes('#');

        let core = '';
        switch (spec) {
          case 'd':
          case 'i': {
            const n = Math.trunc(this.asNumber(val));
            const sign = n < 0 ? '-' : forcePlus ? '+' : spaceSign ? ' ' : '';
            const digits = Math.abs(n).toString(10);
            if (zeroPad && width > sign.length + digits.length) {
              core = sign + digits.padStart(width - sign.length, '0');
            } else {
              core = sign + digits;
            }
            break;
          }
          case 'u': {
            const n = Math.trunc(this.asNumber(val)) >>> 0;
            core = n.toString(10);
            break;
          }
          case 'x':
          case 'X': {
            const n = Math.trunc(this.asNumber(val)) >>> 0;
            let hex = n.toString(16);
            if (spec === 'X') hex = hex.toUpperCase();
            const prefix = altForm && n !== 0 ? (spec === 'X' ? '0X' : '0x') : '';
            if (zeroPad && width > prefix.length + hex.length) {
              core = prefix + hex.padStart(width - prefix.length, '0');
            } else {
              core = prefix + hex;
            }
            break;
          }
          case 'o': {
            const n = Math.trunc(this.asNumber(val)) >>> 0;
            core = (altForm && n !== 0 ? '0' : '') + n.toString(8);
            break;
          }
          case 'b':
          case 'B': {
            const n = Math.trunc(this.asNumber(val)) >>> 0;
            const bin = n.toString(2);
            const prefix = altForm && n !== 0 ? (spec === 'B' ? '0B' : '0b') : '';
            if (zeroPad && width > prefix.length + bin.length) {
              core = prefix + bin.padStart(width - prefix.length, '0');
            } else {
              core = prefix + bin;
            }
            break;
          }
          case 'f':
          case 'F': {
            const n = this.asNumber(val);
            const p = prec !== null ? Math.min(12, Math.max(0, prec)) : 6;
            const sign = n < 0 ? '-' : forcePlus ? '+' : spaceSign ? ' ' : '';
            const body = Math.abs(n).toFixed(p);
            if (zeroPad && width > sign.length + body.length) {
              core = sign + body.padStart(width - sign.length, '0');
            } else {
              core = sign + body;
            }
            break;
          }
          case 'e':
          case 'E':
          case 'g':
          case 'G': {
            const n = this.asNumber(val);
            const p = prec !== null ? Math.min(12, Math.max(0, prec)) : 6;
            const str = spec === 'e' || spec === 'E' ? n.toExponential(p) : n.toPrecision(Math.max(1, p));
            core = spec === 'E' || spec === 'G' ? str.toUpperCase() : str;
            break;
          }
          case 'c': {
            if (typeof val === 'string' && val.length > 0) core = val[0];
            else core = String.fromCharCode(Math.trunc(this.asNumber(val)) & 0xff);
            break;
          }
          case 's':
          case 'S': {
            let s = this.asArduinoString(val);
            if (prec !== null) s = s.slice(0, prec);
            core = s;
            break;
          }
          case 'p': {
            const n = Math.trunc(this.asNumber(val)) >>> 0;
            core = `0x${n.toString(16)}`;
            break;
          }
        }

        if (width > core.length) {
          const padChar = zeroPad && ['u', 'o', 'b', 'B'].includes(spec) ? '0' : ' ';
          core = leftAlign ? core.padEnd(width, ' ') : core.padStart(width, padChar);
        }
        return core;
      }
    );
  }

  private emitSerialChunk(text: string): void {
    this.serialLineBuffer += text;
    if (this.serialLineBuffer.includes('\n')) {
      const parts = this.serialLineBuffer.split('\n');
      this.serialLineBuffer = parts.pop() ?? '';
      for (const completeLine of parts) {
        this.bridge.onSerialPrint(completeLine.replace(/\r$/, ''), true);
      }
    }
    if (this.serialLineBuffer.length > 0) {
      this.bridge.onSerialPrint(this.serialLineBuffer, false);
    }
  }

  private handleSerialCall(method: string, args: unknown[]): unknown {
    switch (method) {
      case 'begin':
      case 'flush':
        return 0;
      case 'print': {
        const text = args.length > 0 ? this.formatSerialValue(args[0], args[1]) : '';
        this.emitSerialChunk(text);
        return text.length;
      }
      case 'println': {
        const text = args.length > 0 ? this.formatSerialValue(args[0], args[1]) : '';
        const combined = this.serialLineBuffer + text;
        this.serialLineBuffer = '';
        const lines = combined.split('\n');
        for (const ln of lines) {
          this.bridge.onSerialPrint(ln.replace(/\r$/, ''), true);
        }
        return text.length + 2;
      }
      case 'printf': {
        const fmt = args.length > 0 ? this.asArduinoString(args[0]) : '';
        const text = this.formatPrintf(fmt, args.slice(1));
        this.emitSerialChunk(text);
        return text.length;
      }
      case 'write': {
        let text = '';
        if (typeof args[0] === 'number') {
          text = String.fromCharCode(Math.trunc(args[0]) & 0xff);
        } else if (typeof args[0] === 'string') {
          text = args.length >= 2 ? args[0].slice(0, Math.max(0, Math.trunc(this.asNumber(args[1])))) : args[0];
        }
        if (text) this.emitSerialChunk(text);
        return text.length;
      }
      case 'available':
        return this.bridge.serialAvailable();
      case 'read':
        return this.bridge.consumeSerialByte();
      case 'readStringUntil': {
        const rawTerm = args[0];
        const termCode =
          typeof rawTerm === 'string' && rawTerm.length > 0
            ? rawTerm.charCodeAt(0)
            : Math.trunc(this.asNumber(rawTerm ?? 10));
        let out = '';
        while (this.bridge.serialAvailable() > 0) {
          const ch = this.bridge.consumeSerialByte();
          if (ch < 0 || ch === termCode) break;
          out += String.fromCharCode(ch);
        }
        return out;
      }
      case 'readString': {
        let out = '';
        while (this.bridge.serialAvailable() > 0) {
          const ch = this.bridge.consumeSerialByte();
          if (ch >= 0) out += String.fromCharCode(ch);
        }
        return out;
      }
      default:
        return 0;
    }
  }

  private *handleLibraryMethod(
    inst: ArduinoObjectInstance,
    method: string,
    args: unknown[]
  ): Generator<void, unknown, unknown> {
    switch (inst.className) {
      case 'MicroPythonPin': {
        const pin = inst.pin ?? '0';
        const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
        if (method === 'on') {
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 1, pwmDuty: 1 };
          this.recordLogicPin(pin, 1, 'digital');
          return 0;
        }
        if (method === 'off') {
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0 };
          this.recordLogicPin(pin, 0, 'digital');
          return 0;
        }
        if (method === 'value') {
          if (args.length > 0) {
            const v = this.isTruthy(args[0]) ? 1 : 0;
            this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: v, pwmDuty: v };
            this.recordLogicPin(pin, v ? 1 : 0, 'digital');
            return v;
          }
          const netV = this.bridge.getNetlist().getBoardPinInputVoltage(pin);
          return netV !== null ? (netV >= 1.8 ? 1 : 0) : 0;
        }
        return 0;
      }
      case 'MicroPythonPWM': {
        const pin = inst.pin ?? '0';
        if (method === 'duty_u16') {
          const duty = Math.min(1, Math.max(0, this.asNumber(args[0]) / 65535));
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: duty > 0.5 ? 1 : 0, pwmDuty: duty };
          this.recordLogicPin(pin, duty > 0 ? 1 : 0, 'pwm');
          return 0;
        }
        if (method === 'freq') {
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, toneFreq: this.asNumber(args[0]) };
          return 0;
        }
        return 0;
      }
      case 'TwoWire': {
        const clockHz = Number(inst.meta.clockHz ?? 100000);
        if (method === 'begin') {
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'INIT',
            addressHex: 'BUS',
            deviceName: 'I2C TwoWire',
            txBytes: [],
            rxBytes: [],
            ack: true,
            clockHz,
            summary: `Wire.begin (SDA:${this.bridge.board.i2c.sda}, SCL:${this.bridge.board.i2c.scl})`,
          });
          return 1;
        }
        if (method === 'setClock') {
          inst.meta.clockHz = Math.max(10000, Math.trunc(this.asNumber(args[0])));
          return 0;
        }
        if (method === 'beginTransmission') {
          inst.meta.txAddr = Math.trunc(this.asNumber(args[0])) & 0x7f;
          inst.meta.txBuf = [];
          return 0;
        }
        if (method === 'write') {
          const buf = (inst.meta.txBuf as number[] | undefined) ?? [];
          if (typeof args[0] === 'string') {
            for (let i = 0; i < args[0].length; i++) buf.push(args[0].charCodeAt(i) & 0xff);
          } else {
            buf.push(Math.trunc(this.asNumber(args[0])) & 0xff);
          }
          inst.meta.txBuf = buf;
          return 1;
        }
        if (method === 'endTransmission') {
          const addr = Number(inst.meta.txAddr ?? 0);
          const txBytes = ((inst.meta.txBuf as number[] | undefined) ?? []).slice();
          const info = this.resolveI2cDeviceInfo(addr);
          const reg = txBytes.length > 0 ? txBytes[0] : undefined;
          if (reg !== undefined) this.i2cLastRegByAddr[addr] = reg;
          const regHex = reg !== undefined ? `0x${reg.toString(16).toUpperCase().padStart(2, '0')}` : undefined;
          const regName = reg !== undefined ? this.describeKnownRegister(addr, reg) : undefined;
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'W',
            addressHex: `0x${addr.toString(16).toUpperCase().padStart(2, '0')}`,
            deviceName: info.deviceName,
            registerHex: regHex,
            registerName: regName,
            txBytes,
            rxBytes: [],
            ack: info.ack,
            clockHz,
            summary:
              txBytes.length === 0
                ? `Address probe (${info.ack ? 'ACK' : 'NACK'})`
                : `Write ${txBytes.length}B${regName ? ` → ${regName}` : ''}`,
          });
          return info.ack ? 0 : 2;
        }
        if (method === 'requestFrom') {
          const addr = Math.trunc(this.asNumber(args[0])) & 0x7f;
          const qty = Math.min(64, Math.max(0, Math.trunc(this.asNumber(args[1] ?? 1))));
          const info = this.resolveI2cDeviceInfo(addr);
          const startReg = this.i2cLastRegByAddr[addr] ?? 0x00;
          const rxBytes = info.ack ? this.readVirtualI2cRegisters(addr, startReg, qty) : [];
          inst.meta.rxBuf = rxBytes;
          inst.meta.rxIdx = 0;
          const regHex = `0x${startReg.toString(16).toUpperCase().padStart(2, '0')}`;
          const regName = this.describeKnownRegister(addr, startReg);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: `0x${addr.toString(16).toUpperCase().padStart(2, '0')}`,
            deviceName: info.deviceName,
            registerHex: regHex,
            registerName: regName,
            txBytes: [],
            rxBytes,
            ack: info.ack,
            clockHz,
            summary: `Read ${rxBytes.length}B${regName ? ` ← ${regName}` : ''}`,
          });
          return rxBytes.length;
        }
        if (method === 'available') {
          const buf = (inst.meta.rxBuf as number[] | undefined) ?? [];
          const idx = Number(inst.meta.rxIdx ?? 0);
          return Math.max(0, buf.length - idx);
        }
        if (method === 'read') {
          const buf = (inst.meta.rxBuf as number[] | undefined) ?? [];
          const idx = Number(inst.meta.rxIdx ?? 0);
          if (idx >= buf.length) return -1;
          inst.meta.rxIdx = idx + 1;
          return buf[idx];
        }
        return 0;
      }
      case 'SPIClass': {
        const ssPin = this.bridge.board.spi.ss;
        const clockHz = Number(inst.meta.clockHz ?? 4000000);
        const resolveSpiTarget = (): string => {
          const comps = this.bridge.getComponents();
          if (comps.some((c) => c.defId === 'rfid_rc522')) return 'MFRC522';
          if (comps.some((c) => c.defId === 'tft_ili9341')) return 'ILI9341';
          return 'SPI_SLAVE';
        };
        if (method === 'begin') {
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'INIT',
            addressHex: `SS:${ssPin}`,
            deviceName: resolveSpiTarget(),
            txBytes: [],
            rxBytes: [],
            ack: true,
            clockHz,
            summary: `SPI.begin (SCK:${this.bridge.board.spi.sck} MOSI:${this.bridge.board.spi.mosi} MISO:${this.bridge.board.spi.miso})`,
          });
          return 0;
        }
        if (method === 'beginTransaction') {
          const settings = args[0] as { clockHz?: number } | undefined;
          if (settings?.clockHz) inst.meta.clockHz = settings.clockHz;
          inst.meta.inTx = true;
          inst.meta.txBuf = [];
          inst.meta.rxBuf = [];
          return 0;
        }
        if (method === 'transfer' || method === 'transfer16') {
          const raw = Math.trunc(this.asNumber(args[0]));
          const bytes = method === 'transfer16' ? [(raw >> 8) & 0xff, raw & 0xff] : [raw & 0xff];
          const dev = resolveSpiTarget();
          const rx = bytes.map((b) => {
            if (dev === 'MFRC522' && (b & 0x80) !== 0) {
              const reg = (b >> 1) & 0x3f;
              if (reg === 0x37) return 0x92;
              if (reg === 0x04) return 0x30;
              return 0x00;
            }
            return b ^ 0x55;
          });
          if (inst.meta.inTx) {
            const tBuf = (inst.meta.txBuf as number[] | undefined) ?? [];
            const rBuf = (inst.meta.rxBuf as number[] | undefined) ?? [];
            tBuf.push(...bytes);
            rBuf.push(...rx);
            inst.meta.txBuf = tBuf;
            inst.meta.rxBuf = rBuf;
          } else {
            const firstReg = bytes[0];
            const regName = this.describeKnownRegister(dev, firstReg);
            this.emitBusFrame({
              protocol: 'SPI',
              direction: 'WR',
              addressHex: `SS:${ssPin}`,
              deviceName: dev,
              registerHex: `0x${firstReg.toString(16).toUpperCase().padStart(2, '0')}`,
              registerName: regName,
              txBytes: bytes,
              rxBytes: rx,
              ack: true,
              clockHz,
              summary: `Full-duplex ${bytes.length}B${regName ? ` (${regName})` : ''}`,
            });
          }
          return method === 'transfer16' ? ((rx[0] << 8) | (rx[1] ?? 0)) : rx[0];
        }
        if (method === 'endTransaction') {
          const txBytes = ((inst.meta.txBuf as number[] | undefined) ?? []).slice();
          const rxBytes = ((inst.meta.rxBuf as number[] | undefined) ?? []).slice();
          inst.meta.inTx = false;
          if (txBytes.length > 0) {
            const dev = resolveSpiTarget();
            const firstReg = txBytes[0];
            const regName = this.describeKnownRegister(dev, firstReg);
            this.emitBusFrame({
              protocol: 'SPI',
              direction: 'WR',
              addressHex: `SS:${ssPin}`,
              deviceName: dev,
              registerHex: `0x${firstReg.toString(16).toUpperCase().padStart(2, '0')}`,
              registerName: regName,
              txBytes,
              rxBytes,
              ack: true,
              clockHz,
              summary: `Transaction ${txBytes.length}B${regName ? ` (${regName})` : ''}`,
            });
          }
          return 0;
        }
        return 0;
      }
      case 'MicroPythonADC': {
        const pin = inst.pin ?? 'A0';
        if (method === 'read_u16') {
          const v = this.bridge.getNetlist().getBoardPinInputVoltage(pin) ?? 0;
          const boardV = Math.max(0.1, this.bridge.board.voltage);
          return Math.round((Math.min(boardV, Math.max(0, v)) / boardV) * 65535);
        }
        return 0;
      }
      case 'Servo':
      case 'ESP32Servo': {
        if (method === 'attach') {
          inst.pin = this.asPinString(args[0]);
          return 1;
        }
        if (method === 'write') {
          const angle = Math.min(180, Math.max(0, this.asNumber(args[0])));
          if (inst.pin) this.servoAnglesByPin[inst.pin] = angle;
          return 0;
        }
        if (method === 'writeMicroseconds') {
          const us = Math.min(2500, Math.max(500, this.asNumber(args[0])));
          const angle = Math.round(((us - 500) / 2000) * 180);
          if (inst.pin) this.servoAnglesByPin[inst.pin] = angle;
          return 0;
        }
        if (method === 'read') return inst.pin ? this.servoAnglesByPin[inst.pin] ?? 90 : 90;
        return 0;
      }
      case 'LiquidCrystal_I2C':
      case 'LiquidCrystal': {
        const isI2c = inst.className === 'LiquidCrystal_I2C';
        let current = isI2c ? this.lcdI2cState : this.lcdParallelState;
        const customArr = isI2c ? this.lcdI2cCustomChars : this.lcdParallelCustomChars;

        const writeTextToLcd = (txt: string, advanceNewline: boolean) => {
          for (const ch of txt) {
            if (ch === '\n') {
              inst.cursorRow = Math.min(1, inst.cursorRow + 1);
              inst.cursorCol = 0;
              continue;
            }
            if (ch === '\r') continue;
            const row = Math.min(1, Math.max(0, inst.cursorRow));
            const col = Math.min(15, Math.max(0, inst.cursorCol));
            const [l0, l1] = current.lines;
            const existing = (row === 0 ? l0 : l1).padEnd(16, ' ');
            const updated = (existing.slice(0, col) + ch + existing.slice(col + 1)).slice(0, 16);
            current = {
              ...current,
              lines: row === 0 ? [updated, l1] : [l0, updated],
            };
            inst.cursorCol = Math.min(15, col + 1);
          }
          if (advanceNewline) {
            inst.cursorRow = Math.min(1, inst.cursorRow + 1);
            inst.cursorCol = 0;
          }
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
        };

        if (method === 'init' || method === 'begin') {
          current = { lines: ['', ''], backlight: true };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          inst.cursorCol = 0;
          inst.cursorRow = 0;
          if (isI2c) {
            this.emitBusFrame({
              protocol: 'I2C',
              direction: 'INIT',
              addressHex: '0x27',
              deviceName: 'PCF8574 LCD1602',
              registerHex: '0x00',
              registerName: 'HD44780_4BIT_INIT',
              txBytes: [0x33, 0x32, 0x28, 0x0c, 0x06, 0x01],
              rxBytes: [],
              ack: true,
              clockHz: 100000,
              summary: 'LCD1602 4-bit I2C init + backlight ON',
            });
          }
          return 0;
        }
        if (method === 'backlight') {
          current = { ...current, backlight: true };
          if (isI2c) {
            this.lcdI2cState = current;
            this.emitBusFrame({
              protocol: 'I2C',
              direction: 'W',
              addressHex: '0x27',
              deviceName: 'PCF8574 LCD1602',
              registerHex: '0x08',
              registerName: 'BACKLIGHT_BIT',
              txBytes: [0x08],
              rxBytes: [],
              ack: true,
              clockHz: 100000,
              summary: 'Backlight ON (P3=1)',
            });
          } else this.lcdParallelState = current;
          return 0;
        }
        if (method === 'noBacklight') {
          current = { ...current, backlight: false };
          if (isI2c) {
            this.lcdI2cState = current;
            this.emitBusFrame({
              protocol: 'I2C',
              direction: 'W',
              addressHex: '0x27',
              deviceName: 'PCF8574 LCD1602',
              registerHex: '0x00',
              registerName: 'BACKLIGHT_BIT',
              txBytes: [0x00],
              rxBytes: [],
              ack: true,
              clockHz: 100000,
              summary: 'Backlight OFF (P3=0)',
            });
          } else this.lcdParallelState = current;
          return 0;
        }
        if (method === 'home') {
          inst.cursorCol = 0;
          inst.cursorRow = 0;
          return 0;
        }
        if (method === 'clear') {
          current = { ...current, lines: ['', ''] };
          if (isI2c) {
            this.lcdI2cState = current;
            this.emitBusFrame({
              protocol: 'I2C',
              direction: 'W',
              addressHex: '0x27',
              deviceName: 'PCF8574 LCD1602',
              registerHex: '0x01',
              registerName: 'CLEAR_DISPLAY',
              txBytes: [0x0c, 0x08, 0x1c, 0x18],
              rxBytes: [],
              ack: true,
              clockHz: 100000,
              summary: 'CMD 0x01 Clear DDRAM',
            });
          } else this.lcdParallelState = current;
          inst.cursorCol = 0;
          inst.cursorRow = 0;
          return 0;
        }
        if (method === 'setCursor') {
          inst.cursorCol = Math.min(15, Math.max(0, Math.trunc(this.asNumber(args[0]))));
          inst.cursorRow = Math.min(1, Math.max(0, Math.trunc(this.asNumber(args[1]))));
          return 0;
        }
        if (method === 'createChar') {
          const slot = Math.min(7, Math.max(0, Math.trunc(this.asNumber(args[0]))));
          const bytes = this.extractByteArray(args[1]).slice(0, 8);
          customArr[slot] = bytes;
          return 0;
        }
        if (method === 'write') {
          const code = Math.trunc(this.asNumber(args[0]));
          const ch =
            code >= 0 && code <= 7
              ? String.fromCharCode(0xe000 + code)
              : String.fromCharCode(code & 0xff);
          writeTextToLcd(ch, false);
          return 1;
        }
        if (method === 'print' || method === 'println') {
          const txt = args.length > 0 ? this.asArduinoString(args[0]) : '';
          writeTextToLcd(txt, method === 'println');
          if (isI2c && txt.length > 0) {
            const tx = Array.from(txt.slice(0, 16)).map((c) => c.charCodeAt(0) & 0xff);
            this.emitBusFrame({
              protocol: 'I2C',
              direction: 'W',
              addressHex: '0x27',
              deviceName: 'PCF8574 LCD1602',
              registerHex: '0x01',
              registerName: 'DDRAM_DATA',
              txBytes: tx,
              rxBytes: [],
              ack: true,
              clockHz: 100000,
              summary: `DDRAM Write "${txt.slice(0, 16)}"`,
            });
          }
          return txt.length;
        }
        if (method === 'scrollDisplayLeft') {
          current = {
            ...current,
            lines: [
              (current.lines[0].slice(1) + ' ').slice(0, 16),
              (current.lines[1].slice(1) + ' ').slice(0, 16),
            ],
          };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          return 0;
        }
        if (method === 'scrollDisplayRight') {
          current = {
            ...current,
            lines: [
              (' ' + current.lines[0]).slice(0, 16),
              (' ' + current.lines[1]).slice(0, 16),
            ],
          };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          return 0;
        }
        return 0;
      }
      case 'Adafruit_SSD1306':
      case 'U8g2':
      case 'U8G2_SSD1306_128X64_NONAME_F_HW_I2C':
      case 'U8G2_SSD1306_128X64_1_HW_I2C':
      case 'U8G2_SSD1306_128X64_NONAME_1_HW_I2C': {
        const resolveOledColor = (v: unknown): string => {
          if (v === undefined) return this.oledTextColor;
          const n = Math.trunc(this.asNumber(v));
          if (n === 0) return '#020617';
          if (n === 2) return '#fde047';
          return '#38bdf8';
        };
        if (method === 'begin') {
          this.oledLines = [];
          this.oledPendingOps = [];
          this.oledFrame = {
            width: 128,
            height: 64,
            bgColor: '#020617',
            inverted: false,
            revision: this.oledFrame.revision + 1,
            ops: [],
          };
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'INIT',
            addressHex: '0x3C',
            deviceName: 'SSD1306 OLED',
            registerHex: '0x00',
            registerName: 'CMD_DISPLAYON',
            txBytes: [0x00, 0xae, 0x8d, 0x14, 0xaf],
            rxBytes: [],
            ack: true,
            clockHz: 400000,
            summary: 'Charge Pump + Display ON (128x64)',
          });
          return 1;
        }
        if (method === 'clearDisplay' || method === 'clearBuffer' || method === 'firstPage') {
          this.oledPendingOps = [{ op: 'clear', color: '#020617' }];
          this.oledCursorRow = 0;
          this.oledCursorX = 0;
          this.oledCursorY = 0;
          if (method === 'clearDisplay') {
            this.oledLines = [];
          }
          return 0;
        }
        if (method === 'display' || method === 'sendBuffer' || method === 'nextPage') {
          this.oledFrame = {
            ...this.oledFrame,
            revision: this.oledFrame.revision + 1,
            ops: [...this.oledPendingOps],
          };
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'W',
            addressHex: '0x3C',
            deviceName: 'SSD1306 OLED',
            registerHex: '0x40',
            registerName: 'GDDRAM_DATA',
            txBytes: [0x40, this.oledPendingOps.length & 0xff, 0x00, 0x7f],
            rxBytes: [],
            ack: true,
            clockHz: 400000,
            summary: `Flush GDDRAM (${this.oledPendingOps.length} draw ops)`,
          });
          return method === 'nextPage' ? 0 : 1;
        }
        if (method === 'invertDisplay') {
          this.oledFrame = {
            ...this.oledFrame,
            inverted: this.isTruthy(args[0]),
            revision: this.oledFrame.revision + 1,
          };
          return 0;
        }
        if (method === 'setCursor') {
          this.oledCursorX = Math.trunc(this.asNumber(args[0]));
          this.oledCursorY = Math.trunc(this.asNumber(args[1]));
          this.oledCursorRow = Math.min(7, Math.max(0, Math.floor(this.oledCursorY / 8)));
          return 0;
        }
        if (method === 'setTextSize') {
          this.oledTextSize = Math.max(1, Math.min(6, Math.trunc(this.asNumber(args[0]))));
          return 0;
        }
        if (method === 'setTextColor') {
          this.oledTextColor = resolveOledColor(args[0]);
          this.oledTextBg = args.length >= 2 ? resolveOledColor(args[1]) : undefined;
          return 0;
        }
        if (method === 'setFont' || method === 'cp437' || method === 'setTextWrap') {
          return 0;
        }
        if (method === 'drawStr' || method === 'drawUTF8') {
          const x = Math.trunc(this.asNumber(args[0]));
          const y = Math.trunc(this.asNumber(args[1]));
          const txt = this.asArduinoString(args[2]);
          const adjY = Math.max(0, y - 8);
          this.oledPendingOps.push({
            op: 'text',
            x,
            y: adjY,
            text: txt,
            size: this.oledTextSize,
            color: this.oledTextColor,
          });
          return txt.length;
        }
        if (method === 'println' || method === 'print') {
          const txt = args.length > 0 ? this.asArduinoString(args[0]) : '';
          const next = [...this.oledLines];
          while (next.length <= this.oledCursorRow) next.push('');
          next[this.oledCursorRow] = (next[this.oledCursorRow] ?? '') + txt;
          this.oledLines = next;

          if (txt.length > 0) {
            this.oledPendingOps.push({
              op: 'text',
              x: this.oledCursorX,
              y: this.oledCursorY,
              text: txt,
              size: this.oledTextSize,
              color: this.oledTextColor,
              bg: this.oledTextBg,
            });
          }
          if (method === 'println') {
            this.oledCursorX = 0;
            this.oledCursorY += 8 * this.oledTextSize;
            this.oledCursorRow = Math.min(7, this.oledCursorRow + 1);
          } else {
            this.oledCursorX += txt.length * 6 * this.oledTextSize;
          }
          return txt.length;
        }
        if (method === 'drawPixel') {
          this.oledPendingOps.push({
            op: 'pixel',
            x: Math.trunc(this.asNumber(args[0])),
            y: Math.trunc(this.asNumber(args[1])),
            color: resolveOledColor(args[2]),
          });
          return 0;
        }
        if (method === 'drawLine') {
          this.oledPendingOps.push({
            op: 'line',
            x1: this.asNumber(args[0]),
            y1: this.asNumber(args[1]),
            x2: this.asNumber(args[2]),
            y2: this.asNumber(args[3]),
            color: resolveOledColor(args[4]),
          });
          return 0;
        }
        if (method === 'drawFastHLine' || method === 'drawHLine') {
          const x = this.asNumber(args[0]);
          const y = this.asNumber(args[1]);
          const w = this.asNumber(args[2]);
          this.oledPendingOps.push({
            op: 'line',
            x1: x,
            y1: y,
            x2: x + w,
            y2: y,
            color: resolveOledColor(args[3]),
          });
          return 0;
        }
        if (method === 'drawFastVLine' || method === 'drawVLine') {
          const x = this.asNumber(args[0]);
          const y = this.asNumber(args[1]);
          const h = this.asNumber(args[2]);
          this.oledPendingOps.push({
            op: 'line',
            x1: x,
            y1: y,
            x2: x,
            y2: y + h,
            color: resolveOledColor(args[3]),
          });
          return 0;
        }
        if (
          method === 'drawRect' ||
          method === 'fillRect' ||
          method === 'drawFrame' ||
          method === 'drawBox'
        ) {
          this.oledPendingOps.push({
            op: 'rect',
            x: this.asNumber(args[0]),
            y: this.asNumber(args[1]),
            w: this.asNumber(args[2]),
            h: this.asNumber(args[3]),
            color: resolveOledColor(args[4]),
            fill: method === 'fillRect' || method === 'drawBox',
          });
          return 0;
        }
        if (method === 'drawRoundRect' || method === 'fillRoundRect') {
          this.oledPendingOps.push({
            op: 'rect',
            x: this.asNumber(args[0]),
            y: this.asNumber(args[1]),
            w: this.asNumber(args[2]),
            h: this.asNumber(args[3]),
            r: this.asNumber(args[4]),
            color: resolveOledColor(args[5]),
            fill: method === 'fillRoundRect',
          });
          return 0;
        }
        if (
          method === 'drawCircle' ||
          method === 'fillCircle' ||
          method === 'drawDisc'
        ) {
          this.oledPendingOps.push({
            op: 'circle',
            x: this.asNumber(args[0]),
            y: this.asNumber(args[1]),
            r: this.asNumber(args[2]),
            color: resolveOledColor(args[3]),
            fill: method === 'fillCircle' || method === 'drawDisc',
          });
          return 0;
        }
        if (method === 'drawTriangle' || method === 'fillTriangle') {
          this.oledPendingOps.push({
            op: 'triangle',
            x1: this.asNumber(args[0]),
            y1: this.asNumber(args[1]),
            x2: this.asNumber(args[2]),
            y2: this.asNumber(args[3]),
            x3: this.asNumber(args[4]),
            y3: this.asNumber(args[5]),
            color: resolveOledColor(args[6]),
            fill: method === 'fillTriangle',
          });
          return 0;
        }
        if (method === 'drawBitmap' || method === 'drawXBitmap' || method === 'drawXBMP') {
          const x = Math.trunc(this.asNumber(args[0]));
          const y = Math.trunc(this.asNumber(args[1]));
          const isU8g2 = method === 'drawXBMP';
          const w = Math.trunc(this.asNumber(isU8g2 ? args[2] : args[3]));
          const h = Math.trunc(this.asNumber(isU8g2 ? args[3] : args[4]));
          const bytes = this.extractByteArray(isU8g2 ? args[4] : args[2]);
          const fg = isU8g2 ? this.oledTextColor : resolveOledColor(args[5]);
          const bg = !isU8g2 && args.length >= 7 ? resolveOledColor(args[6]) : undefined;
          this.oledPendingOps.push({
            op: 'bitmap',
            x,
            y,
            w,
            h,
            bytes,
            color: fg,
            bg,
            msbFirst: method === 'drawBitmap',
          });
          return 0;
        }
        return 0;
      }
      case 'Adafruit_ILI9341':
      case 'TFT_eSPI':
      case 'Adafruit_ST7735': {
        const resolveTftColor = (v: unknown, fallback = this.tftTextColor): string => {
          if (v === undefined) return fallback;
          return rgb565ToCss(this.asNumber(v));
        };
        const commitTftOp = (op: DisplayDrawOp) => {
          const ops = [...this.tftFrame.ops, op];
          this.tftFrame = {
            ...this.tftFrame,
            revision: this.tftFrame.revision + 1,
            ops: ops.length > 800 ? ops.slice(-800) : ops,
          };
        };

        if (method === 'begin' || method === 'init' || method === 'initR') {
          this.tftLines = [];
          this.tftFrame = {
            width: inst.className === 'Adafruit_ST7735' ? 160 : 320,
            height: inst.className === 'Adafruit_ST7735' ? 128 : 240,
            bgColor: '#020617',
            revision: this.tftFrame.revision + 1,
            ops: [],
          };
          const devName = inst.className === 'Adafruit_ST7735' ? 'ST7735' : 'ILI9341';
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'INIT',
            addressHex: `SS:${this.bridge.board.spi.ss}`,
            deviceName: devName,
            registerHex: '0x11',
            registerName: 'SLPOUT/DISPON',
            txBytes: [0x01, 0x11, 0x29],
            rxBytes: [],
            ack: true,
            clockHz: 24000000,
            summary: `${devName} SPI Reset + SleepOut + DisplayOn`,
          });
          return 1;
        }
        if (method === 'setRotation') {
          const rot = Math.trunc(this.asNumber(args[0])) % 4;
          const landscape = rot % 2 === 1;
          const baseLong = inst.className === 'Adafruit_ST7735' ? 160 : 320;
          const baseShort = inst.className === 'Adafruit_ST7735' ? 128 : 240;
          this.tftFrame = {
            ...this.tftFrame,
            width: landscape ? baseLong : baseShort,
            height: landscape ? baseShort : baseLong,
            revision: this.tftFrame.revision + 1,
          };
          return 0;
        }
        if (method === 'fillScreen') {
          const bgCss = resolveTftColor(args[0], '#020617');
          const c565 = Math.trunc(this.asNumber(args[0])) & 0xffff;
          this.tftLines = [];
          this.tftCursorX = 0;
          this.tftCursorY = 0;
          this.tftFrame = {
            ...this.tftFrame,
            bgColor: bgCss,
            revision: this.tftFrame.revision + 1,
            ops: [{ op: 'clear', color: bgCss }],
          };
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'W',
            addressHex: `SS:${this.bridge.board.spi.ss}`,
            deviceName: inst.className === 'Adafruit_ST7735' ? 'ST7735' : 'ILI9341',
            registerHex: '0x2C',
            registerName: 'RAMWR',
            txBytes: [0x2c, (c565 >> 8) & 0xff, c565 & 0xff],
            rxBytes: [],
            ack: true,
            clockHz: 24000000,
            summary: `fillScreen RGB565=0x${c565.toString(16).toUpperCase().padStart(4, '0')}`,
          });
          return 0;
        }
        if (method === 'setCursor') {
          this.tftCursorX = Math.trunc(this.asNumber(args[0]));
          this.tftCursorY = Math.trunc(this.asNumber(args[1]));
          return 0;
        }
        if (method === 'setTextSize') {
          this.tftTextSize = Math.max(1, Math.min(8, Math.trunc(this.asNumber(args[0]))));
          return 0;
        }
        if (method === 'setTextColor') {
          this.tftTextColor = resolveTftColor(args[0], '#ffffff');
          this.tftTextBg = args.length >= 2 ? resolveTftColor(args[1]) : undefined;
          return 0;
        }
        if (method === 'drawString' || method === 'drawCentreString' || method === 'drawRightString') {
          const txt = this.asArduinoString(args[0]);
          const x = Math.trunc(this.asNumber(args[1]));
          const y = Math.trunc(this.asNumber(args[2]));
          const adjX =
            method === 'drawCentreString'
              ? Math.max(0, x - Math.round((txt.length * 6 * this.tftTextSize) / 2))
              : x;
          this.tftLines = [...this.tftLines.slice(-11), txt];
          commitTftOp({
            op: 'text',
            x: adjX,
            y,
            text: txt,
            size: this.tftTextSize,
            color: this.tftTextColor,
            bg: this.tftTextBg,
          });
          return txt.length;
        }
        if (method === 'println' || method === 'print') {
          const txt = args.length > 0 ? this.asArduinoString(args[0]) : '';
          if (txt.length > 0) {
            this.tftLines = [...this.tftLines.slice(-11), txt];
            commitTftOp({
              op: 'text',
              x: this.tftCursorX,
              y: this.tftCursorY,
              text: txt,
              size: this.tftTextSize,
              color: this.tftTextColor,
              bg: this.tftTextBg,
            });
          }
          if (method === 'println') {
            this.tftCursorX = 0;
            this.tftCursorY += 8 * this.tftTextSize;
          } else {
            this.tftCursorX += txt.length * 6 * this.tftTextSize;
          }
          return txt.length;
        }
        if (method === 'drawPixel') {
          commitTftOp({
            op: 'pixel',
            x: Math.trunc(this.asNumber(args[0])),
            y: Math.trunc(this.asNumber(args[1])),
            color: resolveTftColor(args[2]),
          });
          return 0;
        }
        if (method === 'drawLine') {
          commitTftOp({
            op: 'line',
            x1: this.asNumber(args[0]),
            y1: this.asNumber(args[1]),
            x2: this.asNumber(args[2]),
            y2: this.asNumber(args[3]),
            color: resolveTftColor(args[4]),
          });
          return 0;
        }
        if (method === 'drawFastHLine') {
          const x = this.asNumber(args[0]);
          const y = this.asNumber(args[1]);
          const w = this.asNumber(args[2]);
          commitTftOp({
            op: 'line',
            x1: x,
            y1: y,
            x2: x + w,
            y2: y,
            color: resolveTftColor(args[3]),
          });
          return 0;
        }
        if (method === 'drawFastVLine') {
          const x = this.asNumber(args[0]);
          const y = this.asNumber(args[1]);
          const h = this.asNumber(args[2]);
          commitTftOp({
            op: 'line',
            x1: x,
            y1: y,
            x2: x,
            y2: y + h,
            color: resolveTftColor(args[3]),
          });
          return 0;
        }
        if (method === 'drawRect' || method === 'fillRect') {
          commitTftOp({
            op: 'rect',
            x: this.asNumber(args[0]),
            y: this.asNumber(args[1]),
            w: this.asNumber(args[2]),
            h: this.asNumber(args[3]),
            color: resolveTftColor(args[4]),
            fill: method === 'fillRect',
          });
          return 0;
        }
        if (method === 'drawRoundRect' || method === 'fillRoundRect') {
          commitTftOp({
            op: 'rect',
            x: this.asNumber(args[0]),
            y: this.asNumber(args[1]),
            w: this.asNumber(args[2]),
            h: this.asNumber(args[3]),
            r: this.asNumber(args[4]),
            color: resolveTftColor(args[5]),
            fill: method === 'fillRoundRect',
          });
          return 0;
        }
        if (method === 'drawCircle' || method === 'fillCircle') {
          commitTftOp({
            op: 'circle',
            x: this.asNumber(args[0]),
            y: this.asNumber(args[1]),
            r: this.asNumber(args[2]),
            color: resolveTftColor(args[3]),
            fill: method === 'fillCircle',
          });
          return 0;
        }
        if (method === 'drawTriangle' || method === 'fillTriangle') {
          commitTftOp({
            op: 'triangle',
            x1: this.asNumber(args[0]),
            y1: this.asNumber(args[1]),
            x2: this.asNumber(args[2]),
            y2: this.asNumber(args[3]),
            x3: this.asNumber(args[4]),
            y3: this.asNumber(args[5]),
            color: resolveTftColor(args[6]),
            fill: method === 'fillTriangle',
          });
          return 0;
        }
        if (method === 'drawBitmap' || method === 'drawXBitmap') {
          const x = Math.trunc(this.asNumber(args[0]));
          const y = Math.trunc(this.asNumber(args[1]));
          const bytes = this.extractByteArray(args[2]);
          const w = Math.trunc(this.asNumber(args[3]));
          const h = Math.trunc(this.asNumber(args[4]));
          const color = resolveTftColor(args[5], '#ffffff');
          const bg = args.length >= 7 ? resolveTftColor(args[6]) : undefined;
          commitTftOp({
            op: 'bitmap',
            x,
            y,
            w,
            h,
            bytes,
            color,
            bg,
            msbFirst: method === 'drawBitmap',
          });
          return 0;
        }
        if (method === 'drawRGBBitmap' || method === 'pushImage') {
          const isPush = method === 'pushImage';
          const x = Math.trunc(this.asNumber(args[0]));
          const y = Math.trunc(this.asNumber(args[1]));
          const w = Math.trunc(this.asNumber(isPush ? args[2] : args[3]));
          const h = Math.trunc(this.asNumber(isPush ? args[3] : args[4]));
          const rawArr = this.extractByteArray(isPush ? args[4] : args[2]);
          const pixels = rawArr.map((c) => rgb565ToCss(c));
          commitTftOp({ op: 'rgbBitmap', x, y, w, h, pixels });
          return 0;
        }
        return 0;
      }
      case 'DHT': {
        const dht = this.bridge
          .getComponents()
          .find((c) => c.defId === 'dht11' || c.defId === 'dht22');
        if (method === 'readTemperature') return dht?.runtimeState.temperatureC ?? dht?.params.temperatureC ?? 28;
        if (method === 'readHumidity') return dht?.runtimeState.humidityPct ?? dht?.params.humidityPct ?? 65;
        return 0;
      }
      case 'Adafruit_BME280': {
        const bme = this.bridge.getComponents().find((c) => c.defId === 'bme280');
        const ack = Boolean(bme);
        if (method === 'begin') {
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x76',
            deviceName: 'BME280',
            registerHex: '0xD0',
            registerName: 'CHIP_ID',
            txBytes: [0xd0],
            rxBytes: ack ? [0x60] : [],
            ack,
            clockHz: 400000,
            summary: ack ? 'Chip ID = 0x60 (BME280 detected)' : 'NACK (No BME280 on bus)',
          });
          if (ack) {
            this.emitBusFrame({
              protocol: 'I2C',
              direction: 'W',
              addressHex: '0x76',
              deviceName: 'BME280',
              registerHex: '0xF4',
              registerName: 'CTRL_MEAS',
              txBytes: [0xf2, 0x01, 0xf4, 0x27],
              rxBytes: [],
              ack: true,
              clockHz: 400000,
              summary: 'Oversampling x1, Normal mode',
            });
          }
          return ack;
        }
        if (method === 'readTemperature') {
          const tempC = bme?.runtimeState.temperatureC ?? bme?.params.temperatureC ?? 27.5;
          const rx = this.readVirtualI2cRegisters(0x76, 0xfa, 3);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x76',
            deviceName: 'BME280',
            registerHex: '0xFA',
            registerName: 'TEMP_MSB..XLSB',
            txBytes: [0xfa],
            rxBytes: rx,
            ack: true,
            clockHz: 400000,
            summary: `Temp = ${Number(tempC).toFixed(2)} °C`,
          });
          return tempC;
        }
        if (method === 'readHumidity') {
          const hum = bme?.runtimeState.humidityPct ?? bme?.params.humidityPct ?? 58;
          const rx = this.readVirtualI2cRegisters(0x76, 0xfd, 2);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x76',
            deviceName: 'BME280',
            registerHex: '0xFD',
            registerName: 'HUM_MSB..LSB',
            txBytes: [0xfd],
            rxBytes: rx,
            ack: true,
            clockHz: 400000,
            summary: `Humidity = ${Number(hum).toFixed(1)} %`,
          });
          return hum;
        }
        if (method === 'readPressure') {
          const hpa = bme?.runtimeState.pressureHpa ?? bme?.params.pressureHpa ?? 1013.2;
          const rx = this.readVirtualI2cRegisters(0x76, 0xf7, 3);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x76',
            deviceName: 'BME280',
            registerHex: '0xF7',
            registerName: 'PRESS_MSB..XLSB',
            txBytes: [0xf7],
            rxBytes: rx,
            ack: true,
            clockHz: 400000,
            summary: `Pressure = ${Number(hpa).toFixed(1)} hPa`,
          });
          return hpa * 100;
        }
        if (method === 'readAltitude') {
          const p = bme?.runtimeState.pressureHpa ?? bme?.params.pressureHpa ?? 1013.2;
          return Math.round(44330 * (1 - Math.pow(p / 1013.25, 0.1903)) * 10) / 10;
        }
        return 0;
      }
      case 'Adafruit_NeoPixel': {
        if (method === 'Color') {
          const r = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[0]))));
          const g = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[1]))));
          const b = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[2]))));
          return (r << 16) | (g << 8) | b;
        }
        if (method === 'setPixelColor') {
          const idx = Math.max(0, Math.min(31, Math.trunc(this.asNumber(args[0]))));
          let rgb: [number, number, number];
          if (args.length >= 4) {
            const r = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[1]))));
            const g = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[2]))));
            const b = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[3]))));
            rgb = [r, g, b];
          } else {
            const c = Math.trunc(this.asNumber(args[1]));
            rgb = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
          }
          inst.meta.pendingRgb = rgb;
          const pendingStrip = (inst.meta.pendingStrip as Array<[number, number, number]> | undefined) ?? [];
          while (pendingStrip.length <= idx) pendingStrip.push([0, 0, 0]);
          pendingStrip[idx] = rgb;
          inst.meta.pendingStrip = pendingStrip;
          return 0;
        }
        if (method === 'clear') {
          inst.meta.pendingRgb = [0, 0, 0];
          inst.meta.pendingStrip = [];
          return 0;
        }
        if (method === 'show') {
          const rgb = (inst.meta.pendingRgb as [number, number, number] | undefined) ?? [0, 0, 0];
          const pendingStrip = (inst.meta.pendingStrip as Array<[number, number, number]> | undefined) ?? [];
          this.neopixelRgb = rgb;
          this.neopixelStripRgbs = pendingStrip.map((c) => [...c] as [number, number, number]);
          return 0;
        }
        if (method === 'begin') return 1;
        return 0;
      }
      case 'LedControl': {
        if (method === 'clearDisplay') {
          this.matrixRows = [0, 0, 0, 0, 0, 0, 0, 0];
          return 0;
        }
        if (method === 'setRow') {
          const row = Math.trunc(this.asNumber(args[1]));
          const val = Math.trunc(this.asNumber(args[2])) & 0xff;
          if (row >= 0 && row < 8) {
            const next = [...this.matrixRows];
            next[row] = val;
            this.matrixRows = next;
          }
          return 0;
        }
        if (method === 'setColumn') {
          const col = Math.trunc(this.asNumber(args[1]));
          const val = Math.trunc(this.asNumber(args[2])) & 0xff;
          if (col >= 0 && col < 8) {
            const next = [...this.matrixRows];
            const bitMask = 1 << (7 - col);
            for (let r = 0; r < 8; r++) {
              if ((val & (1 << (7 - r))) !== 0) next[r] |= bitMask;
              else next[r] &= ~bitMask;
            }
            this.matrixRows = next;
          }
          return 0;
        }
        if (method === 'setLed') {
          const row = Math.trunc(this.asNumber(args[1]));
          const col = Math.trunc(this.asNumber(args[2]));
          const on = this.isTruthy(args[3]);
          if (row >= 0 && row < 8 && col >= 0 && col < 8) {
            const next = [...this.matrixRows];
            const bit = 1 << (7 - col);
            next[row] = on ? next[row] | bit : next[row] & ~bit;
            this.matrixRows = next;
          }
          return 0;
        }
        return 0;
      }
      case 'TM1637Display': {
        const SEG_TABLE: Record<string, number> = {
          '0': 0x3f, '1': 0x06, '2': 0x5b, '3': 0x4f, '4': 0x66,
          '5': 0x6d, '6': 0x7d, '7': 0x07, '8': 0x7f, '9': 0x6f,
          '-': 0x40, ' ': 0x00,
        };
        if (method === 'clear') {
          this.tm1637Digits = [0, 0, 0, 0];
          return 0;
        }
        if (method === 'setSegments') {
          const arr = Array.isArray(args[0]) ? args[0] : [];
          const len = args.length >= 2 ? Math.min(4, Math.max(0, Math.trunc(this.asNumber(args[1])))) : 4;
          const pos = args.length >= 3 ? Math.max(0, Math.min(3, Math.trunc(this.asNumber(args[2])))) : 0;
          const next = [...this.tm1637Digits];
          for (let i = 0; i < len && pos + i < 4; i++) {
            next[pos + i] = Math.trunc(this.asNumber(arr[i])) & 0xff;
          }
          this.tm1637Digits = next;
          return 0;
        }
        if (method === 'showNumberDec' || method === 'showNumberDecEx') {
          const num = Math.trunc(this.asNumber(args[0]));
          const leadingZero = args.length >= 2 ? this.isTruthy(args[1]) : false;
          const dots = method === 'showNumberDecEx' ? Math.trunc(this.asNumber(args[1])) : 0;
          const str = Math.abs(num).toString().slice(-4);
          const padded = leadingZero ? str.padStart(4, '0') : str.padStart(4, ' ');
          const next = padded.split('').map((ch, i) => {
            let seg = SEG_TABLE[ch] ?? 0;
            if (method === 'showNumberDecEx' && i === 1 && dots > 0) seg |= 0x80;
            return seg;
          });
          this.tm1637Digits = next;
          return 0;
        }
        return 0;
      }
      case 'DallasTemperature': {
        const ds = this.bridge.getComponents().find((c) => c.defId === 'ds18b20');
        if (method === 'begin' || method === 'requestTemperatures') return 1;
        if (method === 'getTempCByIndex' || method === 'getTempC') {
          return ds?.runtimeState.temperatureC ?? ds?.params.temperatureC ?? 27.5;
        }
        if (method === 'getTempFByIndex' || method === 'getTempF') {
          const c = Number(ds?.runtimeState.temperatureC ?? ds?.params.temperatureC ?? 27.5);
          return c * 1.8 + 32;
        }
        return 0;
      }
      case 'BH1750': {
        const bh = this.bridge.getComponents().find((c) => c.defId === 'bh1750');
        if (method === 'begin') {
          const ack = Boolean(bh);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'W',
            addressHex: '0x23',
            deviceName: 'BH1750 Light',
            txBytes: [0x10],
            rxBytes: [],
            ack: true,
            clockHz: 100000,
            summary: ack ? 'BH1750 Continuous High-Res Mode' : 'BH1750 Init',
          });
          return true;
        }
        if (method === 'readLightLevel') {
          const lux = Number(bh?.runtimeState.lux ?? bh?.params.lux ?? 450);
          const rx = this.readVirtualI2cRegisters(0x23, 0x00, 2);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x23',
            deviceName: 'BH1750 Light',
            txBytes: [],
            rxBytes: rx,
            ack: true,
            clockHz: 100000,
            summary: `Lux = ${lux.toFixed(1)} lx`,
          });
          return lux;
        }
        return 0;
      }
      case 'RTC_DS3231':
      case 'RTC_DS1307': {
        const rtc = this.bridge.getComponents().find((c) => c.defId === 'rtc_ds3231');
        if (method === 'begin') {
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x68',
            deviceName: 'DS3231 RTC',
            registerHex: '0x00',
            txBytes: [0x00],
            rxBytes: this.readVirtualI2cRegisters(0x68, 0x00, 7),
            ack: true,
            clockHz: 100000,
            summary: rtc ? 'DS3231 RTC Ready (0x68)' : 'DS3231 Virtual RTC',
          });
          return true;
        }
        if (method === 'now') {
          const now = new Date();
          const dt = this.makeObj('DateTime', []);
          dt.meta.year = Number(rtc?.params.rtcYear ?? now.getFullYear());
          dt.meta.month = Number(rtc?.params.rtcMonth ?? now.getMonth() + 1);
          dt.meta.day = Number(rtc?.params.rtcDay ?? now.getDate());
          dt.meta.hour = Number(rtc?.params.rtcHour ?? now.getHours());
          dt.meta.minute = Number(rtc?.params.rtcMinute ?? now.getMinutes());
          dt.meta.second = Number(rtc?.params.rtcSecond ?? now.getSeconds());
          dt.meta.unixtime = Math.floor(now.getTime() / 1000);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x68',
            deviceName: 'DS3231 RTC',
            registerHex: '0x00',
            txBytes: [0x00],
            rxBytes: this.readVirtualI2cRegisters(0x68, 0x00, 7),
            ack: true,
            clockHz: 100000,
            summary: `RTC now() ${String(dt.meta.hour).padStart(2, '0')}:${String(dt.meta.minute).padStart(2, '0')}:${String(dt.meta.second).padStart(2, '0')}`,
          });
          return dt;
        }
        if (method === 'getTemperature') return 26.5;
        if (method === 'lostPower') return false;
        return 0;
      }
      case 'DateTime': {
        if (method === 'year') return Number(inst.meta.year ?? 2026);
        if (method === 'month') return Number(inst.meta.month ?? 1);
        if (method === 'day') return Number(inst.meta.day ?? 1);
        if (method === 'hour') return Number(inst.meta.hour ?? 12);
        if (method === 'minute') return Number(inst.meta.minute ?? 0);
        if (method === 'second') return Number(inst.meta.second ?? 0);
        if (method === 'unixtime') return Number(inst.meta.unixtime ?? Math.floor(Date.now() / 1000));
        return 0;
      }
      case 'SDClass': {
        const csPin = args.length > 0 ? this.asPinString(args[0]) : this.bridge.board.spi.ss;
        if (method === 'begin') {
          this.sdActiveUntilMs = this.simTimeMs + 300;
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'INIT',
            addressHex: `CS:${csPin}`,
            deviceName: 'MicroSD Card',
            txBytes: [0x40, 0x00, 0x00, 0x00, 0x00, 0x95],
            rxBytes: [0x01],
            ack: true,
            clockHz: 4000000,
            summary: `SD.begin(CS=${csPin}) FAT32 ready`,
          });
          return true;
        }
        if (method === 'exists') {
          const fname = this.asArduinoString(args[0]);
          return Boolean(this.sdFiles[fname]);
        }
        if (method === 'open') {
          const fname = this.asArduinoString(args[0] ?? 'log.txt');
          const mode = this.asNumber(args[1] ?? 0);
          if (!this.sdFiles[fname] && mode > 0) {
            this.sdFiles[fname] = { content: '', cursor: 0 };
          } else if (this.sdFiles[fname]) {
            this.sdFiles[fname].cursor = mode > 0 ? this.sdFiles[fname].content.length : 0;
          }
          this.sdActiveUntilMs = this.simTimeMs + 350;
          const fileObj = this.makeObj('File', []);
          fileObj.meta.fileName = fname;
          fileObj.meta.open = Boolean(this.sdFiles[fname]);
          return fileObj;
        }
        if (method === 'remove') {
          const fname = this.asArduinoString(args[0]);
          delete this.sdFiles[fname];
          return true;
        }
        return 0;
      }
      case 'File': {
        const fname = String(inst.meta.fileName ?? 'log.txt');
        const rec = this.sdFiles[fname];
        if (method === 'print' || method === 'println') {
          const txt = args.map((a) => this.asArduinoString(a)).join('') + (method === 'println' ? '\n' : '');
          if (!this.sdFiles[fname]) this.sdFiles[fname] = { content: '', cursor: 0 };
          this.sdFiles[fname].content += txt;
          this.sdActiveUntilMs = this.simTimeMs + 300;
          return txt.length;
        }
        if (method === 'available') {
          return rec ? Math.max(0, rec.content.length - rec.cursor) : 0;
        }
        if (method === 'read') {
          if (!rec || rec.cursor >= rec.content.length) return -1;
          return rec.content.charCodeAt(rec.cursor++);
        }
        if (method === 'size') return rec ? rec.content.length : 0;
        if (method === 'name') return fname;
        if (method === 'close') {
          inst.meta.open = false;
          return 0;
        }
        return 0;
      }
      case 'TinyGPSPlus': {
        if (!inst.meta.location) {
          inst.meta.location = this.makeObj('TinyGPSLocation', []);
          inst.meta.satellites = this.makeObj('TinyGPSInteger', []);
          inst.meta.speed = this.makeObj('TinyGPSSpeed', []);
          inst.meta.time = this.makeObj('TinyGPSTime', []);
        }
        if (method === 'encode') return true;
        return 0;
      }
      case 'TinyGPSLocation': {
        const gps = this.bridge.getComponents().find((c) => c.defId === 'gps_neo6m');
        if (method === 'isValid' || method === 'isUpdated') return Boolean(gps);
        if (method === 'lat') return Number(gps?.runtimeState.gpsLat ?? gps?.params.latitude ?? 3.139);
        if (method === 'lng') return Number(gps?.runtimeState.gpsLng ?? gps?.params.longitude ?? 101.6869);
        return 0;
      }
      case 'TinyGPSInteger': {
        const gps = this.bridge.getComponents().find((c) => c.defId === 'gps_neo6m');
        if (method === 'value') return Number(gps?.runtimeState.gpsSats ?? gps?.params.satellites ?? 7);
        if (method === 'isValid') return Boolean(gps);
        return 0;
      }
      case 'TinyGPSSpeed': {
        const gps = this.bridge.getComponents().find((c) => c.defId === 'gps_neo6m');
        if (method === 'kmph') return Number(gps?.params.speedKmh ?? 0);
        return 0;
      }
      case 'TinyGPSTime': {
        const now = new Date();
        if (method === 'hour') return now.getHours();
        if (method === 'minute') return now.getMinutes();
        if (method === 'second') return now.getSeconds();
        if (method === 'isValid') return true;
        return 0;
      }
      case 'Encoder': {
        const enc = this.bridge.getComponents().find((c) => c.defId === 'rotary_encoder');
        const offset = Number(inst.meta.offset ?? 0);
        if (method === 'read') return (enc?.runtimeState.rotaryPos ?? 0) - offset;
        if (method === 'write') {
          const target = Math.trunc(this.asNumber(args[0]));
          inst.meta.offset = (enc?.runtimeState.rotaryPos ?? 0) - target;
          return target;
        }
        return 0;
      }
      case 'Adafruit_MPU6050': {
        const mpu = this.bridge.getComponents().find((c) => c.defId === 'mpu6050');
        const ack = Boolean(mpu);
        if (method === 'begin') {
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x68',
            deviceName: 'MPU6050',
            registerHex: '0x75',
            registerName: 'WHO_AM_I',
            txBytes: [0x75],
            rxBytes: ack ? [0x68] : [],
            ack,
            clockHz: 400000,
            summary: ack ? 'WHO_AM_I = 0x68 (MPU6050 ready)' : 'NACK (No MPU6050)',
          });
          if (ack) {
            this.emitBusFrame({
              protocol: 'I2C',
              direction: 'W',
              addressHex: '0x68',
              deviceName: 'MPU6050',
              registerHex: '0x6B',
              registerName: 'PWR_MGMT_1',
              txBytes: [0x6b, 0x00],
              rxBytes: [],
              ack: true,
              clockHz: 400000,
              summary: 'Wake up IMU (CLKSEL=0)',
            });
          }
          return ack;
        }
        if (method === 'getEvent') {
          const rx = this.readVirtualI2cRegisters(0x68, 0x3b, 14);
          this.emitBusFrame({
            protocol: 'I2C',
            direction: 'R',
            addressHex: '0x68',
            deviceName: 'MPU6050',
            registerHex: '0x3B',
            registerName: 'ACCEL_XOUT_H..GYRO_Z',
            txBytes: [0x3b],
            rxBytes: rx,
            ack: true,
            clockHz: 400000,
            summary: 'Burst read 14B Accel/Temp/Gyro',
          });
          return 1;
        }
        return 0;
      }
      case 'NewPing': {
        const us = this.bridge.getComponents().find((c) => c.defId === 'hcsr04');
        return method === 'ping_cm' ? us?.runtimeState.distanceCm ?? us?.params.distanceCm ?? 42 : 0;
      }
      case 'MFRC522': {
        const rfid = this.bridge.getComponents().find((c) => c.defId === 'rfid_rc522');
        const present = Boolean(rfid?.runtimeState.rfidPresent);
        const ssPin = this.bridge.board.spi.ss;
        if (method === 'PCD_Init') {
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'WR',
            addressHex: `SS:${ssPin}`,
            deviceName: 'MFRC522',
            registerHex: '0x37',
            registerName: 'VersionReg',
            txBytes: [(0x37 << 1) | 0x80, 0x00],
            rxBytes: [0x00, 0x92],
            ack: true,
            clockHz: 4000000,
            summary: 'PCD_Init VersionReg=0x92 (v2.0)',
          });
          return 0;
        }
        if (method === 'PICC_IsNewCardPresent') {
          const detected = present && !this.rfidConsumeLatch;
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'WR',
            addressHex: `SS:${ssPin}`,
            deviceName: 'MFRC522',
            registerHex: '0x04',
            registerName: 'ComIrqReg',
            txBytes: [(0x04 << 1) | 0x80, 0x00],
            rxBytes: [0x00, detected ? 0x30 : 0x00],
            ack: true,
            clockHz: 4000000,
            summary: detected ? 'REQA Tag Present (RxIRq)' : 'REQA Poll (No Tag)',
          });
          return detected;
        }
        if (method === 'PICC_ReadCardSerial') {
          const uidStr = String(rfid?.runtimeState.rfidUid ?? rfid?.params.uid ?? 'A3 B4 19 0F');
          const uidBytes = uidStr
            .split(/[\s:,-]+/)
            .map((h) => parseInt(h, 16))
            .filter((n) => Number.isFinite(n));
          if (present) {
            this.rfidConsumeLatch = true;
            this.emitBusFrame({
              protocol: 'SPI',
              direction: 'R',
              addressHex: `SS:${ssPin}`,
              deviceName: 'MFRC522',
              registerHex: '0x09',
              registerName: 'FIFODataReg',
              txBytes: [(0x09 << 1) | 0x80],
              rxBytes: uidBytes.length > 0 ? uidBytes : [0xa3, 0xb4, 0x19, 0x0f],
              ack: true,
              clockHz: 4000000,
              summary: `UID Read: ${uidStr}`,
            });
            return true;
          }
          this.rfidConsumeLatch = false;
          return false;
        }
        if (method === 'getUidString') return rfid?.runtimeState.rfidUid ?? rfid?.params.uid ?? 'A3 B4 19 0F';
        return 0;
      }
      case 'Keypad': {
        const kp = this.bridge.getComponents().find((c) => c.defId === 'keypad_4x4');
        return method === 'getKey' ? kp?.runtimeState.activeKey ?? 0 : 0;
      }
      case 'IRrecv': {
        const ir = this.bridge.getComponents().find((c) => c.defId === 'ir_vs1838b');
        if (method === 'decode') {
          const code = ir?.runtimeState.irCode ?? '';
          if (!code || inst.meta.irConsumed === code) return false;
          inst.meta.lastCode = code;
          return true;
        }
        if (method === 'resume') {
          inst.meta.irConsumed = inst.meta.lastCode ?? ir?.runtimeState.irCode ?? '';
          return 0;
        }
        return 0;
      }
      case 'WiFiClass': {
        if (method === 'mode') {
          const m = this.asNumber(args[0]);
          const wifiMode = m === 2 ? 'AP' : m === 3 ? 'AP_STA' : 'STA';
          this.bridge.onWirelessEvent?.({
            wifiMode,
            packet: { protocol: 'WIFI', direction: 'SYS', topicOrPeer: 'WiFi.mode', payload: `Mode=${wifiMode} (Virtual RF)` },
          });
          return 0;
        }
        if (method === 'begin') {
          const ssid = this.asArduinoString(args[0]) || 'MicroControlSim-Lab';
          inst.meta.connected = true;
          inst.meta.ssid = ssid;
          inst.meta.ip = '192.168.4.102';
          this.bridge.onWirelessEvent?.({
            wifiMode: 'STA',
            wifiSsid: ssid,
            wifiIp: '192.168.4.102',
            wifiConnected: true,
            packet: { protocol: 'WIFI', direction: 'SYS', topicOrPeer: ssid, payload: 'Connected (Simulated) IP=192.168.4.102' },
          });
          return 3;
        }
        if (method === 'softAP') {
          const ssid = this.asArduinoString(args[0]) || 'ESP32-Sim-AP';
          inst.meta.ssid = ssid;
          this.bridge.onWirelessEvent?.({
            wifiMode: 'AP',
            wifiSsid: ssid,
            wifiIp: '192.168.4.1',
            wifiConnected: true,
            packet: { protocol: 'WIFI', direction: 'SYS', topicOrPeer: ssid, payload: 'SoftAP started @ 192.168.4.1 (Virtual)' },
          });
          return true;
        }
        if (method === 'status') return inst.meta.connected ? 3 : 0;
        if (method === 'localIP') return String(inst.meta.ip ?? '192.168.4.102');
        if (method === 'SSID') return String(inst.meta.ssid ?? 'StudioSim_WiFi');
        if (method === 'RSSI') return inst.meta.connected ? -46 : -100;
        return 0;
      }
      case 'PubSubClient': {
        if (method === 'setServer') {
          const broker = `${this.asArduinoString(args[0])}:${this.asNumber(args[1]) || 1883}`;
          inst.meta.broker = broker;
          this.bridge.onWirelessEvent?.({ mqttBroker: broker });
          return 0;
        }
        if (method === 'setCallback') {
          const cbName = isFnRef(args[0]) ? args[0].name : this.asArduinoString(args[0]);
          if (cbName && !this.mqttCallbacks.includes(cbName)) {
            this.mqttCallbacks.push(cbName);
          }
          inst.meta.cbName = cbName;
          return 0;
        }
        if (method === 'connect') {
          const cid = this.asArduinoString(args[0]) || 'esp32-sim';
          inst.meta.connected = true;
          this.bridge.onWirelessEvent?.({
            mqttConnected: true,
            packet: { protocol: 'MQTT', direction: 'SYS', topicOrPeer: String(inst.meta.broker ?? 'broker'), payload: `CONNECT client=${cid}` },
          });
          return true;
        }
        if (method === 'connected') return Boolean(inst.meta.connected);
        if (method === 'publish') {
          const topic = this.asArduinoString(args[0]);
          const payload = this.asArduinoString(args[1]);
          this.bridge.onWirelessEvent?.({
            packet: { protocol: 'MQTT', direction: 'TX', topicOrPeer: topic, payload },
          });
          if (this.mqttSubTopics.has(topic) || this.mqttSubTopics.has('#')) {
            this.mqttRxQueue.push({ topic, payload });
          }
          return true;
        }
        if (method === 'subscribe') {
          const topic = this.asArduinoString(args[0]);
          this.mqttSubTopics.add(topic);
          this.bridge.onWirelessEvent?.({
            mqttSubscribe: topic,
            packet: { protocol: 'MQTT', direction: 'SYS', topicOrPeer: topic, payload: `SUBSCRIBE ${topic}` },
          });
          return true;
        }
        if (method === 'loop') {
          const cbName = String(inst.meta.cbName ?? this.mqttCallbacks[0] ?? '');
          const cbFn = cbName ? this.functions.get(cbName) : undefined;
          while (this.mqttRxQueue.length > 0 && cbFn) {
            const msg = this.mqttRxQueue.shift()!;
            const fnScope = new Map<string, unknown>();
            if (cbFn.params[0]) fnScope.set(cbFn.params[0].name, msg.topic);
            if (cbFn.params[1]) {
              fnScope.set(
                cbFn.params[1].name,
                Array.from(msg.payload).map((ch) => ch.charCodeAt(0) & 0xff)
              );
            }
            if (cbFn.params[2]) fnScope.set(cbFn.params[2].name, msg.payload.length);
            try {
              yield* this.execBlock(cbFn.body, [this.globalEnv, fnScope]);
            } catch (sig) {
              if (!(sig instanceof ReturnSignal)) throw sig;
            }
          }
          return true;
        }
        return 0;
      }
      case 'HTTPClient': {
        if (method === 'begin') {
          inst.meta.url = this.asArduinoString(args[0]);
          return true;
        }
        if (method === 'GET' || method === 'POST') {
          const url = String(inst.meta.url ?? 'http://virtual.local/api');
          const body = method === 'POST' ? this.asArduinoString(args[0]) : 'GET';
          this.bridge.onWirelessEvent?.({
            packet: { protocol: 'HTTP', direction: 'TX', topicOrPeer: url, payload: `${method} ${body} -> 200 OK (Simulated)` },
          });
          return 200;
        }
        if (method === 'getString') return '{"status":"ok","simulated":true}';
        return 0;
      }
      case 'WebServer':
      case 'ESP8266WebServer': {
        if (method === 'begin') {
          const port = Math.trunc(this.asNumber(args[0] ?? 80)) || 80;
          inst.meta.port = port;
          this.bridge.onWirelessEvent?.({
            httpServerPort: port,
            httpRoutes: Object.keys(this.httpRoutes),
            packet: { protocol: 'HTTP', direction: 'SYS', topicOrPeer: `:${port}`, payload: `HTTP WebServer listening on port ${port}` },
          });
          return 0;
        }
        if (method === 'on') {
          const path = this.asArduinoString(args[0]) || '/';
          const fnName = isFnRef(args[1]) ? args[1].name : this.asArduinoString(args[1]);
          if (fnName) this.httpRoutes[path] = fnName;
          this.bridge.onWirelessEvent?.({ httpRoutes: Object.keys(this.httpRoutes) });
          return 0;
        }
        if (method === 'send') {
          const code = Math.trunc(this.asNumber(args[0] ?? 200));
          const mime = this.asArduinoString(args[1] ?? 'text/plain');
          const body = this.asArduinoString(args[2] ?? '');
          this.currentHttpResponse = { code, mime, body };
          this.bridge.onWirelessEvent?.({
            packet: { protocol: 'HTTP', direction: 'TX', topicOrPeer: `${code} ${mime}`, payload: body.slice(0, 140) },
          });
          return 0;
        }
        if (method === 'handleClient') {
          while (this.httpRequestQueue.length > 0) {
            const req = this.httpRequestQueue.shift()!;
            const handlerName = this.httpRoutes[req.path];
            const fn = handlerName ? this.functions.get(handlerName) : undefined;
            if (fn) {
              this.currentHttpResponse = null;
              try {
                yield* this.execBlock(fn.body, [this.globalEnv, new Map()]);
              } catch (sig) {
                if (!(sig instanceof ReturnSignal)) throw sig;
              }
            }
          }
          return 0;
        }
        if (method === 'arg') return '';
        return 0;
      }
      case 'WiFiServer': {
        if (method === 'begin') {
          this.bridge.onWirelessEvent?.({
            httpServerPort: Math.trunc(this.asNumber(inst.pins[0] ?? 80)) || 80,
            packet: { protocol: 'TCP', direction: 'SYS', topicOrPeer: 'WiFiServer', payload: 'TCP Server Started' },
          });
          return 0;
        }
        if (method === 'available') {
          const cl = this.makeObj('WiFiClient', []);
          cl.meta.connected = this.httpRequestQueue.length > 0;
          return cl;
        }
        return 0;
      }
      case 'WiFiClient': {
        if (method === 'connected') return Boolean(inst.meta.connected ?? true);
        if (method === 'available') return this.httpRequestQueue.length > 0 ? 1 : 0;
        if (method === 'readStringUntil') {
          const req = this.httpRequestQueue.shift();
          return req ? `${req.method} ${req.path} HTTP/1.1` : '';
        }
        if (method === 'print' || method === 'println') {
          const msg = this.asArduinoString(args[0]);
          if (msg) {
            this.bridge.onWirelessEvent?.({
              packet: { protocol: 'TCP', direction: 'TX', topicOrPeer: 'WiFiClient', payload: msg.slice(0, 120) },
            });
          }
          return msg.length;
        }
        if (method === 'stop') {
          inst.meta.connected = false;
          return 0;
        }
        return 0;
      }
      case 'WiFiUDP': {
        if (method === 'begin') return 1;
        if (method === 'beginPacket') {
          inst.meta.udpPeer = `${this.asArduinoString(args[0])}:${this.asNumber(args[1]) || 8888}`;
          inst.meta.udpBuf = '';
          return 1;
        }
        if (method === 'print' || method === 'println' || method === 'write') {
          inst.meta.udpBuf = `${String(inst.meta.udpBuf ?? '')}${this.asArduinoString(args[0])}`;
          return 1;
        }
        if (method === 'endPacket') {
          this.bridge.onWirelessEvent?.({
            packet: { protocol: 'UDP', direction: 'TX', topicOrPeer: String(inst.meta.udpPeer ?? '255.255.255.255:8888'), payload: String(inst.meta.udpBuf ?? '') },
          });
          return 1;
        }
        return 0;
      }
      case 'LoRaClass': {
        const ssPin = inst.pins[0] ?? this.bridge.board.spi.ss;
        if (method === 'setPins') {
          inst.pins = args.map((a) => this.asPinString(a));
          return 0;
        }
        if (method === 'begin') {
          const hz = this.asNumber(args[0] ?? 433e6);
          const mhz = hz > 1e6 ? Math.round(hz / 1e6) : hz;
          this.loraState.freqMhz = mhz || 433;
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'INIT',
            addressHex: `NSS:${ssPin}`,
            deviceName: 'SX1278 LoRa',
            registerHex: '0x42',
            registerName: 'RegVersion',
            txBytes: [0x42, 0x00],
            rxBytes: [0x00, 0x12],
            ack: true,
            clockHz: 4000000,
            summary: `SX1278 RegVersion=0x12 @ ${this.loraState.freqMhz} MHz`,
          });
          return 1;
        }
        if (method === 'beginPacket') {
          inst.meta.txBuf = '';
          return 1;
        }
        if (method === 'print' || method === 'println' || method === 'write') {
          const s = typeof args[0] === 'number' && method === 'write'
            ? String.fromCharCode(Math.trunc(args[0]) & 0xff)
            : this.asArduinoString(args[0]) + (method === 'println' ? '\n' : '');
          inst.meta.txBuf = `${String(inst.meta.txBuf ?? '')}${s}`;
          return s.length;
        }
        if (method === 'endPacket') {
          const payload = String(inst.meta.txBuf ?? '');
          this.loraState.lastPacket = payload;
          this.loraState.txCount += 1;
          this.loraState.txPulseUntilMs = this.simTimeMs + 900;
          const bytes = Array.from(payload.slice(0, 16)).map((ch) => ch.charCodeAt(0) & 0xff);
          this.emitBusFrame({
            protocol: 'SPI',
            direction: 'W',
            addressHex: `NSS:${ssPin}`,
            deviceName: 'SX1278 LoRa',
            registerHex: '0x00',
            registerName: 'RegFifo (TX)',
            txBytes: bytes,
            rxBytes: [],
            ack: true,
            clockHz: 4000000,
            summary: `LoRa TX ${payload.length}B @ ${this.loraState.freqMhz}MHz: "${payload.slice(0, 28)}"`,
          });
          this.bridge.onWirelessEvent?.({
            packet: {
              protocol: 'LORA',
              direction: 'TX',
              topicOrPeer: `${this.loraState.freqMhz}MHz SF7`,
              payload,
            },
          });
          return 1;
        }
        if (method === 'parsePacket') {
          if (this.loraRxQueue.length > 0) {
            const next = this.loraRxQueue.shift()!;
            this.loraActiveRxPacket = next.payload;
            this.loraActiveRxRssi = next.rssi;
            return next.payload.length;
          }
          this.loraActiveRxPacket = '';
          return 0;
        }
        if (method === 'available') return this.loraActiveRxPacket.length;
        if (method === 'read') {
          if (!this.loraActiveRxPacket) return -1;
          const ch = this.loraActiveRxPacket.charCodeAt(0);
          this.loraActiveRxPacket = this.loraActiveRxPacket.slice(1);
          return ch;
        }
        if (method === 'readString') {
          const out = this.loraActiveRxPacket;
          this.loraActiveRxPacket = '';
          return out;
        }
        if (method === 'packetRssi' || method === 'rssi') return this.loraActiveRxRssi;
        return 0;
      }
      case 'SoftwareSerial':
      case 'HardwareSerial': {
        const hasGsm = this.bridge.getComponents().some((c) => c.defId === 'gsm_sim800l');
        const hasBt = this.bridge.getComponents().some((c) => c.defId === 'bluetooth_hc05');
        const processAtText = (chunk: string) => {
          this.gsmRxBuffer = this.gsmRxBuffer || '';
          const lines = chunk.split(/\r?\n/);
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line && !this.gsmAwaitingSmsBody) continue;
            if (this.gsmAwaitingSmsBody) {
              const ctrlZIdx = rawLine.indexOf('\x1a');
              const bodyPart = ctrlZIdx >= 0 ? rawLine.slice(0, ctrlZIdx) : rawLine;
              this.gsmState.lastSms = `${this.gsmPendingPhone}: ${bodyPart}`;
              if (ctrlZIdx >= 0) {
                this.gsmAwaitingSmsBody = false;
                this.gsmState.txPulseUntilMs = this.simTimeMs + 1400;
                this.gsmRxBuffer += `\r\n+CMGS: 1\r\nOK\r\n`;
                this.bridge.onWirelessEvent?.({
                  packet: {
                    protocol: 'GSM',
                    direction: 'TX',
                    topicOrPeer: this.gsmPendingPhone || this.gsmState.phoneNumber,
                    payload: `SMS: ${this.gsmState.lastSms}`,
                  },
                });
              }
              continue;
            }
            const upper = line.toUpperCase();
            if (upper === 'AT') {
              this.gsmState.modemReady = true;
              this.gsmRxBuffer += 'OK\r\n';
            } else if (upper.startsWith('AT+CSQ')) {
              this.gsmRxBuffer += `+CSQ: ${this.gsmState.rssi},0\r\nOK\r\n`;
            } else if (upper.startsWith('AT+CREG')) {
              this.gsmRxBuffer += `+CREG: 0,${this.gsmState.registered ? 1 : 0}\r\nOK\r\n`;
            } else if (upper.startsWith('AT+CMGF')) {
              this.gsmRxBuffer += 'OK\r\n';
            } else if (upper.startsWith('AT+CMGS=')) {
              const m = line.match(/AT\+CMGS="([^"]+)"/i);
              this.gsmPendingPhone = m ? m[1] : this.gsmState.phoneNumber;
              this.gsmState.phoneNumber = this.gsmPendingPhone;
              this.gsmAwaitingSmsBody = true;
              this.gsmRxBuffer += '> ';
            } else if (upper.startsWith('AT+')) {
              this.gsmRxBuffer += 'OK\r\n';
            } else if (hasBt) {
              this.bridge.onWirelessEvent?.({
                packet: { protocol: 'BT_CLASSIC', direction: 'TX', topicOrPeer: 'HC-05 UART', payload: line },
              });
            }
          }
        };
        if (method === 'begin') {
          this.gsmState.modemReady = true;
          return 0;
        }
        if (method === 'print' || method === 'println') {
          const txt = this.asArduinoString(args[0]) + (method === 'println' ? '\n' : '');
          if (hasGsm || txt.toUpperCase().includes('AT')) {
            processAtText(txt);
          } else if (hasBt) {
            this.bridge.onWirelessEvent?.({
              packet: { protocol: 'BT_CLASSIC', direction: 'TX', topicOrPeer: 'HC-05', payload: txt.trim() },
            });
          }
          return txt.length;
        }
        if (method === 'write') {
          const code = typeof args[0] === 'number' ? Math.trunc(args[0]) : 0;
          const ch = typeof args[0] === 'string' ? args[0] : String.fromCharCode(code & 0xff);
          if (code === 26 || ch === '\x1a') {
            if (this.gsmAwaitingSmsBody) {
              this.gsmAwaitingSmsBody = false;
              this.gsmState.txPulseUntilMs = this.simTimeMs + 1400;
              this.gsmRxBuffer += `\r\n+CMGS: 1\r\nOK\r\n`;
              this.bridge.onWirelessEvent?.({
                packet: {
                  protocol: 'GSM',
                  direction: 'TX',
                  topicOrPeer: this.gsmPendingPhone || this.gsmState.phoneNumber,
                  payload: `SMS: ${this.gsmState.lastSms}`,
                },
              });
            }
          } else if (hasGsm) {
            processAtText(ch);
          }
          return 1;
        }
        if (method === 'available') return this.gsmRxBuffer.length;
        if (method === 'read') {
          if (!this.gsmRxBuffer) return -1;
          const code = this.gsmRxBuffer.charCodeAt(0);
          this.gsmRxBuffer = this.gsmRxBuffer.slice(1);
          return code;
        }
        if (method === 'readString') {
          const out = this.gsmRxBuffer;
          this.gsmRxBuffer = '';
          return out;
        }
        return 0;
      }
      case 'BluetoothSerial': {
        if (method === 'begin') {
          const devName = this.asArduinoString(args[0]) || 'ESP32_BT_Sim';
          this.bridge.onWirelessEvent?.({
            btClassicConnected: true,
            btPairedPeer: devName,
            packet: { protocol: 'BT_CLASSIC', direction: 'SYS', topicOrPeer: devName, payload: 'SPP Paired (Simulated)' },
          });
          return true;
        }
        if (method === 'println' || method === 'print') {
          const msg = this.asArduinoString(args[0]);
          this.bridge.onWirelessEvent?.({
            packet: { protocol: 'BT_CLASSIC', direction: 'TX', topicOrPeer: 'SPP', payload: msg },
          });
          return msg.length;
        }
        if (method === 'available') return this.btRxQueue.length;
        if (method === 'read') return this.btRxQueue.length > 0 ? this.btRxQueue.shift()! : -1;
        return 0;
      }
      case 'BLEDeviceClass': {
        if (method === 'init') {
          const name = this.asArduinoString(args[0]) || 'ESP32_BLE_Sim';
          inst.meta.name = name;
          this.bridge.onWirelessEvent?.({
            bleEnabled: true,
            bleDeviceName: name,
            packet: { protocol: 'BLE', direction: 'SYS', topicOrPeer: name, payload: 'BLE Stack Initialized (Simulated)' },
          });
          return 0;
        }
        if (method === 'getAdvertising') {
          const adv = this.makeObj('BLEAdvertising', []);
          adv.meta.name = inst.meta.name ?? 'ESP32_BLE_Sim';
          return adv;
        }
        if (method === 'createServer') {
          const srv = this.makeObj('BLEServer', []);
          srv.meta.name = inst.meta.name ?? 'ESP32_BLE_Sim';
          return srv;
        }
        if (method === 'startAdvertising') {
          const name = String(inst.meta.name ?? 'ESP32_BLE_Sim');
          this.bridge.onWirelessEvent?.({
            bleEnabled: true,
            bleDeviceName: name,
            packet: { protocol: 'BLE', direction: 'TX', topicOrPeer: name, payload: 'BLE Beacon Advertising Started' },
          });
          return 0;
        }
        return 0;
      }
      case 'BLEAdvertising': {
        if (method === 'start') {
          const name = String(inst.meta.name ?? 'ESP32_BLE_Sim');
          const uuid = String(inst.meta.uuid ?? '');
          this.bridge.onWirelessEvent?.({
            bleEnabled: true,
            bleDeviceName: name,
            packet: {
              protocol: 'BLE',
              direction: 'TX',
              topicOrPeer: name,
              payload: uuid ? `Advertising Beacon UUID=${uuid}` : 'GATT Beacon Advertising Active',
            },
          });
          return 0;
        }
        if (method === 'addServiceUUID') {
          inst.meta.uuid = this.asArduinoString(args[0]);
          return 0;
        }
        if (method === 'stop') {
          this.bridge.onWirelessEvent?.({
            bleEnabled: false,
            packet: { protocol: 'BLE', direction: 'SYS', topicOrPeer: String(inst.meta.name ?? 'BLE'), payload: 'Advertising Stopped' },
          });
          return 0;
        }
        return 0;
      }
      case 'BLEServer': {
        if (method === 'createService') {
          const svc = this.makeObj('BLEService', []);
          svc.meta.uuid = this.asArduinoString(args[0]);
          return svc;
        }
        if (method === 'getAdvertising') {
          const adv = this.makeObj('BLEAdvertising', []);
          adv.meta.name = inst.meta.name ?? 'ESP32_BLE_Sim';
          return adv;
        }
        return 0;
      }
      case 'BLEService': {
        if (method === 'createCharacteristic') {
          const ch = this.makeObj('BLECharacteristic', []);
          ch.meta.uuid = this.asArduinoString(args[0]);
          return ch;
        }
        return 0;
      }
      case 'BLECharacteristic': {
        if (method === 'setValue' || method === 'notify') {
          const val = method === 'setValue' ? this.asArduinoString(args[0]) : String(inst.meta.val ?? '');
          if (method === 'setValue') inst.meta.val = val;
          this.bridge.onWirelessEvent?.({
            packet: {
              protocol: 'BLE',
              direction: 'TX',
              topicOrPeer: String(inst.meta.uuid ?? 'GATT'),
              payload: val || 'GATT Notify',
            },
          });
          return 0;
        }
        return 0;
      }
      case 'BLEBeacon':
      case 'BLEAdvertisementData':
        return 0;
      case 'EEPROMClass': {
        const mem = (inst.meta.bytes as Record<number, number> | undefined) ?? {};
        inst.meta.bytes = mem;
        if (method === 'begin') {
          inst.meta.size = Math.max(64, Math.min(4096, Math.trunc(this.asNumber(args[0] ?? 512))));
          return true;
        }
        if (method === 'read') {
          const addr = Math.max(0, Math.trunc(this.asNumber(args[0])));
          return mem[addr] ?? 0;
        }
        if (method === 'write' || method === 'update') {
          const addr = Math.max(0, Math.trunc(this.asNumber(args[0])));
          const val = Math.trunc(this.asNumber(args[1])) & 0xff;
          mem[addr] = val;
          return 0;
        }
        if (method === 'commit') return true;
        if (method === 'length') return Number(inst.meta.size ?? 512);
        return 0;
      }
      case 'Preferences': {
        const ns = String(inst.meta.ns ?? 'default');
        const store = (this.globalEnv.get(`__nvs_${ns}`) as Record<string, unknown> | undefined) ?? {};
        if (method === 'begin') {
          const nextNs = this.asArduinoString(args[0]) || 'default';
          inst.meta.ns = nextNs;
          if (!this.globalEnv.has(`__nvs_${nextNs}`)) {
            this.globalEnv.set(`__nvs_${nextNs}`, {});
          }
          return true;
        }
        if (method === 'clear') {
          this.globalEnv.set(`__nvs_${ns}`, {});
          return true;
        }
        if (method === 'putInt' || method === 'putFloat' || method === 'putString') {
          const k = this.asArduinoString(args[0]);
          store[k] = method === 'putString' ? this.asArduinoString(args[1]) : this.asNumber(args[1]);
          this.globalEnv.set(`__nvs_${ns}`, store);
          return 1;
        }
        if (method === 'getInt' || method === 'getFloat') {
          const k = this.asArduinoString(args[0]);
          return typeof store[k] === 'number' ? store[k] : this.asNumber(args[1] ?? 0);
        }
        if (method === 'getString') {
          const k = this.asArduinoString(args[0]);
          return typeof store[k] === 'string' ? store[k] : this.asArduinoString(args[1] ?? '');
        }
        return 0;
      }
      case 'Stepper':
      case 'AccelStepper': {
        const pos = Number(inst.meta.pos ?? 0);
        const target = Number(inst.meta.target ?? pos);
        if (method === 'setSpeed' || method === 'setMaxSpeed' || method === 'setAcceleration') {
          inst.meta[method] = this.asNumber(args[0]);
          return 0;
        }
        if (method === 'step') {
          const delta = Math.trunc(this.asNumber(args[0]));
          inst.meta.pos = pos + delta;
          inst.meta.target = pos + delta;
          const pin0 = inst.pins[1] || inst.pins[0];
          if (pin0) this.servoAnglesByPin[pin0] = Math.abs(Math.trunc(pos + delta) % 360);
          return 0;
        }
        if (method === 'moveTo') {
          inst.meta.target = Math.trunc(this.asNumber(args[0]));
          return 0;
        }
        if (method === 'move') {
          inst.meta.target = pos + Math.trunc(this.asNumber(args[0]));
          return 0;
        }
        if (method === 'distanceToGo') return target - pos;
        if (method === 'currentPosition') return pos;
        if (method === 'run' || method === 'runSpeed') {
          if (pos === target) return false;
          const next = pos < target ? pos + 1 : pos - 1;
          inst.meta.pos = next;
          const stepPin = inst.pins[1] || inst.pins[0];
          if (stepPin) this.servoAnglesByPin[stepPin] = Math.abs(next % 360);
          return next !== target;
        }
        return 0;
      }
      case 'PID': {
        if (method === 'SetMode' || method === 'SetOutputLimits' || method === 'SetTunings') {
          return 0;
        }
        if (method === 'Compute') {
          return true;
        }
        return 0;
      }
      case 'Adafruit_BMP280': {
        const bmp = this.bridge.getComponents().find((c) => c.defId === 'auto_bmp280' || c.defId === 'bme280');
        if (method === 'begin') return true;
        if (method === 'readTemperature') return bmp?.runtimeState.temperatureC ?? bmp?.params.temperatureC ?? 27.2;
        if (method === 'readPressure') return (bmp?.runtimeState.pressureHpa ?? bmp?.params.pressureHpa ?? 1013.2) * 100;
        if (method === 'readAltitude') {
          const p = bmp?.runtimeState.pressureHpa ?? bmp?.params.pressureHpa ?? 1013.2;
          return Math.round((44330 * (1 - Math.pow(p / 1013.25, 0.1903))) * 10) / 10;
        }
        return 0;
      }
      case 'Adafruit_SHT31': {
        const sht = this.bridge.getComponents().find(
          (c) => c.defId === 'auto_sht31' || c.defId === 'dht11' || c.defId === 'dht22' || c.defId === 'bme280'
        );
        if (method === 'begin') return true;
        if (method === 'readTemperature') return sht?.runtimeState.temperatureC ?? sht?.params.temperatureC ?? 26.8;
        if (method === 'readHumidity') return sht?.runtimeState.humidityPct ?? sht?.params.humidityPct ?? 62.0;
        return 0;
      }
      case 'Adafruit_VL53L0X': {
        const tof = this.bridge.getComponents().find((c) => c.defId === 'auto_vl53l0x' || c.defId === 'hcsr04');
        if (method === 'begin') return true;
        if (method === 'readRange' || method === 'rangingTest') {
          return Math.round((tof?.runtimeState.distanceCm ?? tof?.params.distanceCm ?? 35) * 10);
        }
        return 0;
      }
      case 'HX711': {
        const hx = this.bridge.getComponents().find((c) => c.defId === 'auto_hx711');
        if (method === 'begin' || method === 'set_scale') return 0;
        if (method === 'tare') {
          inst.meta.tare = hx?.runtimeState.weightGrams ?? Number(hx?.params.weightGrams ?? 0);
          return 0;
        }
        if (method === 'is_ready') return true;
        if (method === 'get_units' || method === 'get_value') {
          const rawW = hx?.runtimeState.weightGrams ?? Number(hx?.params.weightGrams ?? 125.4);
          return Math.round((rawW - Number(inst.meta.tare ?? 0)) * 10) / 10;
        }
        return 0;
      }
      case 'Adafruit_ADS1115':
      case 'Adafruit_ADS1015': {
        const ads = this.bridge.getComponents().find((c) => c.defId === 'auto_ads1115');
        if (method === 'begin') return true;
        const volts = ads?.runtimeState.adcVolts ?? Number(ads?.params.adcVolts ?? 1.65);
        if (method === 'readADC_SingleEnded') {
          const scale = inst.className === 'Adafruit_ADS1015' ? 2047 / 6.144 : 32767 / 6.144;
          return Math.round(volts * scale);
        }
        if (method === 'computeVolts') return volts;
        return 0;
      }
      case 'Adafruit_INA219': {
        const ina = this.bridge.getComponents().find((c) => c.defId === 'auto_ina219');
        if (method === 'begin') return true;
        const busV = ina?.runtimeState.busVoltageV ?? Number(ina?.params.busVoltageV ?? 12.1);
        const curMa = ina?.runtimeState.currentSensorMa ?? Number(ina?.params.currentSensorMa ?? 420);
        if (method === 'getBusVoltage_V') return busV;
        if (method === 'getShuntVoltage_mV') return Math.round(curMa * 0.1 * 100) / 100;
        if (method === 'getCurrent_mA') return curMa;
        if (method === 'getPower_mW') return Math.round(busV * curMa);
        return 0;
      }
      case 'Adafruit_PN532':
      case 'MCP_CAN':
      case 'Audio': {
        if ((method === 'begin' || method === 'setPinout') && !inst.meta.hwWarned) {
          inst.meta.hwWarned = true;
          this.bridge.onSerialPrint(
            `[Simulator Notice] ${inst.className} memerlukan modul perkakasan sebenar (${inst.className === 'Audio' ? 'I2S DAC/SD' : inst.className === 'MCP_CAN' ? 'CAN MCP2515' : 'NFC PN532 RF'}).\n`,
            true
          );
        }
        return false;
      }
      default:
        return 0;
    }
  }

  private extractByteArray(arg: unknown): number[] {
    if (isSlicePointer(arg)) {
      return arg.arr.slice(arg.offset).map((v) => Math.trunc(this.asNumber(v)));
    }
    if (Array.isArray(arg)) {
      return arg.map((v) => Math.trunc(this.asNumber(v)));
    }
    return [];
  }

  private *execInstanceBlock(
    statements: ASTNode[],
    inst: ArduinoObjectInstance,
    cls: ClassDefPayload,
    baseScopes: Map<string, unknown>[]
  ): Generator<void, void, unknown> {
    const fieldScope = new Map<string, unknown>();
    fieldScope.set('this', inst);
    for (const f of cls.fields) {
      fieldScope.set(f.name, inst.meta[f.name] ?? 0);
    }
    for (const [k, v] of Object.entries(inst.meta)) {
      if (!fieldScope.has(k)) fieldScope.set(k, v);
    }
    const scopes = [...baseScopes, fieldScope];
    this.activeInstanceStack.push({ inst, cls, fieldScope });
    try {
      yield* this.execBlock(statements, scopes);
    } finally {
      this.activeInstanceStack.pop();
      for (const [k, v] of fieldScope.entries()) {
        if (k !== 'this') {
          inst.meta[k] = v;
        }
      }
    }
  }

  private isTruthy(v: unknown): boolean {
    if (v === null || v === undefined) return false;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') return v.length > 0;
    return true;
  }

  private asNumber(v: unknown): number {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const n = Number(v);
      return Number.isNaN(n) ? 0 : n;
    }
    return 0;
  }

  private asArduinoString(v: unknown): string {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'boolean') return v ? '1' : '0';
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
    return String(v);
  }

  private asPinString(v: unknown): string {
    if (v === null || v === undefined) return '0';
    if (typeof v === 'number') return String(Math.trunc(v));
    return String(v);
  }

  private valuesEqual(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (typeof a === 'number' && typeof b === 'number') return a === b;
    if (typeof a === 'boolean' && typeof b === 'number') return (a ? 1 : 0) === b;
    if (typeof a === 'number' && typeof b === 'boolean') return a === (b ? 1 : 0);
    if (typeof a === 'number' && typeof b === 'string' && b.length === 1) {
      return a === b.charCodeAt(0);
    }
    if (typeof a === 'string' && a.length === 1 && typeof b === 'number') {
      return a.charCodeAt(0) === b;
    }
    return false;
  }
}
