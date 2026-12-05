import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FilePlus2,
  Redo2,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import type { CompileError } from '../build/compiler';
import type { TranslationDictionary } from '../i18n';
import type { SketchFileTab } from '../storage/examples';

interface CodeEditorProps {
  files: SketchFileTab[];
  activeFileIndex: number;
  onSelectFile: (idx: number) => void;
  onChangeCode: (idx: number, nextCode: string) => void;
  onAddFile: (name: string) => void;
  onDeleteFile: (idx: number) => void;
  errors: CompileError[];
  jumpToLine?: { line: number; token: number } | null;
  activeSimLine?: number | null;
  fontSize: number;
  t: TranslationDictionary;
}

const ARDUINO_AUTOCOMPLETE = [
  { label: 'pinMode(pin, mode)', insert: 'pinMode(, OUTPUT);' },
  { label: 'digitalWrite(pin, val)', insert: 'digitalWrite(, HIGH);' },
  { label: 'digitalRead(pin)', insert: 'digitalRead()' },
  { label: 'analogRead(pin)', insert: 'analogRead(A0)' },
  { label: 'analogWrite(pin, val)', insert: 'analogWrite(, 128);' },
  { label: 'Serial.begin(9600)', insert: 'Serial.begin(9600);' },
  { label: 'Serial.println(val)', insert: 'Serial.println();' },
  { label: 'Serial.print(val)', insert: 'Serial.print();' },
  { label: 'Serial.available()', insert: 'Serial.available()' },
  { label: 'Serial.read()', insert: 'Serial.read()' },
  { label: 'delay(ms)', insert: 'delay(500);' },
  { label: 'delayMicroseconds(us)', insert: 'delayMicroseconds(10);' },
  { label: 'millis()', insert: 'millis()' },
  { label: 'pulseIn(pin, value)', insert: 'pulseIn(, HIGH)' },
  { label: 'map(val, fL, fH, tL, tH)', insert: 'map(val, 0, 1023, 0, 255)' },
  { label: 'constrain(x, a, b)', insert: 'constrain(x, 0, 255)' },
  { label: 'tone(pin, freq)', insert: 'tone(, 1000);' },
  { label: 'noTone(pin)', insert: 'noTone();' },
  { label: 'INPUT_PULLUP', insert: 'INPUT_PULLUP' },
  { label: 'LED_BUILTIN', insert: 'LED_BUILTIN' },
  { label: 'Servo', insert: 'Servo ' },
  { label: 'LiquidCrystal_I2C', insert: 'LiquidCrystal_I2C lcd(0x27, 16, 2);' },
];

const KEYWORDS = new Set([
  'void', 'int', 'long', 'unsigned', 'short', 'float', 'double', 'bool', 'boolean',
  'char', 'byte', 'String', 'const', 'static', 'if', 'else', 'for', 'while', 'do',
  'return', 'break', 'continue', 'true', 'false', 'switch', 'case', 'default',
]);

const ARDUINO_FUNCS = new Set([
  'setup', 'loop', 'pinMode', 'digitalWrite', 'digitalRead', 'analogRead', 'analogWrite',
  'delay', 'delayMicroseconds', 'millis', 'micros', 'pulseIn', 'map', 'constrain', 'min',
  'max', 'abs', 'tone', 'noTone', 'Serial', 'Wire', 'SPI', 'Servo', 'LiquidCrystal',
  'LiquidCrystal_I2C', 'Adafruit_SSD1306', 'DHT', 'NewPing', 'MFRC522', 'Keypad', 'IRrecv',
  'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN',
]);

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightCppLine(line: string): string {
  if (/^\s*#/.test(line)) {
    return `<span class="text-fuchsia-600 dark:text-fuchsia-400 font-medium">${escapeHtml(line)}</span>`;
  }

  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '/' && line[i + 1] === '/') {
      out += `<span class="text-slate-400 dark:text-slate-500 italic">${escapeHtml(line.slice(i))}</span>`;
      break;
    }
    if (line[i] === '"' || line[i] === "'") {
      const q = line[i];
      let j = i + 1;
      while (j < line.length && line[j] !== q) {
        if (line[j] === '\\') j++;
        j++;
      }
      j = Math.min(line.length, j + 1);
      out += `<span class="text-amber-600 dark:text-amber-300">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    if (/[0-9]/.test(line[i]) && (i === 0 || !/[A-Za-z_]/.test(line[i - 1]))) {
      let j = i;
      while (j < line.length && /[0-9a-fA-FxXbB.]/.test(line[j])) j++;
      out += `<span class="text-orange-600 dark:text-orange-300">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(line[i])) {
      let j = i;
      while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (KEYWORDS.has(word)) {
        out += `<span class="text-sky-600 dark:text-sky-400 font-medium">${escapeHtml(word)}</span>`;
      } else if (ARDUINO_FUNCS.has(word)) {
        out += `<span class="text-teal-600 dark:text-teal-300 font-medium">${escapeHtml(word)}</span>`;
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }
    out += escapeHtml(line[i]);
    i++;
  }
  return out || '&nbsp;';
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  files,
  activeFileIndex,
  onSelectFile,
  onChangeCode,
  onAddFile,
  onDeleteFile,
  errors,
  jumpToLine,
  activeSimLine,
  fontSize,
  t,
}) => {
  const activeFile = files[activeFileIndex] || files[0];
  const code = activeFile?.content || '';

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const [history, setHistory] = useState<string[]>([code]);
  const [histIdx, setHistIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  const [showFind, setShowFind] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');

  const [showNewTabInput, setShowNewTabInput] = useState(false);
  const [newTabName, setNewTabName] = useState('');

  const [foldedRanges, setFoldedRanges] = useState<Record<number, number>>({});
  const [acVisible, setAcVisible] = useState(false);
  const [acPrefix, setAcPrefix] = useState('');
  const [acSelectedIdx, setAcSelectedIdx] = useState(0);

  // Sync undo history when active tab switches externally
  useEffect(() => {
    setHistory([code]);
    setHistIdx(0);
    setFoldedRanges({});
  }, [activeFileIndex, activeFile?.name]);

  // Jump to error line when user clicks a compile error
  useEffect(() => {
    if (!jumpToLine || !textareaRef.current) return;
    const lines = code.split('\n');
    const targetLine = Math.max(1, Math.min(lines.length, jumpToLine.line));
    let charOffset = 0;
    for (let i = 0; i < targetLine - 1; i++) {
      charOffset += lines[i].length + 1;
    }
    const ta = textareaRef.current;
    ta.focus();
    ta.setSelectionRange(charOffset, charOffset + (lines[targetLine - 1]?.length || 0));
    const lineHeight = fontSize * 1.55;
    ta.scrollTop = Math.max(0, (targetLine - 4) * lineHeight);
    setCursorPos({ line: targetLine, col: 1 });
  }, [jumpToLine]);

  const rawLines = useMemo(() => code.split('\n'), [code]);
  const highlightedLines = useMemo(
    () => rawLines.map((ln) => highlightCppLine(ln)),
    [rawLines]
  );

  // Compute foldable { ... } block ranges
  const foldableEnds = useMemo(() => {
    const map: Record<number, number> = {};
    const stack: number[] = [];
    rawLines.forEach((ln, idx) => {
      const lineNum = idx + 1;
      for (const ch of ln) {
        if (ch === '{') stack.push(lineNum);
        else if (ch === '}' && stack.length > 0) {
          const start = stack.pop()!;
          if (lineNum > start + 1) {
            map[start] = lineNum;
          }
        }
      }
    });
    return map;
  }, [rawLines]);

  const hiddenLines = useMemo(() => {
    const set = new Set<number>();
    for (const [startStr, endLine] of Object.entries(foldedRanges)) {
      const start = Number(startStr);
      for (let l = start + 1; l <= endLine; l++) {
        set.add(l);
      }
    }
    return set;
  }, [foldedRanges]);

  const acMatches = useMemo(() => {
    if (!acPrefix || acPrefix.length < 2) return [];
    const low = acPrefix.toLowerCase();
    return ARDUINO_AUTOCOMPLETE.filter((item) =>
      item.label.toLowerCase().includes(low)
    ).slice(0, 6);
  }, [acPrefix]);

  const pushCodeChange = (next: string) => {
    const sliced = history.slice(0, histIdx + 1);
    if (sliced[sliced.length - 1] !== next) {
      const nextHist = [...sliced, next].slice(-50);
      setHistory(nextHist);
      setHistIdx(nextHist.length - 1);
    }
    onChangeCode(activeFileIndex, next);
  };

  const handleUndo = () => {
    if (histIdx > 0) {
      const nextIdx = histIdx - 1;
      setHistIdx(nextIdx);
      onChangeCode(activeFileIndex, history[nextIdx]);
    }
  };

  const handleRedo = () => {
    if (histIdx < history.length - 1) {
      const nextIdx = histIdx + 1;
      setHistIdx(nextIdx);
      onChangeCode(activeFileIndex, history[nextIdx]);
    }
  };

  const syncScroll = () => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  const updateCursorStats = (ta: HTMLTextAreaElement) => {
    const before = ta.value.slice(0, ta.selectionStart);
    const linesBefore = before.split('\n');
    setCursorPos({
      line: linesBefore.length,
      col: linesBefore[linesBefore.length - 1].length + 1,
    });

    const wordMatch = before.match(/([A-Za-z_][A-Za-z0-9_.]*)$/);
    if (wordMatch && wordMatch[1].length >= 2) {
      setAcPrefix(wordMatch[1]);
      setAcVisible(true);
      setAcSelectedIdx(0);
    } else {
      setAcVisible(false);
    }
  };

  const acceptAutocomplete = (item: (typeof ARDUINO_AUTOCOMPLETE)[number]) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = code.slice(0, pos);
    const after = code.slice(pos);
    const wordMatch = before.match(/([A-Za-z_][A-Za-z0-9_.]*)$/);
    const startIdx = wordMatch ? pos - wordMatch[1].length : pos;
    const nextCode = code.slice(0, startIdx) + item.insert + after;
    pushCodeChange(nextCode);
    setAcVisible(false);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        const nextPos = startIdx + item.insert.length;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;

    if (acVisible && acMatches.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcSelectedIdx((prev) => (prev + 1) % acMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcSelectedIdx((prev) => (prev - 1 + acMatches.length) % acMatches.length);
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        acceptAutocomplete(acMatches[acSelectedIdx]);
        return;
      }
      if (e.key === 'Escape') {
        setAcVisible(false);
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setShowFind((s) => !s);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }

    const start = ta.selectionStart;
    const end = ta.selectionEnd;

    // Tab indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const nextCode = code.slice(0, start) + '  ' + code.slice(end);
      pushCodeChange(nextCode);
      requestAnimationFrame(() => {
        ta.setSelectionRange(start + 2, start + 2);
      });
      return;
    }

    // Auto-indent on Enter
    if (e.key === 'Enter') {
      e.preventDefault();
      const before = code.slice(0, start);
      const lineStart = before.lastIndexOf('\n') + 1;
      const currentLineText = before.slice(lineStart);
      const indentMatch = currentLineText.match(/^\s*/);
      let indent = indentMatch ? indentMatch[0] : '';
      const trimmedRight = currentLineText.trimEnd();
      const nextChar = code[start];

      if (trimmedRight.endsWith('{')) {
        if (nextChar === '}') {
          const insertion = `\n${indent}  \n${indent}`;
          const nextCode = code.slice(0, start) + insertion + code.slice(end);
          pushCodeChange(nextCode);
          requestAnimationFrame(() => {
            const caret = start + indent.length + 3;
            ta.setSelectionRange(caret, caret);
          });
          return;
        }
        indent += '  ';
      }
      const nextCode = code.slice(0, start) + '\n' + indent + code.slice(end);
      pushCodeChange(nextCode);
      requestAnimationFrame(() => {
        const caret = start + 1 + indent.length;
        ta.setSelectionRange(caret, caret);
      });
      return;
    }

    // Auto-close brackets & quotes
    const pairs: Record<string, string> = {
      '(': ')',
      '{': '}',
      '[': ']',
      '"': '"',
    };
    if (pairs[e.key] && start === end) {
      e.preventDefault();
      const close = pairs[e.key];
      const nextCode = code.slice(0, start) + e.key + close + code.slice(end);
      pushCodeChange(nextCode);
      requestAnimationFrame(() => {
        ta.setSelectionRange(start + 1, start + 1);
      });
    }
  };

  const handleReplaceOne = () => {
    if (!findText) return;
    const idx = code.indexOf(findText);
    if (idx >= 0) {
      const next = code.slice(0, idx) + replaceText + code.slice(idx + findText.length);
      pushCodeChange(next);
    }
  };

  const handleReplaceAll = () => {
    if (!findText) return;
    const next = code.split(findText).join(replaceText);
    pushCodeChange(next);
  };

  const errorLineSet = useMemo(() => {
    const map = new Map<number, CompileError>();
    for (const err of errors) {
      if (!err.file || err.file === activeFile?.name) {
        map.set(err.line, err);
      }
    }
    return map;
  }, [errors, activeFile?.name]);

  const lineHeightPx = Math.round(fontSize * 1.55);

  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 rounded-none overflow-hidden">
      {/* File Tabs & Quick Editor Actions */}
      <div className="safe-x flex items-center justify-between gap-1.5 px-1.5 py-1 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto min-w-0">
          {files.map((f, idx) => {
            const active = idx === activeFileIndex;
            return (
              <div
                key={f.name}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 border border-slate-200 dark:border-slate-700 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectFile(idx)}
                  className="whitespace-nowrap"
                >
                  {f.name}
                </button>
                {files.length > 1 && !f.name.endsWith('.ino') && (
                  <button
                    type="button"
                    onClick={() => onDeleteFile(idx)}
                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-500"
                    title="Delete tab"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {showNewTabInput ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newTabName.trim()) {
                  onAddFile(newTabName.trim());
                  setNewTabName('');
                  setShowNewTabInput(false);
                }
              }}
              className="flex items-center gap-1 ml-1"
            >
              <input
                type="text"
                value={newTabName}
                onChange={(e) => setNewTabName(e.target.value)}
                placeholder="utils.h"
                autoFocus
                className="w-24 px-2 py-0.5 text-xs font-mono bg-white dark:bg-slate-900 border border-teal-500 rounded outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNewTabInput(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewTabInput(true)}
              className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0"
              title={t.actions.addFile}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={histIdx <= 0}
            className="p-1.5 rounded text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-35"
            title={t.actions.undo}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={histIdx >= history.length - 1}
            className="p-1.5 rounded text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-35"
            title={t.actions.redo}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowFind((s) => !s)}
            className={`p-1.5 rounded transition-colors ${
              showFind
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
            title={t.actions.findReplace}
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Find & Replace Toolbar */}
      {showFind && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-xs">
          <input
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder={t.editor.findPlaceholder}
            className="px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 outline-none focus:border-teal-500 w-36 font-mono"
          />
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder={t.editor.replacePlaceholder}
            className="px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 outline-none focus:border-teal-500 w-36 font-mono"
          />
          <button
            type="button"
            onClick={handleReplaceOne}
            className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 font-medium whitespace-nowrap"
          >
            {t.editor.replaceOne}
          </button>
          <button
            type="button"
            onClick={handleReplaceAll}
            className="px-2.5 py-1 rounded bg-teal-600 text-white hover:bg-teal-500 font-medium whitespace-nowrap"
          >
            {t.editor.replaceAll}
          </button>
        </div>
      )}

      {/* Main Code Surface: Gutter + Synchronized Syntax Overlay + Textarea */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Line Numbers & Folding Gutter */}
        <div
          ref={gutterRef}
          className="w-9 sm:w-11 shrink-0 select-none overflow-hidden bg-slate-50 dark:bg-slate-950/60 border-r border-slate-200 dark:border-slate-800 py-2 text-right font-mono text-slate-400 dark:text-slate-500"
          style={{ fontSize: `${fontSize}px`, lineHeight: `${lineHeightPx}px` }}
        >
          {rawLines.map((_, idx) => {
            const lineNum = idx + 1;
            if (hiddenLines.has(lineNum)) return null;
            const hasErr = errorLineSet.has(lineNum);
            const isSim = activeSimLine === lineNum;
            const foldEnd = foldableEnds[lineNum];
            const isFolded = foldedRanges[lineNum] !== undefined;

            return (
              <div
                key={lineNum}
                className={`flex items-center justify-end gap-0.5 pr-1.5 ${
                  hasErr
                    ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold'
                    : isSim
                      ? 'bg-teal-500/15 text-teal-600 dark:text-teal-300 font-semibold'
                      : ''
                }`}
                style={{ height: `${lineHeightPx}px` }}
                title={hasErr ? errorLineSet.get(lineNum)?.message : undefined}
              >
                {foldEnd ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFoldedRanges((prev) => {
                        const copy = { ...prev };
                        if (copy[lineNum] !== undefined) delete copy[lineNum];
                        else copy[lineNum] = foldEnd;
                        return copy;
                      });
                    }}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    title={isFolded ? t.editor.unfoldBlock : t.editor.foldBlock}
                  >
                    {isFolded ? (
                      <ChevronRight className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>
                ) : null}
                <span>{lineNum}</span>
              </div>
            );
          })}
        </div>

        {/* Highlighted Layer + Editable Textarea */}
        <div className="relative flex-1 overflow-hidden">
          <div
            ref={highlightRef}
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none overflow-hidden py-2 px-2.5 font-mono whitespace-pre"
            style={{ fontSize: `${fontSize}px`, lineHeight: `${lineHeightPx}px` }}
          >
            {highlightedLines.map((html, idx) => {
              const lineNum = idx + 1;
              if (hiddenLines.has(lineNum)) return null;
              const hasErr = errorLineSet.has(lineNum);
              const isSim = activeSimLine === lineNum;
              const isFolded = foldedRanges[lineNum] !== undefined;

              return (
                <div
                  key={lineNum}
                  className={`${
                    hasErr
                      ? 'bg-rose-500/10 underline decoration-rose-500 decoration-wavy'
                      : isSim
                        ? 'bg-teal-500/10'
                        : ''
                  }`}
                  style={{ height: `${lineHeightPx}px` }}
                  dangerouslySetInnerHTML={{
                    __html:
                      html +
                      (isFolded
                        ? '<span class="ml-2 text-xs text-slate-400">...</span>'
                        : ''),
                  }}
                />
              );
            })}
          </div>

          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => {
              pushCodeChange(e.target.value);
              updateCursorStats(e.currentTarget);
            }}
            onClick={(e) => updateCursorStats(e.currentTarget)}
            onKeyUp={(e) => updateCursorStats(e.currentTarget)}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className="code-editor-input relative z-10 w-full h-full resize-none bg-transparent text-transparent caret-slate-900 dark:caret-teal-300 py-2 px-2.5 font-mono outline-none whitespace-pre overflow-auto"
            style={{ fontSize: `${fontSize}px`, lineHeight: `${lineHeightPx}px` }}
          />

          {/* Autocomplete Popup */}
          {acVisible && acMatches.length > 0 && (
            <div className="absolute left-4 bottom-8 z-30 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden">
              <div className="px-2.5 py-1 text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                {t.editor.autocompleteHint}
              </div>
              {acMatches.map((item, idx) => (
                <button
                  key={item.label}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    acceptAutocomplete(item);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-xs font-mono transition-colors ${
                    idx === acSelectedIdx
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Clean Compact Editor Footer */}
      <div className="flex items-center justify-between px-2 py-0.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-mono shrink-0">
        <span>
          {activeFile?.name} · {t.editor.line} {cursorPos.line}, {t.editor.col} {cursorPos.col}
        </span>
        <span>Arduino C++</span>
      </div>
    </div>
  );
};
