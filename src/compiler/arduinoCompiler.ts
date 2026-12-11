import {
  matchesLibraryHeader,
  normalizeHeaderPath,
} from '../data/defaultLibraries';
import type {
  ArduinoLibrary,
  BoardDefinition,
  CompileDiagnostic,
  CompileResult,
  SketchFileTab,
} from '../types/models';

export interface FuncParam {
  name: string;
  dataType: string;
}

export type ASTNode =
  | { kind: 'Program'; body: ASTNode[]; line: number }
  | { kind: 'FuncDecl'; name: string; returnType: string; params: FuncParam[]; body: ASTNode[]; line: number }
  | { kind: 'Block'; statements: ASTNode[]; line: number }
  | {
      kind: 'VarDecl';
      dataType: string;
      name: string;
      init?: ASTNode | null;
      isArray?: boolean;
      arraySize?: ASTNode | null;
      arrayElements?: ASTNode[] | null;
      ctorArgs?: ASTNode[] | null;
      line: number;
    }
  | { kind: 'ExprStmt'; expression: ASTNode; line: number }
  | { kind: 'If'; test: ASTNode; consequent: ASTNode; alternate?: ASTNode | null; line: number }
  | {
      kind: 'For';
      init?: ASTNode | null;
      test?: ASTNode | null;
      update?: ASTNode | null;
      body: ASTNode;
      rangeVar?: string;
      rangeIter?: ASTNode;
      line: number;
    }
  | { kind: 'While'; test: ASTNode; body: ASTNode; doWhile?: boolean; line: number }
  | { kind: 'Break'; line: number }
  | { kind: 'Continue'; line: number }
  | { kind: 'Return'; argument?: ASTNode | null; line: number }
  | { kind: 'Literal'; value: number | string | boolean; line: number }
  | { kind: 'ArrayLiteral'; elements: ASTNode[]; line: number }
  | { kind: 'Identifier'; name: string; line: number }
  | { kind: 'Index'; obj: ASTNode; index: ASTNode; line: number }
  | { kind: 'Member'; obj: ASTNode; property: string; line: number }
  | { kind: 'Unary'; operator: string; argument: ASTNode; prefix: boolean; line: number }
  | { kind: 'Binary'; operator: string; left: ASTNode; right: ASTNode; line: number }
  | { kind: 'Ternary'; test: ASTNode; consequent: ASTNode; alternate: ASTNode; line: number }
  | { kind: 'Assign'; operator: string; left: ASTNode; right: ASTNode; line: number }
  | { kind: 'Call'; callee: ASTNode; args: ASTNode[]; line: number };

export interface ClassDefPayload {
  name: string;
  fields: Array<{ name: string; dataType: string; init?: ASTNode | null }>;
  constructors: Array<{ params: FuncParam[]; body: ASTNode[] }>;
  methods: Record<string, Extract<ASTNode, { kind: 'FuncDecl' }>>;
}

export interface CompiledProgramPayload {
  ast: Extract<ASTNode, { kind: 'Program' }>;
  defines: Record<string, string>;
  language: 'cpp' | 'micropython';
  classes?: Record<string, ClassDefPayload>;
}

type TokKind = 'ID' | 'NUM' | 'STR' | 'PUNC' | 'EOF';

interface Token {
  kind: TokKind;
  value: string;
  line: number;
  col: number;
}

interface IncludeDirective {
  header: string;
  line: number;
}

const TYPE_QUALIFIERS = new Set([
  'const',
  'static',
  'volatile',
  'unsigned',
  'signed',
  'extern',
  'inline',
  'constexpr',
  'virtual',
  'PROGMEM',
  'IRAM_ATTR',
  'DRAM_ATTR',
]);

const BASE_TYPES = new Set([
  'void',
  'int',
  'long',
  'short',
  'float',
  'double',
  'bool',
  'boolean',
  'char',
  'byte',
  'word',
  'String',
  'size_t',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'Servo',
  'LiquidCrystal',
  'LiquidCrystal_I2C',
  'Adafruit_SSD1306',
  'Adafruit_GFX',
  'Adafruit_ILI9341',
  'TFT_eSPI',
  'Adafruit_ST7735',
  'U8g2',
  'U8G2_SSD1306_128X64_NONAME_F_HW_I2C',
  'U8G2_SSD1306_128X64_1_HW_I2C',
  'U8G2_SSD1306_128X64_NONAME_1_HW_I2C',
  'Adafruit_NeoPixel',
  'Adafruit_BME280',
  'Adafruit_MPU6050',
  'CRGB',
  'DHT',
  'NewPing',
  'MFRC522',
  'Keypad',
  'IRrecv',
  'decode_results',
  'WiFiClient',
  'PubSubClient',
  'HTTPClient',
  'BluetoothSerial',
  'BLEServer',
  'BLEService',
  'BLECharacteristic',
  'BLEAdvertising',
  'BLEBeacon',
  'BLEAdvertisementData',
  'BLE2902',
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
  'Stepper',
  'AccelStepper',
  'PID',
  'ESP32Servo',
  'Adafruit_BMP280',
  'Adafruit_SHT31',
  'Adafruit_VL53L0X',
  'VL53L0X',
  'HX711',
  'Adafruit_ADS1115',
  'Adafruit_ADS1015',
  'Adafruit_INA219',
  'Preferences',
  'EEPROMClass',
  'Adafruit_PN532',
  'MCP_CAN',
  'Audio',
  'TwoWire',
  'SPIClass',
  'SPISettings',
]);

const CORE_BUILTIN_HEADERS = new Set([
  'arduino.h',
  'arch.h',
  'stdint.h',
  'stdbool.h',
  'stddef.h',
  'math.h',
  'string.h',
  'stdlib.h',
  'stdio.h',
  'inttypes.h',
  'ctype.h',
  'limits.h',
  'float.h',
  'pgmspace.h',
  'pins_arduino.h',
  'eeprom.h',
  'fs.h',
  'spiffs.h',
  'littlefs.h',
  'preferences.h',
  'esp.h',
  'wificlient.h',
  'wifiserver.h',
  'ticker.h',
  'functionalinterrupt.h',
  'avr/pgmspace.h',
  'avr/io.h',
  'avr/interrupt.h',
  'avr/wdt.h',
  'avr/sleep.h',
  'util/delay.h',
  'esp_wifi.h',
  'esp_system.h',
  'esp_err.h',
  'esp_log.h',
  'esp_camera.h',
  'driver/i2s.h',
  'freertos/freertos.h',
  'freertos/task.h',
]);

const MULTI_CHAR_OPS = [
  '<<=',
  '>>=',
  '++',
  '--',
  '<=',
  '>=',
  '==',
  '!=',
  '&&',
  '||',
  '<<',
  '>>',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
  '->',
  '::',
];

function evalPreprocExpr(expr: string, defines: Record<string, string>): boolean {
  const clean = expr.trim();
  if (!clean) return false;

  const evalSingle = (part: string): boolean => {
    let s = part.trim();
    while (s.startsWith('(') && s.endsWith(')')) {
      let depth = 0;
      let balanced = true;
      for (let k = 0; k < s.length; k++) {
        if (s[k] === '(') depth++;
        else if (s[k] === ')') depth--;
        if (depth === 0 && k < s.length - 1) {
          balanced = false;
          break;
        }
      }
      if (!balanced) break;
      s = s.slice(1, -1).trim();
    }
    if (!s) return false;
    if (s.startsWith('!')) return !evalSingle(s.slice(1));
    const defParen = s.match(/^defined\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)$/);
    if (defParen) return Object.prototype.hasOwnProperty.call(defines, defParen[1]);
    const defBare = s.match(/^defined\s+([A-Za-z_][A-Za-z0-9_]*)$/);
    if (defBare) return Object.prototype.hasOwnProperty.call(defines, defBare[1]);

    const cmp = s.match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
    if (cmp) {
      const resolveAtom = (raw: string): number => {
        const t = raw.trim();
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(t)) {
          const val = defines[t];
          if (val === undefined) return 0;
          const n = Number(val);
          return Number.isNaN(n) ? 1 : n;
        }
        const n = Number(t);
        return Number.isNaN(n) ? 0 : n;
      };
      const l = resolveAtom(cmp[1]);
      const r = resolveAtom(cmp[3]);
      switch (cmp[2]) {
        case '==':
          return l === r;
        case '!=':
          return l !== r;
        case '>=':
          return l >= r;
        case '<=':
          return l <= r;
        case '>':
          return l > r;
        case '<':
          return l < r;
      }
    }

    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) {
      const val = defines[s];
      if (val === undefined) return false;
      const n = Number(val);
      return Number.isNaN(n) ? true : n !== 0;
    }
    const n = Number(s);
    return !Number.isNaN(n) ? n !== 0 : false;
  };

  const orParts = clean.split('||');
  return orParts.some((orPart) => orPart.split('&&').every((andPart) => evalSingle(andPart)));
}

function tokenizeCpp(
  source: string,
  fileName: string,
  errors: CompileDiagnostic[],
  presetDefines: Record<string, string> = {}
): {
  tokens: Token[];
  includes: IncludeDirective[];
  defines: Record<string, string>;
} {
  const tokens: Token[] = [];
  const includes: IncludeDirective[] = [];
  const defines: Record<string, string> = { ...presetDefines };

  const lines = source.split(/\r?\n/);
  const cleanedLines: string[] = [];
  let inBlockComment = false;
  const ppStack: Array<{ parentActive: boolean; branchTaken: boolean; curActive: boolean }> = [];
  const isCodeActive = () => (ppStack.length === 0 ? true : ppStack[ppStack.length - 1].curActive);

  const incRegex = /^#\s*include\s*[<"]([^>"]+)[>"]/;
  const defRegex = /^#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/;
  const undefRegex = /^#\s*undef\s+([A-Za-z_][A-Za-z0-9_]*)/;
  const ifdefRegex = /^#\s*ifdef\s+([A-Za-z_][A-Za-z0-9_]*)/;
  const ifndefRegex = /^#\s*ifndef\s+([A-Za-z_][A-Za-z0-9_]*)/;
  const ifRegex = /^#\s*if\s+(.+)$/;
  const elifRegex = /^#\s*elif\s+(.+)$/;

  for (const raw of lines) {
    let out = '';
    let i = 0;
    while (i < raw.length) {
      if (inBlockComment) {
        if (raw[i] === '*' && raw[i + 1] === '/') {
          inBlockComment = false;
          out += '  ';
          i += 2;
        } else {
          out += ' ';
          i++;
        }
        continue;
      }
      if (raw[i] === '/' && raw[i + 1] === '*') {
        inBlockComment = true;
        out += '  ';
        i += 2;
        continue;
      }
      if (raw[i] === '/' && raw[i + 1] === '/') {
        break;
      }
      if (raw[i] === '"' || raw[i] === "'") {
        const q = raw[i];
        out += raw[i++];
        while (i < raw.length && raw[i] !== q) {
          if (raw[i] === '\\' && i + 1 < raw.length) {
            out += raw[i++];
          }
          out += raw[i++];
        }
        if (i < raw.length) out += raw[i++];
        continue;
      }
      out += raw[i++];
    }

    const trimmed = out.trim();
    const lineNum = cleanedLines.length + 1;
    if (trimmed.startsWith('#')) {
      const ifdefMatch = trimmed.match(ifdefRegex);
      const ifndefMatch = trimmed.match(ifndefRegex);
      const ifMatch = trimmed.match(ifRegex);
      const elifMatch = trimmed.match(elifRegex);

      if (ifdefMatch) {
        const parentActive = isCodeActive();
        const cond = Object.prototype.hasOwnProperty.call(defines, ifdefMatch[1]);
        ppStack.push({ parentActive, branchTaken: cond, curActive: parentActive && cond });
      } else if (ifndefMatch) {
        const parentActive = isCodeActive();
        const cond = !Object.prototype.hasOwnProperty.call(defines, ifndefMatch[1]);
        ppStack.push({ parentActive, branchTaken: cond, curActive: parentActive && cond });
      } else if (ifMatch) {
        const parentActive = isCodeActive();
        const cond = evalPreprocExpr(ifMatch[1], defines);
        ppStack.push({ parentActive, branchTaken: cond, curActive: parentActive && cond });
      } else if (elifMatch) {
        const top = ppStack[ppStack.length - 1];
        if (top) {
          if (top.branchTaken) {
            top.curActive = false;
          } else {
            const cond = evalPreprocExpr(elifMatch[1], defines);
            top.branchTaken = cond;
            top.curActive = top.parentActive && cond;
          }
        }
      } else if (/^#\s*else\b/.test(trimmed)) {
        const top = ppStack[ppStack.length - 1];
        if (top) {
          top.curActive = top.parentActive && !top.branchTaken;
          top.branchTaken = true;
        }
      } else if (/^#\s*endif\b/.test(trimmed)) {
        if (ppStack.length > 0) ppStack.pop();
      } else if (isCodeActive()) {
        const incMatch = trimmed.match(incRegex);
        if (incMatch) {
          includes.push({ header: incMatch[1].trim(), line: lineNum });
        } else {
          const defMatch = trimmed.match(defRegex);
          if (defMatch) {
            defines[defMatch[1]] = defMatch[2].trim() || '1';
          } else {
            const undefMatch = trimmed.match(undefRegex);
            if (undefMatch) {
              delete defines[undefMatch[1]];
            }
          }
        }
      }
      cleanedLines.push('');
    } else {
      cleanedLines.push(isCodeActive() ? out : '');
    }
  }

  for (let li = 0; li < cleanedLines.length; li++) {
    const lineNum = li + 1;
    const text = cleanedLines[li];
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      const col = i + 1;

      if (ch === '"' || ch === "'") {
        const q = ch;
        i++;
        let strVal = '';
        let closed = false;
        while (i < text.length) {
          if (text[i] === '\\' && i + 1 < text.length) {
            const esc = text[i + 1];
            strVal +=
              esc === 'n'
                ? '\n'
                : esc === 't'
                ? '\t'
                : esc === 'r'
                ? '\r'
                : esc;
            i += 2;
            continue;
          }
          if (text[i] === q) {
            i++;
            closed = true;
            break;
          }
          strVal += text[i++];
        }
        if (!closed) {
          errors.push({
            severity: 'error',
            file: fileName,
            line: lineNum,
            column: col,
            message: 'Rentetan (string/char) tidak ditutup.',
          });
        }
        tokens.push({ kind: 'STR', value: strVal, line: lineNum, col });
        continue;
      }

      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] ?? ''))) {
        const start = i;
        if (ch === '0' && (text[i + 1] === 'x' || text[i + 1] === 'X')) {
          i += 2;
          while (i < text.length && /[0-9a-fA-F]/.test(text[i])) i++;
        } else if (ch === '0' && (text[i + 1] === 'b' || text[i + 1] === 'B')) {
          i += 2;
          while (i < text.length && /[01]/.test(text[i])) i++;
        } else {
          while (i < text.length && /[0-9.]/.test(text[i])) i++;
          if (i < text.length && (text[i] === 'e' || text[i] === 'E')) {
            i++;
            if (text[i] === '+' || text[i] === '-') i++;
            while (i < text.length && /[0-9]/.test(text[i])) i++;
          }
        }
        while (i < text.length && /[uUlLfF]/.test(text[i])) i++;
        tokens.push({ kind: 'NUM', value: text.slice(start, i), line: lineNum, col });
        continue;
      }

      if (/[A-Za-z_]/.test(ch)) {
        const start = i;
        while (i < text.length && /[A-Za-z0-9_]/.test(text[i])) i++;
        tokens.push({ kind: 'ID', value: text.slice(start, i), line: lineNum, col });
        continue;
      }

      let matchedMulti: string | null = null;
      for (const op of MULTI_CHAR_OPS) {
        if (text.startsWith(op, i)) {
          matchedMulti = op;
          break;
        }
      }
      if (matchedMulti) {
        tokens.push({ kind: 'PUNC', value: matchedMulti, line: lineNum, col });
        i += matchedMulti.length;
        continue;
      }

      tokens.push({ kind: 'PUNC', value: ch, line: lineNum, col });
      i++;
    }
  }

  tokens.push({ kind: 'EOF', value: '', line: lines.length || 1, col: 1 });
  return { tokens, includes, defines };
}

class CppParser {
  private pos = 0;

  constructor(
    private tokens: Token[],
    private fileName: string,
    private errors: CompileDiagnostic[],
    private extraTypes: Set<string>,
    private classesMap: Record<string, ClassDefPayload> = {}
  ) {}

  private ensureClassDef(name: string): ClassDefPayload {
    if (!this.classesMap[name]) {
      this.classesMap[name] = { name, fields: [], constructors: [], methods: {} };
    }
    this.extraTypes.add(name);
    return this.classesMap[name];
  }

  private cur(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    const t = this.cur();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  private matchPunc(val: string): boolean {
    if (this.cur().kind === 'PUNC' && this.cur().value === val) {
      this.next();
      return true;
    }
    return false;
  }

  private matchId(val: string): boolean {
    if (this.cur().kind === 'ID' && this.cur().value === val) {
      this.next();
      return true;
    }
    return false;
  }

  private expectPunc(val: string, msg?: string): boolean {
    if (this.matchPunc(val)) return true;
    const t = this.cur();
    this.errors.push({
      severity: 'error',
      file: this.fileName,
      line: t.line,
      column: t.col,
      message: msg ?? `Dijangka '${val}' sebelum '${t.value || 'EOF'}'.`,
    });
    return false;
  }

  private isTypeStart(idx = this.pos): boolean {
    const t = this.tokens[idx];
    if (!t || t.kind !== 'ID') return false;
    const nextTok = this.tokens[idx + 1];
    if (
      nextTok?.kind === 'PUNC' &&
      (nextTok.value === '.' || nextTok.value === '->' || nextTok.value === '=')
    ) {
      return false;
    }
    if (TYPE_QUALIFIERS.has(t.value) || BASE_TYPES.has(t.value)) {
      return true;
    }
    if (this.extraTypes.has(t.value)) {
      return Boolean(
        nextTok &&
          (nextTok.kind === 'ID' ||
            (nextTok.kind === 'PUNC' && (nextTok.value === '*' || nextTok.value === '&')))
      );
    }
    return false;
  }

  private parseTypeName(): string {
    const parts: string[] = [];
    while (this.cur().kind === 'ID' && TYPE_QUALIFIERS.has(this.cur().value)) {
      parts.push(this.next().value);
    }
    if (this.cur().kind === 'ID') {
      const base = this.next().value;
      parts.push(base);
      if (
        (base === 'unsigned' || base === 'long' || base === 'short') &&
        this.cur().kind === 'ID' &&
        BASE_TYPES.has(this.cur().value)
      ) {
        parts.push(this.next().value);
      }
    }
    while (this.matchPunc('*') || this.matchPunc('&')) {
      // pointer/reference suffix
    }
    while (this.cur().kind === 'ID' && TYPE_QUALIFIERS.has(this.cur().value)) {
      this.next(); // trailing PROGMEM / const
    }
    return parts.join(' ') || 'int';
  }

  private parseParamList(): FuncParam[] {
    this.expectPunc('(');
    const params: FuncParam[] = [];
    while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === ')')) {
      const pType = this.parseTypeName();
      const pName = this.cur().kind === 'ID' ? this.next().value : `arg${params.length}`;
      if (this.matchPunc('[')) {
        while (this.cur().kind !== 'EOF' && !this.matchPunc(']')) this.next();
      }
      if (this.matchPunc('=')) {
        // default param expression: skip until comma or ')'
        while (
          this.cur().kind !== 'EOF' &&
          !(this.cur().kind === 'PUNC' && (this.cur().value === ',' || this.cur().value === ')'))
        ) {
          this.next();
        }
      }
      params.push({ name: pName, dataType: pType });
      if (!this.matchPunc(',')) break;
    }
    this.expectPunc(')');
    return params;
  }

  private parseCtorInitializerList(): ASTNode[] {
    const inits: ASTNode[] = [];
    if (!this.matchPunc(':')) return inits;
    while (
      this.cur().kind !== 'EOF' &&
      !(this.cur().kind === 'PUNC' && (this.cur().value === '{' || this.cur().value === ';'))
    ) {
      if (this.cur().kind === 'ID') {
        const ln = this.cur().line;
        const fieldName = this.next().value;
        if (this.matchPunc('(')) {
          let arg: ASTNode | null = null;
          if (!(this.cur().kind === 'PUNC' && this.cur().value === ')')) {
            arg = this.parseExpr();
            while (this.matchPunc(',')) {
              this.parseExpr();
            }
          }
          this.matchPunc(')');
          if (arg) {
            inits.push({
              kind: 'ExprStmt',
              expression: {
                kind: 'Assign',
                operator: '=',
                left: { kind: 'Identifier', name: fieldName, line: ln },
                right: arg,
                line: ln,
              },
              line: ln,
            });
          }
        } else if (this.matchPunc('{')) {
          let arg: ASTNode | null = null;
          if (!(this.cur().kind === 'PUNC' && this.cur().value === '}')) {
            arg = this.parseExpr();
          }
          this.matchPunc('}');
          if (arg) {
            inits.push({
              kind: 'ExprStmt',
              expression: {
                kind: 'Assign',
                operator: '=',
                left: { kind: 'Identifier', name: fieldName, line: ln },
                right: arg,
                line: ln,
              },
              line: ln,
            });
          }
        }
      } else {
        this.next();
      }
      this.matchPunc(',');
    }
    return inits;
  }

  private skipAngleTemplate(): void {
    if (this.cur().kind !== 'PUNC' || this.cur().value !== '<') return;
    let depth = 0;
    while (this.cur().kind !== 'EOF') {
      const t = this.next();
      if (t.kind === 'PUNC' && t.value === '<') depth++;
      else if (t.kind === 'PUNC' && t.value === '>') {
        depth--;
        if (depth <= 0) break;
      }
    }
  }

  private parseClassDecl(): void {
    const clsName = this.cur().kind === 'ID' ? this.next().value : '';
    if (!clsName) {
      this.skipBraceOrSemi();
      return;
    }
    const clsDef = this.ensureClassDef(clsName);
    // Optional inheritance `: public Base`
    if (this.matchPunc(':')) {
      while (
        this.cur().kind !== 'EOF' &&
        !(this.cur().kind === 'PUNC' && (this.cur().value === '{' || this.cur().value === ';'))
      ) {
        this.next();
      }
    }
    if (!this.matchPunc('{')) {
      this.matchPunc(';');
      return;
    }
    while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === '}')) {
      if (this.matchPunc(';')) continue;
      if (this.matchId('public') || this.matchId('private') || this.matchId('protected')) {
        this.matchPunc(':');
        continue;
      }
      if (this.matchId('friend') || this.matchId('using') || this.matchId('typedef')) {
        this.skipToSemi();
        continue;
      }
      // Inline constructor: ClassName(...) { ... } or ClassName(...);
      if (
        this.cur().kind === 'ID' &&
        this.cur().value === clsName &&
        this.cur(1).kind === 'PUNC' &&
        this.cur(1).value === '('
      ) {
        this.next();
        const params = this.parseParamList();
        const initStmts = this.parseCtorInitializerList();
        if (this.cur().kind === 'PUNC' && this.cur().value === '{') {
          const blk = this.parseBlock();
          clsDef.constructors.push({ params, body: [...initStmts, ...blk.statements] });
        } else {
          this.matchPunc(';');
        }
        continue;
      }
      // Destructor ~ClassName()
      if (this.matchPunc('~')) {
        if (this.cur().kind === 'ID') this.next();
        if (this.cur().kind === 'PUNC' && this.cur().value === '(') {
          this.parseParamList();
        }
        if (this.cur().kind === 'PUNC' && this.cur().value === '{') this.parseBlock();
        else this.matchPunc(';');
        continue;
      }
      if (this.isTypeStart()) {
        const ln = this.cur().line;
        const mType = this.parseTypeName();
        if (this.cur().kind !== 'ID') {
          this.next();
          continue;
        }
        const mName = this.next().value;
        if (this.cur().kind === 'PUNC' && this.cur().value === '(') {
          const params = this.parseParamList();
          // optional trailing `const` / `override`
          while (this.matchId('const') || this.matchId('override') || this.matchId('noexcept')) {
            // consume qualifiers
          }
          if (this.cur().kind === 'PUNC' && this.cur().value === '{') {
            const blk = this.parseBlock();
            clsDef.methods[mName] = {
              kind: 'FuncDecl',
              name: mName,
              returnType: mType,
              params,
              body: blk.statements,
              line: ln,
            };
          } else {
            this.matchPunc(';');
          }
          continue;
        }
        const vars = this.parseVarDeclRest(mType, mName, ln, true);
        vars.forEach((v) => clsDef.fields.push({ name: v.name, dataType: v.dataType, init: v.init }));
        continue;
      }
      this.next();
    }
    this.expectPunc('}');
    this.matchPunc(';');
  }

  parseProgram(): Extract<ASTNode, { kind: 'Program' }> {
    const body: ASTNode[] = [];
    let namespaceDepth = 0;
    while (this.cur().kind !== 'EOF') {
      try {
        if (this.matchPunc(';')) continue;
        if (namespaceDepth > 0 && this.matchPunc('}')) {
          namespaceDepth--;
          continue;
        }
        if (this.matchId('template')) {
          this.skipAngleTemplate();
          continue;
        }
        if (this.matchId('namespace')) {
          while (this.cur().kind === 'ID' || this.matchPunc('::')) {
            if (this.cur().kind === 'ID') this.next();
          }
          if (this.matchPunc('{')) {
            namespaceDepth++;
          } else {
            this.matchPunc(';');
          }
          continue;
        }
        if (this.matchId('class') || this.matchId('struct')) {
          this.parseClassDecl();
          continue;
        }
        if (this.matchId('enum')) {
          this.skipBraceOrSemi();
          continue;
        }
        if (this.matchId('typedef') || this.matchId('using')) {
          this.skipToSemi();
          continue;
        }

        // Out-of-line ClassName::ClassName(...) { ... } constructor
        if (
          this.cur().kind === 'ID' &&
          this.cur(1).kind === 'PUNC' &&
          this.cur(1).value === '::' &&
          this.cur(2).kind === 'ID' &&
          this.cur(2).value === this.cur().value &&
          this.cur(3).kind === 'PUNC' &&
          this.cur(3).value === '('
        ) {
          const clsName = this.next().value;
          this.next(); // ::
          this.next(); // ClassName
          const params = this.parseParamList();
          const initStmts = this.parseCtorInitializerList();
          const clsDef = this.ensureClassDef(clsName);
          if (this.cur().kind === 'PUNC' && this.cur().value === '{') {
            const blk = this.parseBlock();
            clsDef.constructors.push({ params, body: [...initStmts, ...blk.statements] });
          } else {
            this.matchPunc(';');
          }
          continue;
        }

        if (this.isTypeStart()) {
          const savedPos = this.pos;
          const line = this.cur().line;
          const typeName = this.parseTypeName();
          if (this.cur().kind !== 'ID') {
            this.pos = savedPos;
            const t = this.next();
            this.errors.push({
              severity: 'error',
              file: this.fileName,
              line: t.line,
              column: t.col,
              message: `Pengisytiharan tidak sah berhampiran '${t.value}'.`,
            });
            continue;
          }
          const nameTok = this.next();
          // Out-of-line ClassName::method(...) { ... }
          if (
            this.cur().kind === 'PUNC' &&
            this.cur().value === '::' &&
            this.cur(1).kind === 'ID'
          ) {
            const clsName = nameTok.value;
            this.next(); // ::
            const methodTok = this.next();
            if (this.cur().kind === 'PUNC' && this.cur().value === '(' && this.looksLikeFuncDecl()) {
              const fnDecl = this.parseFuncDecl(typeName, methodTok.value, line);
              this.ensureClassDef(clsName).methods[methodTok.value] = fnDecl;
              continue;
            }
          }
          if (this.cur().kind === 'PUNC' && this.cur().value === '(' && this.looksLikeFuncDecl()) {
            body.push(this.parseFuncDecl(typeName, nameTok.value, line));
            continue;
          }
          if (this.cur().kind === 'PUNC' && this.cur().value === '(' && this.looksLikeFuncProto()) {
            this.skipFuncProto();
            continue;
          }
          body.push(...this.parseVarDeclRest(typeName, nameTok.value, line, true));
          continue;
        }

        const st = this.parseStatement();
        if (st) body.push(st);
      } catch {
        this.synchronize();
      }
    }
    return { kind: 'Program', body, line: 1 };
  }

  private looksLikeFuncDecl(): boolean {
    if (this.cur().value !== '(') return false;
    let depth = 0;
    let j = this.pos;
    while (j < this.tokens.length && this.tokens[j].kind !== 'EOF') {
      const tok = this.tokens[j];
      if (tok.kind === 'PUNC') {
        if (tok.value === '(') depth++;
        else if (tok.value === ')') {
          depth--;
          if (depth === 0) {
            let k = j + 1;
            while (
              k < this.tokens.length &&
              this.tokens[k].kind === 'ID' &&
              ['const', 'override', 'noexcept', 'final'].includes(this.tokens[k].value)
            ) {
              k++;
            }
            const after = this.tokens[k];
            return Boolean(after && after.kind === 'PUNC' && after.value === '{');
          }
        }
      }
      j++;
    }
    return false;
  }

  private looksLikeFuncProto(): boolean {
    if (this.cur().value !== '(') return false;
    let depth = 0;
    let j = this.pos;
    while (j < this.tokens.length && this.tokens[j].kind !== 'EOF') {
      const tok = this.tokens[j];
      if (tok.kind === 'PUNC') {
        if (tok.value === '(') depth++;
        else if (tok.value === ')') {
          depth--;
          if (depth === 0) {
            let k = j + 1;
            let hasQual = false;
            while (
              k < this.tokens.length &&
              this.tokens[k].kind === 'ID' &&
              ['const', 'override', 'noexcept', 'final'].includes(this.tokens[k].value)
            ) {
              hasQual = true;
              k++;
            }
            const after = this.tokens[k];
            if (!after || after.kind !== 'PUNC' || after.value !== ';') return false;
            if (hasQual || j === this.pos + 1) return true;
            const firstInner = this.tokens[this.pos + 1];
            return Boolean(
              firstInner &&
                firstInner.kind === 'ID' &&
                (TYPE_QUALIFIERS.has(firstInner.value) ||
                  BASE_TYPES.has(firstInner.value) ||
                  this.extraTypes.has(firstInner.value))
            );
          }
        }
      }
      j++;
    }
    return false;
  }

  private skipFuncProto(): void {
    if (!this.matchPunc('(')) return;
    let depth = 1;
    while (this.cur().kind !== 'EOF' && depth > 0) {
      const t = this.next();
      if (t.kind === 'PUNC') {
        if (t.value === '(') depth++;
        else if (t.value === ')') depth--;
      }
    }
    while (this.matchId('const') || this.matchId('override') || this.matchId('noexcept') || this.matchId('final')) {
      // consume qualifiers
    }
    this.matchPunc(';');
  }

  private parseFuncDecl(
    returnType: string,
    name: string,
    line: number
  ): Extract<ASTNode, { kind: 'FuncDecl' }> {
    this.expectPunc('(');
    const params: FuncParam[] = [];
    while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === ')')) {
      const pType = this.parseTypeName();
      const pName = this.cur().kind === 'ID' ? this.next().value : `arg${params.length}`;
      if (this.matchPunc('[')) {
        while (this.cur().kind !== 'EOF' && !this.matchPunc(']')) this.next();
      }
      if (this.matchPunc('=')) {
        let parenDepth = 0;
        while (
          this.cur().kind !== 'EOF' &&
          !(
            this.cur().kind === 'PUNC' &&
            parenDepth === 0 &&
            (this.cur().value === ',' || this.cur().value === ')')
          )
        ) {
          const tk = this.next();
          if (tk.kind === 'PUNC' && tk.value === '(') parenDepth++;
          else if (tk.kind === 'PUNC' && tk.value === ')' && parenDepth > 0) parenDepth--;
        }
      }
      params.push({ name: pName, dataType: pType });
      if (!this.matchPunc(',')) break;
    }
    this.expectPunc(')');
    while (this.matchId('const') || this.matchId('override') || this.matchId('noexcept') || this.matchId('final')) {
      // consume qualifiers
    }
    const block = this.parseBlock();
    return { kind: 'FuncDecl', name, returnType, params, body: block.statements, line };
  }

  private parseVarDeclRest(
    dataType: string,
    firstName: string,
    line: number,
    expectSemi: boolean
  ): Array<Extract<ASTNode, { kind: 'VarDecl' }>> {
    const out: Array<Extract<ASTNode, { kind: 'VarDecl' }>> = [];
    let curName = firstName;
    while (true) {
      let isArray = false;
      let arraySize: ASTNode | null = null;
      let arrayElements: ASTNode[] | null = null;
      let ctorArgs: ASTNode[] | null = null;
      let init: ASTNode | null = null;

      if (this.matchPunc('(')) {
        const args: ASTNode[] = [];
        while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === ')')) {
          args.push(this.parseExpr());
          if (!this.matchPunc(',')) break;
        }
        this.expectPunc(')');
        ctorArgs = args;
      } else {
        while (this.matchPunc('[')) {
          isArray = true;
          if (!(this.cur().kind === 'PUNC' && this.cur().value === ']')) {
            const dimExpr = this.parseExpr();
            if (!arraySize) arraySize = dimExpr;
          }
          this.expectPunc(']');
        }

        if (this.matchPunc('=')) {
          if (this.matchPunc('{')) {
            isArray = true;
            const elems: ASTNode[] = [];
            while (
              this.cur().kind !== 'EOF' &&
              !(this.cur().kind === 'PUNC' && this.cur().value === '}')
            ) {
              elems.push(this.parseExpr());
              if (!this.matchPunc(',')) break;
            }
            this.expectPunc('}');
            arrayElements = elems;
          } else {
            init = this.parseExpr();
          }
        }
      }

      out.push({
        kind: 'VarDecl',
        dataType,
        name: curName,
        init,
        isArray,
        arraySize,
        arrayElements,
        ctorArgs,
        line,
      });

      if (this.matchPunc(',') && this.cur().kind === 'ID') {
        curName = this.next().value;
        continue;
      }
      break;
    }
    if (expectSemi) {
      this.expectPunc(';', `Dijangka ';' selepas pengisytiharan '${firstName}'.`);
    }
    return out;
  }

  private parseBlock(): Extract<ASTNode, { kind: 'Block' }> {
    const line = this.cur().line;
    this.expectPunc('{');
    const statements: ASTNode[] = [];
    while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === '}')) {
      const before = this.pos;
      const st = this.parseStatement();
      if (st) statements.push(st);
      if (this.pos === before) this.next();
    }
    this.expectPunc('}', "Dijangka '}' untuk menutup blok kod.");
    return { kind: 'Block', statements, line };
  }

  private parseStatement(): ASTNode | null {
    if (this.cur().kind === 'EOF') return null;
    if (this.matchPunc(';')) return null;
    const line = this.cur().line;

    if (this.cur().kind === 'PUNC' && this.cur().value === '{') {
      return this.parseBlock();
    }
    if (this.matchId('if')) {
      this.expectPunc('(');
      let test: ASTNode;
      if (this.cur().kind === 'PUNC' && this.cur().value === ')') {
        this.errors.push({
          severity: 'error',
          file: this.fileName,
          line: this.cur().line,
          column: this.cur().col,
          message: "Dijangka ungkapan syarat di dalam 'if (...)'.",
        });
        test = { kind: 'Literal', value: false, line };
      } else {
        test = this.parseExpr();
      }
      this.expectPunc(')');
      const consequent = this.parseStatement() ?? { kind: 'Block', statements: [], line };
      const alternate = this.matchId('else')
        ? this.parseStatement() ?? { kind: 'Block', statements: [], line }
        : null;
      return { kind: 'If', test, consequent, alternate, line };
    }
    if (this.matchId('else')) {
      this.errors.push({
        severity: 'error',
        file: this.fileName,
        line,
        column: this.cur().col,
        message: "Ralat: 'else' tanpa penyataan 'if' yang sepadan.",
      });
      return this.parseStatement();
    }
    if (this.matchId('for')) {
      this.expectPunc('(');
      let init: ASTNode | null = null;
      if (!this.matchPunc(';')) {
        if (this.isTypeStart()) {
          const dt = this.parseTypeName();
          const nm = this.cur().kind === 'ID' ? this.next().value : 'i';
          init = this.parseVarDeclRest(dt, nm, line, false)[0] ?? null;
        } else {
          init = this.parseExpr();
        }
        this.expectPunc(';');
      }
      let test: ASTNode | null = null;
      if (!this.matchPunc(';')) {
        test = this.parseExpr();
        this.expectPunc(';');
      }
      let update: ASTNode | null = null;
      if (!(this.cur().kind === 'PUNC' && this.cur().value === ')')) {
        update = this.parseExpr();
      }
      this.expectPunc(')');
      const body = this.parseStatement() ?? { kind: 'Block', statements: [], line };
      return { kind: 'For', init, test, update, body, line };
    }
    if (this.matchId('while')) {
      this.expectPunc('(');
      const test = this.parseExpr();
      this.expectPunc(')');
      const body = this.parseStatement() ?? { kind: 'Block', statements: [], line };
      return { kind: 'While', test, body, line };
    }
    if (this.matchId('do')) {
      const body = this.parseStatement() ?? { kind: 'Block', statements: [], line };
      this.matchId('while');
      this.expectPunc('(');
      const test = this.parseExpr();
      this.expectPunc(')');
      this.expectPunc(';');
      return { kind: 'While', test, body, doWhile: true, line };
    }
    if (this.matchId('switch')) {
      return this.parseSwitchAsIf(line);
    }
    if (this.matchId('break')) {
      this.expectPunc(';');
      return { kind: 'Break', line };
    }
    if (this.matchId('continue')) {
      this.expectPunc(';');
      return { kind: 'Continue', line };
    }
    if (this.matchId('return')) {
      const argument =
        !(this.cur().kind === 'PUNC' && this.cur().value === ';') ? this.parseExpr() : null;
      this.expectPunc(';');
      return { kind: 'Return', argument, line };
    }
    if (this.isTypeStart()) {
      const dt = this.parseTypeName();
      if (this.cur().kind === 'ID') {
        const nm = this.next().value;
        const decls = this.parseVarDeclRest(dt, nm, line, true);
        return decls.length === 1 ? decls[0] : { kind: 'Block', statements: decls, line };
      }
    }
    const expr = this.parseExpr();
    this.expectPunc(';', "Dijangka ';' pada akhir penyataan.");
    return { kind: 'ExprStmt', expression: expr, line };
  }

  private parseSwitchAsIf(line: number): ASTNode {
    this.expectPunc('(');
    const disc = this.parseExpr();
    this.expectPunc(')');
    this.expectPunc('{');

    const branches: Array<{ tests: ASTNode[]; stmts: ASTNode[] }> = [];
    let defaultBranch: { stmts: ASTNode[] } | null = null;
    let pendingTests: ASTNode[] = [];
    let activeTarget: { stmts: ASTNode[] } | null = null;

    while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === '}')) {
      if (this.matchId('case')) {
        const valExpr = this.parseExpr();
        this.expectPunc(':');
        pendingTests.push({ kind: 'Binary', operator: '==', left: disc, right: valExpr, line });
        activeTarget = null;
      } else if (this.matchId('default')) {
        this.expectPunc(':');
        pendingTests = [];
        defaultBranch = defaultBranch ?? { stmts: [] };
        activeTarget = defaultBranch;
      } else {
        const before = this.pos;
        const st = this.parseStatement();
        if (this.pos === before) {
          this.next();
          continue;
        }
        if (pendingTests.length > 0) {
          const branch = { tests: pendingTests, stmts: [] as ASTNode[] };
          branches.push(branch);
          pendingTests = [];
          activeTarget = branch;
        }
        if (st && activeTarget) {
          if (st.kind === 'Break') {
            activeTarget = null;
          } else {
            activeTarget.stmts.push(st);
          }
        }
      }
    }
    this.expectPunc('}');

    let chain: ASTNode = defaultBranch
      ? { kind: 'Block', statements: defaultBranch.stmts, line }
      : { kind: 'Block', statements: [], line };
    for (let i = branches.length - 1; i >= 0; i--) {
      const b = branches[i];
      let combinedTest = b.tests[0];
      for (let t = 1; t < b.tests.length; t++) {
        combinedTest = { kind: 'Binary', operator: '||', left: combinedTest, right: b.tests[t], line };
      }
      const block: ASTNode = { kind: 'Block', statements: b.stmts, line };
      chain = { kind: 'If', test: combinedTest, consequent: block, alternate: chain, line };
    }
    return chain;
  }

  private parseExpr(): ASTNode {
    return this.parseAssign();
  }

  private parseAssign(): ASTNode {
    const left = this.parseTernary();
    const c = this.cur();
    if (c.kind === 'PUNC' && ['=', '+=', '-=', '*=', '/=', '%='].includes(c.value)) {
      const op = this.next().value;
      const right = this.parseAssign();
      return { kind: 'Assign', operator: op, left, right, line: c.line };
    }
    return left;
  }

  private parseTernary(): ASTNode {
    const test = this.parseLogicalOr();
    if (this.matchPunc('?')) {
      const line = this.cur().line;
      const consequent = this.parseExpr();
      this.expectPunc(':');
      const alternate = this.parseTernary();
      return { kind: 'Ternary', test, consequent, alternate, line };
    }
    return test;
  }

  private parseLogicalOr(): ASTNode {
    let left = this.parseLogicalAnd();
    while (this.cur().kind === 'PUNC' && this.cur().value === '||') {
      const op = this.next().value;
      const right = this.parseLogicalAnd();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseLogicalAnd(): ASTNode {
    let left = this.parseBitOr();
    while (this.cur().kind === 'PUNC' && this.cur().value === '&&') {
      const op = this.next().value;
      const right = this.parseBitOr();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseBitOr(): ASTNode {
    let left = this.parseBitXor();
    while (this.cur().kind === 'PUNC' && this.cur().value === '|') {
      const op = this.next().value;
      const right = this.parseBitXor();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseBitXor(): ASTNode {
    let left = this.parseBitAnd();
    while (this.cur().kind === 'PUNC' && this.cur().value === '^') {
      const op = this.next().value;
      const right = this.parseBitAnd();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseBitAnd(): ASTNode {
    let left = this.parseEquality();
    while (this.cur().kind === 'PUNC' && this.cur().value === '&') {
      const op = this.next().value;
      const right = this.parseEquality();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseEquality(): ASTNode {
    let left = this.parseRelational();
    while (this.cur().kind === 'PUNC' && (this.cur().value === '==' || this.cur().value === '!=')) {
      const op = this.next().value;
      const right = this.parseRelational();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseRelational(): ASTNode {
    let left = this.parseShift();
    while (this.cur().kind === 'PUNC' && ['<', '<=', '>', '>='].includes(this.cur().value)) {
      const op = this.next().value;
      const right = this.parseShift();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseShift(): ASTNode {
    let left = this.parseAdditive();
    while (this.cur().kind === 'PUNC' && (this.cur().value === '<<' || this.cur().value === '>>')) {
      const op = this.next().value;
      const right = this.parseAdditive();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseAdditive(): ASTNode {
    let left = this.parseMultiplicative();
    while (this.cur().kind === 'PUNC' && (this.cur().value === '+' || this.cur().value === '-')) {
      const op = this.next().value;
      const right = this.parseMultiplicative();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseMultiplicative(): ASTNode {
    let left = this.parseUnary();
    while (
      this.cur().kind === 'PUNC' &&
      (this.cur().value === '*' || this.cur().value === '/' || this.cur().value === '%')
    ) {
      const op = this.next().value;
      const right = this.parseUnary();
      left = { kind: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseUnary(): ASTNode {
    const c = this.cur();
    if (c.kind === 'PUNC' && c.value === '(' && this.isTypeStart(this.pos + 1)) {
      const saved = this.pos;
      this.next();
      this.parseTypeName();
      if (this.matchPunc(')')) {
        return this.parseUnary();
      }
      this.pos = saved;
    }
    if (c.kind === 'PUNC' && ['!', '-', '+', '~', '++', '--', '&', '*'].includes(c.value)) {
      const op = this.next().value;
      const arg = this.parseUnary();
      return { kind: 'Unary', operator: op, argument: arg, prefix: true, line: c.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ASTNode {
    let expr = this.parsePrimary();
    while (true) {
      const c = this.cur();
      if (this.matchPunc('(')) {
        const args: ASTNode[] = [];
        while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === ')')) {
          args.push(this.parseExpr());
          if (!this.matchPunc(',')) break;
        }
        this.expectPunc(')');
        expr = { kind: 'Call', callee: expr, args, line: c.line };
        continue;
      }
      if (this.matchPunc('[')) {
        const idx = this.parseExpr();
        this.expectPunc(']');
        expr = { kind: 'Index', obj: expr, index: idx, line: c.line };
        continue;
      }
      if (this.matchPunc('.') || this.matchPunc('->') || this.matchPunc('::')) {
        const prop = this.cur().kind === 'ID' ? this.next().value : '';
        expr = { kind: 'Member', obj: expr, property: prop, line: c.line };
        continue;
      }
      if (c.kind === 'PUNC' && (c.value === '++' || c.value === '--')) {
        const op = this.next().value;
        expr = { kind: 'Unary', operator: op, argument: expr, prefix: false, line: c.line };
        continue;
      }
      break;
    }
    return expr;
  }

  private parsePrimary(): ASTNode {
    const c = this.cur();
    if (c.kind === 'NUM') {
      this.next();
      const cleaned = c.value.replace(/[uUlLfF]+$/, '');
      let numVal = 0;
      if (/^0b/i.test(cleaned)) {
        numVal = parseInt(cleaned.slice(2), 2) || 0;
      } else if (/^0x/i.test(cleaned)) {
        numVal = parseInt(cleaned.slice(2), 16) || 0;
      } else {
        numVal = parseFloat(cleaned) || 0;
      }
      return { kind: 'Literal', value: numVal, line: c.line };
    }
    if (c.kind === 'STR') {
      this.next();
      return { kind: 'Literal', value: c.value, line: c.line };
    }
    if (c.kind === 'ID') {
      this.next();
      if (c.value === 'true') return { kind: 'Literal', value: true, line: c.line };
      if (c.value === 'false') return { kind: 'Literal', value: false, line: c.line };
      if (c.value === 'NULL' || c.value === 'nullptr') return { kind: 'Literal', value: 0, line: c.line };
      return { kind: 'Identifier', name: c.value, line: c.line };
    }
    if (this.matchPunc('(')) {
      const expr = this.parseExpr();
      this.expectPunc(')');
      return expr;
    }
    if (this.matchPunc('{')) {
      const elems: ASTNode[] = [];
      while (this.cur().kind !== 'EOF' && !(this.cur().kind === 'PUNC' && this.cur().value === '}')) {
        elems.push(this.parseExpr());
        if (!this.matchPunc(',')) break;
      }
      this.expectPunc('}');
      return { kind: 'ArrayLiteral', elements: elems, line: c.line };
    }
    this.errors.push({
      severity: 'error',
      file: this.fileName,
      line: c.line,
      column: c.col,
      message: `Token tidak dijangka '${c.value || 'EOF'}'.`,
    });
    this.next();
    return { kind: 'Literal', value: 0, line: c.line };
  }

  private skipToSemi(): void {
    while (this.cur().kind !== 'EOF' && !this.matchPunc(';')) this.next();
  }

  private skipBraceOrSemi(): void {
    while (this.cur().kind !== 'EOF') {
      if (this.matchPunc(';')) return;
      if (this.matchPunc('{')) {
        let depth = 1;
        while (this.cur().kind !== 'EOF' && depth > 0) {
          if (this.matchPunc('{')) depth++;
          else if (this.matchPunc('}')) depth--;
          else this.next();
        }
        this.matchPunc(';');
        return;
      }
      this.next();
    }
  }

  private synchronize(): void {
    while (this.cur().kind !== 'EOF') {
      if (this.matchPunc(';')) return;
      if (this.cur().kind === 'PUNC' && this.cur().value === '}') return;
      this.next();
    }
  }
}

// =====================================================================
// MicroPython Parser & Validator (.py files)
// =====================================================================

function tokenizePythonExpr(lineStr: string, lineNum: number, fileName: string, errors: CompileDiagnostic[]): Token[] {
  const res = tokenizeCpp(
    lineStr
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\b/g, '!')
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, '0'),
    fileName,
    errors
  );
  res.tokens.forEach((t) => {
    t.line = lineNum;
  });
  return res.tokens;
}

function stripPyComment(raw: string): string {
  let q: string | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (q) {
      if (ch === '\\') i++;
      else if (ch === q) q = null;
    } else {
      if (ch === '"' || ch === "'") q = ch;
      else if (ch === '#') return raw.slice(0, i);
    }
  }
  return raw;
}

function parsePythonExprStr(exprStr: string, lineNum: number, fileName: string, errors: CompileDiagnostic[]): ASTNode {
  const toks = tokenizePythonExpr(exprStr, lineNum, fileName, errors);
  const p = new CppParser(toks, fileName, errors, new Set());
  // Parse single expression via private helper access through parseProgram fallback
  const dummyWrapped = tokenizePythonExpr(`${exprStr};`, lineNum, fileName, errors);
  const p2 = new CppParser(dummyWrapped, fileName, errors, new Set());
  const prog = p2.parseProgram();
  void p;
  const first = prog.body[0];
  if (first && first.kind === 'ExprStmt') return first.expression;
  return { kind: 'Literal', value: 0, line: lineNum };
}

function parseMicroPythonFile(
  source: string,
  fileName: string,
  errors: CompileDiagnostic[]
): Extract<ASTNode, { kind: 'Program' }> {
  const rawLines = source.split(/\r?\n/);
  interface PyLine {
    indent: number;
    text: string;
    lineNum: number;
  }
  const pyLines: PyLine[] = [];
  rawLines.forEach((r, idx) => {
    const clean = stripPyComment(r).replace(/\s+$/, '');
    if (!clean.trim()) return;
    const indentMatch = clean.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].replace(/\t/g, '    ').length : 0;
    pyLines.push({ indent, text: clean.trim(), lineNum: idx + 1 });
  });

  let idx = 0;

  const parseSuite = (minIndent: number): ASTNode[] => {
    const stmts: ASTNode[] = [];
    while (idx < pyLines.length && pyLines[idx].indent >= minIndent) {
      const cur = pyLines[idx];
      idx++;
      const txt = cur.text;
      const ln = cur.lineNum;

      if (txt.startsWith('import ') || txt.startsWith('from ')) {
        continue;
      }
      if (txt.startsWith('def ')) {
        const m = txt.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:$/);
        if (!m) {
          errors.push({
            severity: 'error',
            file: fileName,
            line: ln,
            column: 1,
            message: `Sintaks definisi fungsi Python tidak sah: '${txt}'.`,
          });
          continue;
        }
        const fnName = m[1];
        const params: FuncParam[] = m[2]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((name) => ({ name, dataType: 'var' }));
        const nextIndent = idx < pyLines.length ? pyLines[idx].indent : cur.indent + 4;
        const body = nextIndent > cur.indent ? parseSuite(nextIndent) : [];
        stmts.push({ kind: 'FuncDecl', name: fnName, returnType: 'var', params, body, line: ln });
        continue;
      }
      if (txt.startsWith('while ') && txt.endsWith(':')) {
        const test = parsePythonExprStr(txt.slice(6, -1), ln, fileName, errors);
        const nextIndent = idx < pyLines.length ? pyLines[idx].indent : cur.indent + 4;
        const bodyStmts = nextIndent > cur.indent ? parseSuite(nextIndent) : [];
        stmts.push({ kind: 'While', test, body: { kind: 'Block', statements: bodyStmts, line: ln }, line: ln });
        continue;
      }
      const pyIfM = txt.match(/^if\s+(.+):$/);
      if (pyIfM) {
        const test = parsePythonExprStr(pyIfM[1], ln, fileName, errors);
        const nextIndent = idx < pyLines.length ? pyLines[idx].indent : cur.indent + 4;
        const conStmts = nextIndent > cur.indent ? parseSuite(nextIndent) : [];
        const rootIf: Extract<ASTNode, { kind: 'If' }> = {
          kind: 'If',
          test,
          consequent: { kind: 'Block', statements: conStmts, line: ln },
          alternate: null,
          line: ln,
        };
        let tailIf = rootIf;
        while (idx < pyLines.length && pyLines[idx].indent === cur.indent) {
          const pyElifM = pyLines[idx].text.match(/^elif\s+(.+):$/);
          if (pyElifM) {
            const elifLn = pyLines[idx].lineNum;
            const elifTest = parsePythonExprStr(pyElifM[1], elifLn, fileName, errors);
            idx++;
            const elifIndent = idx < pyLines.length ? pyLines[idx].indent : cur.indent + 4;
            const elifBody = elifIndent > cur.indent ? parseSuite(elifIndent) : [];
            const nextIf: Extract<ASTNode, { kind: 'If' }> = {
              kind: 'If',
              test: elifTest,
              consequent: { kind: 'Block', statements: elifBody, line: elifLn },
              alternate: null,
              line: elifLn,
            };
            tailIf.alternate = nextIf;
            tailIf = nextIf;
          } else if (/^else\s*:$/.test(pyLines[idx].text)) {
            const elseLn = pyLines[idx].lineNum;
            idx++;
            const elseIndent = idx < pyLines.length ? pyLines[idx].indent : cur.indent + 4;
            const elseBody = elseIndent > cur.indent ? parseSuite(elseIndent) : [];
            tailIf.alternate = { kind: 'Block', statements: elseBody, line: elseLn };
            break;
          } else {
            break;
          }
        }
        stmts.push(rootIf);
        continue;
      }
      if (/^(?:elif\s+.+|else\s*):$/.test(txt)) {
        errors.push({
          severity: 'error',
          file: fileName,
          line: ln,
          column: 1,
          message: `Ralat Python: '${txt.startsWith('elif') ? 'elif' : 'else'}' tanpa 'if' yang sepadan.`,
        });
        const badIndent = idx < pyLines.length ? pyLines[idx].indent : cur.indent + 4;
        if (badIndent > cur.indent) parseSuite(badIndent);
        continue;
      }
      if (txt.startsWith('for ') && txt.endsWith(':')) {
        const fm = txt.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+):$/);
        if (!fm) {
          errors.push({
            severity: 'error',
            file: fileName,
            line: ln,
            column: 1,
            message: `Gelung 'for' Python tidak sah: '${txt}'.`,
          });
          continue;
        }
        const loopVar = fm[1];
        const iterExpr = parsePythonExprStr(fm[2], ln, fileName, errors);
        const nextIndent = idx < pyLines.length ? pyLines[idx].indent : cur.indent + 4;
        const bodyStmts = nextIndent > cur.indent ? parseSuite(nextIndent) : [];
        stmts.push({
          kind: 'For',
          rangeVar: loopVar,
          rangeIter: iterExpr,
          body: { kind: 'Block', statements: bodyStmts, line: ln },
          line: ln,
        });
        continue;
      }
      if (txt === 'break') {
        stmts.push({ kind: 'Break', line: ln });
        continue;
      }
      if (txt === 'continue') {
        stmts.push({ kind: 'Continue', line: ln });
        continue;
      }
      if (txt === 'pass') {
        continue;
      }
      if (txt.startsWith('return')) {
        const rest = txt.slice(6).trim();
        stmts.push({
          kind: 'Return',
          argument: rest ? parsePythonExprStr(rest, ln, fileName, errors) : null,
          line: ln,
        });
        continue;
      }
      // Assignment or expression
      const assignM = txt.match(/^([A-Za-z_]\w*)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/);
      if (assignM && !txt.includes('==')) {
        const [, varName, op, rhs] = assignM;
        const rhsNode = parsePythonExprStr(rhs, ln, fileName, errors);
        stmts.push({
          kind: 'Assign',
          operator: op,
          left: { kind: 'Identifier', name: varName, line: ln },
          right: rhsNode,
          line: ln,
        });
        continue;
      }
      const exprNode = parsePythonExprStr(txt, ln, fileName, errors);
      stmts.push({ kind: 'ExprStmt', expression: exprNode, line: ln });
    }
    return stmts;
  };

  const body = parseSuite(0);
  return { kind: 'Program', body, line: 1 };
}

function walkAst(node: ASTNode, visitor: (n: ASTNode) => void): void {
  visitor(node);
  switch (node.kind) {
    case 'Program':
      node.body.forEach((c) => walkAst(c, visitor));
      break;
    case 'FuncDecl':
      node.body.forEach((c) => walkAst(c, visitor));
      break;
    case 'Block':
      node.statements.forEach((c) => walkAst(c, visitor));
      break;
    case 'ExprStmt':
      walkAst(node.expression, visitor);
      break;
    case 'If':
      walkAst(node.test, visitor);
      walkAst(node.consequent, visitor);
      if (node.alternate) walkAst(node.alternate, visitor);
      break;
    case 'For':
      if (node.init) walkAst(node.init, visitor);
      if (node.test) walkAst(node.test, visitor);
      if (node.update) walkAst(node.update, visitor);
      if (node.rangeIter) walkAst(node.rangeIter, visitor);
      walkAst(node.body, visitor);
      break;
    case 'While':
      walkAst(node.test, visitor);
      walkAst(node.body, visitor);
      break;
    case 'Return':
      if (node.argument) walkAst(node.argument, visitor);
      break;
    case 'VarDecl':
      if (node.init) walkAst(node.init, visitor);
      node.arrayElements?.forEach((c) => walkAst(c, visitor));
      node.ctorArgs?.forEach((c) => walkAst(c, visitor));
      break;
    case 'Assign':
    case 'Binary':
      walkAst(node.left, visitor);
      walkAst(node.right, visitor);
      break;
    case 'Ternary':
      walkAst(node.test, visitor);
      walkAst(node.consequent, visitor);
      walkAst(node.alternate, visitor);
      break;
    case 'Unary':
      walkAst(node.argument, visitor);
      break;
    case 'Call':
      walkAst(node.callee, visitor);
      node.args.forEach((c) => walkAst(c, visitor));
      break;
    case 'Index':
      walkAst(node.obj, visitor);
      walkAst(node.index, visitor);
      break;
    case 'Member':
      walkAst(node.obj, visitor);
      break;
    case 'ArrayLiteral':
      node.elements.forEach((c) => walkAst(c, visitor));
      break;
  }
}

export function compileArduinoSketch(
  files: SketchFileTab[],
  board: BoardDefinition,
  libraries: ArduinoLibrary[]
): CompileResult {
  const errors: CompileDiagnostic[] = [];
  const warnings: CompileDiagnostic[] = [];
  const allIncludes: string[] = [];
  const missingLibraries: string[] = [];
  const defines: Record<string, string> = {};

  const hasPyMain =
    files.some((f) => f.name.toLowerCase().endsWith('.py')) &&
    !files.some((f) => f.name.toLowerCase().endsWith('.ino'));

  const language: 'cpp' | 'micropython' = hasPyMain ? 'micropython' : 'cpp';
  const programBodies: ASTNode[] = [];
  const classesMap: Record<string, ClassDefPayload> = {};

  if (language === 'micropython') {
    for (const file of files) {
      if (!file.name.toLowerCase().endsWith('.py')) continue;
      const parsed = parseMicroPythonFile(file.content, file.name, errors);
      programBodies.push(...parsed.body);
    }
    if (programBodies.length === 0 && errors.length === 0) {
      warnings.push({
        severity: 'warning',
        file: files[0]?.name ?? 'main.py',
        line: 1,
        column: 1,
        message: 'Fail MicroPython kosong.',
      });
    }
  } else {
    const localHeaderNames = new Set(files.map((f) => normalizeHeaderPath(f.name)));
    const extraTypes = new Set(libraries.map((l) => l.name.replace(/\s+/g, '_')));
    for (const l of libraries) {
      for (const h of l.headers) {
        const sym = h.split('/').pop()?.replace(/\.(h|hpp)$/i, '');
        if (sym) extraTypes.add(sym);
      }
    }
    const includedCustomLibs: ArduinoLibrary[] = [];
    const seenLibIds = new Set<string>();

    // Seed board macros for #ifdef / #if preprocessor blocks
    const boardMacros: Record<string, string> = {
      ARDUINO: '10819',
      ...(board.family === 'esp32'
        ? { ESP32: '1', ARDUINO_ARCH_ESP32: '1' }
        : board.id === 'esp8266' || board.family === 'esp8266'
        ? { ESP8266: '1', ARDUINO_ARCH_ESP8266: '1' }
        : board.id.startsWith('pico') || board.family === 'rp2040'
        ? { ARDUINO_ARCH_RP2040: '1', ARDUINO_RASPBERRY_PI_PICO: '1' }
        : board.id === 'bluepill'
        ? { ARDUINO_ARCH_STM32: '1', STM32F1: '1' }
        : board.id.startsWith('teensy')
        ? { ARDUINO_ARCH_TEENSY: '1' }
        : board.id === 'due'
        ? { ARDUINO_ARCH_SAM: '1', ARDUINO_SAM_DUE: '1' }
        : board.id.startsWith('uno_r4')
        ? { ARDUINO_ARCH_RENESAS: '1', ARDUINO_UNOR4_MINIMA: board.id === 'uno_r4_minima' ? '1' : '0' }
        : board.id === 'giga_r1_wifi'
        ? { ARDUINO_ARCH_MBED: '1' }
        : {
            ARDUINO_ARCH_AVR: '1',
            ...(board.id === 'uno' ? { ARDUINO_AVR_UNO: '1' } : {}),
            ...(board.id === 'mega2560' ? { ARDUINO_AVR_MEGA2560: '1' } : {}),
            ...(board.id === 'nano' ? { ARDUINO_AVR_NANO: '1' } : {}),
          }),
    };
    Object.assign(defines, boardMacros);

    // First pass: tokenize sketch files, gather includes, and collect library files from shared folder
    const sketchTokens: Array<{ file: SketchFileTab; tokens: Token[] }> = [];
    for (const file of files) {
      const tokRes = tokenizeCpp(file.content, file.name, errors, defines);
      Object.assign(defines, tokRes.defines);

      for (const inc of tokRes.includes) {
        if (!allIncludes.includes(inc.header)) {
          allIncludes.push(inc.header);
        }
        const normInc = normalizeHeaderPath(inc.header);
        const incBase = normInc.split('/').pop() ?? normInc;
        if (CORE_BUILTIN_HEADERS.has(incBase) || CORE_BUILTIN_HEADERS.has(normInc) || localHeaderNames.has(normInc)) {
          continue;
        }

        const matchedLib = libraries.find((lib) => matchesLibraryHeader(lib.headers, inc.header));
        if (matchedLib) {
          if (!matchedLib.installed && !missingLibraries.includes(inc.header)) {
            missingLibraries.push(inc.header);
            warnings.push({
              severity: 'warning',
              file: file.name,
              line: inc.line,
              column: 1,
              missingHeader: inc.header,
              message: `Library '${matchedLib.name}' (${inc.header}) belum dipasang.`,
            });
          } else {
            if (matchedLib.architectures && matchedLib.architectures.length > 0 && !matchedLib.architectures.includes('*')) {
              const bArch = (board.fqbn.split(':')[1] || board.family || 'avr').toLowerCase();
              const okArch = matchedLib.architectures.some((a) => {
                const low = a.toLowerCase();
                return low === '*' || low === bArch || (bArch === 'renesas_uno' && low === 'renesas');
              });
              if (!okArch) {
                warnings.push({
                  severity: 'warning',
                  file: file.name,
                  line: inc.line,
                  column: 1,
                  message: `Seni bina library '${matchedLib.name}' (${matchedLib.architectures.join(', ')}) mungkin tidak serasi dengan ${board.name} (${bArch}).`,
                });
              }
            }
            if (matchedLib.simStatus === 'UNSUPPORTED') {
              warnings.push({
                severity: 'warning',
                file: file.name,
                line: inc.line,
                column: 1,
                message:
                  matchedLib.hardwareNoteMs ||
                  `Library '${matchedLib.name}' memerlukan perkakasan fizikal sebenar atau arduino-cli pada PC.`,
              });
            }
          }
          if (matchedLib.installed && matchedLib.files && matchedLib.files.length > 0 && !seenLibIds.has(matchedLib.id)) {
            seenLibIds.add(matchedLib.id);
            includedCustomLibs.push(matchedLib);
          }
        } else if (!missingLibraries.includes(inc.header)) {
          missingLibraries.push(inc.header);
          warnings.push({
            severity: 'warning',
            file: file.name,
            line: inc.line,
            column: 1,
            missingHeader: inc.header,
            message: `Header '${inc.header}' tiada dalam senarai library terpasang.`,
          });
        }
      }

      sketchTokens.push({ file, tokens: tokRes.tokens });
    }

    // Compile custom / .zip library .h and .cpp sources BEFORE sketch files so their classes & functions exist,
    // including transitive dependencies between installed libraries!
    for (let li = 0; li < includedCustomLibs.length; li++) {
      const lib = includedCustomLibs[li];
      const libErrors: CompileDiagnostic[] = [];
      const orderedFiles = [...(lib.files ?? [])].sort((a, b) => {
        const ah = /\.(h|hpp)$/i.test(a.name) ? 0 : 1;
        const bh = /\.(h|hpp)$/i.test(b.name) ? 0 : 1;
        return ah - bh;
      });
      for (const lf of orderedFiles) {
        const lowerName = lf.name.toLowerCase();
        if (!/\.(h|hpp|cpp|c)$/.test(lowerName)) continue;
        const libTok = tokenizeCpp(lf.content, `${lib.name}/${lf.name}`, libErrors, defines);
        Object.assign(defines, libTok.defines);
        for (const inc of libTok.includes) {
          const matchedDep = libraries.find((candidate) =>
            matchesLibraryHeader(candidate.headers, inc.header)
          );
          if (
            matchedDep &&
            matchedDep.installed &&
            matchedDep.files &&
            matchedDep.files.length > 0 &&
            !seenLibIds.has(matchedDep.id)
          ) {
            seenLibIds.add(matchedDep.id);
            includedCustomLibs.push(matchedDep);
          }
        }
        const libParser = new CppParser(
          libTok.tokens,
          `${lib.name}/${lf.name}`,
          libErrors,
          extraTypes,
          classesMap
        );
        const libAst = libParser.parseProgram();
        programBodies.push(...libAst.body);
      }
      if (libErrors.length > 0 && lib.isCustomCreated) {
        errors.push(...libErrors);
      }
    }

    // Parse main sketch files with all custom class types registered
    for (const entry of sketchTokens) {
      const parser = new CppParser(
        entry.tokens,
        entry.file.name,
        errors,
        extraTypes,
        classesMap
      );
      const parsed = parser.parseProgram();
      programBodies.push(...parsed.body);
    }

    const funcNames = new Set(
      programBodies
        .filter((n): n is Extract<ASTNode, { kind: 'FuncDecl' }> => n.kind === 'FuncDecl')
        .map((n) => n.name)
    );
    const mainFile = files[0]?.name ?? 'sketch.ino';
    if (!funcNames.has('setup')) {
      errors.push({
        severity: 'error',
        file: mainFile,
        line: 1,
        column: 1,
        message: "Fungsi wajib 'void setup()' tidak ditemui.",
      });
    }
    if (!funcNames.has('loop')) {
      errors.push({
        severity: 'error',
        file: mainFile,
        line: 1,
        column: 1,
        message: "Fungsi wajib 'void loop()' tidak ditemui.",
      });
    }

    const combinedProgram: ASTNode = { kind: 'Program', body: programBodies, line: 1 };
    const inputOnly = new Set(['34', '35', '36', '39']);
    walkAst(combinedProgram, (node) => {
      if ((node.kind === 'If' || node.kind === 'While') && node.test.kind === 'Assign' && node.test.operator === '=') {
        warnings.push({
          severity: 'warning',
          file: mainFile,
          line: node.test.line,
          column: 1,
          message: `Amaran: '=' (tetapan nilai) digunakan dalam syarat '${node.kind === 'If' ? 'if' : 'while'}' — adakah anda maksudkan '=='?`,
        });
      }
      if (board.family === 'esp32' && node.kind === 'Call' && node.callee.kind === 'Identifier') {
        const fn = node.callee.name;
        const arg0 = node.args[0];
        if ((fn === 'digitalWrite' || fn === 'analogWrite') && arg0?.kind === 'Literal') {
          const pinNum = String(arg0.value);
          if (inputOnly.has(pinNum)) {
            warnings.push({
              severity: 'warning',
              file: mainFile,
              line: node.line,
              column: 1,
              message: `ESP32 GPIO${pinNum} ialah pin Input Sahaja (ADC) — tidak menyokong output.`,
            });
          }
        }
      }
    });
    // Check ESP32 flash-SPI / strapping pins & AVR out-of-range pins
    const esp32ClassicFlashPins = new Set(['6', '7', '8', '9', '10', '11']);
    const validBoardPinSet = new Set([
      ...board.digitalPins,
      ...board.analogPins,
      ...board.pwmPins,
      ...board.dacPins,
      board.ledBuiltin,
    ]);
    walkAst(combinedProgram, (node) => {
      if (node.kind === 'Call' && node.callee.kind === 'Identifier') {
        const fn = node.callee.name;
        const arg0 = node.args[0];
        if (
          (fn === 'pinMode' || fn === 'digitalWrite' || fn === 'digitalRead' || fn === 'analogWrite' || fn === 'tone') &&
          arg0?.kind === 'Literal'
        ) {
          const pinTok = String(arg0.value).trim();
          if (/^\d+$/.test(pinTok) || /^A\d+$/.test(pinTok)) {
            if (!validBoardPinSet.has(pinTok) && board.family !== 'other') {
              warnings.push({
                severity: 'warning',
                file: mainFile,
                line: node.line,
                column: 1,
                message: `Pin '${pinTok}' mungkin tiada pada ${board.name} (julat digital: ${board.digitalPins[0]}..${board.digitalPins[board.digitalPins.length - 1]}).`,
              });
            }
            if (board.id === 'esp32' || board.id === 'esp32_wroom_32' || board.id === 'esp32_wrover') {
              if (esp32ClassicFlashPins.has(pinTok)) {
                errors.push({
                  severity: 'error',
                  file: mainFile,
                  line: node.line,
                  column: 1,
                  message: `ESP32 GPIO${pinTok} disambungkan ke memori SPI Flash dalaman — dilarang digunakan sebagai I/O (${fn}).`,
                });
              }
            }
            if (fn === 'analogWrite' && board.family === 'avr' && board.pwmPins.length > 0 && !board.pwmPins.includes(pinTok)) {
              warnings.push({
                severity: 'warning',
                file: mainFile,
                line: node.line,
                column: 1,
                message: `Pin ${pinTok} pada ${board.name} bukan pin PWM perkakasan (pin PWM sah: ${board.pwmPins.join(', ')}).`,
              });
            }
          }
        }
      }
    });
  }

  const combinedAst: Extract<ASTNode, { kind: 'Program' }> = {
    kind: 'Program',
    body: programBodies,
    line: 1,
  };

  // Estimate static arrays, global vars, and non-PROGMEM string literals accurately
  let arraySramBytes = 0;
  let globalVarCount = 0;
  let progmemDataBytes = 0;
  const wordSize = board.family === 'avr' ? 2 : 4;
  const typeSizeBytes = (dt: string): number => {
    const low = dt.toLowerCase();
    if (/(uint8_t|int8_t|char|byte|bool|boolean)/.test(low)) return 1;
    if (/(uint16_t|int16_t|short|word)/.test(low)) return 2;
    if (/(uint64_t|int64_t|long long)/.test(low)) return 8;
    if (/(uint32_t|int32_t|float|double|long)/.test(low)) return 4;
    if (/\bint\b/.test(low)) return wordSize;
    if (/string/.test(low)) return board.family === 'avr' ? 6 : 16;
    return wordSize;
  };
  walkAst(combinedAst, (node) => {
    if (node.kind === 'VarDecl') {
      globalVarCount += 1;
      if (node.isArray) {
        let count = node.arrayElements?.length ?? 0;
        if (node.arraySize?.kind === 'Literal' && typeof node.arraySize.value === 'number') {
          count = Math.max(count, node.arraySize.value);
        }
        if (count > 0) {
          const bytes = count * typeSizeBytes(node.dataType);
          if (/PROGMEM/i.test(node.dataType)) {
            progmemDataBytes += bytes;
          } else {
            arraySramBytes += bytes;
          }
        }
      }
    }
  });

  const combinedText = files.map((f) => f.content).join('\n');
  let literalSramBytes = 0;
  if (board.family === 'avr') {
    for (const m of combinedText.matchAll(/"([^"\n\\]|\\.)*"/g)) {
      const idx = m.index ?? 0;
      const before = combinedText.slice(Math.max(0, idx - 6), idx);
      if (/F\s*\(\s*$/.test(before) || /#\s*include/.test(combinedText.slice(Math.max(0, idx - 24), idx))) {
        continue;
      }
      literalSramBytes += Math.max(2, m[0].length - 1);
    }
  }

  const totalChars = files.reduce((sum, f) => sum + f.content.length, 0);
  const baseOverhead =
    language === 'micropython'
      ? 3200
      : board.family === 'esp32'
      ? 245760
      : board.family === 'other'
      ? 14200
      : 1080;
  const codeSize = Math.round(totalChars * 2.4 + programBodies.length * 44) + progmemDataBytes + literalSramBytes;
  const flashMaxBytes = board.flashKB * 1024;
  const flashBytes = baseOverhead + codeSize;

  const baseSram = board.family === 'esp32' ? 28400 : 188;
  const sramMaxBytes = board.sramKB * 1024;
  const sramBytes = baseSram + globalVarCount * 16 + allIncludes.length * 24 + arraySramBytes + literalSramBytes;

  const mainFileForMem = files[0]?.name ?? 'sketch.ino';
  if (flashBytes > flashMaxBytes) {
    errors.push({
      severity: 'error',
      file: mainFileForMem,
      line: 1,
      column: 1,
      message: `Flash Overflow: Saiz kod (${flashBytes} B) melebihi kapasiti Flash ${board.name} (${flashMaxBytes} B). Kurangkan library/saiz tatasusunan atau tukar board berkapasiti lebih besar.`,
    });
  } else if (flashBytes >= flashMaxBytes * 0.88) {
    warnings.push({
      severity: 'warning',
      file: mainFileForMem,
      line: 1,
      column: 1,
      message: `Memori Flash hampir penuh (${Math.round((flashBytes / Math.max(1, flashMaxBytes)) * 100)}%: ${flashBytes}/${flashMaxBytes} B).`,
    });
  }

  if (sramBytes > sramMaxBytes) {
    errors.push({
      severity: 'error',
      file: mainFileForMem,
      line: 1,
      column: 1,
      message: `SRAM / RAM Overflow: Penggunaan pemboleh ubah statik & rentetan (${sramBytes} B) melebihi RAM ${board.name} (${sramMaxBytes} B). Gunakan F("...") untuk teks atau kecilkan saiz array.`,
    });
  } else if (sramBytes >= sramMaxBytes * 0.85) {
    warnings.push({
      severity: 'warning',
      file: mainFileForMem,
      line: 1,
      column: 1,
      message: `SRAM / RAM hampir penuh (${Math.round((sramBytes / Math.max(1, sramMaxBytes)) * 100)}%: ${sramBytes}/${sramMaxBytes} B) — risiko ketidakstabilan masa jalan.`,
    });
  }

  const programPayload: CompiledProgramPayload = {
    ast: combinedAst,
    defines,
    language,
    classes: classesMap,
  };

  return {
    success: errors.length === 0,
    language,
    errors,
    warnings,
    flashBytes,
    flashMaxBytes,
    sramBytes,
    sramMaxBytes,
    missingLibraries,
    includes: allIncludes,
    program: errors.length === 0 ? programPayload : null,
  };
}

export type DiagnosticCategory = 'SYMBOL' | 'SYNTAX' | 'OTHER';

export interface CodeAutoFix {
  id: string;
  title: string;
  description: string;
  targetLine: number;
  replacementLine: string;
  insertAtEnd?: boolean;
  appendText?: string;
  previewBefore: string;
  previewAfter: string;
}

export interface UnifiedDiagnosticItem {
  id: string;
  category: DiagnosticCategory;
  severity: 'error' | 'warning';
  file: string;
  line: number;
  column: number;
  title: string;
  message: string;
  exampleFix?: string;
  autoFix?: CodeAutoFix;
}

export function applyCodeAutoFix(
  content: string,
  fix: CodeAutoFix
): { nextCode: string; nextCursor: number } {
  if (fix.insertAtEnd && fix.appendText !== undefined) {
    const sep = content.length === 0 || content.endsWith('\n') ? '' : '\n';
    const nextCode = `${content}${sep}${fix.appendText}`;
    return { nextCode, nextCursor: nextCode.length };
  }
  const lines = content.split('\n');
  const idx = Math.max(0, Math.min(lines.length - 1, fix.targetLine - 1));
  lines[idx] = fix.replacementLine;
  const nextCode = lines.join('\n');
  const cursorOffset = lines.slice(0, idx + 1).join('\n').length;
  return { nextCode, nextCursor: cursorOffset };
}

function splitLineCodeAndComment(rawLine: string, isPy = false): {
  codePart: string;
  commentPart: string;
} {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < rawLine.length; i++) {
    const ch = rawLine[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (isPy && ch === '#') {
      return { codePart: rawLine.slice(0, i), commentPart: rawLine.slice(i) };
    }
    if (!isPy && ch === '/' && (rawLine[i + 1] === '/' || rawLine[i + 1] === '*')) {
      return { codePart: rawLine.slice(0, i), commentPart: rawLine.slice(i) };
    }
  }
  return { codePart: rawLine, commentPart: '' };
}

function replaceOutsideStringsAndComments(
  rawLine: string,
  replacer: (codeSegment: string) => string
): string {
  const { codePart, commentPart } = splitLineCodeAndComment(rawLine, false);
  let out = '';
  let buf = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < codePart.length; i++) {
    const ch = codePart[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < codePart.length) {
        out += codePart[i + 1];
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (buf) {
        out += replacer(buf);
        buf = '';
      }
      quote = ch;
      out += ch;
      continue;
    }
    buf += ch;
  }
  if (buf) out += replacer(buf);
  return `${out}${commentPart}`;
}

function appendBeforeComment(rawLine: string, suffixToAppend: string): string {
  const { codePart, commentPart } = splitLineCodeAndComment(rawLine, false);
  const trimmedCode = codePart.replace(/\s+$/, '');
  const trailingWs = codePart.slice(trimmedCode.length);
  if (commentPart) {
    const pad = trailingWs || ' ';
    return `${trimmedCode}${suffixToAppend}${pad}${commentPart}`;
  }
  return `${trimmedCode}${suffixToAppend}`;
}

function findMissingSemicolonLine(lines: string[], reportedLine: number): number | null {
  const startIdx = Math.max(0, Math.min(lines.length - 1, reportedLine - 1));
  for (let idx = startIdx; idx >= Math.max(0, startIdx - 4); idx--) {
    const { codePart } = splitLineCodeAndComment(lines[idx], false);
    const trimmed = codePart.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) continue;
    if (/[;{}:,\\]$/.test(trimmed)) continue;
    if (/^(else|do)\b$/.test(trimmed)) continue;
    // Do not blindly append ';' to an unclosed control-statement header like `if (x > 1)` or `else if (x > 2)`
    if (
      /^(?:else\s+if|if|for|while|switch|catch|void|int|float|double|bool|boolean|String|long|char|byte|class|struct)\b.*\)\s*$/.test(
        trimmed
      )
    ) {
      continue;
    }
    // Also skip the closing `)` line of a multi-line `if (...)` / `else if (...)` / `while (...)` condition
    if (trimmed.endsWith(')')) {
      const joinedAbove = lines
        .slice(Math.max(0, idx - 4), idx + 1)
        .map((l) => splitLineCodeAndComment(l, false).codePart.trim())
        .join(' ');
      if (/\b(?:else\s+if|if|for|while|switch|catch)\s*\([^;{}]*\)\s*$/.test(joinedAbove)) {
        continue;
      }
    }
    return idx + 1;
  }
  return null;
}

function buildAutoFixForCompileError(
  err: CompileDiagnostic,
  fileLines: string[],
  isPy: boolean,
  isMs: boolean
): { resolvedLine: number; autoFix?: CodeAutoFix } {
  const msg = err.message;
  const low = msg.toLowerCase();
  const safeLine = Math.max(1, Math.min(fileLines.length || 1, err.line));
  const rawLine = fileLines[safeLine - 1] ?? '';

  // 1. Missing ';'
  if (!isPy && (msg.includes("';'") || low.includes('semicolon'))) {
    const targetLine = findMissingSemicolonLine(fileLines, safeLine);
    if (targetLine !== null) {
      const targetRaw = fileLines[targetLine - 1] ?? '';
      const fixed = appendBeforeComment(targetRaw, ';');
      if (fixed !== targetRaw) {
        return {
          resolvedLine: targetLine,
          autoFix: {
            id: `fix_semi_${targetLine}`,
            title: isMs ? "Tambah simbol ';'" : "Add missing ';'",
            description: isMs
              ? `Menambah koma bernoktah ';' pada penghujung baris ${targetLine}.`
              : `Appends missing semicolon ';' at the end of line ${targetLine}.`,
            targetLine,
            replacementLine: fixed,
            previewBefore: targetRaw.trim(),
            previewAfter: fixed.trim(),
          },
        };
      }
    }
  }

  // 2. Missing ')'
  if (!isPy && msg.includes("')'")) {
    const candidateLine =
      splitLineCodeAndComment(rawLine).codePart.trim() === '}' && safeLine > 1
        ? safeLine - 1
        : safeLine;
    const targetRaw = fileLines[candidateLine - 1] ?? '';
    const { codePart, commentPart } = splitLineCodeAndComment(targetRaw, false);
    const trimmedCode = codePart.replace(/\s+$/, '');
    let fixedCode = trimmedCode;
    if (trimmedCode.endsWith(';')) {
      fixedCode = `${trimmedCode.slice(0, -1).replace(/\s+$/, '')});`;
    } else if (!trimmedCode.endsWith(')')) {
      fixedCode = `${trimmedCode})`;
    }
    const fixed = commentPart ? `${fixedCode} ${commentPart}` : fixedCode;
    if (fixed !== targetRaw) {
      return {
        resolvedLine: candidateLine,
        autoFix: {
          id: `fix_rparen_${candidateLine}`,
          title: isMs ? "Tutup kurungan ')'" : "Add closing ')'",
          description: isMs
            ? `Menambah tanda kurungan penutup ')' pada baris ${candidateLine}.`
            : `Adds missing closing ')' on line ${candidateLine}.`,
          targetLine: candidateLine,
          replacementLine: fixed,
          previewBefore: targetRaw.trim(),
          previewAfter: fixed.trim(),
        },
      };
    }
  }

  // 3. Missing '}'
  if (!isPy && msg.includes("'}'")) {
    const lastNonEmpty = fileLines[fileLines.length - 1] ?? '';
    return {
      resolvedLine: safeLine,
      autoFix: {
        id: `fix_rbrace_eof`,
        title: isMs ? "Tambah kurungan penutup '}'" : "Add closing '}'",
        description: isMs
          ? "Menambah '}' di penghujung fail untuk menutup blok kod."
          : "Appends '}' at the end of the file to close the open block.",
        targetLine: Math.max(1, fileLines.length),
        replacementLine: lastNonEmpty,
        insertAtEnd: true,
        appendText: '}',
        previewBefore: lastNonEmpty.trim() || '(EOF)',
        previewAfter: '}',
      },
    };
  }

  // 4. Missing void setup()
  if (low.includes('setup()')) {
    const stub = 'void setup() {\n  Serial.begin(115200);\n}\n';
    return {
      resolvedLine: safeLine,
      autoFix: {
        id: 'fix_add_setup',
        title: isMs ? 'Tambah fungsi void setup()' : 'Add void setup() function',
        description: isMs
          ? 'Menjana blok permulaan void setup() di penghujung sketch.'
          : 'Appends a starter void setup() block at the end of the sketch.',
        targetLine: Math.max(1, fileLines.length),
        replacementLine: rawLine,
        insertAtEnd: true,
        appendText: stub,
        previewBefore: isMs ? '(Tiada void setup)' : '(Missing void setup)',
        previewAfter: 'void setup() { Serial.begin(115200); }',
      },
    };
  }

  // 5. Missing void loop()
  if (low.includes('loop()')) {
    const stub = 'void loop() {\n  delay(100);\n}\n';
    return {
      resolvedLine: safeLine,
      autoFix: {
        id: 'fix_add_loop',
        title: isMs ? 'Tambah fungsi void loop()' : 'Add void loop() function',
        description: isMs
          ? 'Menjana blok gelung utama void loop() di penghujung sketch.'
          : 'Appends a starter void loop() block at the end of the sketch.',
        targetLine: Math.max(1, fileLines.length),
        replacementLine: rawLine,
        insertAtEnd: true,
        appendText: stub,
        previewBefore: isMs ? '(Tiada void loop)' : '(Missing void loop)',
        previewAfter: 'void loop() { delay(100); }',
      },
    };
  }

  // 6. Python missing ':' on control/def lines
  if (isPy && /^\s*(def|if|elif|else|for|while)\b/.test(rawLine) && !rawLine.trimEnd().endsWith(':')) {
    const { codePart, commentPart } = splitLineCodeAndComment(rawLine, true);
    const trimmed = codePart.replace(/\s+$/, '');
    const fixed = commentPart ? `${trimmed}: ${commentPart}` : `${trimmed}:`;
    return {
      resolvedLine: safeLine,
      autoFix: {
        id: `fix_py_colon_${safeLine}`,
        title: isMs ? "Tambah ':' pada penghujung baris" : "Append ':' to Python header",
        description: isMs
          ? "Menambah titik bertindih ':' yang diperlukan oleh sintaks Python."
          : "Appends missing ':' required by Python syntax.",
        targetLine: safeLine,
        replacementLine: fixed,
        previewBefore: rawLine.trim(),
        previewAfter: fixed.trim(),
      },
    };
  }

  return { resolvedLine: safeLine };
}

function inferExampleFixForSyntaxMessage(message: string, isMs: boolean): {
  category: DiagnosticCategory;
  title: string;
  exampleFix?: string;
} {
  const low = message.toLowerCase();
  if (message.includes("';'") || low.includes('semicolon')) {
    return {
      category: 'SYMBOL',
      title: isMs ? "Simbol ';' Tertinggal" : "Missing ';' Symbol",
      exampleFix: 'digitalWrite(2, HIGH);',
    };
  }
  if (message.includes("'}'") || message.includes("')'") || message.includes("']'")) {
    return {
      category: 'SYMBOL',
      title: isMs ? 'Simbol Kurungan Tidak Ditutup' : 'Unclosed Bracket/Brace Symbol',
      exampleFix: 'void loop() { delay(100); }',
    };
  }
  if (low.includes('rentetan') || low.includes('string')) {
    return {
      category: 'SYMBOL',
      title: isMs ? 'Simbol Tanda Petik Tidak Ditutup' : 'Unclosed Quote Symbol',
      exampleFix: 'Serial.println("Hello ESP32");',
    };
  }
  if (low.includes('setup()')) {
    return {
      category: 'SYNTAX',
      title: isMs ? 'Fungsi setup() Tiada' : 'Missing setup() Function',
      exampleFix: 'void setup() { Serial.begin(115200); }',
    };
  }
  if (low.includes('loop()')) {
    return {
      category: 'SYNTAX',
      title: isMs ? 'Fungsi loop() Tiada' : 'Missing loop() Function',
      exampleFix: 'void loop() { delay(100); }',
    };
  }
  if (low.includes('library') || low.includes('header')) {
    return {
      category: 'OTHER',
      title: isMs ? 'Library / Header Tidak Dipasang' : 'Missing Library / Header',
      exampleFix: '#include <Arduino.h>',
    };
  }
  return {
    category: 'SYNTAX',
    title: isMs ? 'Ralat Sintaks Kod' : 'Syntax Error',
    exampleFix: isMs
      ? 'Semak susunan kata kunci, nama fungsi, dan simbol pada baris ini.'
      : 'Check keywords, identifiers, and symbols on this line.',
  };
}

export function analyzeSymbolAndSyntaxDiagnostics(
  files: SketchFileTab[],
  board: BoardDefinition,
  libraries: ArduinoLibrary[],
  lang: 'ms' | 'en' = 'ms'
): { items: UnifiedDiagnosticItem[]; compileResult: CompileResult } {
  const isMs = lang === 'ms';
  const items: UnifiedDiagnosticItem[] = [];
  const seenKeys = new Set<string>();
  const fileLinesByName = new Map<string, string[]>();

  const pushUnique = (item: UnifiedDiagnosticItem) => {
    const key = `${item.file}:${item.line}:${item.title}:${item.message}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    items.push(item);
  };

  const diagDefines: Record<string, string> = {
    ARDUINO: '10819',
    ...(board.family === 'esp32'
      ? { ESP32: '1', ARDUINO_ARCH_ESP32: '1' }
      : board.family === 'esp8266'
      ? { ESP8266: '1', ARDUINO_ARCH_ESP8266: '1' }
      : board.family === 'avr'
      ? { ARDUINO_ARCH_AVR: '1', ...(board.id === 'uno' ? { ARDUINO_AVR_UNO: '1' } : {}) }
      : board.family === 'rp2040'
      ? { ARDUINO_ARCH_RP2040: '1' }
      : {}),
  };

  for (const file of files) {
    const isPy = file.name.toLowerCase().endsWith('.py');
    const lines = file.content.split(/\r?\n/);
    fileLinesByName.set(file.name, lines);

    // Strip strings/comments per line cleanly for accurate symbol checks
    let inBlockComment = false;
    const ppStack: Array<{ parentActive: boolean; branchTaken: boolean; curActive: boolean }> = [];
    const isBranchActive = () => (ppStack.length === 0 ? true : ppStack[ppStack.length - 1].curActive);
    const bracketStack: Array<{ ch: '{' | '(' | '['; line: number; col: number }> = [];
    const expectedClose: Record<'{' | '(' | '[', '}' | ')' | ']'> = {
      '{': '}',
      '(': ')',
      '[': ']',
    };
    const matchingOpen: Record<'}' | ')' | ']', '{' | '(' | '['> = {
      '}': '{',
      ')': '(',
      ']': '[',
    };

    for (let li = 0; li < lines.length; li++) {
      const raw = lines[li];
      const lineNum = li + 1;
      let codeOnly = '';
      let i = 0;

      while (i < raw.length) {
        if (inBlockComment) {
          if (raw[i] === '*' && raw[i + 1] === '/') {
            inBlockComment = false;
            codeOnly += '  ';
            i += 2;
          } else {
            codeOnly += ' ';
            i++;
          }
          continue;
        }
        if (!isPy && raw[i] === '/' && raw[i + 1] === '*') {
          inBlockComment = true;
          codeOnly += '  ';
          i += 2;
          continue;
        }
        if ((!isPy && raw[i] === '/' && raw[i + 1] === '/') || (isPy && raw[i] === '#')) {
          break;
        }
        if (raw[i] === '"' || raw[i] === "'") {
          const q = raw[i];
          const startCol = i + 1;
          codeOnly += ' ';
          i++;
          let closed = false;
          while (i < raw.length) {
            if (raw[i] === '\\' && i + 1 < raw.length) {
              codeOnly += '  ';
              i += 2;
              continue;
            }
            if (raw[i] === q) {
              codeOnly += ' ';
              i++;
              closed = true;
              break;
            }
            codeOnly += ' ';
            i++;
          }
          if (!closed && !isPy && isBranchActive()) {
            const trimmedRaw = raw.replace(/\s+$/, '');
            let fixedQuoteLine = `${trimmedRaw}${q}`;
            if (trimmedRaw.endsWith(');')) {
              fixedQuoteLine = `${trimmedRaw.slice(0, -2)}${q});`;
            } else if (trimmedRaw.endsWith(')')) {
              fixedQuoteLine = `${trimmedRaw.slice(0, -1)}${q});`;
            } else if (trimmedRaw.endsWith(';')) {
              fixedQuoteLine = `${trimmedRaw.slice(0, -1)}${q};`;
            } else if (!/^\s*#\s*include\b/.test(trimmedRaw) && /\(/.test(trimmedRaw)) {
              fixedQuoteLine = `${trimmedRaw}${q});`;
            } else if (!/^\s*#\s*include\b/.test(trimmedRaw)) {
              fixedQuoteLine = `${trimmedRaw}${q};`;
            }
            pushUnique({
              id: `sym_quote_${file.name}_${lineNum}`,
              category: 'SYMBOL',
              severity: 'error',
              file: file.name,
              line: lineNum,
              column: startCol,
              title: isMs ? 'Simbol Tanda Petik Tidak Ditutup' : 'Unclosed Quote Symbol',
              message: isMs
                ? `Tanda petik (${q}) dibuka tetapi tidak ditutup pada baris ini.`
                : `Quote (${q}) was opened but never closed on this line.`,
              exampleFix: q === '"' ? 'Serial.println("Teks anda");' : "char c = 'A';",
              autoFix: {
                id: `fix_quote_${file.name}_${lineNum}`,
                title: isMs ? `Tutup tanda petik '${q}'` : `Close missing '${q}' quote`,
                description: isMs
                  ? `Menutup tanda petik ${q} secara automatik pada baris ${lineNum}.`
                  : `Closes the unclosed ${q} quote on line ${lineNum}.`,
                targetLine: lineNum,
                replacementLine: fixedQuoteLine,
                previewBefore: raw.trim(),
                previewAfter: fixedQuoteLine.trim(),
              },
            });
          }
          continue;
        }
        codeOnly += raw[i];
        i++;
      }

      const trimmedCode = codeOnly.trim();
      const rawTrimmed = raw.trim();

      if (!isPy && trimmedCode.startsWith('#')) {
        const ifdefMatch = trimmedCode.match(/^#\s*ifdef\s+([A-Za-z_][A-Za-z0-9_]*)/);
        const ifndefMatch = trimmedCode.match(/^#\s*ifndef\s+([A-Za-z_][A-Za-z0-9_]*)/);
        const ifMatch = trimmedCode.match(/^#\s*if\s+(.+)$/);
        const elifMatch = trimmedCode.match(/^#\s*elif\s+(.+)$/);

        if (ifdefMatch) {
          const parentActive = isBranchActive();
          const cond = Object.prototype.hasOwnProperty.call(diagDefines, ifdefMatch[1]);
          ppStack.push({ parentActive, branchTaken: cond, curActive: parentActive && cond });
          continue;
        }
        if (ifndefMatch) {
          const parentActive = isBranchActive();
          const cond = !Object.prototype.hasOwnProperty.call(diagDefines, ifndefMatch[1]);
          ppStack.push({ parentActive, branchTaken: cond, curActive: parentActive && cond });
          continue;
        }
        if (ifMatch) {
          const parentActive = isBranchActive();
          const cond = evalPreprocExpr(ifMatch[1], diagDefines);
          ppStack.push({ parentActive, branchTaken: cond, curActive: parentActive && cond });
          continue;
        }
        if (elifMatch) {
          const top = ppStack[ppStack.length - 1];
          if (top) {
            if (top.branchTaken) {
              top.curActive = false;
            } else {
              const cond = evalPreprocExpr(elifMatch[1], diagDefines);
              top.branchTaken = cond;
              top.curActive = top.parentActive && cond;
            }
          }
          continue;
        }
        if (/^#\s*else\b/.test(trimmedCode)) {
          const top = ppStack[ppStack.length - 1];
          if (top) {
            top.curActive = top.parentActive && !top.branchTaken;
            top.branchTaken = true;
          }
          continue;
        }
        if (/^#\s*endif\b/.test(trimmedCode)) {
          if (ppStack.length > 0) ppStack.pop();
          continue;
        }
        if (isBranchActive()) {
          const defM = trimmedCode.match(/^#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/);
          if (defM) {
            diagDefines[defM[1]] = defM[2].trim() || '1';
          } else {
            const undefM = trimmedCode.match(/^#\s*undef\s+([A-Za-z_][A-Za-z0-9_]*)/);
            if (undefM) delete diagDefines[undefM[1]];
          }
        }
      }

      if (!isPy && isBranchActive()) {
        // Check malformed #include directive
        if (/^#\s*include\b/.test(rawTrimmed) && !/^#\s*include\s*(<[^>\n]+>|"[^"\n]+")/.test(rawTrimmed)) {
          const indent = raw.match(/^\s*/)?.[0] ?? '';
          const headerToken = rawTrimmed
            .replace(/^#\s*include\s*/, '')
            .replace(/^[<"]+|[>"]+$/g, '')
            .trim();
          const useQuotes = rawTrimmed.includes('"') || (!rawTrimmed.includes('<') && files.some((f) => f.name === headerToken));
          const fixedInclude = headerToken
            ? `${indent}#include ${useQuotes ? `"${headerToken}"` : `<${headerToken}>`}`
            : `${indent}#include <Arduino.h>`;
          pushUnique({
            id: `sym_inc_${file.name}_${lineNum}`,
            category: 'SYMBOL',
            severity: 'error',
            file: file.name,
            line: lineNum,
            column: 1,
            title: isMs ? 'Simbol #include Tidak Lengkap' : 'Malformed #include Symbol',
            message: isMs
              ? 'Arahan #include mesti menggunakan kurungan sudut <...> atau tanda petik "...".'
              : '#include directive must wrap header names with <...> or "...".',
            exampleFix: '#include <WiFi.h>  // atau  #include "config.h"',
            autoFix: {
              id: `fix_inc_${file.name}_${lineNum}`,
              title: isMs ? 'Betulkan format #include' : 'Fix #include wrapper',
              description: isMs
                ? 'Membungkus nama header dengan simbol <...> atau "...".'
                : 'Wraps the header name with valid <...> or "..." symbols.',
              targetLine: lineNum,
              replacementLine: fixedInclude,
              previewBefore: rawTrimmed,
              previewAfter: fixedInclude.trim(),
            },
          });
        }

        // Check JS / Pascal invalid operators ===, !==, :=, <>
        const badOpMatch = codeOnly.match(/(===|!==|:=|<>)/);
        if (badOpMatch) {
          const op = badOpMatch[1];
          const fixed = op === '===' ? '==' : op === '!==' || op === '<>' ? '!=' : '=';
          const fixedLine = replaceOutsideStringsAndComments(raw, (seg) =>
            seg.replace(/===/g, '==').replace(/!==|<>/g, '!=').replace(/:=/g, '=')
          );
          pushUnique({
            id: `sym_badop_${file.name}_${lineNum}_${op}`,
            category: 'SYMBOL',
            severity: 'error',
            file: file.name,
            line: lineNum,
            column: (badOpMatch.index ?? 0) + 1,
            title: isMs ? `Kesalahan Simbol '${op}'` : `Invalid Symbol '${op}'`,
            message: isMs
              ? `Simbol '${op}' tidak disokong dalam C++ Arduino. Gunakan '${fixed}'.`
              : `Symbol '${op}' is invalid in Arduino C++. Use '${fixed}' instead.`,
            exampleFix: `if (nilai ${fixed} 1) { ... }`,
            autoFix:
              fixedLine !== raw
                ? {
                    id: `fix_badop_${file.name}_${lineNum}`,
                    title: isMs ? `Tukar '${op}' kepada '${fixed}'` : `Replace '${op}' with '${fixed}'`,
                    description: isMs
                      ? `Menukar operator tidak sah '${op}' kepada operator C++ '${fixed}'.`
                      : `Replaces invalid '${op}' operator with C++ '${fixed}'.`,
                    targetLine: lineNum,
                    replacementLine: fixedLine,
                    previewBefore: raw.trim(),
                    previewAfter: fixedLine.trim(),
                  }
                : undefined,
          });
        }

        // Check invalid stray characters outside strings/comments (` @ $)
        const strayMatch = codeOnly.match(/([`@$])/);
        if (strayMatch) {
          const cleanedLine = replaceOutsideStringsAndComments(raw, (seg) =>
            seg.replace(/[`@$]+/g, '')
          );
          pushUnique({
            id: `sym_stray_${file.name}_${lineNum}`,
            category: 'SYMBOL',
            severity: 'error',
            file: file.name,
            line: lineNum,
            column: (strayMatch.index ?? 0) + 1,
            title: isMs ? `Simbol Asing '${strayMatch[1]}'` : `Stray Symbol '${strayMatch[1]}'`,
            message: isMs
              ? `Aksara '${strayMatch[1]}' bukan simbol C++ yang sah di luar rentetan/komen.`
              : `Character '${strayMatch[1]}' is not valid C++ syntax outside strings/comments.`,
            exampleFix: isMs ? 'Buang simbol asing atau letakkan dalam "..."' : 'Remove character or wrap in "..."',
            autoFix:
              cleanedLine !== raw
                ? {
                    id: `fix_stray_${file.name}_${lineNum}`,
                    title: isMs ? `Buang simbol asing '${strayMatch[1]}'` : `Remove stray '${strayMatch[1]}'`,
                    description: isMs
                      ? `Membuang aksara asing '${strayMatch[1]}' daripada kod pada baris ${lineNum}.`
                      : `Removes stray character '${strayMatch[1]}' from line ${lineNum}.`,
                    targetLine: lineNum,
                    replacementLine: cleanedLine,
                    previewBefore: raw.trim(),
                    previewAfter: cleanedLine.trim(),
                  }
                : undefined,
          });
        }

        // Check assignment '=' inside if(...) or while(...) condition
        const assignCond = codeOnly.match(/\b(if|while)\s*\(([^()]+)\)/);
        if (assignCond) {
          const condBody = assignCond[2];
          if (/(^|[^=!<>])=([^=]|$)/.test(condBody)) {
            const fixedCondLine = replaceOutsideStringsAndComments(raw, (seg) =>
              seg.replace(/\b(if|while)\s*\(([^()]+)\)/g, (_, kw, inner) => {
                const fixedInner = inner.replace(/(^|[^=!<>])=([^=]|$)/g, '$1==$2');
                return `${kw} (${fixedInner})`;
              })
            );
            pushUnique({
              id: `sym_assign_cond_${file.name}_${lineNum}`,
              category: 'SYMBOL',
              severity: 'warning',
              file: file.name,
              line: lineNum,
              column: (assignCond.index ?? 0) + 1,
              title: isMs ? "Simbol '=' Dalam Syarat" : "Assignment '=' Inside Condition",
              message: isMs
                ? `Anda menggunakan '=' (penetapan nilai) dalam '${assignCond[1]}(...)'. Jika ingin membandingkan nilai, gunakan '=='.`
                : `Used '=' (assignment) inside '${assignCond[1]}(...)'. Use '==' to compare values.`,
              exampleFix: `${assignCond[1]} (digitalRead(2) == HIGH) { ... }`,
              autoFix:
                fixedCondLine !== raw
                  ? {
                      id: `fix_eq_${file.name}_${lineNum}`,
                      title: isMs ? "Tukar '=' kepada '=='" : "Change '=' to '=='",
                      description: isMs
                        ? `Menukar penetapan '=' kepada perbandingan '==' dalam syarat ${assignCond[1]}(...).`
                        : `Changes assignment '=' to equality comparison '==' inside ${assignCond[1]}(...).`,
                      targetLine: lineNum,
                      replacementLine: fixedCondLine,
                      previewBefore: raw.trim(),
                      previewAfter: fixedCondLine.trim(),
                    }
                  : undefined,
            });
          }
        }

        // Check wrong member arrow '->' on standard value objects (Serial->, WiFi->, Wire->, etc.)
        const arrowObj = codeOnly.match(/\b(Serial|Serial1|Serial2|WiFi|Wire|SPI|EEPROM|ESP|lcd|tft|display|oled|servo)\s*->\s*([A-Za-z_]*)/);
        if (arrowObj) {
          const fixedArrowLine = replaceOutsideStringsAndComments(raw, (seg) =>
            seg.replace(
              /\b(Serial|Serial1|Serial2|WiFi|Wire|SPI|EEPROM|ESP|lcd|tft|display|oled|servo)\s*->\s*/g,
              '$1.'
            )
          );
          pushUnique({
            id: `sym_arrow_${file.name}_${lineNum}`,
            category: 'SYMBOL',
            severity: 'error',
            file: file.name,
            line: lineNum,
            column: (arrowObj.index ?? 0) + 1,
            title: isMs ? "Salah Guna Simbol '->'" : "Wrong Member Symbol '->'",
            message: isMs
              ? `Objek '${arrowObj[1]}' menggunakan simbol titik '.', bukan '->'.`
              : `Object '${arrowObj[1]}' requires dot '.', not '->'.`,
            exampleFix: `${arrowObj[1]}.${arrowObj[2] || 'begin(115200)'};`,
            autoFix:
              fixedArrowLine !== raw
                ? {
                    id: `fix_arrow_${file.name}_${lineNum}`,
                    title: isMs ? `Tukar '->' kepada '.' pada ${arrowObj[1]}` : `Use '.' instead of '->'`,
                    description: isMs
                      ? `Menggantikan simbol '->' kepada titik '.' untuk objek ${arrowObj[1]}.`
                      : `Replaces '->' with '.' member access on ${arrowObj[1]}.`,
                    targetLine: lineNum,
                    replacementLine: fixedArrowLine,
                    previewBefore: raw.trim(),
                    previewAfter: fixedArrowLine.trim(),
                  }
                : undefined,
          });
        }

        // Check dangling member access (e.g. `Serial.;` or `WiFi.` at end of line)
        const danglingMember = trimmedCode.match(/([A-Za-z_][A-Za-z0-9_]*)\s*(\.|->)\s*(;|$|\))/);
        if (danglingMember && !/[0-9]\.$/.test(trimmedCode)) {
          const objName = danglingMember[1];
          const defaultMember =
            objName === 'Serial' || objName === 'Serial1' || objName === 'Serial2'
              ? 'println()'
              : objName === 'WiFi'
              ? 'begin(ssid, password)'
              : 'begin()';
          const fixedDanglingLine = replaceOutsideStringsAndComments(raw, (seg) =>
            seg.replace(
              new RegExp(`\\b${objName}\\s*(?:\\.|->)\\s*(;|$)`),
              (_, tail) => `${objName}.${defaultMember}${tail === ';' ? ';' : ';'}`
            )
          );
          pushUnique({
            id: `sym_dangling_${file.name}_${lineNum}`,
            category: 'SYMBOL',
            severity: 'error',
            file: file.name,
            line: lineNum,
            column: 1,
            title: isMs ? `Simbol '${danglingMember[2]}' Tidak Lengkap` : `Incomplete '${danglingMember[2]}' Access`,
            message: isMs
              ? `Simbol '${danglingMember[2]}' selepas '${objName}' tidak diikuti nama fungsi atau pemboleh ubah.`
              : `Symbol '${danglingMember[2]}' after '${objName}' has no member name.`,
            exampleFix: `${objName}.${defaultMember};`,
            autoFix:
              fixedDanglingLine !== raw
                ? {
                    id: `fix_dangling_${file.name}_${lineNum}`,
                    title: isMs ? `Lengkapkan ${objName}.${defaultMember}` : `Complete ${objName}.${defaultMember}`,
                    description: isMs
                      ? `Melengkapkan capaian ahli '${objName}.${defaultMember};'.`
                      : `Completes member access with '${objName}.${defaultMember};'.`,
                    targetLine: lineNum,
                    replacementLine: fixedDanglingLine,
                    previewBefore: raw.trim(),
                    previewAfter: fixedDanglingLine.trim(),
                  }
                : undefined,
          });
        }

        // Check common Arduino C++ API case typos (pinmode, digitalwrite, Serial.printline, etc.)
        if (!isPy) {
          const apiTypoRe =
            /\b(pinmode|digitalwrite|digitalread|analogread|analogwrite|delaymicroseconds|serial\.begin|serial\.print|serial\.println|Serial\.printline)\b/;
          const typoMatch = codeOnly.match(apiTypoRe);
          if (typoMatch) {
            const bad = typoMatch[1];
            const replacements: Record<string, string> = {
              pinmode: 'pinMode',
              digitalwrite: 'digitalWrite',
              digitalread: 'digitalRead',
              analogread: 'analogRead',
              analogwrite: 'analogWrite',
              delaymicroseconds: 'delayMicroseconds',
              'serial.begin': 'Serial.begin',
              'serial.print': 'Serial.print',
              'serial.println': 'Serial.println',
              'Serial.printline': 'Serial.println',
            };
            const good = replacements[bad] ?? bad;
            const fixedTypoLine = replaceOutsideStringsAndComments(raw, (seg) =>
              seg.replace(new RegExp(`\\b${bad.replace('.', '\\.')}\\b`, 'g'), good)
            );
            if (fixedTypoLine !== raw) {
              pushUnique({
                id: `sym_apitypo_${file.name}_${lineNum}_${bad}`,
                category: 'SYMBOL',
                severity: 'error',
                file: file.name,
                line: lineNum,
                column: (typoMatch.index ?? 0) + 1,
                title: isMs ? `Ejaan API Arduino '${bad}' Salah` : `Misspelled Arduino API '${bad}'`,
                message: isMs
                  ? `C++ peka huruf besar/kecil: '${bad}' seharusnya '${good}'.`
                  : `C++ is case-sensitive: '${bad}' should be '${good}'.`,
                exampleFix: `${good}(...);`,
                autoFix: {
                  id: `fix_apitypo_${file.name}_${lineNum}_${bad}`,
                  title: isMs ? `Tukar '${bad}' → '${good}'` : `Fix '${bad}' → '${good}'`,
                  description: isMs
                    ? `Membetulkan ejaan huruf besar/kecil '${bad}' kepada '${good}'.`
                    : `Corrects identifier casing from '${bad}' to '${good}'.`,
                  targetLine: lineNum,
                  replacementLine: fixedTypoLine,
                  previewBefore: raw.trim(),
                  previewAfter: fixedTypoLine.trim(),
                },
              });
            }
          }
        }

        // Track brackets {}, (), [] (skip preprocessor lines)
        if (!trimmedCode.startsWith('#')) {
          for (let ci = 0; ci < codeOnly.length; ci++) {
            const ch = codeOnly[ci];
            if (ch === '{' || ch === '(' || ch === '[') {
              bracketStack.push({ ch, line: lineNum, col: ci + 1 });
            } else if (ch === '}' || ch === ')' || ch === ']') {
              const top = bracketStack[bracketStack.length - 1];
              if (!top || top.ch !== matchingOpen[ch]) {
                const removedLine = `${raw.slice(0, ci)}${raw.slice(ci + 1)}`;
                pushUnique({
                  id: `sym_unmatched_${file.name}_${lineNum}_${ci}`,
                  category: 'SYMBOL',
                  severity: 'error',
                  file: file.name,
                  line: lineNum,
                  column: ci + 1,
                  title: isMs ? `Simbol '${ch}' Tanpa Pasangan` : `Unmatched '${ch}' Symbol`,
                  message: isMs
                    ? `Terdapat simbol penutup '${ch}' yang tiada pasangan pembuka '${matchingOpen[ch]}' atau tersalah susunan.`
                    : `Found closing '${ch}' without a matching opening '${matchingOpen[ch]}'.`,
                  exampleFix: isMs ? 'Pastikan setiap { }, ( ), [ ] berpasangan.' : 'Ensure all { }, ( ), [ ] match.',
                  autoFix: {
                    id: `fix_unmatched_${file.name}_${lineNum}_${ci}`,
                    title: isMs ? `Buang '${ch}' berlebihan` : `Remove extra '${ch}'`,
                    description: isMs
                      ? `Membuang simbol '${ch}' yang tiada pasangan pada baris ${lineNum}.`
                      : `Removes unmatched '${ch}' on line ${lineNum}.`,
                    targetLine: lineNum,
                    replacementLine: removedLine,
                    previewBefore: raw.trim(),
                    previewAfter: removedLine.trim() || (isMs ? '(baris dikosongkan)' : '(empty line)'),
                  },
                });
              } else {
                bracketStack.pop();
              }
            }
          }
        }
      }
    }

    if (!isPy && bracketStack.length > 0) {
      const unclosed = bracketStack[bracketStack.length - 1];
      const closer = expectedClose[unclosed.ch];
      const targetRaw = lines[unclosed.line - 1] ?? '';
      let openFix: CodeAutoFix | undefined;
      if (unclosed.ch === '{') {
        openFix = {
          id: `fix_open_brace_${file.name}_${unclosed.line}`,
          title: isMs ? "Tambah '}' penutup di hujung fail" : "Append closing '}' at end of file",
          description: isMs
            ? `Menambah '}' di penghujung fail untuk menutup '{' dari baris ${unclosed.line}.`
            : `Appends '}' at EOF to close '{' opened on line ${unclosed.line}.`,
          targetLine: Math.max(1, lines.length),
          replacementLine: lines[lines.length - 1] ?? '',
          insertAtEnd: true,
          appendText: '}',
          previewBefore: (lines[lines.length - 1] ?? '').trim() || '(EOF)',
          previewAfter: '}',
        };
      } else {
        const { codePart, commentPart } = splitLineCodeAndComment(targetRaw, false);
        const trimmedCode = codePart.replace(/\s+$/, '');
        const fixedCode = trimmedCode.endsWith(';')
          ? `${trimmedCode.slice(0, -1).replace(/\s+$/, '')}${closer};`
          : `${trimmedCode}${closer}`;
        const fixedLine = commentPart ? `${fixedCode} ${commentPart}` : fixedCode;
        openFix = {
          id: `fix_open_${closer}_${file.name}_${unclosed.line}`,
          title: isMs ? `Tutup kurungan '${closer}'` : `Add closing '${closer}'`,
          description: isMs
            ? `Menambah '${closer}' bagi menutup '${unclosed.ch}' pada baris ${unclosed.line}.`
            : `Adds '${closer}' to close '${unclosed.ch}' on line ${unclosed.line}.`,
          targetLine: unclosed.line,
          replacementLine: fixedLine,
          previewBefore: targetRaw.trim(),
          previewAfter: fixedLine.trim(),
        };
      }
      pushUnique({
        id: `sym_open_${file.name}_${unclosed.line}_${unclosed.col}`,
        category: 'SYMBOL',
        severity: 'error',
        file: file.name,
        line: unclosed.line,
        column: unclosed.col,
        title: isMs ? `Simbol '${unclosed.ch}' Tidak Ditutup` : `Unclosed '${unclosed.ch}' Symbol`,
        message: isMs
          ? `Simbol '${unclosed.ch}' pada baris ${unclosed.line} tidak ditutup dengan '${closer}'.`
          : `Symbol '${unclosed.ch}' on line ${unclosed.line} is missing closing '${closer}'.`,
        exampleFix: isMs ? `Tambahkan '${closer}' di penutup blok/ungkapan.` : `Add closing '${closer}'.`,
        autoFix: openFix,
      });
    }
  }

  const compileResult = compileArduinoSketch(files, board, libraries);

  for (const err of compileResult.errors) {
    const inferred = inferExampleFixForSyntaxMessage(err.message, isMs);
    const fileLines = fileLinesByName.get(err.file) ?? [];
    const isPy = err.file.toLowerCase().endsWith('.py');
    const fixInfo = buildAutoFixForCompileError(err, fileLines, isPy, isMs);
    const targetLine = fixInfo.resolvedLine;
    pushUnique({
      id: `comp_err_${err.file}_${targetLine}_${err.column}_${err.message}`,
      category: inferred.category,
      severity: 'error',
      file: err.file,
      line: targetLine,
      column: err.column,
      title: inferred.title,
      message: err.message,
      exampleFix: inferred.exampleFix,
      autoFix: fixInfo.autoFix,
    });
  }

  for (const warn of compileResult.warnings) {
    const inferred = inferExampleFixForSyntaxMessage(warn.message, isMs);
    pushUnique({
      id: `comp_warn_${warn.file}_${warn.line}_${warn.message}`,
      category: inferred.category === 'SYNTAX' ? 'OTHER' : inferred.category,
      severity: 'warning',
      file: warn.file,
      line: warn.line,
      column: warn.column,
      title: inferred.title,
      message: warn.message,
      exampleFix: inferred.exampleFix,
    });
  }

  return { items, compileResult };
}
