/**
 * Lightweight clang-format-style C++ / Arduino code formatter.
 * Preserves strings, character literals, comments, and preprocessor directives
 * while normalizing indentation (2 spaces), brace placement, and spacing.
 */

function findMatchingBraceSameLine(line: string, openIdx: number): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = openIdx; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') break;
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Splits cramped single-line C++ braces/statements outside strings & comments,
 * e.g. `void setup(){pinMode(13,OUTPUT);}` -> multi-line lines, while keeping
 * inline array/struct initializers (`int arr[] = {1, 2, 3};`) intact.
 */
function expandCrampedCppLines(source: string): string[] {
  const rawLines = source.replace(/\r\n?/g, '\n').split('\n');
  const expanded: string[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('/*')) {
      expanded.push(trimmed);
      continue;
    }

    let cur = '';
    let i = 0;
    let inSingle = false;
    let inDouble = false;

    while (i < trimmed.length) {
      const ch = trimmed[i];
      const prev = i > 0 ? trimmed[i - 1] : '';

      if (inSingle) {
        cur += ch;
        if (ch === "'" && prev !== '\\') inSingle = false;
        i++;
        continue;
      }
      if (inDouble) {
        cur += ch;
        if (ch === '"' && prev !== '\\') inDouble = false;
        i++;
        continue;
      }

      if (ch === '/' && trimmed[i + 1] === '/') {
        cur += trimmed.slice(i);
        break;
      }
      if (ch === '/' && trimmed[i + 1] === '*') {
        const end = trimmed.indexOf('*/', i + 2);
        if (end >= 0) {
          cur += trimmed.slice(i, end + 2);
          i = end + 2;
          continue;
        }
        cur += trimmed.slice(i);
        break;
      }
      if (ch === "'") {
        inSingle = true;
        cur += ch;
        i++;
        continue;
      }
      if (ch === '"') {
        inDouble = true;
        cur += ch;
        i++;
        continue;
      }

      // Keep inline initializer braces like `= { 1, 2, 3 }` on one line if no semicolon inside
      if (ch === '{') {
        const closeIdx = findMatchingBraceSameLine(trimmed, i);
        const beforeTrimmed = cur.trimEnd();
        const looksLikeInitializer =
          beforeTrimmed.endsWith('=') ||
          beforeTrimmed.endsWith('return') ||
          beforeTrimmed.endsWith(',');
        if (closeIdx !== -1) {
          const inner = trimmed.slice(i + 1, closeIdx);
          if (looksLikeInitializer || (!inner.includes(';') && !inner.trim())) {
            cur += trimmed.slice(i, closeIdx + 1);
            i = closeIdx + 1;
            continue;
          }
        }
        expanded.push(`${beforeTrimmed ? `${beforeTrimmed} ` : ''}{`.trim());
        cur = '';
        i++;
        continue;
      }

      if (ch === '}') {
        if (cur.trim()) {
          expanded.push(cur.trim());
          cur = '';
        }
        // Peek for `else` / `while (...)` / `;` immediately after `}`
        const rest = trimmed.slice(i + 1).trimStart();
        if (rest.startsWith(';') || rest.startsWith(',')) {
          cur = '}';
        } else if (/^else\b/.test(rest)) {
          const afterElse = rest.slice(4).trimStart();
          if (afterElse.startsWith('{') || /^if\b/.test(afterElse)) {
            cur = '} ';
          } else {
            expanded.push('}');
          }
        } else {
          expanded.push('}');
        }
        i++;
        continue;
      }

      if (ch === ';') {
        // Don't split inside `for (...)` header
        const openParens = (cur.match(/\(/g) ?? []).length;
        const closeParens = (cur.match(/\)/g) ?? []).length;
        cur += ';';
        if (openParens <= closeParens) {
          const rest = trimmed.slice(i + 1).trim();
          if (rest && !rest.startsWith('//') && !rest.startsWith('/*')) {
            expanded.push(cur.trim());
            cur = '';
          }
        }
        i++;
        continue;
      }

      cur += ch;
      i++;
    }

    if (cur.trim()) {
      expanded.push(cur.trim());
    }
  }

  return expanded;
}

/**
 * Normalizes spacing in a single C++ code line outside strings, chars, and comments.
 */
function formatCppLineTokens(line: string): string {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('/*')) {
    return trimmed;
  }

  // Segment into code vs string/char/comment parts so literals/comments are untouched
  const segments: Array<{ kind: 'code' | 'literal'; text: string }> = [];
  let buf = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  const flushCode = () => {
    if (buf) {
      segments.push({ kind: 'code', text: buf });
      buf = '';
    }
  };

  while (i < trimmed.length) {
    const ch = trimmed[i];
    const prev = i > 0 ? trimmed[i - 1] : '';

    if (inSingle) {
      buf += ch;
      if (ch === "'" && prev !== '\\') {
        segments.push({ kind: 'literal', text: buf });
        buf = '';
        inSingle = false;
      }
      i++;
      continue;
    }
    if (inDouble) {
      buf += ch;
      if (ch === '"' && prev !== '\\') {
        segments.push({ kind: 'literal', text: buf });
        buf = '';
        inDouble = false;
      }
      i++;
      continue;
    }

    if (ch === '/' && trimmed[i + 1] === '/') {
      flushCode();
      segments.push({ kind: 'literal', text: trimmed.slice(i) });
      break;
    }
    if (ch === '/' && trimmed[i + 1] === '*') {
      flushCode();
      const end = trimmed.indexOf('*/', i + 2);
      if (end >= 0) {
        segments.push({ kind: 'literal', text: trimmed.slice(i, end + 2) });
        i = end + 2;
        continue;
      }
      segments.push({ kind: 'literal', text: trimmed.slice(i) });
      break;
    }
    if (ch === "'") {
      flushCode();
      inSingle = true;
      buf = "'";
      i++;
      continue;
    }
    if (ch === '"') {
      flushCode();
      inDouble = true;
      buf = '"';
      i++;
      continue;
    }
    buf += ch;
    i++;
  }
  flushCode();

  const formattedSegments = segments.map((seg, idx) => {
    if (seg.kind === 'literal') {
      // Ensure 1 space before inline comment if preceded by code
      if (idx > 0 && seg.text.startsWith('//') && segments[idx - 1].kind === 'code') {
        return ` ${seg.text}`;
      }
      return seg.text;
    }

    let s = seg.text;
    // Collapse multiple spaces/tabs
    s = s.replace(/[ \t]+/g, ' ');
    // Control-flow keyword spacing: `if(`, `for(`, `while(`, `switch(`, `catch(` -> `if (`
    s = s.replace(/\b(if|for|while|switch|catch)\s*\(/g, '$1 (');
    // Remove space before comma / semicolon
    s = s.replace(/\s+([,;])/g, '$1');
    // Ensure space after comma / semicolon (when followed by non-space, non-newline)
    s = s.replace(/,([^\s\n}])/g, ', $1');
    s = s.replace(/;([^\s\n)}])/g, '; $1');
    // Ensure space before `{` when attached to `)` or identifier (not `={`)
    s = s.replace(/([^\s({=])\{/g, '$1 {');
    // Ensure space around `else`
    s = s.replace(/\}\s*else\b/g, '} else');
    s = s.replace(/\belse\s*\{/g, 'else {');
    // Binary/comparison operators (`==`, `!=`, `<=`, `>=`, `+=`, `-=`, `*=`, `/=`, `&&`, `||`, `=`)
    s = s.replace(/\s*(===|!==|==|!=|<=|>=|\+=|-=|\*=|\/=|&&|\|\|)\s*/g, ' $1 ');
    // Single `=` (not preceded by =, !, <, >, +, -, *, / and not followed by =)
    s = s.replace(/(?<![=!<>+\-*/])\s*=\s*(?!=)/g, ' = ');
    // Tidy up spaces right inside parentheses `( x )` -> `(x)`
    s = s.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
    s = s.replace(/[ \t]+/g, ' ');
    return s;
  });

  return formattedSegments.join('').trim();
}

function countBraceDelta(line: string): { openBefore: number; closeLeading: number; net: number } {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
    return { openBefore: 0, closeLeading: 0, net: 0 };
  }

  let closeLeading = 0;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '}') closeLeading++;
    else break;
  }

  let net = 0;
  let openBefore = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    const prev = i > 0 ? trimmed[i - 1] : '';
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (ch === '/' && trimmed[i + 1] === '/') break;
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '{') {
      net++;
      openBefore++;
    } else if (ch === '}') {
      net--;
    }
  }

  return { openBefore, closeLeading, net };
}

export function formatArduinoCode(code: string, isPython = false): string {
  if (!code.trim()) return code;

  if (isPython) {
    // Clean up tabs -> 4 spaces, trailing spaces, max 2 consecutive blank lines
    const rawLines = code.replace(/\r\n?/g, '\n').split('\n');
    const out: string[] = [];
    let blankRun = 0;
    for (const raw of rawLines) {
      const cleaned = raw.replace(/\t/g, '    ').replace(/[ \t]+$/g, '');
      if (!cleaned) {
        blankRun++;
        if (blankRun <= 1) out.push('');
      } else {
        blankRun = 0;
        out.push(cleaned);
      }
    }
    return out.join('\n').replace(/\n+$/g, '\n');
  }

  const expanded = expandCrampedCppLines(code);
  const formattedLines: string[] = [];
  let indentLevel = 0;
  let inBlockComment = false;
  let blankRun = 0;

  for (const raw of expanded) {
    const line = formatCppLineTokens(raw);
    if (!line) {
      blankRun++;
      if (blankRun <= 1 && formattedLines.length > 0) {
        formattedLines.push('');
      }
      continue;
    }
    blankRun = 0;

    if (inBlockComment) {
      formattedLines.push(`${'  '.repeat(indentLevel)}${line}`);
      if (line.includes('*/')) inBlockComment = false;
      continue;
    }

    if (line.startsWith('/*')) {
      formattedLines.push(`${'  '.repeat(indentLevel)}${line}`);
      if (!line.includes('*/')) inBlockComment = true;
      continue;
    }

    // Preprocessor directives remain at column 0
    if (line.startsWith('#')) {
      formattedLines.push(line);
      continue;
    }

    const { closeLeading, net } = countBraceDelta(line);
    const effectiveIndentBefore = Math.max(0, indentLevel - closeLeading);
    const isCaseLabel = /^(case\b[^:]*:|default\s*:)/.test(line);
    const lineIndent = isCaseLabel
      ? Math.max(0, effectiveIndentBefore - 1)
      : effectiveIndentBefore;

    formattedLines.push(`${'  '.repeat(lineIndent)}${line}`);
    indentLevel = Math.max(0, indentLevel + net);
  }

  while (formattedLines.length > 0 && formattedLines[formattedLines.length - 1] === '') {
    formattedLines.pop();
  }

  return `${formattedLines.join('\n')}\n`;
}
