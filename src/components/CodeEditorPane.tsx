import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Plus,
  Redo2,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import { highlightArduinoLine, type HighlightTokenType } from './arduinoCppHighlighter';

const AUTOCOMPLETE_WORDS = [
  'setup()',
  'loop()',
  'pinMode(',
  'digitalWrite(',
  'digitalRead(',
  'analogRead(',
  'analogWrite(',
  'dacWrite(',
  'delay(',
  'millis()',
  'Serial.begin(9600);',
  'Serial.println(',
  'Serial.print(',
  'Wire.begin();',
  'WiFi.begin(',
  'Servo',
  'LiquidCrystal_I2C',
  'HIGH',
  'LOW',
  'OUTPUT',
  'INPUT',
  'INPUT_PULLUP',
  'LED_BUILTIN',
  'map(',
  'constrain(',
  'tone(',
  'noTone(',
  'Pin(',
  'time.sleep(',
];

function tokenClassName(type: HighlightTokenType): string {
  switch (type) {
    case 'keyword':
      return 'text-purple-500 dark:text-purple-400 font-semibold';
    case 'type':
      return 'text-cyan-600 dark:text-cyan-300';
    case 'api':
      return 'text-sky-600 dark:text-sky-400';
    case 'constant':
      return 'text-amber-600 dark:text-amber-300';
    case 'preproc':
      return 'text-rose-500 dark:text-rose-400';
    case 'string':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'comment':
      return 'text-slate-400 dark:text-slate-500 italic';
    case 'number':
      return 'text-orange-500 dark:text-orange-300';
    case 'match':
      return 'bg-amber-400/40 text-amber-950 dark:text-amber-100 rounded-xs';
    default:
      return '';
  }
}

export const CodeEditorPane: React.FC = () => {
  const {
    state,
    t,
    selectFileTab,
    addSketchFile,
    deleteSketchFile,
    updateFileCode,
    jumpToCodeLine,
  } = useIde();

  const activeFile = state.files[state.activeFileIndex] ?? state.files[0];
  const code = activeFile?.content ?? '';
  const isPython = Boolean(activeFile?.name.toLowerCase().endsWith('.py'));

  const [showAddFile, setShowAddFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [cursorPos, setCursorPos] = useState(0);
  const [foldedStarts, setFoldedStarts] = useState<number[]>([]);

  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setFoldedStarts([]);
  }, [state.activeFileIndex, state.sketchId]);

  const lines = useMemo(() => code.split('\n'), [code]);
  const lineHeightPx = Math.round(state.fontSize * 1.5);

  // Jump to line on compiler diagnostic click
  useEffect(() => {
    if (!state.jumpToLine || state.jumpToLine.line <= 0) return;
    const ta = textareaRef.current;
    if (!ta) return;
    const targetIdx = Math.min(lines.length - 1, Math.max(0, state.jumpToLine.line - 1));
    let offset = 0;
    for (let i = 0; i < targetIdx; i++) offset += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(offset, offset);
    setCursorPos(offset);
    ta.scrollTop = Math.max(0, targetIdx * lineHeightPx - 40);
  }, [lineHeightPx, lines, state.jumpToLine]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (overlayRef.current) {
      overlayRef.current.scrollTop = ta.scrollTop;
      overlayRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const applyCodeUpdate = (nextCode: string, nextCursor?: number) => {
    if (nextCode !== code) {
      undoStackRef.current = [...undoStackRef.current.slice(-49), code];
      redoStackRef.current = [];
      updateFileCode(state.activeFileIndex, nextCode);
    }
    if (nextCursor !== undefined && textareaRef.current) {
      const clamped = Math.max(0, Math.min(nextCode.length, nextCursor));
      requestAnimationFrame(() => {
        textareaRef.current?.setSelectionRange(clamped, clamped);
        setCursorPos(clamped);
      });
    }
  };

  const handleUndo = () => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current, code];
    updateFileCode(state.activeFileIndex, prev);
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current, code];
    updateFileCode(state.activeFileIndex, next);
  };

  const { cursorLine, cursorCol, wordPrefix } = useMemo(() => {
    const pos = Math.max(0, Math.min(code.length, cursorPos));
    const before = code.slice(0, pos);
    const ln = (before.match(/\n/g)?.length ?? 0) + 1;
    const lastNl = before.lastIndexOf('\n');
    const col = pos - lastNl;
    const m = before.match(/[A-Za-z_][A-Za-z0-9_.]*$/);
    return { cursorLine: ln, cursorCol: col, wordPrefix: m ? m[0] : '' };
  }, [code, cursorPos]);

  const suggestions = useMemo(() => {
    if (wordPrefix.length < 2) return [];
    const low = wordPrefix.toLowerCase();
    return AUTOCOMPLETE_WORDS.filter(
      (w) => w.toLowerCase().startsWith(low) && w.toLowerCase() !== low
    ).slice(0, 6);
  }, [wordPrefix]);

  const fileErrors = useMemo(() => {
    const name = activeFile?.name ?? '';
    return (state.compileResult?.errors ?? []).filter(
      (e) => e.file === name || e.file === 'sketch'
    );
  }, [activeFile?.name, state.compileResult?.errors]);

  const errorLineSet = useMemo(() => new Set(fileErrors.map((e) => e.line)), [fileErrors]);

  const foldableEnds = useMemo(() => {
    const map = new Map<number, number>();
    const stack: number[] = [];
    lines.forEach((txt, idx) => {
      const ln = idx + 1;
      for (const ch of txt) {
        if (ch === '{') stack.push(ln);
        else if (ch === '}') {
          const start = stack.pop();
          if (start && ln > start) map.set(start, ln);
        }
      }
    });
    return map;
  }, [lines]);

  const hiddenLinesSet = useMemo(() => {
    const set = new Set<number>();
    for (const start of foldedStarts) {
      const end = foldableEnds.get(start);
      if (end) {
        for (let ln = start + 1; ln <= end; ln++) set.add(ln);
      }
    }
    return set;
  }, [foldedStarts, foldableEnds]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--ide-editor-bg)] overflow-hidden">
      {/* File Tabs + Undo/Redo/Find */}
      <div className="shrink-0 flex items-center gap-1 px-2 py-1 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
        <div className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {state.files.map((tab, idx) => {
            const selected = idx === state.activeFileIndex;
            return (
              <div
                key={`${tab.name}_${idx}`}
                className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-mono-code shrink-0 cursor-pointer border ${
                  selected
                    ? 'bg-[var(--ide-editor-bg)] border-[var(--ide-border-subtle)] text-teal-600 dark:text-teal-400 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                onClick={() => selectFileTab(idx)}
              >
                <span>{tab.name}</span>
                {!tab.name.toLowerCase().endsWith('.ino') && state.files.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSketchFile(idx);
                    }}
                    className="hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setShowAddFile((v) => !v)}
            className="h-7 px-2 rounded-md text-xs text-teal-600 dark:text-teal-400 hover:bg-teal-500/10 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.addFile}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleUndo}
          disabled={undoStackRef.current.length === 0}
          title={t.undo}
          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 disabled:opacity-35 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={redoStackRef.current.length === 0}
          title={t.redo}
          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 disabled:opacity-35 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowFindBar((v) => !v)}
          title={t.findReplace}
          className={`h-7 w-7 rounded-md flex items-center justify-center cursor-pointer ${
            showFindBar
              ? 'bg-teal-500/15 text-teal-500'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Add File Bar */}
      {showAddFile && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newFileName.trim()) {
              addSketchFile(newFileName);
              setNewFileName('');
              setShowAddFile(false);
            }
          }}
          className="shrink-0 px-2.5 py-1.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] flex items-center gap-2 text-xs"
        >
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder={t.newFilePrompt}
            className="flex-1 h-7 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
          />
          <button
            type="submit"
            className="h-7 px-3 rounded bg-teal-600 hover:bg-teal-500 text-white font-semibold cursor-pointer"
          >
            {t.create}
          </button>
        </form>
      )}

      {/* Find & Replace Bar */}
      {showFindBar && (
        <div className="shrink-0 px-2.5 py-1.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] space-y-1.5 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <input
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder={t.findPlaceholder}
              className="flex-1 min-w-28 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
            />
            <input
              type="text"
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder={t.replacePlaceholder}
              className="flex-1 min-w-28 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (!findQuery) return;
                const idx = code.indexOf(findQuery, cursorPos);
                const target = idx >= 0 ? idx : code.indexOf(findQuery);
                if (target >= 0) {
                  const next =
                    code.slice(0, target) + replaceQuery + code.slice(target + findQuery.length);
                  applyCodeUpdate(next, target + replaceQuery.length);
                }
              }}
              className="px-2.5 py-1 rounded bg-slate-200/70 dark:bg-slate-800/70 font-semibold cursor-pointer"
            >
              {t.replaceOne}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!findQuery || !code.includes(findQuery)) return;
                applyCodeUpdate(code.split(findQuery).join(replaceQuery));
              }}
              className="px-2.5 py-1 rounded bg-teal-600 text-white font-semibold cursor-pointer"
            >
              {t.replaceAll}
            </button>
            <button
              type="button"
              onClick={() => setShowFindBar(false)}
              className="ml-auto px-2 py-1 text-slate-500 cursor-pointer"
            >
              {t.close}
            </button>
          </div>
        </div>
      )}

      {/* First Error Banner */}
      {fileErrors.length > 0 && (
        <button
          type="button"
          onClick={() => jumpToCodeLine(fileErrors[0].line)}
          className="shrink-0 w-full px-3 py-1 bg-rose-500/15 border-b border-rose-500/30 text-rose-500 flex items-center gap-2 text-xs font-mono-code text-left cursor-pointer"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {t.errorAtLine} {fileErrors[0].line}: {fileErrors[0].message}
          </span>
        </button>
      )}

      {/* Editor Surface: Line Gutter + Highlight Overlay + Textarea */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Gutter */}
        <div
          ref={gutterRef}
          className="w-12 shrink-0 bg-[var(--ide-gutter-bg)] border-r border-[var(--ide-border-subtle)] py-2 select-none overflow-hidden font-mono-code"
          style={{ fontSize: `${Math.max(10, state.fontSize - 1)}px` }}
        >
          {lines.map((_, idx) => {
            const ln = idx + 1;
            const isHiddenBody = hiddenLinesSet.has(ln);
            const isSim = state.activeSimLine === ln;
            const isErr = errorLineSet.has(ln);
            const hasFold = foldableEnds.has(ln);
            const isFolded = foldedStarts.includes(ln);

            return (
              <div
                key={ln}
                style={{ height: `${lineHeightPx}px` }}
                className={`px-1 flex items-center justify-between ${
                  isSim
                    ? 'bg-teal-500/25 text-teal-400 font-bold'
                    : isErr
                    ? 'bg-rose-500/20 text-rose-500 font-bold'
                    : isHiddenBody
                    ? 'text-slate-400/40 dark:text-slate-500/40'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                <span className="w-6 text-right">{ln}</span>
                {hasFold ? (
                  <button
                    type="button"
                    onClick={() =>
                      setFoldedStarts((prev) =>
                        prev.includes(ln) ? prev.filter((x) => x !== ln) : [...prev, ln]
                      )
                    }
                    title={isFolded ? t.unfoldBlock : t.foldBlock}
                    className="p-0.5 hover:text-teal-400 cursor-pointer"
                  >
                    {isFolded ? (
                      <ChevronRight className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>
                ) : (
                  <span className="w-3" />
                )}
              </div>
            );
          })}
        </div>

        {/* Highlight Backdrop + Editable Textarea */}
        <div className="relative flex-1 min-w-0 h-full overflow-hidden">
          <div
            ref={overlayRef}
            aria-hidden="true"
            className="absolute inset-0 py-2 px-3 font-mono-code whitespace-pre pointer-events-none overflow-hidden text-slate-800 dark:text-slate-200"
            style={{
              fontSize: `${state.fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
            }}
          >
            {lines.map((lnText, idx) => {
              const ln = idx + 1;
              const isHiddenBody = hiddenLinesSet.has(ln);
              const isSim = state.activeSimLine === ln;
              const isErr = errorLineSet.has(ln);
              const spans = highlightArduinoLine(
                lnText,
                isPython,
                showFindBar ? findQuery : ''
              );
              return (
                <div
                  key={ln}
                  style={{ height: `${lineHeightPx}px` }}
                  className={`${
                    isSim
                      ? 'bg-teal-500/12 -mx-3 px-3'
                      : isErr
                      ? 'bg-rose-500/12 -mx-3 px-3'
                      : ''
                  } ${isHiddenBody ? 'opacity-35' : ''}`}
                >
                  {spans.length === 0 ? ' ' : spans.map((sp, sIdx) => (
                    <span key={sIdx} className={tokenClassName(sp.type)}>
                      {sp.text}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>

          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => {
              setCursorPos(e.target.selectionStart ?? 0);
              applyCodeUpdate(e.target.value);
            }}
            onClick={(e) => setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
            onKeyUp={(e) => setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                const ta = e.currentTarget;
                const start = ta.selectionStart;
                const end = ta.selectionEnd;
                const next = `${code.slice(0, start)}  ${code.slice(end)}`;
                applyCodeUpdate(next, start + 2);
              }
            }}
            onScroll={syncScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="relative z-10 w-full h-full py-2 px-3 bg-transparent text-transparent caret-teal-500 dark:caret-teal-400 font-mono-code whitespace-pre resize-none focus:outline-none overflow-auto selection:bg-teal-500/25"
            style={{
              fontSize: `${state.fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
            }}
          />
        </div>
      </div>

      {/* Autocomplete Chips Strip */}
      {suggestions.length > 0 && (
        <div className="shrink-0 px-2.5 py-1 bg-[var(--ide-panel-surface)] border-t border-[var(--ide-border-subtle)] flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
          <span className="text-[11px] text-slate-500 shrink-0">{t.autocompleteHint}:</span>
          {suggestions.map((sugg) => (
            <button
              key={sugg}
              type="button"
              onClick={() => {
                const start = Math.max(0, cursorPos - wordPrefix.length);
                const next = `${code.slice(0, start)}${sugg}${code.slice(cursorPos)}`;
                applyCodeUpdate(next, start + sugg.length);
              }}
              className="px-2 py-0.5 rounded bg-teal-600/20 hover:bg-teal-600/35 text-teal-600 dark:text-teal-300 font-mono-code shrink-0 cursor-pointer"
            >
              {sugg}
            </button>
          ))}
        </div>
      )}

      {/* Status Footer */}
      <div className="shrink-0 px-3 py-1 bg-[var(--ide-header-surface)] border-t border-[var(--ide-border-subtle)] flex items-center justify-between text-[11px] font-mono-code text-slate-500">
        <span>
          {t.lineLabel} {cursorLine}, {t.colLabel} {cursorCol} · {isPython ? 'MicroPython' : 'Arduino C++'}
        </span>
        <span className={state.hasUnsaved ? 'text-amber-500 font-semibold' : 'text-emerald-500'}>
          {state.hasUnsaved
            ? t.unsaved
            : state.lastSavedAt
            ? t.autoSaved
            : activeFile?.name ?? ''}
        </span>
      </div>
    </div>
  );
};
