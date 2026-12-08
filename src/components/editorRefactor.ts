export interface IdentifierOccurrence {
  start: number;
  end: number;
  line: number;
}

const CPP_RESERVED_SET = new Set([
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'default',
  'break',
  'continue',
  'return',
  'void',
  'int',
  'long',
  'short',
  'float',
  'double',
  'bool',
  'boolean',
  'byte',
  'char',
  'unsigned',
  'signed',
  'const',
  'static',
  'struct',
  'enum',
  'class',
  'public',
  'private',
  'true',
  'false',
  'nullptr',
  'NULL',
  'sizeof',
  'include',
  'define',
  'ifdef',
  'ifndef',
  'endif',
  'elif',
]);

export function isValidIdentifier(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !CPP_RESERVED_SET.has(name);
}

export function getSymbolAtCursor(
  code: string,
  selStart: number,
  selEnd: number
): { symbol: string; start: number; end: number } | null {
  if (selEnd > selStart) {
    const selected = code.slice(selStart, selEnd).trim();
    if (isValidIdentifier(selected)) {
      return { symbol: selected, start: selStart, end: selEnd };
    }
    return null;
  }

  const pos = Math.max(0, Math.min(code.length, selStart));
  const isWordChar = (ch: string | undefined) => Boolean(ch && /[A-Za-z0-9_]/.test(ch));

  let anchor = pos;
  if (!isWordChar(code[anchor]) && anchor > 0 && isWordChar(code[anchor - 1])) {
    anchor--;
  }
  if (!isWordChar(code[anchor])) return null;

  let start = anchor;
  while (start > 0 && isWordChar(code[start - 1])) start--;
  let end = anchor + 1;
  while (end < code.length && isWordChar(code[end])) end++;

  const word = code.slice(start, end);
  if (!isValidIdentifier(word)) return null;
  return { symbol: word, start, end };
}

/**
 * Finds whole-word identifier occurrences outside string literals and comments
 * (C++ //, /* *\/, and Python # when isPython=true).
 */
export function findIdentifierOccurrences(
  code: string,
  identifier: string,
  isPython = false
): IdentifierOccurrence[] {
  if (!identifier || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(identifier)) return [];

  const occurrences: IdentifierOccurrence[] = [];
  let line = 1;
  let inDouble = false;
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  const isWordChar = (ch: string | undefined) => Boolean(ch && /[A-Za-z0-9_]/.test(ch));

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1] ?? '';

    if (ch === '\n') line++;

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inDouble || inSingle) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '\n') {
        inDouble = false;
        inSingle = false;
        continue;
      }
      if (inDouble && ch === '"') inDouble = false;
      else if (inSingle && ch === "'") inSingle = false;
      continue;
    }

    if (!isPython && ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (!isPython && ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (isPython && ch === '#') {
      inLineComment = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      const wordLine = line;
      let end = i + 1;
      while (end < code.length && isWordChar(code[end])) end++;
      const word = code.slice(start, end);
      if (word === identifier) {
        occurrences.push({ start, end, line: wordLine });
      }
      i = end - 1;
    }
  }

  return occurrences;
}

export function renameSymbolInCode(
  code: string,
  oldName: string,
  newName: string,
  cursorOffset: number,
  isPython = false
): { nextCode: string; count: number; nextCursor: number } {
  const occs = findIdentifierOccurrences(code, oldName, isPython);
  if (occs.length === 0 || oldName === newName) {
    return { nextCode: code, count: 0, nextCursor: cursorOffset };
  }

  let rebuilt = '';
  let last = 0;
  let deltaBeforeCursor = 0;
  const lenDiff = newName.length - oldName.length;

  for (const occ of occs) {
    rebuilt += code.slice(last, occ.start) + newName;
    last = occ.end;
    if (occ.end <= cursorOffset) {
      deltaBeforeCursor += lenDiff;
    } else if (occ.start < cursorOffset) {
      deltaBeforeCursor += Math.min(lenDiff, Math.max(0, newName.length - (cursorOffset - occ.start)));
    }
  }
  rebuilt += code.slice(last);

  const nextCursor = Math.max(0, Math.min(rebuilt.length, cursorOffset + deltaBeforeCursor));
  return { nextCode: rebuilt, count: occs.length, nextCursor };
}

function getLineIndent(line: string): string {
  return line.match(/^(\s*)/)?.[1] ?? '';
}

function findTopLevelInsertOffset(code: string): number {
  // Insert after the last #include / #define / #pragma block at top, or before void setup()
  const setupIdx = code.search(/^\s*(?:void|int|bool)\s+setup\s*\(/m);
  const lines = code.split('\n');
  let offset = 0;
  let lastDirectiveEnd = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineEnd = offset + lines[i].length;
    if (setupIdx !== -1 && offset >= setupIdx) break;
    if (/^\s*#\s*(?:include|define|pragma)\b/.test(lines[i])) {
      lastDirectiveEnd = lineEnd + 1;
    }
    offset = lineEnd + 1;
  }

  if (lastDirectiveEnd > 0) return Math.min(code.length, lastDirectiveEnd);
  if (setupIdx > 0) return setupIdx;
  return 0;
}

export function extractSelectionToFunction(
  code: string,
  selStart: number,
  selEnd: number,
  funcName: string,
  isPython = false
): { nextCode: string; nextCursor: number } | null {
  if (!isValidIdentifier(funcName)) return null;

  let start = selStart;
  let end = selEnd;
  if (start === end) {
    // Use current line
    start = code.lastIndexOf('\n', selStart - 1) + 1;
    const nl = code.indexOf('\n', selStart);
    end = nl === -1 ? code.length : nl;
  }

  const rawBlock = code.slice(start, end);
  if (!rawBlock.trim()) return null;

  const lineStartOfSel = code.lastIndexOf('\n', start - 1) + 1;
  const lineIndent = getLineIndent(code.slice(lineStartOfSel, start));

  const blockLines = rawBlock.split('\n');
  const nonEmptyIndents = blockLines
    .filter((l) => l.trim().length > 0)
    .map((l) => getLineIndent(l).length);
  const minIndent = nonEmptyIndents.length > 0 ? Math.min(...nonEmptyIndents) : 0;
  const body = blockLines
    .map((l) => (l.trim() ? `  ${l.slice(minIndent)}` : ''))
    .join('\n');

  const callStmt = isPython
    ? `${funcName}()`
    : `${funcName}();`;

  const funcDef = isPython
    ? `\ndef ${funcName}():\n${body}\n`
    : `\nvoid ${funcName}() {\n${body}\n}\n`;

  const replaced = `${code.slice(0, start)}${start === lineStartOfSel ? lineIndent : ''}${callStmt}${code.slice(end)}`;

  // Place new function right before setup() / loop() or at the end
  const setupMatch = replaced.search(
    isPython ? /^\s*def\s+\w+\s*\(/m : /^\s*void\s+(?:setup|loop)\s*\(/m
  );
  const insertAt = setupMatch > 0 ? setupMatch : replaced.length;
  const prefix = replaced.slice(0, insertAt).replace(/\n*$/, '\n');
  const suffix = replaced.slice(insertAt).replace(/^\n*/, '\n');
  const nextCode =
    insertAt >= replaced.length
      ? `${replaced.replace(/\s+$/, '')}\n${funcDef}`
      : `${prefix}${funcDef}${suffix}`;

  const callPos = nextCode.indexOf(callStmt);
  return {
    nextCode,
    nextCursor: callPos >= 0 ? callPos : start,
  };
}

export function extractSelectionToConstant(
  code: string,
  selStart: number,
  selEnd: number,
  constName: string,
  mode: 'const' | 'define',
  isPython = false
): { nextCode: string; nextCursor: number } | null {
  if (!isValidIdentifier(constName)) return null;
  if (selEnd <= selStart) return null;

  const expr = code.slice(selStart, selEnd).trim();
  if (!expr) return null;

  let decl: string;
  if (isPython) {
    decl = `${constName} = ${expr}\n`;
  } else if (mode === 'define') {
    decl = `#define ${constName} ${expr}\n`;
  } else {
    let inferredType = 'int';
    if (/^".*"$/.test(expr)) inferredType = 'const char*';
    else if (/^'.*'$/.test(expr)) inferredType = 'char';
    else if (/^(true|false)$/i.test(expr)) inferredType = 'bool';
    else if (/^\d+\.\d+[fF]?$/.test(expr)) inferredType = 'float';
    decl = `const ${inferredType} ${constName} = ${expr};\n`;
  }

  const withReplacedExpr = `${code.slice(0, selStart)}${constName}${code.slice(selEnd)}`;
  const insertAt = findTopLevelInsertOffset(withReplacedExpr);
  const nextCode = `${withReplacedExpr.slice(0, insertAt)}${decl}${withReplacedExpr.slice(insertAt)}`;
  return {
    nextCode,
    nextCursor: insertAt + decl.indexOf(constName),
  };
}

export function wrapSelectionWithBlock(
  code: string,
  selStart: number,
  selEnd: number,
  wrapper: 'if' | 'for' | 'while'
): { nextCode: string; nextCursor: number } {
  const start =
    selStart === selEnd ? code.lastIndexOf('\n', selStart - 1) + 1 : selStart;
  const end =
    selStart === selEnd
      ? (() => {
          const nl = code.indexOf('\n', selStart);
          return nl === -1 ? code.length : nl;
        })()
      : selEnd;

  const lineStart = code.lastIndexOf('\n', start - 1) + 1;
  const indent = getLineIndent(code.slice(lineStart, start));
  const raw = code.slice(start, end);
  const indentedInner = raw
    .split('\n')
    .map((l) => (l.trim() ? `${indent}  ${l.trimStart()}` : `${indent}  `))
    .join('\n');

  const header =
    wrapper === 'if'
      ? `if (condition) {`
      : wrapper === 'for'
      ? `for (int i = 0; i < 10; i++) {`
      : `while (condition) {`;

  const prefix = start === lineStart ? indent : '';
  const wrapped = `${prefix}${header}\n${indentedInner}\n${indent}}`;
  const nextCode = `${code.slice(0, start)}${wrapped}${code.slice(end)}`;
  const condPos =
    wrapper === 'for'
      ? start + prefix.length + 'for (int i = 0; i < '.length
      : start + prefix.length + header.indexOf('condition');

  return { nextCode, nextCursor: condPos };
}

export function toggleDefineConstOnCurrentLine(
  code: string,
  cursorPos: number
): { nextCode: string; nextCursor: number } | null {
  const lineStart = code.lastIndexOf('\n', cursorPos - 1) + 1;
  const nl = code.indexOf('\n', cursorPos);
  const lineEnd = nl === -1 ? code.length : nl;
  const line = code.slice(lineStart, lineEnd);

  const defMatch = line.match(/^(\s*)#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)\s+(.+?)\s*$/);
  if (defMatch) {
    const [, indent, name, rawVal] = defMatch;
    const val = rawVal.replace(/\/\/.*$/, '').trim();
    let type = 'int';
    if (/^".*"$/.test(val)) type = 'const char*';
    else if (/^'.*'$/.test(val)) type = 'char';
    else if (/^(true|false)$/i.test(val)) type = 'bool';
    else if (/^\d+\.\d+[fF]?$/.test(val)) type = 'float';
    const replacement = `${indent}const ${type} ${name} = ${val};`;
    const nextCode = `${code.slice(0, lineStart)}${replacement}${code.slice(lineEnd)}`;
    return { nextCode, nextCursor: lineStart + replacement.length };
  }

  const constMatch = line.match(
    /^(\s*)const\s+(?:[A-Za-z_][A-Za-z0-9_*&\s]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*;\s*$/
  );
  if (constMatch) {
    const [, indent, name, val] = constMatch;
    const replacement = `${indent}#define ${name} ${val}`;
    const nextCode = `${code.slice(0, lineStart)}${replacement}${code.slice(lineEnd)}`;
    return { nextCode, nextCursor: lineStart + replacement.length };
  }

  return null;
}
