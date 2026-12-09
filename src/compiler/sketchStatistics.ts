import type { BoardDefinition, CompileResult, SketchFileTab } from '../types/models';

export interface FileLineStats {
  fileIndex: number;
  fileName: string;
  language: 'cpp' | 'python' | 'other';
  totalLines: number;
  codeLines: number;
  commentLines: number;
  blankLines: number;
  preprocessorLines: number;
  charCount: number;
  avgLineLength: number;
  maxLineLength: number;
  commentRatioPct: number;
}

export type ComplexityRating = 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';

export interface FunctionComplexityMetric {
  id: string;
  fileIndex: number;
  fileName: string;
  name: string;
  returnType: string;
  paramsCount: number;
  paramsPreview: string;
  startLine: number;
  endLine: number;
  totalLines: number;
  codeLines: number;
  cyclomaticComplexity: number;
  branchCount: number;
  maxNestingDepth: number;
  rating: ComplexityRating;
}

export interface MemoryItemEstimate {
  name: string;
  kind: 'GLOBAL_VAR' | 'ARRAY' | 'STRING_LITERAL' | 'LIBRARY_BUFFER';
  typeLabel: string;
  bytes: number;
  fileName: string;
  line: number;
  inProgmem?: boolean;
}

export interface SketchMemoryEstimate {
  source: 'COMPILER' | 'ESTIMATE';
  flashMaxBytes: number;
  flashTotalBytes: number;
  flashPct: number;
  flashBreakdown: {
    baseRuntimeBytes: number;
    codeAndFunctionsBytes: number;
    librariesBytes: number;
    literalsAndProgmemBytes: number;
  };
  sramMaxBytes: number;
  sramTotalBytes: number;
  sramFreeBytes: number;
  sramPct: number;
  sramBreakdown: {
    baseRuntimeBytes: number;
    globalsAndArraysBytes: number;
    ramStringsBytes: number;
    libraryBuffersBytes: number;
  };
  ramStringLiteralsCount: number;
  progmemStringLiteralsCount: number;
  heapStringVarsCount: number;
  includes: string[];
  topConsumers: MemoryItemEstimate[];
}

export interface SketchTip {
  severity: 'info' | 'warn';
  titleEn: string;
  titleMs: string;
  detailEn: string;
  detailMs: string;
}

export interface SketchStatisticsReport {
  files: FileLineStats[];
  totals: {
    fileCount: number;
    totalLines: number;
    codeLines: number;
    commentLines: number;
    blankLines: number;
    preprocessorLines: number;
    totalChars: number;
    avgLineLength: number;
    maxLineLength: number;
    commentRatioPct: number;
  };
  functions: FunctionComplexityMetric[];
  complexitySummary: {
    functionCount: number;
    avgComplexity: number;
    maxComplexity: number;
    maxNestingDepth: number;
    highComplexityCount: number;
    mostComplexFunction: FunctionComplexityMetric | null;
  };
  memory: SketchMemoryEstimate;
  tips: SketchTip[];
}

function stripCppStringsAndCommentsPreserveLines(code: string): string {
  let out = '';
  let i = 0;
  const len = code.length;
  let inLineComment = false;
  let inBlockComment = false;
  let inDoubleQuote = false;
  let inSingleQuote = false;

  while (i < len) {
    const ch = code[i];
    const next = i + 1 < len ? code[i + 1] : '';

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += '\n';
      } else {
        out += ' ';
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        out += '  ';
        i += 2;
      } else {
        out += ch === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }

    if (inDoubleQuote) {
      if (ch === '\\' && i + 1 < len) {
        out += next === '\n' ? ' \n' : '  ';
        i += 2;
        continue;
      }
      if (ch === '"') {
        inDoubleQuote = false;
        out += '"';
      } else {
        out += ch === '\n' ? '\n' : ' ';
      }
      i += 1;
      continue;
    }

    if (inSingleQuote) {
      if (ch === '\\' && i + 1 < len) {
        out += '  ';
        i += 2;
        continue;
      }
      if (ch === "'") {
        inSingleQuote = false;
        out += "'";
      } else {
        out += ch === '\n' ? '\n' : ' ';
      }
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      out += '  ';
      i += 2;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      out += '  ';
      i += 2;
      continue;
    }

    if (ch === '"') {
      inDoubleQuote = true;
      out += '"';
      i += 1;
      continue;
    }

    if (ch === "'") {
      inSingleQuote = true;
      out += "'";
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function classifyLines(file: SketchFileTab, fileIndex: number): FileLineStats {
  const lower = file.name.toLowerCase();
  const language: FileLineStats['language'] = lower.endsWith('.py')
    ? 'python'
    : /\.(ino|cpp|c|h|hpp|cc|hh)$/.test(lower)
    ? 'cpp'
    : 'other';

  const rawLines = file.content.split(/\r?\n/);
  let codeLines = 0;
  let commentLines = 0;
  let blankLines = 0;
  let preprocessorLines = 0;
  let maxLineLength = 0;
  let lengthSum = 0;

  if (language === 'python') {
    let inTripleQuote: string | null = null;
    for (const line of rawLines) {
      const len = line.length;
      lengthSum += len;
      if (len > maxLineLength) maxLineLength = len;
      const trimmed = line.trim();
      if (!trimmed) {
        blankLines += 1;
        continue;
      }
      if (inTripleQuote) {
        commentLines += 1;
        if (trimmed.includes(inTripleQuote)) {
          inTripleQuote = null;
        }
        continue;
      }
      if (trimmed.startsWith('#')) {
        commentLines += 1;
        continue;
      }
      if (/^(import|from)\b/.test(trimmed)) {
        preprocessorLines += 1;
      }
      if (trimmed.startsWith('"""') || trimmed.startsWith("'''")) {
        const delim = trimmed.slice(0, 3);
        const rest = trimmed.slice(3);
        commentLines += 1;
        if (!rest.includes(delim)) {
          inTripleQuote = delim;
        }
        continue;
      }
      codeLines += 1;
    }
  } else {
    let inBlockComment = false;
    for (const line of rawLines) {
      const len = line.length;
      lengthSum += len;
      if (len > maxLineLength) maxLineLength = len;
      const trimmed = line.trim();
      if (!trimmed) {
        blankLines += 1;
        continue;
      }

      let hasCode = false;
      let hasComment = false;
      let i = 0;
      let inDouble = false;
      let inSingle = false;

      while (i < trimmed.length) {
        const ch = trimmed[i];
        const next = i + 1 < trimmed.length ? trimmed[i + 1] : '';

        if (inBlockComment) {
          hasComment = true;
          if (ch === '*' && next === '/') {
            inBlockComment = false;
            i += 2;
            continue;
          }
          i += 1;
          continue;
        }

        if (inDouble) {
          hasCode = true;
          if (ch === '\\' && i + 1 < trimmed.length) {
            i += 2;
            continue;
          }
          if (ch === '"') inDouble = false;
          i += 1;
          continue;
        }

        if (inSingle) {
          hasCode = true;
          if (ch === '\\' && i + 1 < trimmed.length) {
            i += 2;
            continue;
          }
          if (ch === "'") inSingle = false;
          i += 1;
          continue;
        }

        if (ch === '/' && next === '/') {
          hasComment = true;
          break;
        }
        if (ch === '/' && next === '*') {
          hasComment = true;
          inBlockComment = true;
          i += 2;
          continue;
        }
        if (ch === '"') {
          hasCode = true;
          inDouble = true;
          i += 1;
          continue;
        }
        if (ch === "'") {
          hasCode = true;
          inSingle = true;
          i += 1;
          continue;
        }
        if (!/\s/.test(ch)) {
          hasCode = true;
        }
        i += 1;
      }

      if (hasCode) {
        codeLines += 1;
        if (trimmed.startsWith('#')) {
          preprocessorLines += 1;
        }
      } else if (hasComment) {
        commentLines += 1;
      } else {
        blankLines += 1;
      }
    }
  }

  const totalLines = rawLines.length;
  const nonBlank = Math.max(1, codeLines + commentLines);
  return {
    fileIndex,
    fileName: file.name,
    language,
    totalLines,
    codeLines,
    commentLines,
    blankLines,
    preprocessorLines,
    charCount: file.content.length,
    avgLineLength: totalLines > 0 ? Math.round((lengthSum / totalLines) * 10) / 10 : 0,
    maxLineLength,
    commentRatioPct: Math.round((commentLines / nonBlank) * 100),
  };
}

function rateComplexity(score: number): ComplexityRating {
  if (score <= 4) return 'LOW';
  if (score <= 9) return 'MODERATE';
  if (score <= 15) return 'HIGH';
  return 'VERY_HIGH';
}

function countParams(paramsStr: string): number {
  const cleaned = paramsStr.trim();
  if (!cleaned || cleaned === 'void') return 0;
  let depth = 0;
  let count = 1;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '(' || ch === '<' || ch === '[') depth += 1;
    else if (ch === ')' || ch === '>' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) count += 1;
  }
  return count;
}

function analyzeCppFunctions(
  file: SketchFileTab,
  fileIndex: number
): FunctionComplexityMetric[] {
  const stripped = stripCppStringsAndCommentsPreserveLines(file.content);
  const lines = stripped.split('\n');
  const rawLines = file.content.split(/\r?\n/);
  const results: FunctionComplexityMetric[] = [];

  const nonFuncKeywords = new Set([
    'if',
    'else',
    'for',
    'while',
    'switch',
    'catch',
    'do',
    'return',
    'sizeof',
    'typeof',
    'decltype',
  ]);

  let braceDepth = 0;
  let pendingSigStart = -1;
  let pendingSigText = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (braceDepth <= 1 && !trimmed.startsWith('#')) {
      if (pendingSigStart === -1) {
        if (trimmed.length > 0 && !trimmed.endsWith(';')) {
          pendingSigStart = i;
          pendingSigText = trimmed;
        }
      } else {
        pendingSigText += ' ' + trimmed;
      }

      if (pendingSigText.includes('{')) {
        const beforeBrace = pendingSigText.slice(0, pendingSigText.indexOf('{')).trim();
        const sigMatch = beforeBrace.match(
          /^(?:template\s*<[^>]*>\s*)?((?:[\w:*&<>,~\s]+?)\s+)?([A-Za-z_~][\w:~]*)\s*\(([^;{}]*)\)\s*(?:const\s*)?(?:override\s*)?$/
        );
        const fnName = sigMatch?.[2] ?? '';
        const baseName = fnName.includes('::') ? fnName.split('::').pop() ?? fnName : fnName;
        if (sigMatch && baseName && !nonFuncKeywords.has(baseName)) {
          const returnType = (sigMatch[1] ?? '').trim() || 'void';
          const paramsRaw = (sigMatch[3] ?? '').trim();

          // Walk braces from pendingSigStart until matching brace closes
          let localDepth = 0;
          let opened = false;
          let endIdx = i;
          let maxNesting = 0;

          for (let j = pendingSigStart; j < lines.length; j++) {
            const scan = lines[j];
            for (let k = 0; k < scan.length; k++) {
              const c = scan[k];
              if (c === '{') {
                localDepth += 1;
                opened = true;
                if (localDepth - 1 > maxNesting) {
                  maxNesting = localDepth - 1;
                }
              } else if (c === '}') {
                localDepth -= 1;
                if (opened && localDepth <= 0) {
                  endIdx = j;
                  break;
                }
              }
            }
            if (opened && localDepth <= 0) break;
            if (j === lines.length - 1) endIdx = j;
          }

          const bodySlice = lines.slice(pendingSigStart, endIdx + 1).join('\n');
          const branchMatches =
            bodySlice.match(/\b(?:if|for|while|case|catch)\b|&&|\|\||\?/g) ?? [];
          const branchCount = branchMatches.length;
          const cyclomaticComplexity = 1 + branchCount;

          let fnCodeLines = 0;
          for (let r = pendingSigStart; r <= endIdx && r < rawLines.length; r++) {
            const strippedTrim = (lines[r] ?? '').trim();
            if (strippedTrim.length > 0) fnCodeLines += 1;
          }

          results.push({
            id: `${file.name}:${pendingSigStart + 1}:${fnName}`,
            fileIndex,
            fileName: file.name,
            name: fnName,
            returnType,
            paramsCount: countParams(paramsRaw),
            paramsPreview: paramsRaw,
            startLine: pendingSigStart + 1,
            endLine: endIdx + 1,
            totalLines: endIdx - pendingSigStart + 1,
            codeLines: fnCodeLines,
            cyclomaticComplexity,
            branchCount,
            maxNestingDepth: Math.max(0, maxNesting),
            rating: rateComplexity(cyclomaticComplexity),
          });

          pendingSigStart = -1;
          pendingSigText = '';
          i = endIdx;
          continue;
        }
        pendingSigStart = -1;
        pendingSigText = '';
      } else if (pendingSigText.endsWith(';')) {
        pendingSigStart = -1;
        pendingSigText = '';
      }
    } else {
      pendingSigStart = -1;
      pendingSigText = '';
    }

    for (let k = 0; k < line.length; k++) {
      if (line[k] === '{') braceDepth += 1;
      else if (line[k] === '}') braceDepth = Math.max(0, braceDepth - 1);
    }
  }

  return results;
}

function analyzePythonFunctions(
  file: SketchFileTab,
  fileIndex: number
): FunctionComplexityMetric[] {
  const rawLines = file.content.split(/\r?\n/);
  const results: FunctionComplexityMetric[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const match = line.match(/^(\s*)(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (!match) continue;

    const baseIndent = match[1].length;
    const fnName = match[2];
    const paramsRaw = match[3].trim();

    let endIdx = i;
    let maxNesting = 0;
    let branchCount = 0;
    let codeLines = 1;

    for (let j = i + 1; j < rawLines.length; j++) {
      const nextLine = rawLines[j];
      const trimmed = nextLine.trim();
      if (!trimmed) continue;
      const indent = nextLine.match(/^(\s*)/)?.[1].length ?? 0;
      if (indent <= baseIndent && !trimmed.startsWith('#')) {
        break;
      }
      endIdx = j;
      if (!trimmed.startsWith('#')) {
        codeLines += 1;
        const relIndent = Math.max(1, Math.round((indent - baseIndent) / 4));
        if (relIndent > maxNesting) maxNesting = relIndent;
        const cleanPy = trimmed.replace(/#.*$/, '');
        const branches = cleanPy.match(/\b(?:if|elif|for|while|except|and|or)\b/g);
        if (branches) branchCount += branches.length;
      }
    }

    const cyclomaticComplexity = 1 + branchCount;
    results.push({
      id: `${file.name}:${i + 1}:${fnName}`,
      fileIndex,
      fileName: file.name,
      name: fnName,
      returnType: 'def',
      paramsCount: countParams(paramsRaw),
      paramsPreview: paramsRaw,
      startLine: i + 1,
      endLine: endIdx + 1,
      totalLines: endIdx - i + 1,
      codeLines,
      cyclomaticComplexity,
      branchCount,
      maxNestingDepth: maxNesting,
      rating: rateComplexity(cyclomaticComplexity),
    });
  }

  return results;
}

const LIBRARY_BUFFER_FOOTPRINTS: Array<{
  pattern: RegExp;
  flashBytes: number;
  sramBytes: number;
  label: string;
}> = [
  { pattern: /^adafruit_ssd1306\.h$/i, flashBytes: 6400, sramBytes: 1056, label: 'OLED 128x64 framebuffer' },
  { pattern: /^adafruit_gfx\.h$/i, flashBytes: 4200, sramBytes: 64, label: 'GFX graphics state' },
  { pattern: /^wifi.*\.h$/i, flashBytes: 48000, sramBytes: 2400, label: 'Wi-Fi TCP/IP stack buffers' },
  { pattern: /^pubsubclient\.h$/i, flashBytes: 4800, sramBytes: 512, label: 'MQTT packet buffer' },
  { pattern: /^ble.*\.h$|^bluetoothserial\.h$/i, flashBytes: 52000, sramBytes: 3200, label: 'BLE/BT GATT buffers' },
  { pattern: /^sd\.h$/i, flashBytes: 6800, sramBytes: 560, label: 'SD 512B sector buffer' },
  { pattern: /^wire\.h$/i, flashBytes: 1850, sramBytes: 168, label: 'I2C Wire TWI RX/TX buffers' },
  { pattern: /^spi\.h$/i, flashBytes: 1100, sramBytes: 32, label: 'SPI driver state' },
  { pattern: /^servo\.h$/i, flashBytes: 1400, sramBytes: 48, label: 'Servo timer slots' },
  { pattern: /^liquidcrystal.*\.h$/i, flashBytes: 1650, sramBytes: 48, label: 'LCD pin state' },
  { pattern: /^fastled\.h$|^adafruit_neopixel\.h$/i, flashBytes: 3400, sramBytes: 144, label: 'LED pixel color buffer' },
  { pattern: /^dht\.h$/i, flashBytes: 1200, sramBytes: 24, label: 'DHT timing/cache' },
  { pattern: /^mfrc522\.h$/i, flashBytes: 3600, sramBytes: 96, label: 'RFID UID & FIFO buffer' },
  { pattern: /^irremote.*\.h$/i, flashBytes: 4600, sramBytes: 220, label: 'IR decoder state' },
];

function sizeOfCppType(typeToken: string, is32Bit: boolean): number {
  const clean = typeToken.replace(/\b(?:const|static|volatile|unsigned|signed|PROGMEM)\b/g, '').trim();
  if (/^(bool|boolean|byte|char|int8_t|uint8_t)$/.test(clean)) return 1;
  if (/^(short|word|int16_t|uint16_t)$/.test(clean)) return 2;
  if (clean === 'int') return is32Bit ? 4 : 2;
  if (/^(long|float|int32_t|uint32_t|size_t|time_t)$/.test(clean)) return 4;
  if (clean === 'double') return is32Bit ? 8 : 4;
  if (/^(int64_t|uint64_t|long\s+long)$/.test(clean)) return 8;
  if (clean === 'String') return is32Bit ? 16 : 6;
  return is32Bit ? 4 : 2;
}

function parseMemoryFootprint(
  files: SketchFileTab[],
  board: BoardDefinition,
  compileResult: CompileResult | null,
  totals: SketchStatisticsReport['totals'],
  fnCount: number
): SketchMemoryEstimate {
  const is32Bit = board.family === 'esp32' || board.family === 'rp2040' || board.family === 'other';
  const isAvr = !is32Bit;
  const isMicroPython = files.some((f) => f.name.toLowerCase().endsWith('.py'));

  const includes = new Set<string>();
  const consumers: MemoryItemEstimate[] = [];

  let globalsAndArraysBytes = 0;
  let ramStringsBytes = 0;
  let progmemBytes = 0;
  let ramStringLiteralsCount = 0;
  let progmemStringLiteralsCount = 0;
  let heapStringVarsCount = 0;

  files.forEach((file) => {
    const stripped = stripCppStringsAndCommentsPreserveLines(file.content);
    const strippedLines = stripped.split('\n');
    const rawLines = file.content.split(/\r?\n/);

    let braceDepth = 0;
    for (let idx = 0; idx < rawLines.length; idx++) {
      const rawLine = rawLines[idx];
      const strippedLine = (strippedLines[idx] ?? '').trim();

      const incMatch = rawLine.trim().match(/^#\s*include\s*[<"]([^>"]+)[>"]/);
      if (incMatch) {
        includes.add(incMatch[1]);
      }

      if (braceDepth === 0 && !strippedLine.startsWith('#') && !strippedLine.includes('(')) {
        const varMatch = strippedLine.match(
          /^((?:const\s+|static\s+|volatile\s+|unsigned\s+|signed\s+|PROGMEM\s+)*(?:int|long|short|float|double|bool|boolean|char|byte|word|String|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|int64_t|size_t)(?:\s+PROGMEM)?)\s+([A-Za-z_]\w*)((?:\s*\[\s*\d*\s*\])*)/
        );
        if (varMatch) {
          const typeRaw = varMatch[1];
          const varName = varMatch[2];
          const arrDimsRaw = varMatch[3] || '';
          const isProgmem = /\bPROGMEM\b/.test(rawLine);
          const isConstScalar = /\bconst\b/.test(typeRaw) && !arrDimsRaw;

          let elemCount = 1;
          const dimMatches = Array.from(arrDimsRaw.matchAll(/\[\s*(\d*)\s*\]/g));
          for (const dm of dimMatches) {
            const n = Number(dm[1]);
            if (Number.isFinite(n) && n > 0) {
              elemCount *= n;
            } else {
              // Unsized array literal like char msg[] = "hello" or int pins[] = {2, 3, 4};
              const strInit = rawLine.match(/=\s*"([^"]*)"/);
              const braceInit = rawLine.match(/=\s*\{([^}]*)\}/);
              if (strInit) {
                elemCount *= strInit[1].length + 1;
              } else if (braceInit) {
                const items = braceInit[1].split(',').filter((x) => x.trim().length > 0);
                elemCount *= Math.max(1, items.length);
              } else {
                elemCount *= 8;
              }
            }
          }

          const elemSize = sizeOfCppType(typeRaw, is32Bit);
          const totalBytes = Math.max(1, elemSize * elemCount);
          if (/\bString\b/.test(typeRaw)) {
            heapStringVarsCount += elemCount;
          }

          if (isProgmem) {
            progmemBytes += totalBytes;
          } else if (!isConstScalar || !isAvr || dimMatches.length > 0) {
            globalsAndArraysBytes += totalBytes;
          }

          consumers.push({
            name: arrDimsRaw ? `${varName}${arrDimsRaw.replace(/\s+/g, '')}` : varName,
            kind: dimMatches.length > 0 ? 'ARRAY' : 'GLOBAL_VAR',
            typeLabel: typeRaw.replace(/\s+/g, ' ').trim(),
            bytes: totalBytes,
            fileName: file.name,
            line: idx + 1,
            inProgmem: isProgmem,
          });
        }
      }

      // Inspect string literals on this line
      const cleanRawNoComment = rawLine.replace(/\/\/.*$/, '');
      let pos = 0;
      while (pos < cleanRawNoComment.length) {
        const qStart = cleanRawNoComment.indexOf('"', pos);
        if (qStart === -1) break;
        let qEnd = qStart + 1;
        while (qEnd < cleanRawNoComment.length) {
          if (cleanRawNoComment[qEnd] === '\\') {
            qEnd += 2;
            continue;
          }
          if (cleanRawNoComment[qEnd] === '"') break;
          qEnd += 1;
        }
        if (qEnd >= cleanRawNoComment.length) break;
        const literalLen = Math.max(1, qEnd - qStart);
        const before = cleanRawNoComment.slice(Math.max(0, qStart - 16), qStart);
        const isIncludeLine = /^\s*#\s*include\b/.test(cleanRawNoComment);
        if (!isIncludeLine) {
          const isProgmemF = /\bF\s*\(\s*$/.test(before) || /\bPROGMEM\b/.test(cleanRawNoComment);
          if (isProgmemF) {
            progmemStringLiteralsCount += 1;
            progmemBytes += literalLen;
          } else {
            ramStringLiteralsCount += 1;
            ramStringsBytes += literalLen;
            if (literalLen >= 8) {
              const preview = cleanRawNoComment.slice(qStart, Math.min(qEnd + 1, qStart + 24));
              consumers.push({
                name: preview + (qEnd + 1 - qStart > 24 ? '…"' : ''),
                kind: 'STRING_LITERAL',
                typeLabel: isAvr ? 'RAM string (use F())' : 'const char*',
                bytes: literalLen,
                fileName: file.name,
                line: idx + 1,
                inProgmem: false,
              });
            }
          }
        }
        pos = qEnd + 1;
      }

      for (let k = 0; k < strippedLine.length; k++) {
        if (strippedLine[k] === '{') braceDepth += 1;
        else if (strippedLine[k] === '}') braceDepth = Math.max(0, braceDepth - 1);
      }
    }
  });

  // Library estimates
  let librariesFlashBytes = 0;
  let libraryBuffersBytes = 0;
  const matchedLibLabels = new Set<string>();

  for (const inc of includes) {
    let matched = false;
    for (const rule of LIBRARY_BUFFER_FOOTPRINTS) {
      if (rule.pattern.test(inc)) {
        matched = true;
        librariesFlashBytes += rule.flashBytes;
        libraryBuffersBytes += rule.sramBytes;
        if (!matchedLibLabels.has(rule.label)) {
          matchedLibLabels.add(rule.label);
          consumers.push({
            name: inc,
            kind: 'LIBRARY_BUFFER',
            typeLabel: rule.label,
            bytes: rule.sramBytes,
            fileName: '#include',
            line: 1,
          });
        }
        break;
      }
    }
    if (!matched) {
      librariesFlashBytes += 950;
      libraryBuffersBytes += 32;
    }
  }

  // Serial UART buffer if Serial is referenced
  const combinedSource = files.map((f) => f.content).join('\n');
  if (/\bSerial\s*\./.test(combinedSource)) {
    const uartBuf = is32Bit ? 512 : 158;
    libraryBuffersBytes += uartBuf;
    librariesFlashBytes += is32Bit ? 4200 : 1120;
    consumers.push({
      name: 'HardwareSerial (Serial)',
      kind: 'LIBRARY_BUFFER',
      typeLabel: 'UART RX/TX ring buffers',
      bytes: uartBuf,
      fileName: 'core',
      line: 1,
    });
  }

  const baseFlash = isMicroPython
    ? 3200
    : board.family === 'esp32'
    ? 245760
    : board.family === 'rp2040'
    ? 28672
    : board.family === 'other'
    ? 14200
    : 1080;

  const baseSram = isMicroPython
    ? 2048
    : board.family === 'esp32'
    ? 28400
    : board.family === 'rp2040'
    ? 4096
    : 188;

  const estCodeAndFnBytes = Math.round(totals.codeLines * (is32Bit ? 28 : 18) + fnCount * 36);
  const estLiteralsFlash = progmemBytes + ramStringsBytes;

  const flashMaxBytes = Math.max(1024, board.flashKB * 1024);
  const sramMaxBytes = Math.max(256, board.sramKB * 1024);

  const estimatedFlashTotal = Math.min(
    flashMaxBytes,
    baseFlash + estCodeAndFnBytes + librariesFlashBytes + estLiteralsFlash
  );
  const estimatedSramTotal = Math.min(
    sramMaxBytes,
    baseSram + globalsAndArraysBytes + (isAvr ? ramStringsBytes : Math.round(ramStringsBytes * 0.25)) + libraryBuffersBytes
  );

  const useCompilerNumbers =
    Boolean(compileResult) &&
    typeof compileResult?.flashBytes === 'number' &&
    compileResult.flashBytes > 0;

  const flashTotalBytes = useCompilerNumbers
    ? Math.min(flashMaxBytes, compileResult!.flashBytes)
    : estimatedFlashTotal;

  const sramTotalBytes =
    useCompilerNumbers && compileResult!.sramBytes > 0
      ? Math.max(compileResult!.sramBytes, Math.min(sramMaxBytes, estimatedSramTotal))
      : estimatedSramTotal;

  consumers.sort((a, b) => b.bytes - a.bytes);

  return {
    source: useCompilerNumbers ? 'COMPILER' : 'ESTIMATE',
    flashMaxBytes,
    flashTotalBytes,
    flashPct: Math.min(100, Math.round((flashTotalBytes / flashMaxBytes) * 1000) / 10),
    flashBreakdown: {
      baseRuntimeBytes: baseFlash,
      codeAndFunctionsBytes: estCodeAndFnBytes,
      librariesBytes: librariesFlashBytes,
      literalsAndProgmemBytes: estLiteralsFlash,
    },
    sramMaxBytes,
    sramTotalBytes,
    sramFreeBytes: Math.max(0, sramMaxBytes - sramTotalBytes),
    sramPct: Math.min(100, Math.round((sramTotalBytes / sramMaxBytes) * 1000) / 10),
    sramBreakdown: {
      baseRuntimeBytes: baseSram,
      globalsAndArraysBytes,
      ramStringsBytes: isAvr ? ramStringsBytes : Math.round(ramStringsBytes * 0.25),
      libraryBuffersBytes,
    },
    ramStringLiteralsCount,
    progmemStringLiteralsCount,
    heapStringVarsCount,
    includes: Array.from(includes),
    topConsumers: consumers.slice(0, 14),
  };
}

export function analyzeSketchStatistics(
  files: SketchFileTab[],
  board: BoardDefinition,
  compileResult: CompileResult | null
): SketchStatisticsReport {
  const fileStats = files.map((file, idx) => classifyLines(file, idx));

  const totals = fileStats.reduce(
    (acc, f) => {
      acc.totalLines += f.totalLines;
      acc.codeLines += f.codeLines;
      acc.commentLines += f.commentLines;
      acc.blankLines += f.blankLines;
      acc.preprocessorLines += f.preprocessorLines;
      acc.totalChars += f.charCount;
      if (f.maxLineLength > acc.maxLineLength) acc.maxLineLength = f.maxLineLength;
      return acc;
    },
    {
      fileCount: fileStats.length,
      totalLines: 0,
      codeLines: 0,
      commentLines: 0,
      blankLines: 0,
      preprocessorLines: 0,
      totalChars: 0,
      avgLineLength: 0,
      maxLineLength: 0,
      commentRatioPct: 0,
    }
  );

  const nonBlankTotal = Math.max(1, totals.codeLines + totals.commentLines);
  totals.avgLineLength =
    totals.totalLines > 0
      ? Math.round((totals.totalChars / totals.totalLines) * 10) / 10
      : 0;
  totals.commentRatioPct = Math.round((totals.commentLines / nonBlankTotal) * 100);

  const functions: FunctionComplexityMetric[] = [];
  files.forEach((file, idx) => {
    const lang = fileStats[idx]?.language;
    if (lang === 'python') {
      functions.push(...analyzePythonFunctions(file, idx));
    } else if (lang === 'cpp') {
      functions.push(...analyzeCppFunctions(file, idx));
    }
  });

  const functionCount = functions.length;
  const totalComplexity = functions.reduce((sum, fn) => sum + fn.cyclomaticComplexity, 0);
  const avgComplexity =
    functionCount > 0 ? Math.round((totalComplexity / functionCount) * 10) / 10 : 0;
  let maxComplexity = 0;
  let maxNestingDepth = 0;
  let highComplexityCount = 0;
  let mostComplexFunction: FunctionComplexityMetric | null = null;

  for (const fn of functions) {
    if (fn.cyclomaticComplexity > maxComplexity) {
      maxComplexity = fn.cyclomaticComplexity;
      mostComplexFunction = fn;
    }
    if (fn.maxNestingDepth > maxNestingDepth) {
      maxNestingDepth = fn.maxNestingDepth;
    }
    if (fn.cyclomaticComplexity >= 10) {
      highComplexityCount += 1;
    }
  }

  const memory = parseMemoryFootprint(files, board, compileResult, totals, functionCount);
  const tips: SketchTip[] = [];
  const isAvr = board.family !== 'esp32' && board.family !== 'rp2040' && board.family !== 'other';

  if (isAvr && memory.ramStringLiteralsCount >= 3 && memory.sramBreakdown.ramStringsBytes >= 40) {
    tips.push({
      severity: memory.sramPct > 65 ? 'warn' : 'info',
      titleEn: `Move ${memory.ramStringLiteralsCount} string literals to Flash with F("...")`,
      titleMs: `Alih ${memory.ramStringLiteralsCount} rentetan ke Flash dengan F("...")`,
      detailEn: `Saves ~${memory.sramBreakdown.ramStringsBytes} B of SRAM on ${board.mcu} by keeping constant text in Flash instead of RAM.`,
      detailMs: `Menjimatkan ~${memory.sramBreakdown.ramStringsBytes} B SRAM pada ${board.mcu} dengan menyimpan teks malar di Flash.`,
    });
  }

  if (isAvr && memory.heapStringVarsCount > 0) {
    tips.push({
      severity: 'info',
      titleEn: `${memory.heapStringVarsCount} dynamic Arduino String object(s) detected`,
      titleMs: `${memory.heapStringVarsCount} objek String dinamik dikesan`,
      detailEn: `On small AVR SRAM (${board.sramKB} KB), fixed char[] buffers avoid heap fragmentation over long runs.`,
      detailMs: `Pada SRAM AVR kecil (${board.sramKB} KB), tatasusunan char[] tetap mengelakkan pemecahan heap jangka panjang.`,
    });
  }

  if (mostComplexFunction && mostComplexFunction.cyclomaticComplexity >= 10) {
    tips.push({
      severity: mostComplexFunction.cyclomaticComplexity >= 16 ? 'warn' : 'info',
      titleEn: `High branching complexity in ${mostComplexFunction.name}() (CC ${mostComplexFunction.cyclomaticComplexity})`,
      titleMs: `Kerumitan cabang tinggi dalam ${mostComplexFunction.name}() (CC ${mostComplexFunction.cyclomaticComplexity})`,
      detailEn: `Consider extracting helper functions from lines ${mostComplexFunction.startLine}–${mostComplexFunction.endLine} in ${mostComplexFunction.fileName}.`,
      detailMs: `Pertimbangkan untuk memecahkan fungsi pembantu dari baris ${mostComplexFunction.startLine}–${mostComplexFunction.endLine} dalam ${mostComplexFunction.fileName}.`,
    });
  }

  if (memory.sramPct >= 75) {
    tips.push({
      severity: 'warn',
      titleEn: `High SRAM usage (${memory.sramPct}% of ${board.sramKB} KB)`,
      titleMs: `Penggunaan SRAM tinggi (${memory.sramPct}% daripada ${board.sramKB} KB)`,
      detailEn: `Only ~${memory.sramFreeBytes} B remain for call stack and local variables. Reduce global arrays or buffer sizes.`,
      detailMs: `Hanya ~${memory.sramFreeBytes} B berbaki untuk tindanan panggilan & pemboleh ubah tempatan.`,
    });
  }

  if (totals.codeLines > 15 && totals.commentRatioPct < 5) {
    tips.push({
      severity: 'info',
      titleEn: 'Low inline documentation ratio',
      titleMs: 'Nisbah komen kod rendah',
      detailEn: `Only ${totals.commentRatioPct}% of non-blank lines are comments. Adding pin & wiring notes helps future debugging.`,
      detailMs: `Hanya ${totals.commentRatioPct}% baris bukan kosong ialah komen. Nota pin dan pendawaian memudahkan penyahpepijatan.`,
    });
  }

  return {
    files: fileStats,
    totals,
    functions,
    complexitySummary: {
      functionCount,
      avgComplexity,
      maxComplexity,
      maxNestingDepth,
      highComplexityCount,
      mostComplexFunction,
    },
    memory,
    tips,
  };
}
