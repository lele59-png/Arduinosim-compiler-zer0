import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  AlignLeft,
  ArrowRight,
  BookOpen,
  Cable,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cpu,
  FileCode2,
  FolderOpen,
  FolderPlus,
  ListOrdered,
  Loader2,
  PanelLeft,
  Pencil,
  Plus,
  Redo2,
  Replace,
  Search,
  Undo2,
  Usb,
  Wand2,
  X,
} from 'lucide-react';
import { getExpectedMainSketchFileName } from '../hardware/webSerialAndUploader';
import { useIde } from '../state/useIdeStore';
import { formatArduinoCode } from './arduinoCodeFormatter';
import {
  highlightCodeLinesWithPrism,
  type HighlightTokenType,
} from './arduinoCppHighlighter';

const BASE_AUTOCOMPLETE_WORDS = [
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
  'Adafruit_SSD1306',
  'Adafruit_ILI9341',
  'TFT_eSPI',
  'U8G2_SSD1306_128X64_NONAME_F_HW_I2C',
  'display.clearDisplay();',
  'display.display();',
  'display.drawBitmap(',
  'display.drawXBitmap(',
  'display.fillCircle(',
  'display.drawRect(',
  'display.setTextSize(',
  'display.setTextColor(WHITE);',
  'tft.fillScreen(TFT_BLACK);',
  'tft.drawRGBBitmap(',
  'tft.drawString(',
  'lcd.createChar(',
  'lcd.setCursor(',
  'PROGMEM',
  'HIGH',
  'LOW',
  'OUTPUT',
  'INPUT',
  'INPUT_PULLUP',
  'LED_BUILTIN',
  'TFT_BLACK',
  'TFT_WHITE',
  'TFT_CYAN',
  'TFT_YELLOW',
  'TFT_RED',
  'TFT_GREEN',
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
      return 'text-[var(--prism-keyword)] font-semibold';
    case 'type':
      return 'text-[var(--prism-type)]';
    case 'api':
      return 'text-[var(--prism-function)]';
    case 'constant':
      return 'text-[var(--prism-constant)]';
    case 'preproc':
      return 'text-[var(--prism-macro)]';
    case 'string':
      return 'text-[var(--prism-string)]';
    case 'comment':
      return 'text-[var(--prism-comment)] italic';
    case 'number':
      return 'text-[var(--prism-number)]';
    case 'operator':
      return 'text-[var(--prism-operator)]';
    case 'match':
      return 'bg-amber-400/40 text-amber-950 dark:text-amber-100 rounded-xs';
    default:
      return '';
  }
}

function fileBadgeColor(name: string): string {
  const low = name.toLowerCase();
  if (low.endsWith('.ino')) return '#00979D';
  if (low.endsWith('.h') || low.endsWith('.hpp')) return '#a855f7';
  if (low.endsWith('.cpp') || low.endsWith('.c')) return '#3b82f6';
  if (low.endsWith('.py')) return '#f59e0b';
  return '#64748b';
}

export const CodeEditorPane: React.FC = () => {
  const {
    state,
    t,
    selectedBoard,
    codeAnalysis,
    selectFileTab,
    addSketchFile,
    renameSketchFile,
    syncMainFileWithFolder,
    deleteSketchFile,
    updateFileCode,
    jumpToCodeLine,
    applyDetectedHardware,
    setPaneView,
    verifyCode,
    runVerifyCompileAndUpload,
    setActiveModal,
    setShowHardwareUpload,
  } = useIde();

  const selectedUsbLabel = useMemo(() => {
    const dev = state.hardware.usbDevices.find((d) => d.id === state.hardware.selectedUsbPortId);
    return dev?.portPath || dev?.label || state.hardware.connectedPortLabel || null;
  }, [state.hardware.usbDevices, state.hardware.selectedUsbPortId, state.hardware.connectedPortLabel]);

  const activeFile = state.files[state.activeFileIndex] ?? state.files[0];
  const mainFile = state.files[0];
  const code = activeFile?.content ?? '';
  const isPython = Boolean(activeFile?.name.toLowerCase().endsWith('.py'));
  const isMs = state.lang === 'ms';

  const expectedMainFileName = useMemo(
    () => getExpectedMainSketchFileName(state.sketchName, mainFile?.name),
    [state.sketchName, mainFile?.name]
  );
  const hasMainFileMismatch = Boolean(
    mainFile && !mainFile.name.toLowerCase().endsWith('.py') && mainFile.name !== expectedMainFileName
  );

  const [showAddFile, setShowAddFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [editingTabIdx, setEditingTabIdx] = useState<number | null>(null);
  const [editingTabName, setEditingTabName] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [showReplaceRow, setShowReplaceRow] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);
  const [foldedStarts, setFoldedStarts] = useState<number[]>([]);
  const [showHardwareInspector, setShowHardwareInspector] = useState(false);
  const [showIdeExplorer, setShowIdeExplorer] = useState(false);
  const [formatBadge, setFormatBadge] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState<boolean>(() => {
    try {
      return localStorage.getItem('arduinosim_line_numbers') !== 'false';
    } catch {
      return true;
    }
  });

  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const formatTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setFoldedStarts([]);
  }, [state.activeFileIndex, state.sketchId]);

  const lines = useMemo(() => code.split('\n'), [code]);
  const highlightedLines = useMemo(
    () =>
      highlightCodeLinesWithPrism(
        code,
        isPython,
        showFindBar ? findQuery : '',
        findCaseSensitive
      ),
    [code, isPython, showFindBar, findQuery, findCaseSensitive]
  );
  const lineHeightPx = Math.round(state.fontSize * 1.5);

  const findMatches = useMemo(() => {
    if (!showFindBar || !findQuery) return [] as Array<{ start: number; end: number }>;
    const hay = findCaseSensitive ? code : code.toLowerCase();
    const needle = findCaseSensitive ? findQuery : findQuery.toLowerCase();
    const out: Array<{ start: number; end: number }> = [];
    let pos = hay.indexOf(needle, 0);
    while (pos !== -1) {
      out.push({ start: pos, end: pos + findQuery.length });
      pos = hay.indexOf(needle, pos + Math.max(1, needle.length));
      if (out.length >= 2000) break;
    }
    return out;
  }, [code, findCaseSensitive, findQuery, showFindBar]);

  useEffect(() => {
    if (findMatches.length === 0) {
      setActiveMatchIdx(0);
    } else if (activeMatchIdx >= findMatches.length) {
      setActiveMatchIdx(0);
    }
  }, [activeMatchIdx, findMatches.length]);

  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (overlayRef.current) {
      overlayRef.current.scrollTop = ta.scrollTop;
      overlayRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  }, []);

  const revealMatchAt = useCallback(
    (idx: number, focusTextarea = false) => {
      if (findMatches.length === 0) return;
      const safeIdx = ((idx % findMatches.length) + findMatches.length) % findMatches.length;
      const match = findMatches[safeIdx];
      setActiveMatchIdx(safeIdx);
      const ta = textareaRef.current;
      if (!ta) return;
      const before = code.slice(0, match.start);
      const targetLineIdx = before.split('\n').length - 1;
      ta.scrollTop = Math.max(0, targetLineIdx * lineHeightPx - 64);
      syncScroll();
      setCursorPos(match.start);
      if (focusTextarea) {
        ta.focus();
      }
      ta.setSelectionRange(match.start, match.end);
    },
    [code, findMatches, lineHeightPx, syncScroll]
  );

  const navigateMatch = useCallback(
    (delta: 1 | -1) => {
      if (findMatches.length === 0) return;
      revealMatchAt(activeMatchIdx + delta, false);
    },
    [activeMatchIdx, findMatches.length, revealMatchAt]
  );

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

  const applyCodeUpdate = useCallback(
    (nextCode: string, nextCursor?: number) => {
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
    },
    [code, state.activeFileIndex, updateFileCode]
  );

  const insertIncludeHeader = useCallback(
    (headerName: string) => {
      const directive = `#include <${headerName}>`;
      if (code.includes(directive) || code.includes(`#include "${headerName}"`)) {
        return;
      }
      const next = `${directive}\n${code}`;
      applyCodeUpdate(next, directive.length + 1);
    },
    [applyCodeUpdate, code]
  );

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

  const handleFormatCode = () => {
    const formatted = formatArduinoCode(code, isPython);
    const nextCursor = Math.min(cursorPos, formatted.length);
    applyCodeUpdate(formatted, nextCursor);
    setFormatBadge(true);
    if (formatTimerRef.current !== null) {
      window.clearTimeout(formatTimerRef.current);
    }
    formatTimerRef.current = window.setTimeout(() => {
      setFormatBadge(false);
      formatTimerRef.current = null;
    }, 1400);
  };

  useEffect(() => {
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (state.activeScreen !== 'IDE') return;
      const k = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (k === 'f' || k === 'h')) {
        if (state.activeModal || state.showKeyboardShortcuts || state.showHardwareUpload || state.showTeaching) {
          return;
        }
        e.preventDefault();
        if (state.paneView === 'CIRCUIT') {
          setPaneView('SPLIT');
        }
        const ta = textareaRef.current;
        if (ta) {
          const sel = code.slice(ta.selectionStart ?? 0, ta.selectionEnd ?? 0);
          if (sel && !sel.includes('\n') && sel.length <= 80) {
            setFindQuery(sel);
          }
        }
        setShowFindBar(true);
        if (k === 'h') {
          setShowReplaceRow(true);
        }
        window.requestAnimationFrame(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        });
        return;
      }

      if (
        (e.shiftKey && e.altKey && !e.ctrlKey && !e.metaKey && k === 'f') ||
        ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && k === 't')
      ) {
        if (state.activeModal || state.showHardwareUpload) return;
        e.preventDefault();
        const formatted = formatArduinoCode(code, isPython);
        const nextCursor = Math.min(cursorPos, formatted.length);
        if (formatted !== code) {
          undoStackRef.current = [...undoStackRef.current.slice(-49), code];
          redoStackRef.current = [];
          updateFileCode(state.activeFileIndex, formatted);
        }
        if (textareaRef.current) {
          requestAnimationFrame(() => {
            textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
            setCursorPos(nextCursor);
          });
        }
        setFormatBadge(true);
        if (formatTimerRef.current !== null) {
          window.clearTimeout(formatTimerRef.current);
        }
        formatTimerRef.current = window.setTimeout(() => {
          setFormatBadge(false);
          formatTimerRef.current = null;
        }, 1400);
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown);
    };
  }, [
    code,
    isPython,
    cursorPos,
    setPaneView,
    state.activeFileIndex,
    state.activeModal,
    state.activeScreen,
    state.paneView,
    state.showHardwareUpload,
    state.showKeyboardShortcuts,
    state.showTeaching,
    updateFileCode,
  ]);

  useEffect(() => {
    return () => {
      if (formatTimerRef.current !== null) {
        window.clearTimeout(formatTimerRef.current);
      }
    };
  }, []);

  const { cursorLine, cursorCol, wordPrefix } = useMemo(() => {
    const pos = Math.max(0, Math.min(code.length, cursorPos));
    const before = code.slice(0, pos);
    const ln = (before.match(/\n/g)?.length ?? 0) + 1;
    const lastNl = before.lastIndexOf('\n');
    const col = pos - lastNl;
    const m = before.match(/[A-Za-z_#][A-Za-z0-9_.<]*$/);
    return { cursorLine: ln, cursorCol: col, wordPrefix: m ? m[0] : '' };
  }, [code, cursorPos]);

  const dynamicAutocompleteWords = useMemo(() => {
    const libSuggestions: string[] = [];
    state.libraries.forEach((lib) => {
      if (!lib.installed) return;
      lib.headers.forEach((h) => {
        libSuggestions.push(`#include <${h}>`);
      });
      if (lib.isCustomCreated || (lib.files && lib.files.length > 0)) {
        const cleanCls = lib.name.replace(/[^A-Za-z0-9_]/g, '');
        if (cleanCls) libSuggestions.push(cleanCls);
      }
    });
    return Array.from(new Set([...BASE_AUTOCOMPLETE_WORDS, ...libSuggestions]));
  }, [state.libraries]);

  const suggestions = useMemo(() => {
    if (wordPrefix.length < 2) return [];
    const low = wordPrefix.toLowerCase();
    return dynamicAutocompleteWords
      .filter((w) => w.toLowerCase().startsWith(low) && w.toLowerCase() !== low)
      .slice(0, 7);
  }, [dynamicAutocompleteWords, wordPrefix]);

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

  const installedCustomOrZipLibs = useMemo(
    () => state.libraries.filter((l) => l.installed && (l.isCustomCreated || (l.files && l.files.length > 0))),
    [state.libraries]
  );

  const installedBuiltinLibs = useMemo(
    () => state.libraries.filter((l) => l.installed && !l.isCustomCreated && (!l.files || l.files.length === 0)),
    [state.libraries]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--syntax-editor-bg)] overflow-hidden">
      {/* Arduino IDE 2.x Classic Toolbar Strip (Verify ✓, Upload ➔, Board + USB, Sketchbook Folder Toggle) */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)]">
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Verify (Check ✓) round Arduino button */}
          <button
            type="button"
            onClick={() => verifyCode()}
            disabled={state.hardware.isBusy}
            title={isMs ? 'Semak / Verify Kod (Arduino IDE)' : 'Verify / Compile Sketch'}
            className="h-7 w-7 rounded-full bg-[#00979D] hover:bg-[#007f85] disabled:opacity-50 text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer shrink-0"
          >
            {state.hardware.isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-4 h-4 stroke-[2.5]" />
            )}
          </button>

          {/* Upload (ArrowRight ➔) round Arduino button */}
          <button
            type="button"
            onClick={() => void runVerifyCompileAndUpload()}
            disabled={state.hardware.isBusy}
            title={
              isMs
                ? 'Semak, Compile & Muat Naik ke Board (USB)'
                : 'Verify, Compile & Upload to Board'
            }
            className="h-7 w-7 rounded-full border border-[#00979D]/60 bg-[#00979D]/12 hover:bg-[#00979D] text-[#00979D] hover:text-white disabled:opacity-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {state.hardware.isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            )}
          </button>

          {/* Board & Port quick status */}
          <button
            type="button"
            onClick={() => setShowHardwareUpload(true)}
            title={isMs ? 'Pilih Board & Port USB' : 'Select Board & USB Port'}
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] hover:border-[#00979D]/60 flex items-center gap-1.5 text-[11px] min-w-0 max-w-[230px] cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
            <span className="font-semibold truncate">{selectedBoard.name}</span>
            {selectedUsbLabel && (
              <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-mono-code text-emerald-500 shrink-0">
                <Usb className="w-3 h-3" />
                {selectedUsbLabel}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowIdeExplorer((v) => !v)}
            title={
              isMs
                ? 'Panel Sketsa & Folder Libraries'
                : 'Toggle Sketchbook & Libraries Folder'
            }
            className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
              showIdeExplorer
                ? 'bg-[#00979D] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {isMs ? 'Folder & Lib' : 'Files & Libs'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('LIBRARIES')}
            title={
              isMs
                ? 'Urus Library (.zip & Buat Sendiri)'
                : 'Library Manager (.zip & Custom)'
            }
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] hover:border-[#00979D]/60 text-slate-600 dark:text-slate-300 hover:text-[#00979D] flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#00979D]" />
            <span className="hidden sm:inline">Libraries</span>
          </button>
        </div>
      </div>

      {/* File Tabs + Undo/Redo/Format/Lines/Find */}
      <div className="shrink-0 flex items-center gap-1 px-2 py-0.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)]">
        <div
          onWheel={(e) => {
            const el = e.currentTarget;
            if (el.scrollWidth <= el.clientWidth + 2) return;
            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (delta !== 0) {
              el.scrollLeft += delta;
            }
          }}
          className="flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto no-scrollbar"
        >
          {state.files.map((tab, idx) => {
            const selected = idx === state.activeFileIndex;
            const isEditing = editingTabIdx === idx;
            const isMismatchedMain = idx === 0 && hasMainFileMismatch;
            return (
              <div
                key={`${tab.name}_${idx}`}
                className={`h-7 px-2.5 flex items-center gap-1.5 text-xs font-mono-code shrink-0 cursor-pointer border-x border-t-2 transition-colors ${
                  selected
                    ? 'bg-[var(--syntax-editor-bg)] border-x-[var(--ide-border-subtle)] border-t-[#00979D] text-[#00979D] font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                onClick={() => {
                  if (!isEditing) selectFileTab(idx);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTabIdx(idx);
                  setEditingTabName(tab.name);
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isMismatchedMain ? '#f59e0b' : fileBadgeColor(tab.name),
                  }}
                />
                {isEditing ? (
                  <input
                    type="text"
                    autoFocus
                    value={editingTabName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setEditingTabName(e.target.value)}
                    onBlur={() => {
                      if (editingTabName.trim() && editingTabName.trim() !== tab.name) {
                        renameSketchFile(idx, editingTabName);
                      }
                      setEditingTabIdx(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (editingTabName.trim() && editingTabName.trim() !== tab.name) {
                          renameSketchFile(idx, editingTabName);
                        }
                        setEditingTabIdx(null);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingTabIdx(null);
                      }
                    }}
                    className="w-32 h-5 px-1 rounded border border-[#00979D] bg-[var(--ide-editor-bg)] text-xs font-mono-code text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                ) : (
                  <>
                    <span className={isMismatchedMain ? 'text-amber-500' : ''}>{tab.name}</span>
                    {selected && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTabIdx(idx);
                          setEditingTabName(tab.name);
                        }}
                        title={isMs ? 'Namakan semula fail tab' : 'Rename file tab'}
                        className="opacity-70 hover:opacity-100 hover:text-amber-500 cursor-pointer"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </>
                )}
                {!tab.name.toLowerCase().endsWith('.ino') && state.files.length > 1 && !isEditing && (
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
            className="h-7 px-2 rounded text-xs text-[#00979D] hover:bg-[#00979D]/10 flex items-center gap-1 shrink-0 cursor-pointer"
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
          className="h-7 w-7 rounded flex items-center justify-center text-slate-500 disabled:opacity-35 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 shrink-0 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={redoStackRef.current.length === 0}
          title={t.redo}
          className="h-7 w-7 rounded flex items-center justify-center text-slate-500 disabled:opacity-35 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 shrink-0 cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleFormatCode}
          title={
            state.lang === 'ms'
              ? 'Auto Format Kod (Ctrl+T / Shift+Alt+F)'
              : 'Auto Format (Ctrl+T / Shift+Alt+F)'
          }
          className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
            formatBadge
              ? 'bg-emerald-500/20 text-emerald-500'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <AlignLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {formatBadge
              ? state.lang === 'ms'
                ? 'Diformat'
                : 'Formatted'
              : state.lang === 'ms'
              ? 'Format'
              : 'Format'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowLineNumbers((prev) => {
              const next = !prev;
              try {
                localStorage.setItem('arduinosim_line_numbers', String(next));
              } catch {
                // ignore storage errors
              }
              return next;
            });
          }}
          title={
            state.lang === 'ms'
              ? showLineNumbers
                ? 'Sembunyikan Nombor Baris'
                : 'Paparkan Nombor Baris'
              : showLineNumbers
              ? 'Hide Line Numbers'
              : 'Show Line Numbers'
          }
          aria-pressed={showLineNumbers}
          className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
            showLineNumbers
              ? 'bg-[#00979D]/15 text-[#00979D]'
              : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <ListOrdered className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">
            {state.lang === 'ms' ? 'Baris' : 'Lines'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowFindBar((v) => {
              const next = !v;
              if (next) {
                window.requestAnimationFrame(() => {
                  findInputRef.current?.focus();
                  findInputRef.current?.select();
                });
              }
              return next;
            });
          }}
          title={`${t.findReplace} (Ctrl+F / Ctrl+H)`}
          className={`h-7 w-7 rounded flex items-center justify-center shrink-0 cursor-pointer ${
            showFindBar
              ? 'bg-[#00979D]/15 text-[#00979D]'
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
            className="h-7 px-3 rounded bg-[#00979D] hover:bg-[#007f85] text-white font-semibold cursor-pointer"
          >
            {t.create}
          </button>
        </form>
      )}

      {/* Find & Replace Bar */}
      {showFindBar && (
        <div className="shrink-0 px-2.5 py-1.5 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowReplaceRow((v) => !v)}
              title={isMs ? 'Tunjuk / Sembunyi Ganti' : 'Toggle Replace (Ctrl+H)'}
              className={`h-7 w-7 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                showReplaceRow
                  ? 'bg-[#00979D]/15 border-[#00979D]/50 text-[#00979D]'
                  : 'border-[var(--ide-border-subtle)] text-slate-500 hover:text-slate-200'
              }`}
            >
              <Replace className="w-3.5 h-3.5" />
            </button>

            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setActiveMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setShowFindBar(false);
                  textareaRef.current?.focus();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  navigateMatch(e.shiftKey ? -1 : 1);
                }
              }}
              placeholder={t.findPlaceholder}
              className="flex-1 min-w-32 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code focus:outline-none focus:border-[#00979D]"
            />

            <span className="px-2 py-0.5 rounded bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] font-mono-code text-[11px] tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
              {findQuery
                ? findMatches.length > 0
                  ? `${activeMatchIdx + 1}/${findMatches.length}`
                  : '0/0'
                : '0/0'}
            </span>

            <button
              type="button"
              onClick={() => setFindCaseSensitive((v) => !v)}
              title={isMs ? 'Peka huruf besar/kecil' : 'Match case'}
              className={`h-7 px-2 rounded border font-mono-code font-bold cursor-pointer shrink-0 ${
                findCaseSensitive
                  ? 'bg-[#00979D] border-[#00979D] text-white'
                  : 'border-[var(--ide-border-subtle)] text-slate-500 hover:text-slate-200'
              }`}
            >
              Aa
            </button>

            <button
              type="button"
              disabled={findMatches.length === 0}
              onClick={() => navigateMatch(-1)}
              title={isMs ? 'Padanan Sebelumnya (Shift+Enter)' : 'Previous match (Shift+Enter)'}
              className="h-7 w-7 rounded border border-[var(--ide-border-subtle)] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={findMatches.length === 0}
              onClick={() => navigateMatch(1)}
              title={isMs ? 'Padanan Seterusnya (Enter)' : 'Next match (Enter)'}
              className="h-7 w-7 rounded border border-[var(--ide-border-subtle)] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowFindBar(false);
                textareaRef.current?.focus();
              }}
              title={`${t.close} (Esc)`}
              className="h-7 w-7 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {showReplaceRow && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setShowFindBar(false);
                    textareaRef.current?.focus();
                  }
                }}
                placeholder={t.replacePlaceholder}
                className="flex-1 min-w-32 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code focus:outline-none focus:border-[#00979D]"
              />
              <button
                type="button"
                disabled={findMatches.length === 0}
                onClick={() => {
                  if (!findQuery || findMatches.length === 0) return;
                  const targetMatch = findMatches[activeMatchIdx] ?? findMatches[0];
                  const next =
                    code.slice(0, targetMatch.start) +
                    replaceQuery +
                    code.slice(targetMatch.end);
                  applyCodeUpdate(next, targetMatch.start + replaceQuery.length);
                }}
                className="h-7 px-2.5 rounded bg-slate-200/70 dark:bg-slate-800/70 disabled:opacity-40 font-semibold cursor-pointer"
              >
                {t.replaceOne}
              </button>
              <button
                type="button"
                disabled={findMatches.length === 0}
                onClick={() => {
                  if (!findQuery || findMatches.length === 0) return;
                  let rebuilt = '';
                  let last = 0;
                  for (const m of findMatches) {
                    rebuilt += code.slice(last, m.start) + replaceQuery;
                    last = m.end;
                  }
                  rebuilt += code.slice(last);
                  applyCodeUpdate(rebuilt);
                }}
                className="h-7 px-2.5 rounded bg-[#00979D] hover:bg-[#007f85] disabled:opacity-40 text-white font-semibold cursor-pointer"
              >
                {t.replaceAll}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Sketch File Name Mismatch Warning */}
      {hasMainFileMismatch && (
        <div className="shrink-0 w-full px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/35 text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
            <span className="truncate font-mono-code">
              {isMs
                ? `Amaran: Tab pertama ("${mainFile?.name}") berbeza daripada nama folder ("${expectedMainFileName}"). Fail utama sketch mesti mengikut nama folder.`
                : `Warning: First tab ("${mainFile?.name}") differs from folder name ("${expectedMainFileName}"). Main sketch file must match the folder name.`}
            </span>
          </div>
          <button
            type="button"
            onClick={syncMainFileWithFolder}
            className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] shrink-0 cursor-pointer"
          >
            {isMs ? `Betulkan → ${expectedMainFileName}` : `Rename to ${expectedMainFileName}`}
          </button>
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

      {/* Workspace Row: Optional Sketchbook/Libraries Sidebar + Line Gutter + Highlight Overlay + Textarea */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {showIdeExplorer && (
          <aside className="w-52 sm:w-56 shrink-0 bg-[var(--ide-panel-surface)] border-r border-[var(--ide-border-subtle)] flex flex-col overflow-y-auto text-xs">
            <div className="px-2.5 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[10px] text-slate-400">
                {isMs ? 'Ruang Kerja Arduino' : 'Arduino Workspace'}
              </span>
              <button
                type="button"
                onClick={() => setShowIdeExplorer(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Active Sketch Folder */}
            <div className="p-2 space-y-1 border-b border-[var(--ide-border-subtle)]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span className="flex items-center gap-1.5 truncate">
                  <FolderOpen className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
                  <span className="truncate">{state.sketchName}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddFile(true)}
                  title={t.addFile}
                  className="text-[#00979D] hover:text-teal-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="pl-2 space-y-0.5">
                {state.files.map((f, idx) => (
                  <button
                    key={`${f.name}-${idx}`}
                    type="button"
                    onClick={() => selectFileTab(idx)}
                    className={`w-full px-2 py-1 rounded flex items-center gap-1.5 font-mono-code text-[11px] text-left cursor-pointer ${
                      idx === state.activeFileIndex
                        ? 'bg-[#00979D]/20 text-[#00979D] font-semibold'
                        : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                    }`}
                  >
                    <FileCode2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Shared Folder Libraries (.zip + Custom Built) */}
            <div className="p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  libraries/ ({installedCustomOrZipLibs.length + installedBuiltinLibs.length})
                </span>
                <button
                  type="button"
                  onClick={() => setActiveModal('LIBRARIES')}
                  title={isMs ? 'Import .ZIP / Buat Library' : 'Import .ZIP / Create Library'}
                  className="text-[#00979D] hover:text-teal-300 flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                  <span>{isMs ? 'Urus' : 'Manage'}</span>
                </button>
              </div>

              {installedCustomOrZipLibs.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] text-amber-400 font-semibold">
                    {isMs ? 'Tersuai / .ZIP (Folder Sama)' : 'Custom / .ZIP (Shared Folder)'}
                  </div>
                  {installedCustomOrZipLibs.map((lib) => {
                    const primaryHeader = lib.headers[0] ?? `${lib.name}.h`;
                    return (
                      <div
                        key={lib.id}
                        className="p-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)]/50 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-[11px] truncate">{lib.name}</span>
                          <button
                            type="button"
                            onClick={() => insertIncludeHeader(primaryHeader)}
                            className="px-1.5 py-0.5 rounded bg-[#00979D]/20 hover:bg-[#00979D] text-[#00979D] hover:text-white text-[9px] font-mono-code cursor-pointer shrink-0"
                            title={`#include <${primaryHeader}>`}
                          >
                            +#include
                          </button>
                        </div>
                        {lib.files && lib.files.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {lib.files
                              .filter((lf) => /\.(h|hpp|cpp|c)$/i.test(lf.name))
                              .map((lf) => (
                                <span
                                  key={lf.name}
                                  className="text-[9px] font-mono-code text-slate-400"
                                >
                                  {lf.name}
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-0.5">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isMs ? 'Library Terbina / GFX' : 'Built-in / GFX Libraries'}
                </div>
                {installedBuiltinLibs.map((lib) => {
                  const primaryHeader = lib.headers[0];
                  return (
                    <div
                      key={lib.id}
                      className="flex items-center justify-between gap-1 px-1.5 py-1 rounded hover:bg-slate-800/35"
                    >
                      <span className="truncate text-[11px] text-slate-300">{lib.name}</span>
                      {primaryHeader && (
                        <button
                          type="button"
                          onClick={() => insertIncludeHeader(primaryHeader)}
                          className="text-[9px] font-mono-code text-[#00979D] hover:underline shrink-0 cursor-pointer"
                        >
                          +#include
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        )}

        {/* Gutter */}
        {showLineNumbers && (
          <div
            ref={gutterRef}
            className="w-12 shrink-0 bg-[var(--syntax-gutter-bg)] border-r border-[var(--ide-border-subtle)] py-2 select-none overflow-hidden font-mono-code"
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
                      ? 'bg-[#00979D]/25 text-[#00979D] font-bold'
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
                      className="p-0.5 hover:text-[#00979D] cursor-pointer"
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
        )}

        {/* Highlight Backdrop + Editable Textarea */}
        <div className="relative flex-1 min-w-0 h-full overflow-hidden">
          <div
            ref={overlayRef}
            aria-hidden="true"
            className="absolute inset-0 py-2 px-3 font-mono-code whitespace-pre pointer-events-none overflow-hidden text-[var(--syntax-editor-text)]"
            style={{
              fontSize: `${state.fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
            }}
          >
            {lines.map((_, idx) => {
              const ln = idx + 1;
              const isHiddenBody = hiddenLinesSet.has(ln);
              const isSim = state.activeSimLine === ln;
              const isErr = errorLineSet.has(ln);
              const spans = highlightedLines[idx] ?? [];
              return (
                <div
                  key={ln}
                  style={{ height: `${lineHeightPx}px` }}
                  className={`${
                    isSim
                      ? 'bg-[#00979D]/12 -mx-3 px-3'
                      : isErr
                      ? 'bg-rose-500/12 -mx-3 px-3'
                      : ''
                  } ${isHiddenBody ? 'opacity-35' : ''}`}
                >
                  {spans.length === 0
                    ? ' '
                    : spans.map((sp, sIdx) => (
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
              const ta = e.currentTarget;
              const start = ta.selectionStart;
              const end = ta.selectionEnd;

              if (e.key === 'Tab') {
                e.preventDefault();
                const next = `${code.slice(0, start)}  ${code.slice(end)}`;
                applyCodeUpdate(next, start + 2);
                return;
              }

              // Arduino IDE Smart Auto-Indent on Enter
              if (e.key === 'Enter' && start === end) {
                e.preventDefault();
                const lineStart = code.lastIndexOf('\n', start - 1) + 1;
                const currentLineText = code.slice(lineStart, start);
                const indentMatch = currentLineText.match(/^(\s*)/);
                const baseIndent = indentMatch ? indentMatch[1] : '';
                const prevNonSpace = currentLineText.trimEnd().slice(-1);
                const nextChar = code.slice(start).trimStart()[0];

                if (prevNonSpace === '{' && nextChar === '}') {
                  const insert = `\n${baseIndent}  \n${baseIndent}`;
                  const next = `${code.slice(0, start)}${insert}${code.slice(end)}`;
                  applyCodeUpdate(next, start + 1 + baseIndent.length + 2);
                  return;
                }
                const extra = prevNonSpace === '{' || (isPython && prevNonSpace === ':') ? '  ' : '';
                const insert = `\n${baseIndent}${extra}`;
                const next = `${code.slice(0, start)}${insert}${code.slice(end)}`;
                applyCodeUpdate(next, start + insert.length);
              }
            }}
            onScroll={syncScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="relative z-10 w-full h-full py-2 px-3 bg-transparent text-transparent caret-[var(--syntax-editor-caret)] font-mono-code whitespace-pre resize-none focus:outline-none overflow-auto selection:bg-[#00979D]/25"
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
              className="px-2 py-0.5 rounded bg-[#00979D]/20 hover:bg-[#00979D]/35 text-[#00979D] dark:text-teal-300 font-mono-code shrink-0 cursor-pointer"
            >
              {sugg}
            </button>
          ))}
        </div>
      )}

      {/* Instant Hardware & Wiring Detection Strip */}
      <div className="shrink-0 bg-[var(--ide-panel-surface)] border-t border-[var(--ide-border-subtle)] text-xs">
        <div className="px-2.5 py-1 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowHardwareInspector((v) => !v)}
            className="flex items-center gap-1.5 min-w-0 text-left hover:text-[#00979D] cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5 text-[#00979D] shrink-0" />
            <span className="font-semibold truncate text-[11px]">
              {codeAnalysis.recommendedBoard.boardName}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-600 dark:text-slate-300 shrink-0">
              {codeAnalysis.components.length}{' '}
              {state.lang === 'ms' ? 'komponen' : 'parts'} · {codeAnalysis.wiringSteps.length}{' '}
              {state.lang === 'ms' ? 'wayar' : 'wires'}
            </span>
            {showHardwareInspector ? (
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            ) : (
              <ChevronRight className="w-3 h-3 shrink-0 opacity-70" />
            )}
          </button>

          <button
            type="button"
            onClick={() => applyDetectedHardware(true)}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#00979D] hover:bg-[#007f85] text-white text-[10px] font-semibold cursor-pointer"
            title={
              state.lang === 'ms'
                ? 'Tukar board & bina litar automatik mengikut kod'
                : 'Switch board & build circuit automatically from code'
            }
          >
            <Wand2 className="w-3 h-3" />
            <span>{state.lang === 'ms' ? 'Bina Litar' : 'Build Circuit'}</span>
          </button>
        </div>

        {showHardwareInspector && (
          <div className="px-3 pb-2 pt-1.5 border-t border-[var(--ide-border-subtle)] max-h-44 overflow-y-auto space-y-2 bg-slate-950/30">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">
                {state.lang === 'ms' ? 'Board Dikesan:' : 'Detected Board:'}{' '}
                <strong className="text-[#00979D]">{codeAnalysis.recommendedBoard.boardName}</strong>
              </span>
              <span className="text-[10px] text-slate-400">
                {state.lang === 'ms'
                  ? codeAnalysis.recommendedBoard.reasonMs
                  : codeAnalysis.recommendedBoard.reasonEn}
              </span>
            </div>

            {codeAnalysis.components.length === 0 ? (
              <div className="text-[11px] text-slate-400">
                {state.lang === 'ms'
                  ? 'Taip atau tampal kod baru (contoh: DHT, OLED, TFT, LCD, Servo, LED, tone) untuk mengesan komponen & sambungan secara automatik.'
                  : 'Type or paste code (e.g., DHT, OLED, TFT, LCD, Servo, LED, tone) to detect components and wiring automatically.'}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {codeAnalysis.components.map((c) => (
                    <span
                      key={c.defId}
                      className="px-2 py-0.5 rounded bg-[#00979D]/15 border border-[#00979D]/30 text-[#00979D] dark:text-teal-300 text-[10px] font-semibold"
                    >
                      {c.name}
                      {c.count > 1 ? ` ×${c.count}` : ''}
                    </span>
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Cable className="w-3 h-3" />
                    <span>{state.lang === 'ms' ? 'Panduan Sambungan Wayar' : 'Pin Wiring Guide'}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {codeAnalysis.wiringSteps.map((w, idx) => (
                      <div
                        key={`${w.componentDefId}-${w.componentPin}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-900/50 border border-slate-800/70 text-[10px] font-mono-code"
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: w.wireColor }}
                          />
                          <span className="truncate text-slate-200">
                            {w.componentName.split(' ')[0]}.{w.componentPin}
                          </span>
                        </span>
                        <span className="text-teal-400 shrink-0 font-semibold">
                          → {w.boardPin}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Status Footer */}
      <div className="shrink-0 px-3 py-1 bg-[var(--ide-header-surface)] border-t border-[var(--ide-border-subtle)] flex items-center justify-between text-[11px] font-mono-code text-slate-500">
        <span>
          {t.lineLabel} {cursorLine}, {t.colLabel} {cursorCol} · {isPython ? 'MicroPython' : 'Arduino C++'}
        </span>
        <span
          className={
            state.hasUnsaved
              ? 'text-amber-500 font-semibold'
              : state.autoSaveEnabled
              ? 'text-emerald-500'
              : 'text-slate-400'
          }
        >
          {state.hasUnsaved
            ? t.unsaved
            : !state.autoSaveEnabled
            ? isMs
              ? 'Auto-simpan: Mati'
              : 'Auto-save: Off'
            : state.lastSavedAt
            ? `${t.autoSaved} · ${new Date(state.lastSavedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}`
            : activeFile?.name ?? ''}
        </span>
      </div>
    </div>
  );
};
