import type { BoardDefinition } from '../boards/types';
import type { ArduinoLibrary } from '../libs/libraries';
import type { SketchFileTab } from '../storage/examples';

export interface CompileError {
  file: string;
  line: number;
  column: number;
  message: string;
}

export type ASTNode =
  | { type: 'Program'; body: ASTNode[]; line?: number }
  | {
      type: 'FuncDecl';
      name: string;
      returnType: string;
      params: { name: string; dataType: string }[];
      body: ASTNode[];
      line?: number;
    }
  | { type: 'Block'; statements: ASTNode[]; line?: number }
  | {
      type: 'VarDecl';
      dataType: string;
      name: string;
      init?: ASTNode;
      isArray?: boolean;
      arrayElements?: ASTNode[];
      ctorArgs?: ASTNode[];
      line?: number;
    }
  | { type: 'ExprStmt'; expression: ASTNode; line?: number }
  | { type: 'If'; test: ASTNode; consequent: ASTNode; alternate?: ASTNode; line?: number }
  | { type: 'For'; init?: ASTNode; test?: ASTNode; update?: ASTNode; body: ASTNode; line?: number }
  | { type: 'While'; test: ASTNode; body: ASTNode; line?: number }
  | { type: 'Break'; line?: number }
  | { type: 'Continue'; line?: number }
  | { type: 'Return'; argument?: ASTNode; line?: number }
  | { type: 'Literal'; value: number | string | boolean; line?: number }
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
  missingLibraries: string[];
  includes: string[];
  defines: Record<string, string>;
  ast?: ASTNode;
  flashBytes: number;
  flashMaxBytes: number;
  sramBytes: number;
  sramMaxBytes: number;
}

type TokKind = 'id' | 'num' | 'str' | 'punc' | 'eof';

interface Token {
  kind: TokKind;
  value: string;
  line: number;
  col: number;
}

const TYPE_QUALIFIERS = new Set([
  'const',
  'static',
  'volatile',
  'unsigned',
  'signed',
  'extern',
  'inline',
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
  'DHT',
  'NewPing',
  'MFRC522',
  'Keypad',
  'IRrecv',
  'decode_results',
]);

const CORE_BUILTIN_HEADERS = new Set([
  'arduino.h',
  'stdint.h',
  'stdbool.h',
  'stddef.h',
  'math.h',
  'string.h',
  'stdlib.h',
  'stdio.h',
  'avr/pgmspace.h',
  'avr/io.h',
  'avr/interrupt.h',
  'esp_wifi.h',
  'esp_system.h',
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

function tokenizeCpp(
  source: string,
  fileName: string,
  errors: CompileError[]
): {
  tokens: Token[];
  includes: { header: string; line: number }[];
  defines: Record<string, string>;
} {
  const tokens: Token[] = [];
  const includes: { header: string; line: number }[] = [];
  const defines: Record<string, string> = {};

  const lines = source.split(/\r?\n/);
  const cleanedLines: string[] = [];
  let inBlockComment = false;

  for (let li = 0; li < lines.length; li++) {
    const lineNum = li + 1;
    let raw = lines[li];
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
    if (trimmed.startsWith('#')) {
      const incMatch = trimmed.match(/^#\s*include\s*[<"]([^>"]+)[>"]/);
      if (incMatch) {
        includes.push({ header: incMatch[1].trim(), line: lineNum });
      } else {
        const defMatch = trimmed.match(/^#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/);
        if (defMatch) {
          defines[defMatch[1]] = defMatch[2].trim() || '1';
        }
      }
      cleanedLines.push('');
    } else {
      cleanedLines.push(out);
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
            if (esc === 'n') strVal += '\n';
            else if (esc === 'r') strVal += '\r';
            else if (esc === 't') strVal += '\t';
            else strVal += esc;
            i += 2;
            continue;
          }
          if (text[i] === q) {
            closed = true;
            i++;
            break;
          }
          strVal += text[i++];
        }
        if (!closed) {
          errors.push({
            file: fileName,
            line: lineNum,
            column: col,
            message: `Literal string/aksara tidak ditutup.`,
          });
        }
        tokens.push({
          kind: 'str',
          value: q === "'" ? String(strVal.charCodeAt(0) || 0) : strVal,
          line: lineNum,
          col,
        });
        continue;
      }

      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] || ''))) {
        let j = i;
        if (text[j] === '0' && (text[j + 1] === 'x' || text[j + 1] === 'X')) {
          j += 2;
          while (j < text.length && /[0-9a-fA-F]/.test(text[j])) j++;
        } else if (text[j] === '0' && (text[j + 1] === 'b' || text[j + 1] === 'B')) {
          j += 2;
          while (j < text.length && /[01]/.test(text[j])) j++;
        } else {
          while (j < text.length && /[0-9.]/.test(text[j])) j++;
          if (j < text.length && (text[j] === 'e' || text[j] === 'E')) {
            j++;
            if (text[j] === '+' || text[j] === '-') j++;
            while (j < text.length && /[0-9]/.test(text[j])) j++;
          }
        }
        while (j < text.length && /[uUlLfF]/.test(text[j])) j++;
        tokens.push({ kind: 'num', value: text.slice(i, j), line: lineNum, col });
        i = j;
        continue;
      }

      if (/[A-Za-z_]/.test(ch)) {
        let j = i;
        while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) j++;
        tokens.push({ kind: 'id', value: text.slice(i, j), line: lineNum, col });
        i = j;
        continue;
      }

      let matchedOp = '';
      for (const op of MULTI_CHAR_OPS) {
        if (text.startsWith(op, i)) {
          matchedOp = op;
          break;
        }
      }
      if (matchedOp) {
        tokens.push({ kind: 'punc', value: matchedOp, line: lineNum, col });
        i += matchedOp.length;
        continue;
      }

      tokens.push({ kind: 'punc', value: ch, line: lineNum, col });
      i++;
    }
  }

  tokens.push({ kind: 'eof', value: '', line: Math.max(1, lines.length), col: 1 });
  return { tokens, includes, defines };
}

class Parser {
  private pos = 0;

  constructor(
    private tokens: Token[],
    private fileName: string,
    private errors: CompileError[],
    private extraTypes: Set<string>
  ) {}

  private cur(): Token {
    return this.tokens[this.pos] || this.tokens[this.tokens.length - 1];
  }

  private peek(offset = 1): Token {
    return this.tokens[this.pos + offset] || this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    const t = this.cur();
    if (t.kind !== 'eof') this.pos++;
    return t;
  }

  private matchPunc(val: string): boolean {
    if (this.cur().kind === 'punc' && this.cur().value === val) {
      this.next();
      return true;
    }
    return false;
  }

  private matchId(val: string): boolean {
    if (this.cur().kind === 'id' && this.cur().value === val) {
      this.next();
      return true;
    }
    return false;
  }

  private expectPunc(val: string, msg?: string): boolean {
    if (this.matchPunc(val)) return true;
    const t = this.cur();
    this.errors.push({
      file: this.fileName,
      line: t.line,
      column: t.col,
      message: msg || `Dijangka '${val}' sebelum '${t.value || 'EOF'}'.`,
    });
    return false;
  }

  private isTypeStart(idx = this.pos): boolean {
    const t = this.tokens[idx];
    if (!t || t.kind !== 'id') return false;
    if (TYPE_QUALIFIERS.has(t.value) || BASE_TYPES.has(t.value) || this.extraTypes.has(t.value)) {
      return true;
    }
    return false;
  }

  private parseTypeName(): string {
    const parts: string[] = [];
    while (this.cur().kind === 'id' && TYPE_QUALIFIERS.has(this.cur().value)) {
      parts.push(this.next().value);
    }
    if (this.cur().kind === 'id') {
      const base = this.next().value;
      parts.push(base);
      if ((base === 'unsigned' || base === 'long' || base === 'short') && this.cur().kind === 'id') {
        if (BASE_TYPES.has(this.cur().value)) {
          parts.push(this.next().value);
        }
      }
    }
    while (this.matchPunc('*') || this.matchPunc('&')) {
      // pointer/ref suffix
    }
    return parts.join(' ') || 'int';
  }

  public parseProgram(): ASTNode {
    const body: ASTNode[] = [];
    while (this.cur().kind !== 'eof') {
      try {
        if (this.matchPunc(';')) continue;
        if (this.matchId('struct') || this.matchId('class') || this.matchId('enum')) {
          this.skipBraceOrSemi();
          continue;
        }
        if (this.matchId('typedef') || this.matchId('using')) {
          this.skipToSemi();
          continue;
        }

        if (this.isTypeStart()) {
          const savedPos = this.pos;
          const line = this.cur().line;
          const typeName = this.parseTypeName();
          if (this.cur().kind !== 'id') {
            this.pos = savedPos;
            const t = this.next();
            this.errors.push({
              file: this.fileName,
              line: t.line,
              column: t.col,
              message: `Pengisytiharan tidak sah berhampiran '${t.value}'.`,
            });
            continue;
          }
          const nameTok = this.next();

          // Function declaration vs constructor vs variable
          if (this.cur().kind === 'punc' && this.cur().value === '(') {
            if (this.looksLikeFuncDecl()) {
              body.push(this.parseFuncDecl(typeName, nameTok.value, line));
              continue;
            }
          }

          const decls = this.parseVarDeclRest(typeName, nameTok.value, line, true);
          for (const d of decls) body.push(d);
          continue;
        }

        const stmt = this.parseStatement();
        if (stmt) body.push(stmt);
      } catch {
        this.synchronize();
      }
    }
    return { type: 'Program', body };
  }

  private looksLikeFuncDecl(): boolean {
    if (this.cur().value !== '(') return false;
    let depth = 0;
    let j = this.pos;
    while (j < this.tokens.length && this.tokens[j].kind !== 'eof') {
      const v = this.tokens[j].value;
      if (this.tokens[j].kind === 'punc') {
        if (v === '(') depth++;
        else if (v === ')') {
          depth--;
          if (depth === 0) {
            const after = this.tokens[j + 1];
            return Boolean(after && after.kind === 'punc' && after.value === '{');
          }
        }
      }
      j++;
    }
    return false;
  }

  private parseFuncDecl(returnType: string, name: string, line: number): ASTNode {
    this.expectPunc('(');
    const params: { name: string; dataType: string }[] = [];
    while (this.cur().kind !== 'eof' && !(this.cur().kind === 'punc' && this.cur().value === ')')) {
      const pType = this.parseTypeName();
      let pName = `arg${params.length}`;
      if (this.cur().kind === 'id') {
        pName = this.next().value;
      }
      if (this.matchPunc('[')) {
        while (this.cur().kind !== 'eof' && !this.matchPunc(']')) this.next();
      }
      params.push({ name: pName, dataType: pType });
      if (!this.matchPunc(',')) break;
    }
    this.expectPunc(')');
    const block = this.parseBlock();
    return {
      type: 'FuncDecl',
      name,
      returnType,
      params,
      body: block.type === 'Block' ? block.statements : [block],
      line,
    };
  }

  private parseVarDeclRest(
    dataType: string,
    firstName: string,
    line: number,
    expectSemi: boolean
  ): ASTNode[] {
    const out: ASTNode[] = [];
    let curName = firstName;

    while (true) {
      let isArray = false;
      let arrayElements: ASTNode[] | undefined;
      let ctorArgs: ASTNode[] | undefined;
      let init: ASTNode | undefined;

      if (this.matchPunc('(')) {
        // Object constructor like LiquidCrystal_I2C lcd(0x27, 16, 2);
        ctorArgs = [];
        while (
          this.cur().kind !== 'eof' &&
          !(this.cur().kind === 'punc' && this.cur().value === ')')
        ) {
          ctorArgs.push(this.parseExpr());
          if (!this.matchPunc(',')) break;
        }
        this.expectPunc(')');
      } else {
        while (this.matchPunc('[')) {
          isArray = true;
          if (!(this.cur().kind === 'punc' && this.cur().value === ']')) {
            this.parseExpr();
          }
          this.expectPunc(']');
        }

        if (this.matchPunc('=')) {
          if (this.matchPunc('{')) {
            isArray = true;
            arrayElements = [];
            while (
              this.cur().kind !== 'eof' &&
              !(this.cur().kind === 'punc' && this.cur().value === '}')
            ) {
              arrayElements.push(this.parseExpr());
              if (!this.matchPunc(',')) break;
            }
            this.expectPunc('}');
          } else {
            init = this.parseExpr();
          }
        }
      }

      out.push({
        type: 'VarDecl',
        dataType,
        name: curName,
        init,
        isArray,
        arrayElements,
        ctorArgs,
        line,
      });

      if (this.matchPunc(',') && this.cur().kind === 'id') {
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

  private parseBlock(): ASTNode {
    const line = this.cur().line;
    this.expectPunc('{');
    const statements: ASTNode[] = [];
    while (this.cur().kind !== 'eof' && !(this.cur().kind === 'punc' && this.cur().value === '}')) {
      const beforePos = this.pos;
      const st = this.parseStatement();
      if (st) statements.push(st);
      if (this.pos === beforePos) this.next();
    }
    this.expectPunc('}', "Dijangka '}' untuk menutup blok kod.");
    return { type: 'Block', statements, line };
  }

  private parseStatement(): ASTNode | null {
    if (this.cur().kind === 'eof') return null;
    if (this.matchPunc(';')) return null;

    const line = this.cur().line;

    if (this.cur().kind === 'punc' && this.cur().value === '{') {
      return this.parseBlock();
    }

    if (this.matchId('if')) {
      this.expectPunc('(');
      const test = this.parseExpr();
      this.expectPunc(')');
      const consequent = this.parseStatement() || { type: 'Block', statements: [], line };
      let alternate: ASTNode | undefined;
      if (this.matchId('else')) {
        alternate = this.parseStatement() || { type: 'Block', statements: [], line };
      }
      return { type: 'If', test, consequent, alternate, line };
    }

    if (this.matchId('for')) {
      this.expectPunc('(');
      let init: ASTNode | undefined;
      if (!this.matchPunc(';')) {
        if (this.isTypeStart()) {
          const dt = this.parseTypeName();
          const nm = this.cur().kind === 'id' ? this.next().value : 'i';
          const decls = this.parseVarDeclRest(dt, nm, line, false);
          init = decls[0];
        } else {
          init = this.parseExpr();
        }
        this.expectPunc(';');
      }
      let test: ASTNode | undefined;
      if (!this.matchPunc(';')) {
        test = this.parseExpr();
        this.expectPunc(';');
      }
      let update: ASTNode | undefined;
      if (!(this.cur().kind === 'punc' && this.cur().value === ')')) {
        update = this.parseExpr();
      }
      this.expectPunc(')');
      const body = this.parseStatement() || { type: 'Block', statements: [], line };
      return { type: 'For', init, test, update, body, line };
    }

    if (this.matchId('while')) {
      this.expectPunc('(');
      const test = this.parseExpr();
      this.expectPunc(')');
      const body = this.parseStatement() || { type: 'Block', statements: [], line };
      return { type: 'While', test, body, line };
    }

    if (this.matchId('do')) {
      const body = this.parseStatement() || { type: 'Block', statements: [], line };
      this.matchId('while');
      this.expectPunc('(');
      const test = this.parseExpr();
      this.expectPunc(')');
      this.expectPunc(';');
      return { type: 'While', test, body, line };
    }

    if (this.matchId('switch')) {
      return this.parseSwitchAsIf(line);
    }

    if (this.matchId('break')) {
      this.expectPunc(';');
      return { type: 'Break', line };
    }

    if (this.matchId('continue')) {
      this.expectPunc(';');
      return { type: 'Continue', line };
    }

    if (this.matchId('return')) {
      let argument: ASTNode | undefined;
      if (!(this.cur().kind === 'punc' && this.cur().value === ';')) {
        argument = this.parseExpr();
      }
      this.expectPunc(';');
      return { type: 'Return', argument, line };
    }

    if (this.isTypeStart()) {
      const dt = this.parseTypeName();
      if (this.cur().kind === 'id') {
        const nm = this.next().value;
        const decls = this.parseVarDeclRest(dt, nm, line, true);
        if (decls.length === 1) return decls[0];
        return { type: 'Block', statements: decls, line };
      }
    }

    const expression = this.parseExpr();
    this.expectPunc(';', `Dijangka ';' pada akhir penyataan.`);
    return { type: 'ExprStmt', expression, line };
  }

  private parseSwitchAsIf(line: number): ASTNode {
    this.expectPunc('(');
    const disc = this.parseExpr();
    this.expectPunc(')');
    this.expectPunc('{');
    const branches: { test: ASTNode | null; stmts: ASTNode[] }[] = [];
    let current: { test: ASTNode | null; stmts: ASTNode[] } | null = null;
    while (this.cur().kind !== 'eof' && !(this.cur().kind === 'punc' && this.cur().value === '}')) {
      if (this.matchId('case')) {
        const val = this.parseExpr();
        this.expectPunc(':');
        current = {
          test: { type: 'Binary', operator: '==', left: disc, right: val, line },
          stmts: [],
        };
        branches.push(current);
      } else if (this.matchId('default')) {
        this.expectPunc(':');
        current = { test: null, stmts: [] };
        branches.push(current);
      } else {
        const st = this.parseStatement();
        if (st && current && st.type !== 'Break') {
          current.stmts.push(st);
        }
      }
    }
    this.expectPunc('}');

    let chain: ASTNode = { type: 'Block', statements: [], line };
    for (let i = branches.length - 1; i >= 0; i--) {
      const b = branches[i];
      const block: ASTNode = { type: 'Block', statements: b.stmts, line };
      if (!b.test) {
        chain = block;
      } else {
        chain = { type: 'If', test: b.test, consequent: block, alternate: chain, line };
      }
    }
    return chain;
  }

  private parseExpr(): ASTNode {
    return this.parseAssign();
  }

  private parseAssign(): ASTNode {
    const left = this.parseTernary();
    const cur = this.cur();
    if (
      cur.kind === 'punc' &&
      ['=', '+=', '-=', '*=', '/=', '%='].includes(cur.value)
    ) {
      const op = this.next().value;
      const right = this.parseAssign();
      return { type: 'Assign', operator: op, left, right, line: cur.line };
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
      return { type: 'Ternary', test, consequent, alternate, line };
    }
    return test;
  }

  private parseLogicalOr(): ASTNode {
    let left = this.parseLogicalAnd();
    while (this.cur().kind === 'punc' && this.cur().value === '||') {
      const op = this.next().value;
      const right = this.parseLogicalAnd();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseLogicalAnd(): ASTNode {
    let left = this.parseBitOr();
    while (this.cur().kind === 'punc' && this.cur().value === '&&') {
      const op = this.next().value;
      const right = this.parseBitOr();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseBitOr(): ASTNode {
    let left = this.parseBitXor();
    while (this.cur().kind === 'punc' && this.cur().value === '|') {
      const op = this.next().value;
      const right = this.parseBitXor();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseBitXor(): ASTNode {
    let left = this.parseBitAnd();
    while (this.cur().kind === 'punc' && this.cur().value === '^') {
      const op = this.next().value;
      const right = this.parseBitAnd();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseBitAnd(): ASTNode {
    let left = this.parseEquality();
    while (this.cur().kind === 'punc' && this.cur().value === '&') {
      const op = this.next().value;
      const right = this.parseEquality();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseEquality(): ASTNode {
    let left = this.parseRelational();
    while (
      this.cur().kind === 'punc' &&
      (this.cur().value === '==' || this.cur().value === '!=')
    ) {
      const op = this.next().value;
      const right = this.parseRelational();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseRelational(): ASTNode {
    let left = this.parseShift();
    while (
      this.cur().kind === 'punc' &&
      ['<', '<=', '>', '>='].includes(this.cur().value)
    ) {
      const op = this.next().value;
      const right = this.parseShift();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseShift(): ASTNode {
    let left = this.parseAdditive();
    while (
      this.cur().kind === 'punc' &&
      (this.cur().value === '<<' || this.cur().value === '>>')
    ) {
      const op = this.next().value;
      const right = this.parseAdditive();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseAdditive(): ASTNode {
    let left = this.parseMultiplicative();
    while (
      this.cur().kind === 'punc' &&
      (this.cur().value === '+' || this.cur().value === '-')
    ) {
      const op = this.next().value;
      const right = this.parseMultiplicative();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseMultiplicative(): ASTNode {
    let left = this.parseUnary();
    while (
      this.cur().kind === 'punc' &&
      (this.cur().value === '*' || this.cur().value === '/' || this.cur().value === '%')
    ) {
      const op = this.next().value;
      const right = this.parseUnary();
      left = { type: 'Binary', operator: op, left, right, line: left.line };
    }
    return left;
  }

  private parseUnary(): ASTNode {
    const cur = this.cur();
    // Handle C-style cast like (int)expr or (float)expr
    if (cur.kind === 'punc' && cur.value === '(' && this.isTypeStart(this.pos + 1)) {
      const saved = this.pos;
      this.next();
      this.parseTypeName();
      if (this.matchPunc(')')) {
        return this.parseUnary();
      }
      this.pos = saved;
    }

    if (
      cur.kind === 'punc' &&
      ['!', '-', '+', '~', '++', '--', '&', '*'].includes(cur.value)
    ) {
      const op = this.next().value;
      const arg = this.parseUnary();
      return { type: 'Unary', operator: op, argument: arg, prefix: true, line: cur.line };
    }

    return this.parsePostfix();
  }

  private parsePostfix(): ASTNode {
    let expr = this.parsePrimary();
    while (true) {
      const cur = this.cur();
      if (this.matchPunc('(')) {
        const args: ASTNode[] = [];
        while (
          this.cur().kind !== 'eof' &&
          !(this.cur().kind === 'punc' && this.cur().value === ')')
        ) {
          args.push(this.parseExpr());
          if (!this.matchPunc(',')) break;
        }
        this.expectPunc(')');
        expr = { type: 'Call', callee: expr, args, line: cur.line };
        continue;
      }
      if (this.matchPunc('[')) {
        const idx = this.parseExpr();
        this.expectPunc(']');
        expr = { type: 'Index', object: expr, index: idx, line: cur.line };
        continue;
      }
      if (this.matchPunc('.') || this.matchPunc('->') || this.matchPunc('::')) {
        const prop = this.cur().kind === 'id' ? this.next().value : '';
        expr = { type: 'Member', object: expr, property: prop, line: cur.line };
        continue;
      }
      if (cur.kind === 'punc' && (cur.value === '++' || cur.value === '--')) {
        const op = this.next().value;
        expr = { type: 'Unary', operator: op, argument: expr, prefix: false, line: cur.line };
        continue;
      }
      break;
    }
    return expr;
  }

  private parsePrimary(): ASTNode {
    const cur = this.cur();
    if (cur.kind === 'num') {
      this.next();
      const cleaned = cur.value.replace(/[uUlLfF]+$/, '');
      const val = cleaned.startsWith('0b') || cleaned.startsWith('0B')
        ? parseInt(cleaned.slice(2), 2)
        : Number(cleaned);
      return { type: 'Literal', value: Number.isNaN(val) ? 0 : val, line: cur.line };
    }
    if (cur.kind === 'str') {
      this.next();
      return { type: 'Literal', value: cur.value, line: cur.line };
    }
    if (cur.kind === 'id') {
      this.next();
      if (cur.value === 'true') return { type: 'Literal', value: true, line: cur.line };
      if (cur.value === 'false') return { type: 'Literal', value: false, line: cur.line };
      if (cur.value === 'NULL' || cur.value === 'nullptr') {
        return { type: 'Literal', value: 0, line: cur.line };
      }
      return { type: 'Identifier', name: cur.value, line: cur.line };
    }
    if (this.matchPunc('(')) {
      const expr = this.parseExpr();
      this.expectPunc(')');
      return expr;
    }
    if (this.matchPunc('{')) {
      const elements: ASTNode[] = [];
      while (
        this.cur().kind !== 'eof' &&
        !(this.cur().kind === 'punc' && this.cur().value === '}')
      ) {
        elements.push(this.parseExpr());
        if (!this.matchPunc(',')) break;
      }
      this.expectPunc('}');
      return { type: 'ArrayLiteral', elements, line: cur.line };
    }

    this.errors.push({
      file: this.fileName,
      line: cur.line,
      column: cur.col,
      message: `Token tidak dijangka '${cur.value || 'EOF'}'.`,
    });
    this.next();
    return { type: 'Literal', value: 0, line: cur.line };
  }

  private skipToSemi() {
    while (this.cur().kind !== 'eof' && !this.matchPunc(';')) {
      this.next();
    }
  }

  private skipBraceOrSemi() {
    while (this.cur().kind !== 'eof') {
      if (this.matchPunc(';')) return;
      if (this.matchPunc('{')) {
        let depth = 1;
        while (this.cur().kind !== 'eof' && depth > 0) {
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

  private synchronize() {
    while (this.cur().kind !== 'eof') {
      if (this.matchPunc(';')) return;
      if (this.cur().kind === 'punc' && this.cur().value === '}') return;
      this.next();
    }
  }
}

export function compileArduinoSketch(
  files: SketchFileTab[],
  board: BoardDefinition,
  libraries: ArduinoLibrary[]
): CompileResult {
  const errors: CompileError[] = [];
  const warnings: CompileError[] = [];
  const allIncludes: string[] = [];
  const missingLibraries: string[] = [];
  const defines: Record<string, string> = {};

  const localHeaderNames = new Set(
    files.map((f) => f.name.toLowerCase())
  );

  // Known custom library classes from installed libraries
  const extraTypes = new Set<string>();
  for (const lib of libraries) {
    extraTypes.add(lib.name.replace(/\s+/g, '_'));
  }

  const programBodies: ASTNode[] = [];

  for (const file of files) {
    const tokRes = tokenizeCpp(file.content, file.name, errors);
    Object.assign(defines, tokRes.defines);

    for (const inc of tokRes.includes) {
      if (!allIncludes.includes(inc.header)) {
        allIncludes.push(inc.header);
      }
      const lower = inc.header.toLowerCase();
      if (CORE_BUILTIN_HEADERS.has(lower) || localHeaderNames.has(lower)) {
        continue;
      }

      const matchedLib = libraries.find((l) =>
        l.headers.some((h) => h.toLowerCase() === lower)
      );
      if (matchedLib) {
        if (!matchedLib.installed && !missingLibraries.includes(inc.header)) {
          missingLibraries.push(inc.header);
          warnings.push({
            file: file.name,
            line: inc.line,
            column: 1,
            message: `Library '${matchedLib.name}' (${inc.header}) belum dipasang.`,
          });
        } else if (matchedLib.status === 'unsupported') {
          warnings.push({
            file: file.name,
            line: inc.line,
            column: 1,
            message: `Library '${matchedLib.name}' disokong untuk papan asal sahaja (stub dalam simulator).`,
          });
        }
      } else if (!missingLibraries.includes(inc.header)) {
        missingLibraries.push(inc.header);
        warnings.push({
          file: file.name,
          line: inc.line,
          column: 1,
          message: `Header '${inc.header}' tiada dalam senarai library terpasang.`,
        });
      }
    }

    const parser = new Parser(tokRes.tokens, file.name, errors, extraTypes);
    const parsed = parser.parseProgram();
    if (parsed.type === 'Program') {
      programBodies.push(...parsed.body);
    }
  }

  const combinedAst: ASTNode = { type: 'Program', body: programBodies };

  // Check for setup() and loop()
  const funcNames = new Set(
    programBodies
      .filter((n): n is Extract<ASTNode, { type: 'FuncDecl' }> => n.type === 'FuncDecl')
      .map((n) => n.name)
  );
  const mainFile = files[0]?.name || 'sketch.ino';
  if (!funcNames.has('setup')) {
    errors.push({
      file: mainFile,
      line: 1,
      column: 1,
      message: `Fungsi wajib 'void setup()' tidak ditemui.`,
    });
  }
  if (!funcNames.has('loop')) {
    errors.push({
      file: mainFile,
      line: 1,
      column: 1,
      message: `Fungsi wajib 'void loop()' tidak ditemui.`,
    });
  }

  // Board-specific static safety checks (ESP32 input-only pins, etc.)
  if (board.family === 'esp32') {
    const inputOnly = new Set(['34', '35', '36', '39']);
    const visitCalls = (node: ASTNode) => {
      if (node.type === 'Call' && node.callee.type === 'Identifier') {
        const fn = node.callee.name;
        if ((fn === 'digitalWrite' || fn === 'analogWrite') && node.args[0]?.type === 'Literal') {
          const pinStr = String(node.args[0].value);
          if (inputOnly.has(pinStr)) {
            warnings.push({
              file: mainFile,
              line: node.line || 1,
              column: 1,
              message: `ESP32 GPIO${pinStr} ialah pin Input Sahaja (ADC) — tidak menyokong output.`,
            });
          }
        }
      }
      for (const val of Object.values(node)) {
        if (Array.isArray(val)) {
          val.forEach((v) => {
            if (v && typeof v === 'object' && 'type' in v) visitCalls(v as ASTNode);
          });
        } else if (val && typeof val === 'object' && 'type' in val) {
          visitCalls(val as ASTNode);
        }
      }
    };
    visitCalls(combinedAst);
  }

  // Realistic Flash & SRAM estimation scaled by board architecture
  const totalChars = files.reduce((sum, f) => sum + f.content.length, 0);
  const baseOverhead = board.family === 'esp32' ? 245760 : board.family === 'other' ? 14200 : 1080;
  const codeSize = Math.round(totalChars * 2.4 + programBodies.length * 44);
  const flashBytes = Math.min(board.flashKB * 1024, baseOverhead + codeSize);

  const baseSram = board.family === 'esp32' ? 28400 : 188;
  const varCount = programBodies.filter((n) => n.type === 'VarDecl').length;
  const sramBytes = Math.min(board.sramKB * 1024, baseSram + varCount * 18 + allIncludes.length * 24);

  return {
    success: errors.length === 0,
    errors,
    warnings,
    missingLibraries,
    includes: allIncludes,
    defines,
    ast: combinedAst,
    flashBytes,
    flashMaxBytes: board.flashKB * 1024,
    sramBytes,
    sramMaxBytes: board.sramKB * 1024,
  };
}
