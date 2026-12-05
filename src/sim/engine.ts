import type { ASTNode } from '../build/compiler';
import type { BoardDefinition } from '../boards/types';
import type { PlacedComponent } from '../comp/types';
import type { BoardPinElectricalState, NetlistResult } from './netlist';

export interface SerialOutputLine {
  id: number;
  text: string;
  timestampMs: number;
  isPlotNumeric?: boolean;
}

export interface SimulatorHardwareBridge {
  board: BoardDefinition;
  getNetlist: () => NetlistResult;
  getComponents: () => PlacedComponent[];
  onSerialPrint: (chunk: string, isNewline: boolean) => void;
  consumeSerialByte: () => number;
  serialAvailable: () => number;
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {
  constructor(public value: unknown) {}
}

type Frame = Map<string, unknown>;

export interface ArduinoObjectInstance {
  __class: string;
  pin?: string | number;
  pins?: (string | number)[];
  addr?: string;
  cols?: number;
  rows?: number;
  cursorCol?: number;
  cursorRow?: number;
  lastKey?: string;
}

export class ArduinoVM {
  public running = false;
  public paused = false;
  public simTimeMs = 0;
  public currentLine = 1;
  public setupDone = false;

  public pinStates: Record<string, BoardPinElectricalState> = {};
  public servoAnglesByPin: Record<string, number> = {};
  public buzzerStateByPin: Record<string, { on: boolean; freq: number }> = {};
  public lcdI2cState: { lines: [string, string]; backlight: boolean } = {
    lines: ['', ''],
    backlight: false,
  };
  public lcdParallelState: { lines: [string, string]; backlight: boolean } = {
    lines: ['', ''],
    backlight: false,
  };
  public oledLines: string[] = [];

  private globalEnv: Frame = new Map();
  private functions = new Map<string, Extract<ASTNode, { type: 'FuncDecl' }>>();
  private activeGen: Generator<void, void, void> | null = null;
  private waitUntilMs = 0;
  private serialLineBuffer = '';
  private oledCursorRow = 0;
  private rfidConsumeLatch = false;

  constructor(
    private ast: ASTNode,
    private defines: Record<string, string>,
    private bridge: SimulatorHardwareBridge
  ) {
    this.reset();
  }

  public reset() {
    this.simTimeMs = 0;
    this.waitUntilMs = 0;
    this.setupDone = false;
    this.currentLine = 1;
    this.serialLineBuffer = '';
    this.oledCursorRow = 0;
    this.rfidConsumeLatch = false;
    this.pinStates = {};
    this.servoAnglesByPin = {};
    this.buzzerStateByPin = {};
    this.lcdI2cState = { lines: ['', ''], backlight: false };
    this.lcdParallelState = { lines: ['', ''], backlight: false };
    this.oledLines = [];
    this.globalEnv = new Map();
    this.functions.clear();

    // Seed standard Arduino constants
    this.globalEnv.set('HIGH', 1);
    this.globalEnv.set('LOW', 0);
    this.globalEnv.set('INPUT', 0);
    this.globalEnv.set('OUTPUT', 1);
    this.globalEnv.set('INPUT_PULLUP', 2);
    this.globalEnv.set('LED_BUILTIN', this.bridge.board.ledBuiltin);
    this.globalEnv.set('DHT11', 11);
    this.globalEnv.set('DHT22', 22);
    this.globalEnv.set('SSD1306_SWITCHCAPVCC', 2);
    this.globalEnv.set('WHITE', 1);

    for (const aPin of this.bridge.board.analogPins) {
      this.globalEnv.set(aPin, aPin);
    }

    for (const dPin of this.bridge.board.dacPins || []) {
      const key = String(dPin);
      if (/^[A-Za-z_]/.test(key)) {
        this.globalEnv.set(key, key);
      }
    }

    for (const [k, v] of Object.entries(this.defines)) {
      const num = Number(v);
      this.globalEnv.set(k, Number.isNaN(num) ? v.replace(/^"|"$/g, '') : num);
    }

    if (this.ast.type === 'Program') {
      for (const node of this.ast.body) {
        if (node.type === 'FuncDecl') {
          this.functions.set(node.name, node);
        }
      }
    }

    this.activeGen = this.mainCoroutine();
  }

  public tick(deltaMs: number): void {
    if (!this.running || this.paused || !this.activeGen) return;
    this.simTimeMs += deltaMs;
    if (this.simTimeMs < this.waitUntilMs) return;

    let budget = 2500;
    while (budget-- > 0) {
      if (this.simTimeMs < this.waitUntilMs) break;
      const res = this.activeGen.next();
      if (res.done) {
        this.running = false;
        break;
      }
    }
  }

  public stepOnce(): void {
    if (!this.activeGen) return;
    // Advance past any delay immediately when manually stepping
    if (this.waitUntilMs > this.simTimeMs) {
      this.simTimeMs = this.waitUntilMs;
    }
    for (let i = 0; i < 40; i++) {
      const res = this.activeGen.next();
      if (res.done) break;
      if (this.waitUntilMs > this.simTimeMs) break;
    }
  }

  private *mainCoroutine(): Generator<void, void, void> {
    if (this.ast.type === 'Program') {
      for (const node of this.ast.body) {
        if (node.type === 'VarDecl') {
          yield* this.execVarDecl(node, [this.globalEnv]);
        }
      }
    }

    const setupFn = this.functions.get('setup');
    if (setupFn) {
      yield* this.execBlock(setupFn.body, [this.globalEnv]);
    }
    this.setupDone = true;

    const loopFn = this.functions.get('loop');
    while (loopFn) {
      yield* this.execBlock(loopFn.body, [this.globalEnv]);
      // Cooperative yield at end of each loop() pass so UI & netlist stay responsive even without delay()
      if (this.waitUntilMs <= this.simTimeMs) {
        this.waitUntilMs = this.simTimeMs + 16;
      }
      yield;
    }
  }

  private lookup(name: string, scopes: Frame[]): unknown {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return scopes[i].get(name);
    }
    return undefined;
  }

  private assignVar(name: string, val: unknown, scopes: Frame[]): void {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) {
        scopes[i].set(name, val);
        return;
      }
    }
    scopes[scopes.length - 1].set(name, val);
  }

  private *execBlock(statements: ASTNode[], scopes: Frame[]): Generator<void, void, void> {
    const local: Frame = new Map();
    const nextScopes = [...scopes, local];
    for (const stmt of statements) {
      yield* this.execStmt(stmt, nextScopes);
    }
  }

  private *execVarDecl(
    node: Extract<ASTNode, { type: 'VarDecl' }>,
    scopes: Frame[]
  ): Generator<void, void, void> {
    const target = scopes[scopes.length - 1];
    if (node.ctorArgs) {
      const evaluatedArgs: unknown[] = [];
      for (const a of node.ctorArgs) {
        evaluatedArgs.push(yield* this.evalExpr(a, scopes));
      }
      const obj: ArduinoObjectInstance = {
        __class: node.dataType,
        pins: evaluatedArgs.map((x) => (typeof x === 'number' || typeof x === 'string' ? x : 0)),
        pin: typeof evaluatedArgs[0] === 'number' || typeof evaluatedArgs[0] === 'string' ? evaluatedArgs[0] : undefined,
        cols: typeof evaluatedArgs[1] === 'number' ? evaluatedArgs[1] : 16,
        rows: typeof evaluatedArgs[2] === 'number' ? evaluatedArgs[2] : 2,
        cursorCol: 0,
        cursorRow: 0,
      };
      target.set(node.name, obj);
      return;
    }

    if (node.isArray) {
      const arr: unknown[] = [];
      if (node.arrayElements) {
        for (const el of node.arrayElements) {
          arr.push(yield* this.evalExpr(el, scopes));
        }
      }
      target.set(node.name, arr);
      return;
    }

    let val: unknown = node.dataType === 'String' ? '' : 0;
    if (node.init) {
      val = yield* this.evalExpr(node.init, scopes);
    }
    target.set(node.name, val);
  }

  private *execStmt(node: ASTNode, scopes: Frame[]): Generator<void, void, void> {
    if ('line' in node && node.line) {
      this.currentLine = node.line;
    }
    yield;

    switch (node.type) {
      case 'Block':
        yield* this.execBlock(node.statements, scopes);
        return;

      case 'VarDecl':
        yield* this.execVarDecl(node, scopes);
        return;

      case 'ExprStmt':
        yield* this.evalExpr(node.expression, scopes);
        return;

      case 'If': {
        const cond = yield* this.evalExpr(node.test, scopes);
        if (cond) {
          yield* this.execStmt(node.consequent, scopes);
        } else if (node.alternate) {
          yield* this.execStmt(node.alternate, scopes);
        }
        return;
      }

      case 'For': {
        const forScope: Frame = new Map();
        const nextScopes = [...scopes, forScope];
        if (node.init) {
          if (node.init.type === 'VarDecl') {
            yield* this.execVarDecl(node.init, nextScopes);
          } else {
            yield* this.evalExpr(node.init, nextScopes);
          }
        }
        let guard = 0;
        while (guard++ < 5000) {
          if (node.test) {
            const ok = yield* this.evalExpr(node.test, nextScopes);
            if (!ok) break;
          }
          try {
            yield* this.execStmt(node.body, nextScopes);
          } catch (e) {
            if (e instanceof BreakSignal) break;
            if (e instanceof ContinueSignal) {
              // continue to update
            } else {
              throw e;
            }
          }
          if (node.update) {
            yield* this.evalExpr(node.update, nextScopes);
          }
        }
        return;
      }

      case 'While': {
        let guard = 0;
        while (guard++ < 5000) {
          const ok = yield* this.evalExpr(node.test, scopes);
          if (!ok) break;
          try {
            yield* this.execStmt(node.body, scopes);
          } catch (e) {
            if (e instanceof BreakSignal) break;
            if (e instanceof ContinueSignal) continue;
            throw e;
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

      default:
        return;
    }
  }

  private *evalExpr(node: ASTNode, scopes: Frame[]): Generator<void, unknown, void> {
    switch (node.type) {
      case 'Literal':
        return node.value;

      case 'ArrayLiteral': {
        const out: unknown[] = [];
        for (const el of node.elements) {
          out.push(yield* this.evalExpr(el, scopes));
        }
        return out;
      }

      case 'Identifier':
        return this.lookup(node.name, scopes);

      case 'Index': {
        const obj = yield* this.evalExpr(node.object, scopes);
        const idx = Number(yield* this.evalExpr(node.index, scopes));
        if (Array.isArray(obj)) return obj[idx];
        if (typeof obj === 'string') return obj[idx] ?? '';
        return 0;
      }

      case 'Member': {
        const obj = yield* this.evalExpr(node.object, scopes);
        if (obj && typeof obj === 'object') {
          return (obj as Record<string, unknown>)[node.property];
        }
        return undefined;
      }

      case 'Unary': {
        if (node.operator === '!' || node.operator === '-' || node.operator === '+') {
          const v = yield* this.evalExpr(node.argument, scopes);
          if (node.operator === '!') return !v;
          if (node.operator === '-') return -Number(v);
          return +Number(v);
        }
        if ((node.operator === '++' || node.operator === '--') && node.argument.type === 'Identifier') {
          const cur = Number(this.lookup(node.argument.name, scopes) ?? 0);
          const next = node.operator === '++' ? cur + 1 : cur - 1;
          this.assignVar(node.argument.name, next, scopes);
          return node.prefix ? next : cur;
        }
        return 0;
      }

      case 'Binary': {
        if (node.operator === '&&') {
          const l = yield* this.evalExpr(node.left, scopes);
          if (!l) return false;
          return Boolean(yield* this.evalExpr(node.right, scopes));
        }
        if (node.operator === '||') {
          const l = yield* this.evalExpr(node.left, scopes);
          if (l) return true;
          return Boolean(yield* this.evalExpr(node.right, scopes));
        }
        const l = yield* this.evalExpr(node.left, scopes);
        const r = yield* this.evalExpr(node.right, scopes);
        switch (node.operator) {
          case '+':
            return typeof l === 'string' || typeof r === 'string' ? `${l}${r}` : Number(l) + Number(r);
          case '-': return Number(l) - Number(r);
          case '*': return Number(l) * Number(r);
          case '/': return Number(r) === 0 ? 0 : Number(l) / Number(r);
          case '%': return Number(r) === 0 ? 0 : Number(l) % Number(r);
          case '==': return l === r || Number(l) === Number(r);
          case '!=': return l !== r && Number(l) !== Number(r);
          case '<': return Number(l) < Number(r);
          case '<=': return Number(l) <= Number(r);
          case '>': return Number(l) > Number(r);
          case '>=': return Number(l) >= Number(r);
          case '&': return Number(l) & Number(r);
          case '|': return Number(l) | Number(r);
          case '<<': return Number(l) << Number(r);
          case '>>': return Number(l) >> Number(r);
          default: return 0;
        }
      }

      case 'Ternary': {
        const t = yield* this.evalExpr(node.test, scopes);
        return t
          ? yield* this.evalExpr(node.consequent, scopes)
          : yield* this.evalExpr(node.alternate, scopes);
      }

      case 'Assign': {
        const rhs = yield* this.evalExpr(node.right, scopes);
        if (node.left.type === 'Identifier') {
          const cur = this.lookup(node.left.name, scopes);
          let val: unknown = rhs;
          if (node.operator === '+=') val = typeof cur === 'string' ? cur + String(rhs) : Number(cur) + Number(rhs);
          else if (node.operator === '-=') val = Number(cur) - Number(rhs);
          else if (node.operator === '*=') val = Number(cur) * Number(rhs);
          else if (node.operator === '/=') val = Number(rhs) === 0 ? 0 : Number(cur) / Number(rhs);
          this.assignVar(node.left.name, val, scopes);
          return val;
        }
        if (node.left.type === 'Index') {
          const arr = yield* this.evalExpr(node.left.object, scopes);
          const idx = Number(yield* this.evalExpr(node.left.index, scopes));
          if (Array.isArray(arr)) {
            arr[idx] = rhs;
          }
          return rhs;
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
    node: Extract<ASTNode, { type: 'Call' }>,
    scopes: Frame[]
  ): Generator<void, unknown, void> {
    const args: unknown[] = [];
    for (const a of node.args) {
      args.push(yield* this.evalExpr(a, scopes));
    }

    // Method calls like Serial.println(...), lcd.print(...), myservo.write(...)
    if (node.callee.type === 'Member') {
      const method = node.callee.property;
      if (node.callee.object.type === 'Identifier') {
        const objName = node.callee.object.name;
        if (objName === 'Serial' || objName === 'Serial1' || objName === 'Serial2') {
          return this.handleSerialCall(method, args);
        }
        if (objName === 'Wire' || objName === 'SPI') {
          return 0;
        }
        const rawObj = this.lookup(objName, scopes);
        if (typeof rawObj === 'string') {
          if (method === 'length') return rawObj.length;
          if (method === 'toInt') return parseInt(rawObj, 10) || 0;
          if (method === 'toFloat') return parseFloat(rawObj) || 0;
          if (method === 'trim') return rawObj.trim();
          return 0;
        }
        const instance = rawObj as ArduinoObjectInstance | undefined;
        if (instance && typeof instance === 'object' && instance.__class) {
          return this.handleLibraryMethod(instance, method, args);
        }
      }
      return 0;
    }

    if (node.callee.type === 'Identifier') {
      const fnName = node.callee.name;
      // Built-in Arduino functions
      switch (fnName) {
        case 'pinMode': {
          const pin = String(args[0]);
          const modeNum = Number(args[1]);
          const mode: BoardPinElectricalState['mode'] =
            modeNum === 1 ? 'OUTPUT' : modeNum === 2 ? 'INPUT_PULLUP' : 'INPUT';
          const prev = this.pinStates[pin] || { mode: 'INPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, mode };
          return 0;
        }

        case 'digitalWrite': {
          const pin = String(args[0]);
          const val = Number(args[1]) ? 1 : 0;
          const prev = this.pinStates[pin] || { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 1, toneFreq: 0 };
          this.pinStates[pin] = { ...prev, digitalOut: val, pwmDuty: val ? 1 : 0 };
          return 0;
        }

        case 'digitalRead': {
          const pin = String(args[0]);
          const net = this.bridge.getNetlist();
          const v = net.getBoardPinInputVoltage(pin);
          const st = this.pinStates[pin];
          if (v !== null) {
            return v >= 1.8 ? 1 : 0;
          }
          if (st?.mode === 'INPUT_PULLUP') return 1;
          return 0;
        }

        case 'analogRead': {
          const pin = String(args[0]);
          const net = this.bridge.getNetlist();
          const v = net.getBoardPinInputVoltage(pin);
          if (v === null) return 0;
          const clamped = Math.max(0, Math.min(this.bridge.board.voltage, v));
          return Math.round((clamped / this.bridge.board.voltage) * 1023);
        }

        case 'analogWrite': {
          const pin = String(args[0]);
          const raw = Math.max(0, Math.min(255, Number(args[1]) || 0));
          const duty = raw / 255;
          const isDacPin = (this.bridge.board.dacPins || []).some((p) => String(p) === pin);
          const prev = this.pinStates[pin] || { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = {
            ...prev,
            mode: 'OUTPUT',
            digitalOut: raw > 127 ? 1 : 0,
            pwmDuty: duty,
            analogOutVoltage: isDacPin ? Number((duty * this.bridge.board.voltage).toFixed(3)) : undefined,
          };
          return 0;
        }

        case 'dacWrite': {
          const pin = String(args[0]);
          const raw = Math.max(0, Math.min(255, Number(args[1]) || 0));
          const duty = raw / 255;
          const prev = this.pinStates[pin] || { mode: 'OUTPUT', digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          this.pinStates[pin] = {
            ...prev,
            mode: 'OUTPUT',
            digitalOut: raw > 127 ? 1 : 0,
            pwmDuty: duty,
            analogOutVoltage: Number((duty * this.bridge.board.voltage).toFixed(3)),
          };
          return 0;
        }

        case 'tone': {
          const pin = String(args[0]);
          const freq = Number(args[1]) || 1000;
          this.buzzerStateByPin[pin] = { on: true, freq };
          const prev = this.pinStates[pin] || { mode: 'OUTPUT', digitalOut: 1, pwmDuty: 0.5, toneFreq: freq };
          this.pinStates[pin] = { ...prev, mode: 'OUTPUT', digitalOut: 1, pwmDuty: 0.5, toneFreq: freq };
          return 0;
        }

        case 'noTone': {
          const pin = String(args[0]);
          this.buzzerStateByPin[pin] = { on: false, freq: 0 };
          if (this.pinStates[pin]) {
            this.pinStates[pin] = { ...this.pinStates[pin], digitalOut: 0, pwmDuty: 0, toneFreq: 0 };
          }
          return 0;
        }

        case 'pulseIn': {
          const echoPin = String(args[0]);
          const net = this.bridge.getNetlist();
          // Find ultrasonic component wired to this ECHO pin
          const comps = this.bridge.getComponents();
          const us = comps.find(
            (c) =>
              c.defId === 'hcsr04' &&
              net.getBoardPinForCompPin(c.instanceId, 'ECHO') === echoPin
          );
          if (us) {
            const distCm = Number(us.runtimeState?.distanceCm ?? us.params.distanceCm ?? 42);
            // duration = distance * 2 / 0.034
            return Math.round((distCm * 2) / 0.034);
          }
          return 0;
        }

        case 'delay': {
          const ms = Math.max(0, Number(args[0]) || 0);
          this.waitUntilMs = this.simTimeMs + ms;
          yield;
          return 0;
        }

        case 'delayMicroseconds': {
          const us = Math.max(0, Number(args[0]) || 0);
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
          const [x, inMin, inMax, outMin, outMax] = args.map(Number);
          if (inMax === inMin) return outMin;
          return Math.round(((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin);
        }

        case 'constrain': {
          const [x, a, b] = args.map(Number);
          return Math.max(a, Math.min(b, x));
        }

        case 'min': return Math.min(Number(args[0]), Number(args[1]));
        case 'max': return Math.max(Number(args[0]), Number(args[1]));
        case 'abs': return Math.abs(Number(args[0]));
        case 'sqrt': return Math.sqrt(Number(args[0]));
        case 'pow': return Math.pow(Number(args[0]), Number(args[1]));
        case 'sin': return Math.sin(Number(args[0]));
        case 'cos': return Math.cos(Number(args[0]));
        case 'random': {
          if (args.length === 1) return Math.floor(Math.random() * Number(args[0]));
          const mn = Number(args[0]);
          const mx = Number(args[1]);
          return Math.floor(Math.random() * (mx - mn)) + mn;
        }
        case 'String': return String(args[0] ?? '');
        case 'int': return Math.trunc(Number(args[0]) || 0);
        case 'float': return Number(args[0]) || 0;

        default: {
          // User-defined function
          const userFn = this.functions.get(fnName);
          if (userFn) {
            const fnScope: Frame = new Map();
            userFn.params.forEach((p, idx) => {
              fnScope.set(p.name, args[idx] ?? 0);
            });
            try {
              yield* this.execBlock(userFn.body, [this.globalEnv, fnScope]);
            } catch (sig) {
              if (sig instanceof ReturnSignal) {
                return sig.value;
              }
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
        const text = args[0] !== undefined ? String(args[0]) : '';
        this.serialLineBuffer += text;
        this.bridge.onSerialPrint(text, false);
        return text.length;
      }
      case 'println': {
        const text = args[0] !== undefined ? String(args[0]) : '';
        const full = this.serialLineBuffer + text;
        this.serialLineBuffer = '';
        this.bridge.onSerialPrint(full, true);
        return text.length + 2;
      }
      case 'available':
        return this.bridge.serialAvailable();
      case 'read':
        return this.bridge.consumeSerialByte();
      case 'readStringUntil':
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

  private handleLibraryMethod(
    inst: ArduinoObjectInstance,
    method: string,
    args: unknown[]
  ): unknown {
    switch (inst.__class) {
      case 'Servo': {
        if (method === 'attach') {
          inst.pin = String(args[0]);
          return 1;
        }
        if (method === 'write') {
          const angle = Math.max(0, Math.min(180, Number(args[0]) || 0));
          if (inst.pin !== undefined) {
            this.servoAnglesByPin[String(inst.pin)] = angle;
          }
          return 0;
        }
        if (method === 'read') {
          return inst.pin !== undefined ? this.servoAnglesByPin[String(inst.pin)] ?? 90 : 90;
        }
        return 0;
      }

      case 'LiquidCrystal_I2C':
      case 'LiquidCrystal': {
        const target = inst.__class === 'LiquidCrystal_I2C' ? this.lcdI2cState : this.lcdParallelState;
        if (method === 'init' || method === 'begin') {
          target.lines = ['', ''];
          target.backlight = true;
          return 0;
        }
        if (method === 'backlight') {
          target.backlight = true;
          return 0;
        }
        if (method === 'noBacklight') {
          target.backlight = false;
          return 0;
        }
        if (method === 'clear') {
          target.lines = ['', ''];
          inst.cursorCol = 0;
          inst.cursorRow = 0;
          return 0;
        }
        if (method === 'setCursor') {
          inst.cursorCol = Math.max(0, Math.min(15, Number(args[0]) || 0));
          inst.cursorRow = Math.max(0, Math.min(1, Number(args[1]) || 0));
          return 0;
        }
        if (method === 'print') {
          const txt = args[0] !== undefined ? String(args[0]) : '';
          const row = inst.cursorRow ?? 0;
          const col = inst.cursorCol ?? 0;
          const existing = target.lines[row].padEnd(16, ' ');
          const before = existing.slice(0, col);
          const after = existing.slice(col + txt.length);
          target.lines[row] = (before + txt + after).slice(0, 16);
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
          const y = Number(args[1]) || 0;
          this.oledCursorRow = Math.max(0, Math.min(5, Math.floor(y / 10)));
          return 0;
        }
        if (method === 'println' || method === 'print') {
          const txt = args[0] !== undefined ? String(args[0]) : '';
          const next = [...this.oledLines];
          next[this.oledCursorRow] = (next[this.oledCursorRow] || '') + txt;
          this.oledLines = next;
          if (method === 'println') this.oledCursorRow = Math.min(5, this.oledCursorRow + 1);
          return txt.length;
        }
        return 0;
      }

      case 'DHT': {
        const dhtComp = this.bridge.getComponents().find((c) => c.defId === 'dht11');
        if (method === 'readTemperature') {
          return Number(dhtComp?.runtimeState?.temperatureC ?? dhtComp?.params.temperatureC ?? 28);
        }
        if (method === 'readHumidity') {
          return Number(dhtComp?.runtimeState?.humidityPct ?? dhtComp?.params.humidityPct ?? 65);
        }
        return 0;
      }

      case 'NewPing': {
        const us = this.bridge.getComponents().find((c) => c.defId === 'hcsr04');
        if (method === 'ping_cm') {
          return Number(us?.runtimeState?.distanceCm ?? us?.params.distanceCm ?? 42);
        }
        return 0;
      }

      case 'MFRC522': {
        const rfid = this.bridge.getComponents().find((c) => c.defId === 'rfid_rc522');
        const present = Boolean(rfid?.runtimeState?.rfidPresent);
        if (method === 'PICC_IsNewCardPresent') {
          return present && !this.rfidConsumeLatch;
        }
        if (method === 'PICC_ReadCardSerial') {
          if (present) {
            this.rfidConsumeLatch = true;
            return true;
          }
          this.rfidConsumeLatch = false;
          return false;
        }
        if (method === 'getUidString') {
          return String(rfid?.params.uid || 'A3 B4 19 0F');
        }
        return 0;
      }

      case 'Keypad': {
        const kp = this.bridge.getComponents().find((c) => c.defId === 'keypad_4x4');
        if (method === 'getKey') {
          return kp?.runtimeState?.activeKey || 0;
        }
        return 0;
      }

      case 'IRrecv': {
        const ir = this.bridge.getComponents().find((c) => c.defId === 'ir_vs1838b');
        if (method === 'decode') {
          return Boolean(ir?.runtimeState?.lastIrCode);
        }
        return 0;
      }

      default:
        return 0;
    }
  }
}
