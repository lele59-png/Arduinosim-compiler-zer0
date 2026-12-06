import type { ASTNode, CompiledProgramPayload } from '../compiler/arduinoCompiler';
import type { BoardDefinition, PlacedComponent, WirelessPacket } from '../types/models';
import type { BuzzerState, LcdDisplayState } from './componentBehavior';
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

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {
  constructor(public value: unknown) {}
}

function isArduinoObject(v: unknown): v is ArduinoObjectInstance {
  return Boolean(v && typeof v === 'object' && (v as ArduinoObjectInstance).__isArduinoObj);
}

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
  lcdParallelState: LcdDisplayState = { lines: ['', ''], backlight: false };
  oledLines: string[] = [];
  neopixelRgb: [number, number, number] = [0, 0, 0];

  private ast: Extract<ASTNode, { kind: 'Program' }>;
  private defines: Record<string, string>;
  private language: 'cpp' | 'micropython';
  private globalEnv = new Map<string, unknown>();
  private functions = new Map<string, Extract<ASTNode, { kind: 'FuncDecl' }>>();
  private activeIter: Generator<void, void, unknown> | null = null;
  private waitUntilMs = 0;
  private serialLineBuffer = '';
  private oledCursorRow = 0;
  private rfidConsumeLatch = false;
  private btRxQueue: number[] = [];
  private ledcChannelPins: Record<number, { pin: string; maxDuty: number }> = {};

  constructor(payload: CompiledProgramPayload, private bridge: SimulatorHardwareBridge) {
    this.ast = payload.ast;
    this.defines = payload.defines;
    this.language = payload.language;
    this.reset();
  }

  reset(): void {
    this.simTimeMs = 0;
    this.waitUntilMs = 0;
    this.setupDone = false;
    this.currentLine = 1;
    this.serialLineBuffer = '';
    this.oledCursorRow = 0;
    this.rfidConsumeLatch = false;
    this.btRxQueue = [];
    this.ledcChannelPins = {};
    this.pinStates = {};
    this.servoAnglesByPin = {};
    this.buzzerStateByPin = {};
    this.lcdI2cState = { lines: ['', ''], backlight: false };
    this.lcdParallelState = { lines: ['', ''], backlight: false };
    this.oledLines = [];
    this.neopixelRgb = [0, 0, 0];
    this.globalEnv.clear();
    this.functions.clear();

    // Standard Arduino constants
    this.globalEnv.set('HIGH', 1);
    this.globalEnv.set('LOW', 0);
    this.globalEnv.set('INPUT', 0);
    this.globalEnv.set('OUTPUT', 1);
    this.globalEnv.set('INPUT_PULLUP', 2);
    const lbNum = Number(this.bridge.board.ledBuiltin);
    this.globalEnv.set(
      'LED_BUILTIN',
      Number.isNaN(lbNum) ? this.bridge.board.ledBuiltin : lbNum
    );
    this.globalEnv.set('DHT11', 11);
    this.globalEnv.set('DHT22', 22);
    this.globalEnv.set('SSD1306_SWITCHCAPVCC', 2);
    this.globalEnv.set('WHITE', 1);
    this.globalEnv.set('WL_CONNECTED', 3);
    this.globalEnv.set('WIFI_STA', 1);
    this.globalEnv.set('WIFI_AP', 2);
    this.globalEnv.set('WIFI_AP_STA', 3);

    // Built-in virtual library objects usable without explicit var decls
    this.globalEnv.set('WiFi', this.makeObj('WiFiClass', []));
    this.globalEnv.set('BLEDevice', this.makeObj('BLEDeviceClass', []));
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

  tick(deltaMs: number): void {
    if (!this.activeIter || !this.running || this.paused) return;
    this.simTimeMs += deltaMs;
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
    if (node.ctorArgs) {
      const evaluatedArgs: unknown[] = [];
      for (const a of node.ctorArgs) {
        evaluatedArgs.push(yield* this.evalExpr(a, scopes));
      }
      const pins = evaluatedArgs.map((a) => this.asPinString(a));
      const cols = this.asNumber(evaluatedArgs[1]) > 0 ? Math.trunc(this.asNumber(evaluatedArgs[1])) : 16;
      const rows = this.asNumber(evaluatedArgs[2]) > 0 ? Math.trunc(this.asNumber(evaluatedArgs[2])) : 2;
      target.set(node.name, this.makeObj(node.dataType, pins, cols, rows));
      return;
    }

    if (node.isArray) {
      const fillVal = node.dataType === 'String' ? '' : 0;
      const arr: unknown[] = [];
      if (node.arraySize) {
        const rawSz = yield* this.evalExpr(node.arraySize, scopes);
        const sz = Math.max(0, Math.min(4096, Math.trunc(this.asNumber(rawSz))));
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
      ].includes(node.dataType)
    ) {
      target.set(node.name, this.makeObj(node.dataType, []));
    } else {
      target.set(node.name, node.dataType === 'String' ? '' : 0);
    }
  }

  private *execStmt(node: ASTNode, scopes: Map<string, unknown>[]): Generator<void, void, unknown> {
    this.currentLine = node.line;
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
        return found === undefined ? 0 : found;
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
        if (base && typeof base === 'object' && !isArduinoObject(base)) {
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
          return 0;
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
        const nl = this.asNumber(l);
        const nr = this.asNumber(r);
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
        return 0;
      }
      if (isArduinoObject(rawObj)) {
        return this.handleLibraryMethod(rawObj, method, args);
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
          return this.makeObj('MicroPythonPin', [pin]);
        }
        case 'PWM': {
          const pArg = args[0];
          const pin = isArduinoObject(pArg) ? pArg.pin ?? '0' : this.asPinString(pArg);
          this.pinStates[pin] = { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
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
          return 0;
        }
        case 'digitalRead': {
          const pin = this.asPinString(args[0]);
          const net = this.bridge.getNetlist();
          const v = net.getBoardPinInputVoltage(pin);
          const st = this.pinStates[pin];
          if (v !== null) return v >= 1.8 ? 1 : 0;
          if (st?.mode === 'INPUT_PULLUP') return 1;
          return 0;
        }
        case 'analogRead': {
          const pin = this.asPinString(args[0]);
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
          return 0;
        }
        case 'tone': {
          const pin = this.asPinString(args[0]);
          const freq = this.asNumber(args[1]) > 0 ? this.asNumber(args[1]) : 1000;
          this.buzzerStateByPin[pin] = { on: true, freq };
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 1, pwmDuty: 0.5, toneFreq: freq };
          return 0;
        }
        case 'noTone': {
          const pin = this.asPinString(args[0]);
          this.buzzerStateByPin[pin] = { on: false, freq: 0 };
          if (this.pinStates[pin]) {
            this.pinStates[pin] = { ...this.pinStates[pin], digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          }
          return 0;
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
        default: {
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

  private handleSerialCall(method: string, args: unknown[]): unknown {
    switch (method) {
      case 'begin':
        return 0;
      case 'print': {
        const text = args.length > 0 ? this.asArduinoString(args[0]) : '';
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
        return text.length;
      }
      case 'println': {
        const text = args.length > 0 ? this.asArduinoString(args[0]) : '';
        const combined = this.serialLineBuffer + text;
        this.serialLineBuffer = '';
        const lines = combined.split('\n');
        for (const ln of lines) {
          this.bridge.onSerialPrint(ln.replace(/\r$/, ''), true);
        }
        return text.length + 2;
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

  private handleLibraryMethod(inst: ArduinoObjectInstance, method: string, args: unknown[]): unknown {
    switch (inst.className) {
      case 'MicroPythonPin': {
        const pin = inst.pin ?? '0';
        const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
        if (method === 'on') {
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 1, pwmDuty: 1 };
          return 0;
        }
        if (method === 'off') {
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0 };
          return 0;
        }
        if (method === 'value') {
          if (args.length > 0) {
            const v = this.isTruthy(args[0]) ? 1 : 0;
            this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: v, pwmDuty: v };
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
          return 0;
        }
        if (method === 'freq') {
          const prev = this.pinStates[pin] ?? { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, toneFreq: this.asNumber(args[0]) };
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
      case 'Servo': {
        if (method === 'attach') {
          inst.pin = this.asPinString(args[0]);
          return 1;
        }
        if (method === 'write') {
          const angle = Math.min(180, Math.max(0, this.asNumber(args[0])));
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
        if (method === 'init' || method === 'begin') {
          current = { lines: ['', ''], backlight: true };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          return 0;
        }
        if (method === 'backlight') {
          current = { ...current, backlight: true };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          return 0;
        }
        if (method === 'noBacklight') {
          current = { ...current, backlight: false };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          return 0;
        }
        if (method === 'clear') {
          current = { ...current, lines: ['', ''] };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          inst.cursorCol = 0;
          inst.cursorRow = 0;
          return 0;
        }
        if (method === 'setCursor') {
          inst.cursorCol = Math.min(15, Math.max(0, Math.trunc(this.asNumber(args[0]))));
          inst.cursorRow = Math.min(1, Math.max(0, Math.trunc(this.asNumber(args[1]))));
          return 0;
        }
        if (method === 'print') {
          const txt = args.length > 0 ? this.asArduinoString(args[0]) : '';
          const row = Math.min(1, Math.max(0, inst.cursorRow));
          const col = Math.min(15, Math.max(0, inst.cursorCol));
          const [l0, l1] = current.lines;
          const existing = (row === 0 ? l0 : l1).padEnd(16, ' ');
          const newLine = (existing.slice(0, col) + txt + existing.slice(Math.min(16, col + txt.length))).slice(0, 16);
          const nextLines: [string, string] = row === 0 ? [newLine, l1] : [l0, newLine];
          current = { ...current, lines: nextLines };
          if (isI2c) this.lcdI2cState = current;
          else this.lcdParallelState = current;
          inst.cursorCol = Math.min(15, col + txt.length);
          return txt.length;
        }
        return 0;
      }
      case 'Adafruit_SSD1306': {
        if (method === 'begin') {
          this.oledLines = [];
          return 1;
        }
        if (method === 'clearDisplay') {
          this.oledLines = [];
          this.oledCursorRow = 0;
          return 0;
        }
        if (method === 'setCursor') {
          const y = Math.trunc(this.asNumber(args[1]));
          this.oledCursorRow = Math.min(5, Math.max(0, Math.floor(y / 10)));
          return 0;
        }
        if (method === 'println' || method === 'print') {
          const txt = args.length > 0 ? this.asArduinoString(args[0]) : '';
          const next = [...this.oledLines];
          while (next.length <= this.oledCursorRow) next.push('');
          next[this.oledCursorRow] = (next[this.oledCursorRow] ?? '') + txt;
          this.oledLines = next;
          if (method === 'println') this.oledCursorRow = Math.min(5, this.oledCursorRow + 1);
          return txt.length;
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
        if (method === 'begin') return Boolean(bme);
        if (method === 'readTemperature') return bme?.runtimeState.temperatureC ?? bme?.params.temperatureC ?? 27.5;
        if (method === 'readHumidity') return bme?.runtimeState.humidityPct ?? bme?.params.humidityPct ?? 58;
        if (method === 'readPressure') {
          return (bme?.runtimeState.pressureHpa ?? bme?.params.pressureHpa ?? 1013.2) * 100;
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
          if (args.length >= 4) {
            const r = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[1]))));
            const g = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[2]))));
            const b = Math.min(255, Math.max(0, Math.trunc(this.asNumber(args[3]))));
            inst.meta.pendingRgb = [r, g, b];
          } else {
            const c = Math.trunc(this.asNumber(args[1]));
            inst.meta.pendingRgb = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
          }
          return 0;
        }
        if (method === 'clear') {
          inst.meta.pendingRgb = [0, 0, 0];
          return 0;
        }
        if (method === 'show') {
          const rgb = (inst.meta.pendingRgb as [number, number, number] | undefined) ?? [0, 0, 0];
          this.neopixelRgb = rgb;
          return 0;
        }
        if (method === 'begin') return 1;
        return 0;
      }
      case 'Adafruit_MPU6050': {
        if (method === 'begin') {
          return Boolean(this.bridge.getComponents().find((c) => c.defId === 'mpu6050'));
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
        if (method === 'PICC_IsNewCardPresent') return present && !this.rfidConsumeLatch;
        if (method === 'PICC_ReadCardSerial') {
          if (present) {
            this.rfidConsumeLatch = true;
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
          const ssid = this.asArduinoString(args[0]) || 'ArduinoSim-Lab';
          inst.meta.connected = true;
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
        return 0;
      }
      case 'PubSubClient': {
        if (method === 'setServer') {
          const broker = `${this.asArduinoString(args[0])}:${this.asNumber(args[1]) || 1883}`;
          inst.meta.broker = broker;
          this.bridge.onWirelessEvent?.({ mqttBroker: broker });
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
          return true;
        }
        if (method === 'subscribe') {
          const topic = this.asArduinoString(args[0]);
          this.bridge.onWirelessEvent?.({
            mqttSubscribe: topic,
            packet: { protocol: 'MQTT', direction: 'SYS', topicOrPeer: topic, payload: `SUBSCRIBE ${topic}` },
          });
          return true;
        }
        if (method === 'loop') return true;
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
          this.bridge.onWirelessEvent?.({
            bleEnabled: true,
            bleDeviceName: name,
            packet: { protocol: 'BLE', direction: 'SYS', topicOrPeer: name, payload: 'GATT Advertising started (Simulated)' },
          });
          return 0;
        }
        return 0;
      }
      default:
        return 0;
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
