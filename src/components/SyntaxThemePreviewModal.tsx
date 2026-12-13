import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  Check,
  Columns2,
  Eye,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import {
  resolveBaseThemeColors,
  SYNTAX_THEME_OPTIONS,
  type CustomThemeTokenKey,
  type SyntaxThemeId,
} from '../types/models';
import {
  highlightCodeLinesWithPrism,
  type HighlightTokenType,
} from './arduinoCppHighlighter';
import { formatArduinoCode } from './arduinoCodeFormatter';

type SampleMode = 'CPP_SAMPLE' | 'CURRENT_FILE' | 'PY_SAMPLE' | 'CUSTOM';

const CPP_TEST_SAMPLE = `#include <Wire.h>
#include <Adafruit_SSD1306.h>
#define LED_PIN 13
#define OLED_ADDR 0x3C

/* Multi-line test sample for
   syntax highlighting & indentation */
class SensorNode {
public:
  uint16_t threshold = 512;
  bool ready = true;

  void begin(long baud) {
    Serial.begin(baud);
    pinMode(LED_PIN, OUTPUT);
  }
};

SensorNode node;
Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  node.begin(115200);
  if (display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    display.println("MicroControlSim Ready");
    digitalWrite(LED_PIN, HIGH);
  }
}

void loop() {
  int raw = analogRead(A0);
  for (int i = 0; i < 3; i++) {
    raw += (raw > node.threshold) ? 1 : 0;
  }
  delay(250);
}`;

const PY_TEST_SAMPLE = `# MicroPython ESP32 Syntax Preview
from machine import Pin, PWM, ADC
import time

LED_PIN = 2
led = Pin(LED_PIN, Pin.OUT)
adc = ADC(Pin(34))
pwm = PWM(Pin(5), freq=5000, duty=512)

def read_sensor(samples=4):
    total = 0
    for idx in range(samples):
        total += adc.read()
        time.sleep_ms(20)
    return total // samples

while True:
    val = read_sensor()
    led.value(1 if val > 2048 else 0)
    print("ADC:", val)
    time.sleep_ms(250)`;

const THEME_TAGLINES: Record<SyntaxThemeId, { en: string; ms: string }> = {
  DEFAULT: { en: 'Matches IDE theme', ms: 'Ikut tema IDE' },
  MONOKAI: { en: 'Classic warm contrast', ms: 'Kontras hangat klasik' },
  DRACULA: { en: 'Vibrant neon dark', ms: 'Gelap neon terang' },
  SOLARIZED_DARK: { en: 'Balanced teal dark', ms: 'Gelap redup mata' },
  SOLARIZED_LIGHT: { en: 'Warm paper daylight', ms: 'Kertas hangat cerah' },
  NORD: { en: 'Cool arctic slate', ms: 'Kelabu artik sejuk' },
  ONE_DARK: { en: 'Crisp studio dark', ms: 'Gelap studio seimbang' },
};

const INSPECTED_TOKENS: Array<{
  varKey: CustomThemeTokenKey;
  labelEn: string;
  labelMs: string;
}> = [
  { varKey: '--prism-keyword', labelEn: 'Keyword', labelMs: 'Kata Kunci' },
  { varKey: '--prism-type', labelEn: 'Type', labelMs: 'Jenis' },
  { varKey: '--prism-function', labelEn: 'Function', labelMs: 'Fungsi' },
  { varKey: '--prism-constant', labelEn: 'Constant', labelMs: 'Pemalar' },
  { varKey: '--prism-macro', labelEn: 'Macro', labelMs: 'Makro' },
  { varKey: '--prism-string', labelEn: 'String', labelMs: 'Rentetan' },
  { varKey: '--prism-number', labelEn: 'Number', labelMs: 'Nombor' },
  { varKey: '--prism-comment', labelEn: 'Comment', labelMs: 'Komen' },
  { varKey: '--prism-operator', labelEn: 'Operator', labelMs: 'Operator' },
];

function tokenClassName(type: HighlightTokenType): string {
  switch (type) {
    case 'keyword':
      return 'text-[var(--prism-keyword)]';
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
    default:
      return '';
  }
}

interface PreviewCodeBlockProps {
  themeId: SyntaxThemeId;
  codeText: string;
  isPython: boolean;
  label: string;
  badge?: string;
}

const PreviewCodeBlock: React.FC<PreviewCodeBlockProps> = ({
  themeId,
  codeText,
  isPython,
  label,
  badge,
}) => {
  const highlightedLines = useMemo(
    () => highlightCodeLinesWithPrism(codeText, isPython),
    [codeText, isPython]
  );

  return (
    <div
      data-syntax-theme={themeId}
      className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--syntax-editor-bg)] text-[var(--syntax-editor-text)] overflow-hidden flex flex-col min-h-0"
    >
      <div className="shrink-0 px-3 py-1.5 border-b border-[var(--ide-border-subtle)] bg-[var(--syntax-gutter-bg)] flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-[var(--syntax-editor-text)] truncate">{label}</span>
        {badge && (
          <span className="px-1.5 py-0.5 rounded bg-[var(--ide-accent)]/15 text-[var(--syntax-editor-text)] font-mono-code text-[10px] font-semibold shrink-0 whitespace-nowrap">
            {badge}
          </span>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-auto font-mono-code text-[12px] leading-[20px]">
        <div className="min-w-full w-max flex">
          <div className="shrink-0 py-2.5 px-2.5 bg-[var(--syntax-gutter-bg)] border-r border-[var(--ide-border-subtle)]/70 text-slate-500 select-none text-right tabular-nums">
            {highlightedLines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <div className="py-2.5 px-3 whitespace-pre flex-1">
            {highlightedLines.map((spans, lineIdx) => (
              <div key={lineIdx} className="min-h-[20px]">
                {spans.length === 0
                  ? ' '
                  : spans.map((sp, spIdx) => (
                      <span key={spIdx} className={tokenClassName(sp.type)}>
                        {sp.text}
                      </span>
                    ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SyntaxThemePreviewModal: React.FC = () => {
  const {
    state,
    t,
    setSyntaxTheme,
    setShowSyntaxThemePreview,
    setShowThemeCustomizer,
    resetCustomThemeColors,
  } = useIde();

  const isMs = state.lang === 'ms';
  const activeFile = state.files[state.activeFileIndex] ?? state.files[0];
  const activeFileIsPy = Boolean(activeFile?.name.toLowerCase().endsWith('.py'));

  const [selectedThemeId, setSelectedThemeId] = useState<SyntaxThemeId>(state.syntaxTheme);
  const [hoveredThemeId, setHoveredThemeId] = useState<SyntaxThemeId | null>(null);
  const [liveApplyToEditor, setLiveApplyToEditor] = useState(true);
  const [sampleMode, setSampleMode] = useState<SampleMode>('CPP_SAMPLE');
  const [customSnippet, setCustomSnippet] = useState(
    'void setup(){pinMode(13,OUTPUT);if(analogRead(A0)>512){Serial.println("High");}else{Serial.println("Low");}}'
  );
  const [compareSideBySide, setCompareSideBySide] = useState(false);

  const initialThemeRef = useRef<SyntaxThemeId>(state.syntaxTheme);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (state.showSyntaxThemePreview && !wasOpenRef.current) {
      initialThemeRef.current = state.syntaxTheme;
      setSelectedThemeId(state.syntaxTheme);
      setHoveredThemeId(null);
    }
    wasOpenRef.current = state.showSyntaxThemePreview;
  }, [state.showSyntaxThemePreview, state.syntaxTheme]);

  const previewThemeId = hoveredThemeId ?? selectedThemeId;

  useEffect(() => {
    if (!state.showSyntaxThemePreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingCustom =
        target &&
        (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') &&
        sampleMode === 'CUSTOM';

      if (e.key === 'Escape') {
        e.preventDefault();
        setShowSyntaxThemePreview(false);
        return;
      }

      if (isEditingCustom) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = SYNTAX_THEME_OPTIONS.findIndex((o) => o.id === selectedThemeId);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          (curIdx + step + SYNTAX_THEME_OPTIONS.length) % SYNTAX_THEME_OPTIONS.length;
        const nextId = SYNTAX_THEME_OPTIONS[nextIdx].id;
        setHoveredThemeId(null);
        setSelectedThemeId(nextId);
        if (liveApplyToEditor) {
          setSyntaxTheme(nextId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    liveApplyToEditor,
    sampleMode,
    selectedThemeId,
    setShowSyntaxThemePreview,
    setSyntaxTheme,
    state.showSyntaxThemePreview,
  ]);

  const previewMeta = useMemo(
    () =>
      SYNTAX_THEME_OPTIONS.find((opt) => opt.id === previewThemeId) ??
      SYNTAX_THEME_OPTIONS[0],
    [previewThemeId]
  );

  const baselineMeta = useMemo(
    () =>
      SYNTAX_THEME_OPTIONS.find((opt) => opt.id === initialThemeRef.current) ??
      SYNTAX_THEME_OPTIONS[0],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.showSyntaxThemePreview]
  );

  const previewColors = useMemo(
    () => resolveBaseThemeColors(state.theme, previewThemeId),
    [state.theme, previewThemeId]
  );

  const customOverrideCount = useMemo(
    () => Object.keys(state.customThemeColors).length,
    [state.customThemeColors]
  );

  if (!state.showSyntaxThemePreview) return null;

  const { previewCode, previewIsPython, previewFilename } = (() => {
    switch (sampleMode) {
      case 'CURRENT_FILE':
        return {
          previewCode: activeFile?.content || CPP_TEST_SAMPLE,
          previewIsPython: activeFileIsPy,
          previewFilename: activeFile?.name || 'sketch.ino',
        };
      case 'PY_SAMPLE':
        return {
          previewCode: PY_TEST_SAMPLE,
          previewIsPython: true,
          previewFilename: 'main.py',
        };
      case 'CUSTOM':
        return {
          previewCode: customSnippet || '// Paste C++ or Arduino snippet',
          previewIsPython: false,
          previewFilename: 'sandbox.ino',
        };
      default:
        return {
          previewCode: CPP_TEST_SAMPLE,
          previewIsPython: false,
          previewFilename: 'sample_sketch.ino',
        };
    }
  })();

  const handleSelectScheme = (id: SyntaxThemeId) => {
    setHoveredThemeId(null);
    setSelectedThemeId(id);
    if (liveApplyToEditor) {
      setSyntaxTheme(id);
    }
  };

  const handleRevertAndClose = () => {
    setSyntaxTheme(initialThemeRef.current);
    setShowSyntaxThemePreview(false);
  };

  const handleApplyAndClose = () => {
    setSyntaxTheme(selectedThemeId);
    setShowSyntaxThemePreview(false);
  };

  const hasChangedFromInitial = selectedThemeId !== initialThemeRef.current;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
      onClick={() => setShowSyntaxThemePreview(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="syntax-theme-preview-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Eye className="w-5 h-5 text-[var(--ide-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 id="syntax-theme-preview-title" className="font-bold text-base truncate">
                {isMs
                  ? 'Penguji & Pratonton Tema Sintaks'
                  : 'Syntax Highlighting Theme Previewer'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isMs
                  ? 'Hover atau tekan kekunci anak panah untuk menguji skema warna sintaks dengan segera.'
                  : 'Hover, click, or press Up/Down arrows to test and preview syntax color schemes instantly.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] font-semibold cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={liveApplyToEditor}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setLiveApplyToEditor(checked);
                  if (checked) setSyntaxTheme(selectedThemeId);
                }}
                className="w-3.5 h-3.5 accent-teal-500 cursor-pointer"
              />
              <span>{isMs ? 'Kemas Kini Editor Langsung' : 'Live Sync Editor'}</span>
            </label>

            <button
              type="button"
              onClick={() => setShowSyntaxThemePreview(false)}
              title={t.close}
              aria-label={t.close}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Notice if custom theme overrides are masking presets in the background IDE */}
        {customOverrideCount > 0 && (
          <div className="shrink-0 px-4 py-2 border-b border-[var(--ide-border-subtle)] bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-amber-600 dark:text-amber-300 font-medium">
              {isMs
                ? `${customOverrideCount} warna tersuai aktif dalam penyesuai tema dan akan mengatasi pratonton pada editor utama.`
                : `${customOverrideCount} custom token overrides are active and override preset colors in the main editor.`}
            </span>
            <button
              type="button"
              onClick={() => resetCustomThemeColors('SYNTAX')}
              className="min-h-7 px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-200 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
            >
              {isMs ? 'Kosongkan Override Sintaks' : 'Clear Syntax Overrides'}
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Selector List */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/50 overflow-y-auto p-3 space-y-1.5 max-h-[34dvh] lg:max-h-none">
            <div className="px-1 pb-1 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>{isMs ? 'Skema Warna Tersedia' : 'Available Schemes'}</span>
              <span className="font-mono-code tabular-nums">
                {SYNTAX_THEME_OPTIONS.length}
              </span>
            </div>

            {SYNTAX_THEME_OPTIONS.map((opt) => {
              const isSelected = selectedThemeId === opt.id;
              const isPreviewing = previewThemeId === opt.id;
              const isCurrentlyApplied = state.syntaxTheme === opt.id;
              const tagline = THEME_TAGLINES[opt.id];

              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  onMouseEnter={() => setHoveredThemeId(opt.id)}
                  onMouseLeave={() => setHoveredThemeId(null)}
                  onFocus={() => setHoveredThemeId(opt.id)}
                  onBlur={() => setHoveredThemeId(null)}
                  onClick={() => handleSelectScheme(opt.id)}
                  className={`w-full text-left rounded-xl border p-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[var(--ide-accent)] ring-1 ring-[var(--ide-accent)]/40 bg-[var(--ide-accent)]/10'
                      : isPreviewing
                      ? 'border-[var(--ide-accent)]/60 bg-[var(--ide-panel-surface)]'
                      : 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {isMs ? opt.labelMs : opt.labelEn}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                        {isMs ? tagline.ms : tagline.en}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isCurrentlyApplied && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--ide-accent)]/15 text-[var(--ide-accent)] text-[10px] font-semibold whitespace-nowrap">
                          {isMs ? 'Aktif' : 'Active'}
                        </span>
                      )}
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-[var(--ide-accent)] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Token color bar preview scoped via data-syntax-theme */}
                  <div
                    data-syntax-theme={opt.id}
                    className="mt-2 rounded-lg border border-slate-500/25 bg-[var(--syntax-editor-bg)] px-2 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="font-mono-code text-[10px] truncate text-[var(--syntax-editor-text)]">
                      <span className="text-[var(--prism-keyword)] font-semibold">if </span>
                      <span className="text-[var(--prism-operator)]">(</span>
                      <span className="text-[var(--prism-function)]">read</span>
                      <span className="text-[var(--prism-operator)]">()) </span>
                      <span className="text-[var(--prism-string)]">&quot;ok&quot;</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[var(--prism-keyword)]" />
                      <span className="w-2.5 h-2.5 rounded-sm bg-[var(--prism-type)]" />
                      <span className="w-2.5 h-2.5 rounded-sm bg-[var(--prism-function)]" />
                      <span className="w-2.5 h-2.5 rounded-sm bg-[var(--prism-string)]" />
                      <span className="w-2.5 h-2.5 rounded-sm bg-[var(--prism-number)]" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Live Preview Stage */}
          <div className="lg:col-span-8 flex flex-col min-h-0 overflow-hidden p-3 sm:p-4 gap-3 bg-[var(--ide-panel-surface)]">
            {/* Controls & Sample Switcher */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[11px] font-semibold">
                {(
                  [
                    { id: 'CPP_SAMPLE', labelEn: 'C++ Sample', labelMs: 'Sampel C++' },
                    { id: 'CURRENT_FILE', labelEn: 'Active Sketch', labelMs: 'Kod Semasa' },
                    { id: 'PY_SAMPLE', labelEn: 'MicroPython', labelMs: 'MicroPython' },
                    { id: 'CUSTOM', labelEn: 'Test Custom', labelMs: 'Uji Tersuai' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSampleMode(tab.id)}
                    className={`min-h-7 px-2.5 py-1 rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                      sampleMode === tab.id
                        ? 'bg-[var(--ide-accent)] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {isMs ? tab.labelMs : tab.labelEn}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {sampleMode === 'CUSTOM' && (
                  <button
                    type="button"
                    onClick={() => setCustomSnippet((prev) => formatArduinoCode(prev, false))}
                    className="min-h-7 px-2.5 py-1 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)] text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <AlignLeft className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
                    <span>{isMs ? 'Auto-Format Ujian' : 'Auto-Format Test'}</span>
                  </button>
                )}

                <button
                  type="button"
                  aria-pressed={compareSideBySide}
                  onClick={() => setCompareSideBySide((v) => !v)}
                  className={`min-h-7 px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    compareSideBySide
                      ? 'border-[var(--ide-accent)] bg-[var(--ide-accent)]/15 text-[var(--ide-accent)]'
                      : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-[var(--ide-accent)]/60'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Bandingkan' : 'Compare'}</span>
                </button>
              </div>
            </div>

            {/* Optional Custom Sandbox Input */}
            {sampleMode === 'CUSTOM' && (
              <div className="shrink-0 space-y-1">
                <textarea
                  value={customSnippet}
                  onChange={(e) => setCustomSnippet(e.target.value)}
                  rows={3}
                  spellCheck={false}
                  aria-label={isMs ? 'Teks ujian sintaks tersuai' : 'Custom syntax test input'}
                  placeholder={
                    isMs
                      ? 'Tampal kod C++ / Arduino di sini untuk menguji warna & auto-format...'
                      : 'Paste C++ / Arduino code here to test syntax colors & auto-format...'
                  }
                  className="w-full rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] px-3 py-2 font-mono-code text-xs focus:outline-none focus:border-[var(--ide-accent)]"
                />
              </div>
            )}

            {/* Live Prism Code Preview Container(s) */}
            <div
              className={`flex-1 min-h-[200px] grid gap-3 overflow-hidden ${
                compareSideBySide ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <PreviewCodeBlock
                themeId={previewThemeId}
                codeText={previewCode}
                isPython={previewIsPython}
                label={`${isMs ? previewMeta.labelMs : previewMeta.labelEn} · ${previewFilename}`}
                badge={
                  hoveredThemeId && hoveredThemeId !== selectedThemeId
                    ? isMs
                      ? 'Pratonton Hover'
                      : 'Hover Preview'
                    : isMs
                    ? 'Pratonton'
                    : 'Preview'
                }
              />

              {compareSideBySide && (
                <PreviewCodeBlock
                  themeId={initialThemeRef.current}
                  codeText={previewCode}
                  isPython={previewIsPython}
                  label={`${isMs ? baselineMeta.labelMs : baselineMeta.labelEn} · ${previewFilename}`}
                  badge={isMs ? 'Asal' : 'Baseline'}
                />
              )}
            </div>

            {/* Token Palette Breakdown Strip */}
            <div
              data-syntax-theme={previewThemeId}
              className="shrink-0 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--syntax-editor-bg)] p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] text-[var(--syntax-editor-text)]">
                <span className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--prism-function)]" />
                  <span>
                    {isMs ? 'Palet Token:' : 'Token Swatches:'}{' '}
                    {isMs ? previewMeta.labelMs : previewMeta.labelEn}
                  </span>
                </span>
                <span className="font-mono-code text-[10.5px] opacity-80">
                  BG {previewColors['--syntax-editor-bg']} · Text{' '}
                  {previewColors['--syntax-editor-text']}
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-1.5">
                {INSPECTED_TOKENS.map((tok) => (
                  <div
                    key={tok.varKey}
                    className="rounded-lg border border-slate-500/25 bg-[var(--syntax-gutter-bg)] px-2 py-1 min-w-0"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-xs shrink-0 ${
                          tok.varKey === '--prism-keyword'
                            ? 'bg-[var(--prism-keyword)]'
                            : tok.varKey === '--prism-type'
                            ? 'bg-[var(--prism-type)]'
                            : tok.varKey === '--prism-function'
                            ? 'bg-[var(--prism-function)]'
                            : tok.varKey === '--prism-constant'
                            ? 'bg-[var(--prism-constant)]'
                            : tok.varKey === '--prism-macro'
                            ? 'bg-[var(--prism-macro)]'
                            : tok.varKey === '--prism-string'
                            ? 'bg-[var(--prism-string)]'
                            : tok.varKey === '--prism-number'
                            ? 'bg-[var(--prism-number)]'
                            : tok.varKey === '--prism-comment'
                            ? 'bg-[var(--prism-comment)]'
                            : 'bg-[var(--prism-operator)]'
                        }`}
                      />
                      <span className="text-[10px] font-semibold text-[var(--syntax-editor-text)] truncate">
                        {isMs ? tok.labelMs : tok.labelEn}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono-code text-[9.5px] text-[var(--syntax-editor-text)] opacity-75 truncate">
                      {previewColors[tok.varKey]}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 px-4 py-2.5 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setShowSyntaxThemePreview(false);
              setShowThemeCustomizer(true);
            }}
            className="min-h-8 py-1 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-[var(--ide-accent)] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
            <span>
              {isMs ? 'Penyesuai Warna Lanjutan...' : 'Fine-Tune Colors...'}
            </span>
          </button>

          <div className="flex items-center gap-2 ml-auto">
            {hasChangedFromInitial && (
              <button
                type="button"
                onClick={handleRevertAndClose}
                className="min-h-8 py-1 px-3 rounded-lg border border-[var(--ide-border-subtle)] hover:border-rose-500/50 text-slate-600 dark:text-slate-300 font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isMs ? 'Pulih Asal & Tutup' : 'Revert & Close'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleApplyAndClose}
              className="min-h-8 py-1 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-sm"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>
                {isMs ? 'Guna Skema & Tutup' : 'Apply Scheme & Done'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
