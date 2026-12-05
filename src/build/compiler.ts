import type { BoardDefinition } from '../boards/types';
import type { ArduinoLibrary } from '../libs/libraries';
import type { SketchFileTab } from '../storage/examples';

export interface CompileError {
  file: string;
  line: number;
  column: number;
  message: string;
  severity?: 'error' | 'warning';
}

export type ASTNode =
  | { type: 'Program'; body: ASTNode[] }
  | { type: 'Block'; statements: ASTNode[]; line?: number }
  | {
      type: 'FuncDecl';
      name: string;
      returnType: string;
      params: { name: string; dataType: string }[];
      body: ASTNode[];
      line?: number;
    }
  | {
      type: 'VarDecl';
      name: string;
      dataType: string;
      init?: ASTNode;
      ctorArgs?: ASTNode[];
      isArray?: boolean;
      arrayElements?: ASTNode[];
      line?: number;
    }
  | { type: 'ExprStmt'; expression: ASTNode; line?: number }
  | { type: 'If'; test: ASTNode; consequent: ASTNode; alternate?: ASTNode; line?: number }
  | {
      type: 'For';
      init?: ASTNode;
      test?: ASTNode;
      update?: ASTNode;
      body: ASTNode;
      line?: number;
    }
  | { type: 'While'; test: ASTNode; body: ASTNode; line?: number }
  | { type: 'Break'; line?: number }
  | { type: 'Continue'; line?: number }
  | { type: 'Return'; argument?: ASTNode; line?: number }
  | { type: 'Literal'; value: string | number | boolean; line?: number }
  | { type: 'ArrayLiteral'; elements: ASTNode[]; line?: number }
  | { type: 'Identifier'; name: string; line?: number }
  | { type: 'Index'; object: ASTNode; index: ASTNode; line?: number }
  | { type: 'Member'; object: ASTNode; property: string; line?: number }
  | { type: 'Unary'; operator: string; argument: ASTNode; prefix: boolean; line?: number }
  | { type: 'Binary'; operator: string; left: ASTNode; right: ASTNode; line?: number }
  | { type: 'Ternary'; test: ASTNode; consequent: ASTNode; alternate: ASTNode; line?: number }
  | { type: 'Assign'; operator: string; left: ASTNode; right: ASTNode; line?: number }
  | { type: 'Call'; callee: ASTNode; args: ASTNode[]; line?: number };

export interface CompileResult {
  success: boolean;
  errors: CompileError[];
  warnings: CompileError[];
  flashBytes: number;
  flashMaxBytes: number;
  sramBytes: number;
  sramMaxBytes: number;
  missingLibraries: string[];
  defines: Record<string, string>;
  ast?: ASTNode;
}

type TokenKind = 'ident' | 'number' | 'string' | 'punct' | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  line: number;
  column: number;
  file: string;
}

const PRIMITIVE_TYPES = new Set([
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
  'String',
  'size_t',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'word',
]);

const MODIFIERS = new Set(['const', 'static', 'volatile', 'unsigned', 'signed']);

const KNOWN_CLASS_TYPES = new Set([
  'Servo',
  'LiquidCrystal',
  'LiquidCrystal_I2C',
  'Adafruit_SSD1306',
  'DHT',
  'NewPing',
  'MFRC522',
  'Keypad',
  'IRrecv',
  'TwoWire',
  'SPIClass',
  'Adafruit_NeoPixel',
  'Stepper',
]);

const CORE_BUILTINS = new Set([
  'Wire.h',
  'SPI.h',
  'EEPROM.h',
  'Arduino.h',
  'SoftwareSerial.h',
]);

function preprocessAndTokenize(
  files: SketchFileTab[],
  defines: Record<string, string>,
  includes: string[],
  errors: CompileError[]
): Token[] {
  const tokens: Token[] = [];

  for (const file of files) {
    const src = file.content || '';
    let i = 0;
    let line = 1;
    let col = 1;

    const advance = (count = 1) => {
      for (let k = 0; k < count; k++) {
        if (src[i] === '\n') {
          line++;
          col = 1;
        } else {
          col++;
        }
        i++;
      }
    };

    while (i < src.length) {
      const ch = src[i];

      // Whitespace
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        advance();
        continue;
      }

      // Single-line comment
      if (ch === '/' && src[i + 1] === '/') {
        while (i < src.length && src[i] !== '\n') advance();
        continue;
      }

      // Multi-line comment
      if (ch === '/' && src[i + 1] === '*') {
        advance(2);
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
          advance();
        }
        if (i < src.length) advance(2);
        else {
          errors.push({
            file: file.name,
            line,
            column: col,
            message: 'Komen blok /* ... */ tidak ditutup.',
          });
        }
        continue;
      }

      // Preprocessor directive (#include, #define, etc.)
      if (ch === '#') {
        const startLine = line;
        let directiveText = '';
        while (i < src.length && src[i] !== '\n') {
          if (src[i] === '/' && src[i + 1] === '/') {
            while (i < src.length && src[i] !== '\n') advance();
            break;
          }
          directiveText += src[i];
          advance();
        }
        const trimmed = directiveText.trim();
        const incMatch = /^#include\s*[<"]([^>"]+)[>"]/.exec(trimmed);
        if (incMatch) {
          includes.push(incMatch[1].trim());
          continue;
        }
        const defMatch = /^#define\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+(.*))?$/.exec(trimmed);
        if (defMatch) {
          const key = defMatch[1];
          const val = (defMatch[2] || '1').trim();
          defines[key] = val;
          continue;
        }
        // Ignore #ifdef / #endif / #pragma gracefully
        if (!/^#(ifdef|ifndef|if|else|elif|endif|pragma|undef)\b/.test(trimmed)) {
          errors.push({
            file: file.name,
            line: startLine,
            column: 1,
            message: `Arahan prapemproses tidak dikenali: ${trimmed.slice(0, 32)}`,
          });
        }
        continue;
      }

      // String literal
      if (ch === '"') {
        const startLine = line;
        const startCol = col;
        advance();
        let strVal = '';
        let closed = false;
        while (i < src.length) {
          if (src[i] === '\\' && i + 1 < src.length) {
            const esc = src[i + 1];
            if (esc === 'n') strVal += '\n';
            else if (esc === 't') strVal += '\t';
            else if (esc === 'r') strVal += '\r';
            else strVal += esc;
            advance(2);
            continue;
          }
          if (src[i] === '"') {
            advance();
            closed = true;
            break;
          }
          if (src[i] === '\n') break;
          strVal += src[i];
          advance();
        }
        if (!closed) {
          errors.push({
            file: file.name,
            line: startLine,
            column: startCol,
            message: 'Rentetan string tidak ditutup dengan tanda ".',
          });
        }
        tokens.push({ kind: 'string', value: strVal, line: startLine, column: startCol, file: file.name });
        continue;
      }

      // Char literal
      if (ch === "'") {
        const startLine = line;
        const startCol = col;
        advance();
        let charVal = '';
        if (src[i] === '\\' && i + 1 < src.length) {
          const esc = src[i + 1];
          charVal = esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          advance(2);
        } else if (i < src.length && src[i] !== "'") {
          charVal = src[i];
          advance();
        }
        if (src[i] === "'") advance();
        tokens.push({
          kind: 'number',
          value: String(charVal.length > 0 ? charVal.charCodeAt(0) : 0),
          line: startLine,
          column: startCol,
          file: file.name,
        });
        continue;
      }

      // Number literal (decimal, float, hex, binary)
      if (/[0-9]/.test(ch)) {
        const startLine = line;
        const startCol = col;
        let numStr = '';
        if (ch === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
          numStr += '0x';
          advance(2);
          while (i < src.length && /[0-9a-fA-F]/.test(src[i])) {
            numStr += src[i];
            advance();
          }
        } else if (ch === '0' && (src[i + 1] === 'b' || src[i + 1] === 'B')) {
          advance(2);
          let binStr = '';
          while (i < src.length && (src[i] === '0' || src[i] === '1')) {
            binStr += src[i];
            advance();
          }
          numStr = String(parseInt(binStr || '0', 2));
        } else {
          while (i < src.length && /[0-9.]/.test(src[i])) {
            if (src[i] === '.' && src[i + 1] === '.') break;
            numStr += src[i];
            advance();
          }
          // Skip integer suffixes like L, UL, U, f
          while (i < src.length && /[uUlLfF]/.test(src[i])) {
            advance();
          }
        }
        tokens.push({ kind: 'number', value: numStr, line: startLine, column: startCol, file: file.name });
        continue;
      }

      // Identifier or keyword
      if (/[A-Za-z_]/.test(ch)) {
        const startLine = line;
        const startCol = col;
        let ident = '';
        while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) {
          ident += src[i];
          advance();
        }
        tokens.push({ kind: 'ident', value: ident, line: startLine, column: startCol, file: file.name });
        continue;
      }

      // Multi-char operators
      const startLine = line;
      const startCol = col;
      const two = src.slice(i, i + 2);
      if (
        two === '==' ||
        two === '!=' ||
        two === '<=' ||
        two === '>=' ||
        two === '&&' ||
        two === '||' ||
        two === '++' ||
        two === '--' ||
        two === '+=' ||
        two === '-=' ||
        two === '*=' ||
        two === '/=' ||
        two === '<<' ||
        two === '>>'
      ) {
        tokens.push({ kind: 'punct', value: two, line: startLine, column: startCol, file: file.name });
        advance(2);
        continue;
      }

      // Single-char punctuation
      if ('{}()[];,.:?+-*/%<>=!&|~^'.includes(ch)) {
        tokens.push({ kind: 'punct', value: ch, line: startLine, column: startCol, file: file.name });
        advance();
        continue;
      }

      errors.push({
        file: file.name,
        line: startLine,
        column: startCol,
        message: `Aksara tidak sah '${ch}'.`,
      });
      advance();
    }
  }

  const lastFile = files[files.length - 1]?.name || 'Sketch.ino';
  const lastToken = tokens[tokens.length - 1];
  tokens.push({
    kind: 'eof',
    value: '',
    line: lastToken?.line || 1,
    column: lastToken?.column || 1,
    file: lastFile,
  });

  return tokens;
}

class ArduinoParser {
  private pos = 0;

  constructor(
    private tokens: Token[],
    private errors: CompileError[]
  ) {}

  private peek(offset = 0): Token {
    const idx = Math.min(this.pos + offset, this.tokens.length - 1);
    return this.tokens[idx];
  }

  private consume(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  private match(value: string): boolean {
    if (this.peek().value === value && this.peek().kind !== 'eof') {
      this.consume();
      return true;
    }
    return false;
  }

  private expect(value: string, errMsg?: string): Token {
    const tok = this.peek();
    if (tok.value === value) {
      return this.consume();
    }
    this.errors.push({
      file: tok.file,
      line: tok.line,
      column: tok.column,
      message: errMsg || `Dijangka '${value}', tetapi terjumpa '${tok.value || 'EOF'}'.`,
    });
    return tok;
  }

  private isTypeStart(offset = 0): boolean {
    let idx = offset;
    while (this.peek(idx).kind === 'ident' && MODIFIERS.has(this.peek(idx).value)) {
      idx++;
    }
    const t = this.peek(idx);
    if (t.kind !== 'ident') return false;
    if (PRIMITIVE_TYPES.has(t.value) || KNOWN_CLASS_TYPES.has(t.value)) return true;

    // Heuristic for unknown library class instantiation/decl at statement level:
    // e.g., CustomSensor mySensor(2, 3);
    const next = this.peek(idx + 1);
    if (
      /^[A-Z][A-Za-z0-9_]*$/.test(t.value) &&
      next.kind === 'ident' &&
      !['HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN'].includes(t.value)
    ) {
      return true;
    }
    return false;
  }

  private parseTypeName(): string {
    const parts: string[] = [];
    while (this.peek().kind === 'ident' && MODIFIERS.has(this.peek().value)) {
      parts.push(this.consume().value);
    }
    if (this.peek().kind === 'ident') {
      parts.push(this.consume().value);
    }
    // Handle `unsigned long`, `unsigned int`
    if (parts[parts.length - 1] === 'unsigned' && this.peek().kind === 'ident') {
      parts.push(this.consume().value);
    }
    // Optional pointer/reference symbols
    while (this.peek().value === '*' || this.peek().value === '&') {
      this.consume();
    }
    return parts.filter((p) => !MODIFIERS.has(p)).join(' ') || 'int';
  }

  public parseProgram(): ASTNode {
    const body: ASTNode[] = [];
    let guard = 0;

    while (this.peek().kind !== 'eof' && guard++ < 10000) {
      const before = this.pos;
      try {
        if (this.isTypeStart()) {
          const decls = this.parseDeclarationOrFunction(true);
          body.push(...decls);
        } else {
          const stmt = this.parseStatement();
          if (stmt) body.push(stmt);
        }
      } catch {
        this.synchronize();
      }
      if (this.pos === before && this.peek().kind !== 'eof') {
        const unexpected = this.consume();
        this.errors.push({
          file: unexpected.file,
          line: unexpected.line,
          column: unexpected.column,
          message: `Token tidak dijangka '${unexpected.value}'.`,
        });
      }
    }

    return { type: 'Program', body };
  }

  private synchronize() {
    while (this.peek().kind !== 'eof') {
      const val = this.consume().value;
      if (val === ';' || val === '}') return;
    }
  }

  private parseDeclarationOrFunction(allowFunction: boolean): ASTNode[] {
    const startTok = this.peek();
    const dataType = this.parseTypeName();
    const nameTok = this.peek();
    if (nameTok.kind !== 'ident') {
      this.errors.push({
        file: nameTok.file,
        line: nameTok.line,
        column: nameTok.column,
        message: `Dijangka nama pembolehubah atau fungsi selepas jenis '${dataType}'.`,
      });
      this.synchronize();
      return [];
    }
    const name = this.consume().value;

    // Function declaration or library object constructor: Type name(...)
    if (this.peek().value === '(') {
      // Distinguish function decl (`void foo(...) { ... }` or `int add(int a, int b);`)
      // from constructor call (`Servo s;`, `DHT dht(pin, type);`, `LiquidCrystal_I2C lcd(0x27, 16, 2);`).
      const lookaheadIsFuncDecl =
        allowFunction && (this.looksLikeFunctionSignature());

      if (lookaheadIsFuncDecl) {
        this.consume(); // '('
        const params: { name: string; dataType: string }[] = [];
        if (this.peek().value !== ')') {
          while (this.peek().kind !== 'eof') {
            if (this.peek().value === 'void' && this.peek(1).value === ')') {
              this.consume();
              break;
            }
            const pType = this.parseTypeName();
            let pName = `arg${params.length}`;
            if (this.peek().kind === 'ident') {
              pName = this.consume().value;
            }
            if (this.peek().value === '[') {
              this.consume();
              if (this.peek().value !== ']') this.parseExpression();
              this.expect(']');
            }
            params.push({ name: pName, dataType: pType });
            if (!this.match(',')) break;
          }
        }
        this.expect(')');

        // Forward prototype declaration e.g. `void blinkLed();`
        if (this.match(';')) {
          return [];
        }

        const block = this.parseBlock();
        return [
          {
            type: 'FuncDecl',
            name,
            returnType: dataType,
            params,
            body: block.type === 'Block' ? block.statements : [],
            line: startTok.line,
          },
        ];
      }

      // C++ Object Constructor e.g. LiquidCrystal_I2C lcd(0x27, 16, 2);
      this.consume(); // '('
      const ctorArgs: ASTNode[] = [];
      if (this.peek().value !== ')') {
        while (this.peek().kind !== 'eof') {
          ctorArgs.push(this.parseExpression());
          if (!this.match(',')) break;
        }
      }
      this.expect(')');
      this.expect(';', `Tertinggal ';' selepas pengisytiharan objek '${name}'.`);
      return [
        {
          type: 'VarDecl',
          name,
          dataType,
          ctorArgs,
          line: startTok.line,
        },
      ];
    }

    // Variable / Array declarations (possibly comma-separated: int a = 1, b = 2;)
    const decls: ASTNode[] = [];
    let currentName = name;
    let first = true;

    while (true) {
      if (!first) {
        if (this.peek().kind !== 'ident') break;
        currentName = this.consume().value;
      }
      first = false;

      if (this.match('[')) {
        // Array declaration
        if (this.peek().value !== ']') {
          this.parseExpression(); // array size
        }
        this.expect(']');
        let arrayElements: ASTNode[] | undefined;
        if (this.match('=')) {
          if (this.match('{')) {
            arrayElements = [];
            if (this.peek().value !== '}') {
              while (this.peek().kind !== 'eof') {
                arrayElements.push(this.parseExpression());
                if (!this.match(',')) break;
              }
            }
            this.expect('}');
          } else {
            const initExpr = this.parseExpression();
            arrayElements = [initExpr];
          }
        }
        decls.push({
          type: 'VarDecl',
          name: currentName,
          dataType,
          isArray: true,
          arrayElements,
          line: startTok.line,
        });
      } else {
        let init: ASTNode | undefined;
        if (this.match('=')) {
          init = this.parseExpression();
        }
        const isKnownObject = KNOWN_CLASS_TYPES.has(dataType) || /^[A-Z]/.test(dataType) && dataType !== 'String';
        decls.push({
          type: 'VarDecl',
          name: currentName,
          dataType,
          init,
          ctorArgs: isKnownObject && !init ? [] : undefined,
          line: startTok.line,
        });
      }

      if (!this.match(',')) break;
    }

    this.expect(';', `Tertinggal ';' selepas pengisytiharan '${currentName}'.`);
    return decls;
  }

  private looksLikeFunctionSignature(): boolean {
    // Scan matching parentheses starting at current '(' token
    let depth = 0;
    let offset = 0;
    while (offset < 200) {
      const t = this.peek(offset);
      if (t.kind === 'eof') return false;
      if (t.value === '(') depth++;
      else if (t.value === ')') {
        depth--;
        if (depth === 0) {
          const afterParen = this.peek(offset + 1);
          // `void setup() {` or forward prototype `int calc(int x);` where params started with a type or void
          if (afterParen.value === '{') return true;
          if (afterParen.value === ';') {
            const insideFirst = this.peek(1);
            return insideFirst.value === ')' || PRIMITIVE_TYPES.has(insideFirst.value) || MODIFIERS.has(insideFirst.value);
          }
          return false;
        }
      }
      offset++;
    }
    return false;
  }

  private parseBlock(): ASTNode {
    const startTok = this.expect('{', "Dijangka '{' untuk blok kod.");
    const statements: ASTNode[] = [];
    let guard = 0;
    while (this.peek().value !== '}' && this.peek().kind !== 'eof' && guard++ < 5000) {
      const before = this.pos;
      const stmt = this.parseStatement();
      if (stmt) statements.push(stmt);
      if (this.pos === before && this.peek().kind !== 'eof') {
        this.consume();
      }
    }
    this.expect('}', "Tertinggal '}' penutup blok kod.");
    return { type: 'Block', statements, line: startTok.line };
  }

  private parseStatement(): ASTNode | null {
    const tok = this.peek();

    if (tok.value === ';') {
      this.consume();
      return null;
    }

    if (tok.value === '{') {
      return this.parseBlock();
    }

    if (tok.kind === 'ident') {
      if (tok.value === 'if') {
        this.consume();
        this.expect('(');
        const test = this.parseExpression();
        this.expect(')');
        const consequent = this.parseStatement() || { type: 'Block', statements: [], line: tok.line };
        let alternate: ASTNode | undefined;
        if (this.peek().kind === 'ident' && this.peek().value === 'else') {
          this.consume();
          alternate = this.parseStatement() || { type: 'Block', statements: [], line: this.peek().line };
        }
        return { type: 'If', test, consequent, alternate, line: tok.line };
      }

      if (tok.value === 'for') {
        this.consume();
        this.expect('(');
        let init: ASTNode | undefined;
        if (this.peek().value !== ';') {
          if (this.isTypeStart()) {
            const decls = this.parseDeclarationOrFunction(false);
            init = decls[0];
          } else {
            init = this.parseExpression();
            this.expect(';');
          }
        } else {
          this.consume();
        }

        let test: ASTNode | undefined;
        if (this.peek().value !== ';') {
          test = this.parseExpression();
        }
        this.expect(';');

        let update: ASTNode | undefined;
        if (this.peek().value !== ')') {
          update = this.parseExpression();
        }
        this.expect(')');

        const body = this.parseStatement() || { type: 'Block', statements: [], line: tok.line };
        return { type: 'For', init, test, update, body, line: tok.line };
      }

      if (tok.value === 'while') {
        this.consume();
        this.expect('(');
        const test = this.parseExpression();
        this.expect(')');
        const body = this.parseStatement() || { type: 'Block', statements: [], line: tok.line };
        return { type: 'While', test, body, line: tok.line };
      }

      if (tok.value === 'do') {
        this.consume();
        const body = this.parseStatement() || { type: 'Block', statements: [], line: tok.line };
        if (this.peek().value === 'while') this.consume();
        this.expect('(');
        const test = this.parseExpression();
        this.expect(')');
        this.expect(';');
        return {
          type: 'Block',
          statements: [body, { type: 'While', test, body, line: tok.line }],
          line: tok.line,
        };
      }

      if (tok.value === 'break') {
        this.consume();
        this.expect(';');
        return { type: 'Break', line: tok.line };
      }

      if (tok.value === 'continue') {
        this.consume();
        this.expect(';');
        return { type: 'Continue', line: tok.line };
      }

      if (tok.value === 'return') {
        this.consume();
        let argument: ASTNode | undefined;
        if (this.peek().value !== ';') {
          argument = this.parseExpression();
        }
        this.expect(';');
        return { type: 'Return', argument, line: tok.line };
      }

      if (this.isTypeStart()) {
        const decls = this.parseDeclarationOrFunction(false);
        if (decls.length === 1) return decls[0];
        return { type: 'Block', statements: decls, line: tok.line };
      }
    }

    const expr = this.parseExpression();
    this.expect(';', `Tertinggal ';' pada baris ${tok.line}.`);
    return { type: 'ExprStmt', expression: expr, line: tok.line };
  }

  private parseExpression(): ASTNode {
    return this.parseAssign();
  }

  private parseAssign(): ASTNode {
    const left = this.parseTernary();
    const op = this.peek().value;
    if (op === '=' || op === '+=' || op === '-=' || op === '*=' || op === '/=') {
      const opTok = this.consume();
      const right = this.parseAssign();
      return { type: 'Assign', operator: op, left, right, line: opTok.line };
    }
    return left;
  }

  private parseTernary(): ASTNode {
    const cond = this.parseLogicalOr();
    if (this.peek().value === '?') {
      const qTok = this.consume();
      const consequent = this.parseExpression();
      this.expect(':');
      const alternate = this.parseTernary();
      return { type: 'Ternary', test: cond, consequent, alternate, line: qTok.line };
    }
    return cond;
  }

  private parseLogicalOr(): ASTNode {
    let left = this.parseLogicalAnd();
    while (this.peek().value === '||') {
      const op = this.consume();
      const right = this.parseLogicalAnd();
      left = { type: 'Binary', operator: '||', left, right, line: op.line };
    }
    return left;
  }

  private parseLogicalAnd(): ASTNode {
    let left = this.parseBitwiseOr();
    while (this.peek().value === '&&') {
      const op = this.consume();
      const right = this.parseBitwiseOr();
      left = { type: 'Binary', operator: '&&', left, right, line: op.line };
    }
    return left;
  }

  private parseBitwiseOr(): ASTNode {
    let left = this.parseBitwiseAnd();
    while (this.peek().value === '|') {
      const op = this.consume();
      const right = this.parseBitwiseAnd();
      left = { type: 'Binary', operator: '|', left, right, line: op.line };
    }
    return left;
  }

  private parseBitwiseAnd(): ASTNode {
    let left = this.parseEquality();
    while (this.peek().value === '&') {
      const op = this.consume();
      const right = this.parseEquality();
      left = { type: 'Binary', operator: '&', left, right, line: op.line };
    }
    return left;
  }

  private parseEquality(): ASTNode {
    let left = this.parseRelational();
    while (this.peek().value === '==' || this.peek().value === '!=') {
      const op = this.consume();
      const right = this.parseRelational();
      left = { type: 'Binary', operator: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseRelational(): ASTNode {
    let left = this.parseShift();
    while (
      this.peek().value === '<' ||
      this.peek().value === '<=' ||
      this.peek().value === '>' ||
      this.peek().value === '>='
    ) {
      const op = this.consume();
      const right = this.parseShift();
      left = { type: 'Binary', operator: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseShift(): ASTNode {
    let left = this.parseAdditive();
    while (this.peek().value === '<<' || this.peek().value === '>>') {
      const op = this.consume();
      const right = this.parseAdditive();
      left = { type: 'Binary', operator: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseAdditive(): ASTNode {
    let left = this.parseMultiplicative();
    while (this.peek().value === '+' || this.peek().value === '-') {
      const op = this.consume();
      const right = this.parseMultiplicative();
      left = { type: 'Binary', operator: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseMultiplicative(): ASTNode {
    let left = this.parseUnary();
    while (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%') {
      const op = this.consume();
      const right = this.parseUnary();
      left = { type: 'Binary', operator: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseUnary(): ASTNode {
    const tok = this.peek();
    // Handle C-style cast like (float)x or (int)y
    if (
      tok.value === '(' &&
      this.peek(1).kind === 'ident' &&
      PRIMITIVE_TYPES.has(this.peek(1).value) &&
      this.peek(2).value === ')'
    ) {
      this.consume(); // (
      const targetType = this.consume().value;
      this.consume(); // )
      const arg = this.parseUnary();
      return {
        type: 'Call',
        callee: { type: 'Identifier', name: targetType === 'int' ? 'int' : 'float', line: tok.line },
        args: [arg],
        line: tok.line,
      };
    }

    if (tok.value === '&' || tok.value === '*') {
      this.consume();
      return this.parseUnary();
    }

    if (
      tok.value === '!' ||
      tok.value === '-' ||
      tok.value === '+' ||
      tok.value === '++' ||
      tok.value === '--'
    ) {
      this.consume();
      const arg = this.parseUnary();
      return { type: 'Unary', operator: tok.value, argument: arg, prefix: true, line: tok.line };
    }

    return this.parsePostfix();
  }

  private parsePostfix(): ASTNode {
    let expr = this.parsePrimary();
    while (true) {
      const tok = this.peek();
      if (tok.value === '(') {
        this.consume();
        const args: ASTNode[] = [];
        if (this.peek().value !== ')') {
          while (this.peek().kind !== 'eof') {
            args.push(this.parseExpression());
            if (!this.match(',')) break;
          }
        }
        this.expect(')');
        expr = { type: 'Call', callee: expr, args, line: tok.line };
      } else if (tok.value === '[') {
        this.consume();
        const index = this.parseExpression();
        this.expect(']');
        expr = { type: 'Index', object: expr, index, line: tok.line };
      } else if (tok.value === '.') {
        this.consume();
        const prop = this.peek().kind === 'ident' ? this.consume().value : '';
        expr = { type: 'Member', object: expr, property: prop, line: tok.line };
      } else if (tok.value === '++' || tok.value === '--') {
        this.consume();
        expr = { type: 'Unary', operator: tok.value, argument: expr, prefix: false, line: tok.line };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): ASTNode {
    const tok = this.peek();

    if (tok.kind === 'number') {
      this.consume();
      const val = tok.value.startsWith('0x') || tok.value.startsWith('0X')
        ? parseInt(tok.value, 16)
        : Number(tok.value);
      return { type: 'Literal', value: Number.isNaN(val) ? 0 : val, line: tok.line };
    }

    if (tok.kind === 'string') {
      this.consume();
      return { type: 'Literal', value: tok.value, line: tok.line };
    }

    if (tok.kind === 'ident') {
      this.consume();
      if (tok.value === 'true') return { type: 'Literal', value: true, line: tok.line };
      if (tok.value === 'false') return { type: 'Literal', value: false, line: tok.line };
      return { type: 'Identifier', name: tok.value, line: tok.line };
    }

    if (tok.value === '(') {
      this.consume();
      const inner = this.parseExpression();
      this.expect(')');
      return inner;
    }

    if (tok.value === '{') {
      this.consume();
      const elements: ASTNode[] = [];
      if (this.peek().value !== '}') {
        while (this.peek().kind !== 'eof') {
          elements.push(this.parseExpression());
          if (!this.match(',')) break;
        }
      }
      this.expect('}');
      return { type: 'ArrayLiteral', elements, line: tok.line };
    }

    this.errors.push({
      file: tok.file,
      line: tok.line,
      column: tok.column,
      message: `Ungkapan tidak sah berhampiran '${tok.value || 'EOF'}'.`,
    });
    if (tok.kind !== 'eof') this.consume();
    return { type: 'Literal', value: 0, line: tok.line };
  }
}

export function compileArduinoSketch(
  files: SketchFileTab[],
  board: BoardDefinition,
  libraries: ArduinoLibrary[]
): CompileResult {
  const errors: CompileError[] = [];
  const warnings: CompileError[] = [];
  const defines: Record<string, string> = {};
  const includes: string[] = [];

  const tokens = preprocessAndTokenize(files, defines, includes, errors);
  const parser = new ArduinoParser(tokens, errors);
  const ast = parser.parseProgram();

  // Check missing/uninstalled libraries from #include directives
  const missingLibraries: string[] = [];
  const uniqueIncludes = Array.from(new Set(includes));
  for (const hdr of uniqueIncludes) {
    if (CORE_BUILTINS.has(hdr)) continue;
    const matchedLib = libraries.find((lib) =>
      lib.headers.some((h) => h.toLowerCase() === hdr.toLowerCase())
    );
    if (matchedLib) {
      if (!matchedLib.installed) {
        missingLibraries.push(hdr);
        errors.push({
          file: files[0]?.name || 'Sketch.ino',
          line: 1,
          column: 1,
          message: `Pustaka '${hdr}' belum dipasang (${matchedLib.name}).`,
        });
      } else if (matchedLib.status === 'unsupported') {
        warnings.push({
          file: files[0]?.name || 'Sketch.ino',
          line: 1,
          column: 1,
          message: `Pustaka '${hdr}' hanya disokong separa dalam simulator luar talian.`,
          severity: 'warning',
        });
      }
    }
  }

  // Verify setup() and loop() entry points exist
  const fnNames = new Set<string>();
  let globalVarCount = 0;
  let stmtCount = 0;

  if (ast.type === 'Program') {
    for (const node of ast.body) {
      if (node.type === 'FuncDecl') {
        fnNames.add(node.name);
        stmtCount += node.body.length;
      } else if (node.type === 'VarDecl') {
        globalVarCount++;
      }
    }
  }

  if (!fnNames.has('setup')) {
    errors.push({
      file: files[0]?.name || 'Sketch.ino',
      line: 1,
      column: 1,
      message: "Fungsi wajib 'void setup()' tidak ditemui dalam sketch.",
    });
  }
  if (!fnNames.has('loop')) {
    errors.push({
      file: files[0]?.name || 'Sketch.ino',
      line: 1,
      column: 1,
      message: "Fungsi wajib 'void loop()' tidak ditemui dalam sketch.",
    });
  }

  // Board-specific Verify checks for pin numbers & capabilities (DAC, PWM, Digital/Analog)
  const mainFileName = files[0]?.name || 'Sketch.ino';
  const digitalSet = new Set(board.digitalPins.map((p) => String(p)));
  const pwmSet = new Set(board.pwmPins.map((p) => String(p)));
  const analogSet = new Set(board.analogPins);
  const dacSet = new Set((board.dacPins || []).map((p) => String(p)));

  const extractPinToken = (arg: ASTNode | undefined): string | null => {
    if (!arg) return null;
    if (arg.type === 'Literal' && typeof arg.value === 'number') {
      return String(arg.value);
    }
    if (arg.type === 'Identifier' && (/^A\d{1,2}$/.test(arg.name) || /^DAC\d$/.test(arg.name))) {
      return arg.name;
    }
    return null;
  };

  const inspectAstPins = (node: ASTNode | undefined) => {
    if (!node) return;
    if (node.type === 'Call' && node.callee.type === 'Identifier') {
      const fn = node.callee.name;
      const pinTok = extractPinToken(node.args[0]);
      if (fn === 'dacWrite') {
        if (dacSet.size === 0) {
          errors.push({
            file: mainFileName,
            line: node.line || 1,
            column: 1,
            message: `Board ${board.name} tiada pin DAC perkakasan. Gunakan pin ~PWM (analogWrite) atau tukar ke ESP32 / Uno R4 / Due.`,
          });
        } else if (pinTok && !dacSet.has(pinTok)) {
          errors.push({
            file: mainFileName,
            line: node.line || 1,
            column: 1,
            message: `Pin '${pinTok}' bukan pin DAC untuk ${board.name}. Pin DAC sah: ${(board.dacPins || []).join(', ')}.`,
          });
        }
      } else if (fn === 'analogWrite' && pinTok) {
        if (!pwmSet.has(pinTok)) {
          warnings.push({
            file: mainFileName,
            line: node.line || 1,
            column: 1,
            message: `Pin '${pinTok}' bukan pin Output (~PWM) bagi ${board.name}. Pin PWM sah: ${board.pwmPins.join(', ')}.`,
            severity: 'warning',
          });
        }
      } else if ((fn === 'digitalWrite' || fn === 'digitalRead' || fn === 'pinMode') && pinTok) {
        if (!digitalSet.has(pinTok) && !analogSet.has(pinTok)) {
          warnings.push({
            file: mainFileName,
            line: node.line || 1,
            column: 1,
            message: `Pin '${pinTok}' tiada dalam senarai pin Digital rasmi ${board.name}.`,
            severity: 'warning',
          });
        }
      } else if (fn === 'analogRead' && pinTok) {
        if (pinTok.startsWith('A') && !analogSet.has(pinTok)) {
          warnings.push({
            file: mainFileName,
            line: node.line || 1,
            column: 1,
            message: `Pin '${pinTok}' tiada dalam senarai Analog ADC ${board.name} (${board.analogPins.join(', ')}).`,
            severity: 'warning',
          });
        }
      }
    }

    switch (node.type) {
      case 'Program':
        node.body.forEach(inspectAstPins);
        break;
      case 'FuncDecl':
        node.body.forEach(inspectAstPins);
        break;
      case 'Block':
        node.statements.forEach(inspectAstPins);
        break;
      case 'If':
        inspectAstPins(node.test);
        inspectAstPins(node.consequent);
        inspectAstPins(node.alternate);
        break;
      case 'For':
        inspectAstPins(node.init);
        inspectAstPins(node.test);
        inspectAstPins(node.update);
        inspectAstPins(node.body);
        break;
      case 'While':
        inspectAstPins(node.test);
        inspectAstPins(node.body);
        break;
      case 'VarDecl':
        inspectAstPins(node.init);
        break;
      case 'ExprStmt':
        inspectAstPins(node.expression);
        break;
      case 'Assign':
        inspectAstPins(node.left);
        inspectAstPins(node.right);
        break;
      case 'Binary':
        inspectAstPins(node.left);
        inspectAstPins(node.right);
        break;
      case 'Ternary':
        inspectAstPins(node.test);
        inspectAstPins(node.consequent);
        inspectAstPins(node.alternate);
        break;
      case 'Unary':
        inspectAstPins(node.argument);
        break;
      case 'Call':
        inspectAstPins(node.callee);
        node.args.forEach(inspectAstPins);
        break;
      case 'Return':
        inspectAstPins(node.argument);
        break;
      default:
        break;
    }
  };
  inspectAstPins(ast);

  // Footprints scaled realistically for target MCU family
  const totalChars = files.reduce((sum, f) => sum + f.content.length, 0);
  const baseFlash = board.family === 'esp32' ? 218000 : board.family === 'other' ? 24500 : 1240;
  const baseSram = board.family === 'esp32' ? 38400 : board.family === 'other' ? 6200 : 188;
  const flashBytes = Math.round(baseFlash + totalChars * 2.4 + uniqueIncludes.length * 1450 + stmtCount * 42);
  const sramBytes = Math.round(baseSram + globalVarCount * 16 + uniqueIncludes.length * 140);

  const flashMaxBytes = Math.max(1024, Math.round(board.flashKB * 1024));
  const sramMaxBytes = Math.max(256, Math.round(board.sramKB * 1024));

  if (flashBytes > flashMaxBytes) {
    errors.push({
      file: files[0]?.name || 'Sketch.ino',
      line: 1,
      column: 1,
      message: `Sketch melebihi kapasiti Flash ${board.name} (${flashBytes} / ${flashMaxBytes} B).`,
    });
  } else if (flashBytes > flashMaxBytes * 0.85) {
    warnings.push({
      file: files[0]?.name || 'Sketch.ino',
      line: 1,
      column: 1,
      message: `Penggunaan Flash tinggi pada ${board.name} (>85%).`,
      severity: 'warning',
    });
  }

  return {
    success: errors.length === 0,
    errors,
    warnings,
    flashBytes,
    flashMaxBytes,
    sramBytes,
    sramMaxBytes,
    missingLibraries,
    defines,
    ast,
  };
}
