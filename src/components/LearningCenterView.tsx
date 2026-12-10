import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Cable,
  CheckCircle2,
  ChevronRight,
  Circle,
  Code2,
  Cpu,
  ExternalLink,
  HelpCircle,
  Layers,
  Lightbulb,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import { compileArduinoSketch } from '../compiler/arduinoCompiler';
import {
  analyzeCodeForExplorer,
  evaluateCodingChallenge,
  explainSingleCodeLine,
  type ChallengeEvaluationResult,
} from '../compiler/codeExplorer';
import {
  LEARNING_CATEGORY_META,
  LEARNING_CURRICULUM,
  LEARNING_LEVEL_META,
} from '../data/learningCurriculum';
import { useIde } from '../state/useIdeStore';
import type {
  CompileResult,
  LearningCategory,
  LearningDifficulty,
  LearningLesson,
} from '../types/models';

type LessonWorkspaceTab = 'LEARN' | 'CODE_WALKTHROUGH' | 'EXPLORER' | 'QUIZ_CHALLENGE';

export const LearningCenterView: React.FC = () => {
  const {
    state,
    selectedBoard,
    learningProgress,
    markLearningQuizScore,
    markLearningChallengePassed,
    markLearningLessonCompleted,
    setLastLearningLessonId,
    openLearningLessonInIde,
    toggleInstallLibrary,
    installMissingLibByHeader,
  } = useIde();

  const isMs = state.lang === 'ms';

  const [levelFilter, setLevelFilter] = useState<'ALL' | LearningDifficulty>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | LearningCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLessonId, setSelectedLessonId] = useState<string>(() => {
    if (
      learningProgress.lastLessonId &&
      LEARNING_CURRICULUM.some((l) => l.id === learningProgress.lastLessonId)
    ) {
      return learningProgress.lastLessonId;
    }
    return LEARNING_CURRICULUM[0].id;
  });

  const [subTab, setSubTab] = useState<LessonWorkspaceTab>('LEARN');

  // Walkthrough / editable code state per lesson
  const [draftCode, setDraftCode] = useState<string>('');
  const [editMode, setEditMode] = useState<boolean>(false);
  const [selectedLine, setSelectedLine] = useState<number>(1);
  const [compileOut, setCompileOut] = useState<CompileResult | null>(null);

  // Code Explorer source toggle
  const [explorerSource, setExplorerSource] = useState<'LESSON' | 'ACTIVE_IDE'>('LESSON');
  const [selectedSymbolToken, setSelectedSymbolToken] = useState<string | null>(null);

  // Quiz state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);

  // Challenge state
  const [challengeCode, setChallengeCode] = useState<string>('');
  const [showChallengeHint, setShowChallengeHint] = useState<boolean>(false);
  const [challengeEval, setChallengeEval] = useState<ChallengeEvaluationResult | null>(null);

  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return LEARNING_CURRICULUM.filter((lesson) => {
      if (levelFilter !== 'ALL' && lesson.level !== levelFilter) return false;
      if (categoryFilter !== 'ALL' && lesson.category !== categoryFilter) return false;
      if (!q) return true;
      const hay = [
        lesson.titleMs,
        lesson.titleEn,
        lesson.summaryMs,
        lesson.summaryEn,
        ...lesson.conceptsMs,
        ...lesson.conceptsEn,
        ...lesson.componentsNeeded,
        ...lesson.librariesNeeded,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [levelFilter, categoryFilter, searchQuery]);

  const activeLesson: LearningLesson = useMemo(() => {
    return (
      LEARNING_CURRICULUM.find((l) => l.id === selectedLessonId) ??
      filteredLessons[0] ??
      LEARNING_CURRICULUM[0]
    );
  }, [selectedLessonId, filteredLessons]);

  const lessonBoard = useMemo(
    () => state.boards.find((b) => b.id === activeLesson.boardId) ?? selectedBoard,
    [state.boards, activeLesson.boardId, selectedBoard]
  );

  // Reset per-lesson editor/quiz/challenge state when switching lessons
  useEffect(() => {
    setDraftCode(activeLesson.code);
    setEditMode(false);
    setSelectedLine(1);
    setCompileOut(null);
    setQuizAnswers({});
    setQuizSubmitted(false);
    setChallengeCode(activeLesson.challenge.starterCode);
    setShowChallengeHint(false);
    setChallengeEval(null);
    setSelectedSymbolToken(null);
    setLastLearningLessonId(activeLesson.id);
  }, [activeLesson.id, activeLesson.code, activeLesson.challenge.starterCode, setLastLearningLessonId]);

  const codeLines = useMemo(() => draftCode.split(/\r?\n/), [draftCode]);

  const activeLineDoc = useMemo(() => {
    const idx = Math.max(1, Math.min(codeLines.length, selectedLine));
    const lineText = codeLines[idx - 1] ?? '';
    const customMap = draftCode === activeLesson.code ? activeLesson.lineExplanations : undefined;
    return {
      lineNumber: idx,
      lineText,
      ...explainSingleCodeLine(lineText, idx, customMap),
    };
  }, [codeLines, selectedLine, draftCode, activeLesson.code, activeLesson.lineExplanations]);

  const explorerFiles = useMemo(() => {
    if (explorerSource === 'ACTIVE_IDE') {
      return state.files;
    }
    return [{ name: activeLesson.sketchFileName, content: draftCode }];
  }, [explorerSource, state.files, activeLesson.sketchFileName, draftCode]);

  const explorerBoard = explorerSource === 'ACTIVE_IDE' ? selectedBoard : lessonBoard;

  const explorerAnalysis = useMemo(
    () => analyzeCodeForExplorer(explorerFiles, explorerBoard, state.libraries),
    [explorerFiles, explorerBoard, state.libraries]
  );

  const activeExplorerSymbol = useMemo(() => {
    if (explorerAnalysis.symbols.length === 0) return null;
    return (
      explorerAnalysis.symbols.find((s) => s.token === selectedSymbolToken) ??
      explorerAnalysis.symbols[0]
    );
  }, [explorerAnalysis.symbols, selectedSymbolToken]);

  const completedCount = learningProgress.completedLessonIds.length;
  const totalLessons = LEARNING_CURRICULUM.length;
  const progressPct = Math.round((completedCount / Math.max(1, totalLessons)) * 100);

  const handleCompileDraft = () => {
    const res = compileArduinoSketch(
      [{ name: activeLesson.sketchFileName, content: draftCode }],
      lessonBoard,
      state.libraries
    );
    setCompileOut(res);
  };

  const handleSubmitQuiz = () => {
    let score = 0;
    for (const q of activeLesson.quiz) {
      if (quizAnswers[q.id] === q.correctIndex) score += 1;
    }
    setQuizSubmitted(true);
    markLearningQuizScore(activeLesson.id, score, activeLesson.quiz.length);
  };

  const handleEvaluateChallenge = () => {
    const res = evaluateCodingChallenge(
      activeLesson.challenge,
      challengeCode,
      lessonBoard,
      state.libraries
    );
    setChallengeEval(res);
    if (res.passed) {
      markLearningChallengePassed(activeLesson.id);
    }
  };

  const isLessonCompleted = learningProgress.completedLessonIds.includes(activeLesson.id);
  const isChallengePassed = learningProgress.passedChallengeIds.includes(activeLesson.id);
  const savedQuiz = learningProgress.quizScores[activeLesson.id];

  return (
    <div className="flex flex-col h-full min-h-0 gap-3 text-xs">
      {/* Top Filter & Progress Bar */}
      <div className="shrink-0 p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', labelMs: 'Semua Tahap', labelEn: 'All Levels' },
                { id: 'BEGINNER', labelMs: 'Beginner', labelEn: 'Beginner' },
                { id: 'INTERMEDIATE', labelMs: 'Intermediate', labelEn: 'Intermediate' },
                { id: 'ADVANCED', labelMs: 'Advanced', labelEn: 'Advanced' },
              ] as const
            ).map((lv) => (
              <button
                key={lv.id}
                type="button"
                onClick={() => setLevelFilter(lv.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                  levelFilter === lv.id
                    ? 'bg-teal-600 text-white'
                    : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500/50'
                }`}
              >
                {isMs ? lv.labelMs : lv.labelEn}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 font-semibold text-[11px]">
              {isMs ? 'Offline Sedia' : 'Offline Ready'}
            </span>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {completedCount}/{totalLessons} {isMs ? 'Selesai' : 'Done'} ({progressPct}%)
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isMs
                  ? 'Cari topik, sensor, Wi-Fi, setup(), for, PWM...'
                  : 'Search topic, sensor, Wi-Fi, setup(), for, PWM...'
              }
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs focus:outline-none focus:border-teal-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | LearningCategory)}
            className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs cursor-pointer"
          >
            <option value="ALL">{isMs ? 'Semua Kategori' : 'All Categories'}</option>
            {(Object.keys(LEARNING_CATEGORY_META) as LearningCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {isMs ? LEARNING_CATEGORY_META[cat].labelMs : LEARNING_CATEGORY_META[cat].labelEn}
              </option>
            ))}
          </select>
        </div>

        {/* Thin progress bar */}
        <div className="h-1.5 w-full rounded-full bg-slate-800/40 overflow-hidden">
          <div
            className="h-full bg-teal-500 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Main Split: Left Curriculum List + Right Interactive Lesson Area */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
        {/* Curriculum Sidebar (Compact dropdown on mobile, vertical rail on desktop) */}
        <div className="lg:hidden shrink-0">
          <select
            value={activeLesson.id}
            onChange={(e) => setSelectedLessonId(e.target.value)}
            className="w-full h-9 px-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] font-semibold text-xs"
          >
            {filteredLessons.map((lesson) => {
              const done = learningProgress.completedLessonIds.includes(lesson.id);
              return (
                <option key={lesson.id} value={lesson.id}>
                  {done ? '✓ ' : ''}
                  {lesson.order}. [{lesson.level}] {isMs ? lesson.titleMs : lesson.titleEn}
                </option>
              );
            })}
          </select>
        </div>

        <aside className="hidden lg:flex lg:w-72 xl:w-80 shrink-0 flex-col rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] font-bold text-[11px] uppercase tracking-wider text-slate-400">
            {isMs ? `Kurikulum (${filteredLessons.length} Pelajaran)` : `Curriculum (${filteredLessons.length} Lessons)`}
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {filteredLessons.length === 0 ? (
              <div className="p-4 text-center text-slate-400">
                {isMs ? 'Tiada pelajaran sepadan carian anda.' : 'No lessons match your search.'}
              </div>
            ) : (
              filteredLessons.map((lesson) => {
                const selected = lesson.id === activeLesson.id;
                const done = learningProgress.completedLessonIds.includes(lesson.id);
                const levelMeta = LEARNING_LEVEL_META[lesson.level];
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => setSelectedLessonId(lesson.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                      selected
                        ? 'border-teal-500 bg-teal-600/15'
                        : 'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${levelMeta.badgeClass}`}
                      >
                        {lesson.level}
                      </span>
                      <span className="flex items-center gap-1 text-[10px] text-slate-400">
                        {done ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </span>
                    </div>
                    <div className="font-bold leading-snug text-xs">
                      {lesson.order}. {isMs ? lesson.titleMs : lesson.titleEn}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate">
                      {(isMs ? lesson.conceptsMs : lesson.conceptsEn).slice(0, 2).join(' · ')}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Workspace */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
          {/* Lesson Header + Workspace Tabs */}
          <div className="shrink-0 p-3 border-b border-[var(--ide-border-subtle)] space-y-2.5 bg-[var(--ide-panel-surface)]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                      LEARNING_LEVEL_META[activeLesson.level].badgeClass
                    }`}
                  >
                    {isMs
                      ? LEARNING_LEVEL_META[activeLesson.level].labelMs
                      : LEARNING_LEVEL_META[activeLesson.level].labelEn}
                  </span>
                  <span className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[10px] font-semibold">
                    {isMs
                      ? LEARNING_CATEGORY_META[activeLesson.category].labelMs
                      : LEARNING_CATEGORY_META[activeLesson.category].labelEn}
                  </span>
                  <span className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[10px] font-mono-code">
                    {lessonBoard.name}
                  </span>
                </div>
                <h3 className="font-bold text-sm sm:text-base leading-snug">
                  {activeLesson.order}. {isMs ? activeLesson.titleMs : activeLesson.titleEn}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => markLearningLessonCompleted(activeLesson.id, !isLessonCompleted)}
                  className={`px-2.5 py-1.5 rounded-lg border font-semibold flex items-center gap-1 cursor-pointer ${
                    isLessonCompleted
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-400'
                      : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-emerald-500/50'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {isLessonCompleted
                      ? isMs
                        ? 'Selesai'
                        : 'Completed'
                      : isMs
                      ? 'Tanda Selesai'
                      : 'Mark Done'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openLearningLessonInIde({
                      title: isMs ? activeLesson.titleMs : activeLesson.titleEn,
                      boardId: activeLesson.boardId,
                      files: [{ name: activeLesson.sketchFileName, content: draftCode }],
                      exampleId: activeLesson.exampleId,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isMs ? 'Buka di Editor & Simulator' : 'Open in Editor & Sim'}</span>
                </button>
              </div>
            </div>

            {/* 4 Workspace Sub-Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    id: 'LEARN',
                    label: isMs ? 'Pelajaran & Litar' : 'Lesson & Wiring',
                    Icon: BookOpen,
                  },
                  {
                    id: 'CODE_WALKTHROUGH',
                    label: isMs ? 'Kod & Baris Demi Baris' : 'Code & Line Guide',
                    Icon: Code2,
                  },
                  {
                    id: 'EXPLORER',
                    label: isMs ? 'Code Explorer' : 'Code Explorer',
                    Icon: Layers,
                  },
                  {
                    id: 'QUIZ_CHALLENGE',
                    label: isMs ? 'Kuiz & Cabaran' : 'Quiz & Challenge',
                    Icon: Sparkles,
                  },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubTab(id)}
                  className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 font-semibold cursor-pointer ${
                    subTab === id
                      ? 'bg-[var(--ide-accent)] text-white'
                      : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] hover:border-teal-500/40'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Sub-Tab Body */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
            {/* ============================================================== */}
            {/* TAB 1: LEARN & WIRING                                          */}
            {/* ============================================================== */}
            {subTab === 'LEARN' && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                  <div className="font-bold text-xs uppercase tracking-wider text-teal-400">
                    {isMs ? 'Ringkasan Pembelajaran' : 'Lesson Overview'}
                  </div>
                  <p className="leading-relaxed text-slate-300">
                    {isMs ? activeLesson.summaryMs : activeLesson.summaryEn}
                  </p>
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    {(isMs ? activeLesson.conceptsMs : activeLesson.conceptsEn).map((c) => (
                      <span
                        key={c}
                        className="px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] font-mono-code text-[11px]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Components & Libraries Required */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                    <div className="font-bold text-xs flex items-center gap-1.5 text-sky-400">
                      <Cpu className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Komponen Diperlukan' : 'Components Needed'}</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-300">
                      {activeLesson.componentsNeeded.map((comp) => (
                        <li key={comp} className="flex items-center gap-1.5">
                          <ChevronRight className="w-3 h-3 text-teal-400 shrink-0" />
                          <span>{comp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                    <div className="font-bold text-xs flex items-center gap-1.5 text-amber-400">
                      <Layers className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Library Berkaitan' : 'Required Libraries'}</span>
                    </div>
                    {activeLesson.librariesNeeded.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        {isMs
                          ? 'Tiada library luaran diperlukan — hanya API teras Arduino.'
                          : 'No external libraries required — uses built-in Arduino core APIs.'}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {activeLesson.librariesNeeded.map((libName) => {
                          const match = state.libraries.find(
                            (l) =>
                              l.name.toLowerCase() === libName.toLowerCase() ||
                              l.id.toLowerCase() === libName.toLowerCase()
                          );
                          const installed = match ? match.installed : true;
                          return (
                            <div
                              key={libName}
                              className="flex items-center justify-between gap-2 p-1.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]"
                            >
                              <span className="font-semibold text-[11px] truncate">{libName}</span>
                              {installed ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold shrink-0">
                                  {isMs ? 'Dipasang' : 'Installed'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => match && toggleInstallLibrary(match.id)}
                                  className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer shrink-0"
                                >
                                  {isMs ? 'Pasang' : 'Install'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Step-by-Step Circuit Wiring Table */}
                {activeLesson.wiringSteps && activeLesson.wiringSteps.length > 0 && (
                  <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                    <div className="font-bold text-xs flex items-center gap-1.5 text-emerald-400">
                      <Cable className="w-3.5 h-3.5" />
                      <span>
                        {isMs
                          ? 'Panduan Pendawaian Litar Langkah demi Langkah'
                          : 'Step-by-Step Circuit Wiring Guide'}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {activeLesson.wiringSteps.map((w) => (
                        <div
                          key={w.step}
                          className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-teal-600/20 text-teal-400 font-bold flex items-center justify-center text-[10px] shrink-0">
                              {w.step}
                            </span>
                            <span
                              className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                              style={{ backgroundColor: w.wireColor }}
                            />
                            <span className="font-mono-code font-semibold text-[11px]">
                              {w.fromLabel} → {w.toLabel}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {isMs ? w.noteMs : w.noteEn}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quick Call to Action to Explore Code or Try Live */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSubTab('CODE_WALKTHROUGH')}
                    className="px-3 py-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5 text-sky-400" />
                    <span>{isMs ? 'Fahami Kod Baris demi Baris' : 'Explore Code Line-by-Line'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('QUIZ_CHALLENGE')}
                    className="px-3 py-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-amber-500 font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isMs ? 'Cuba Kuiz & Cabaran Kod' : 'Take Quiz & Coding Challenge'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 2: CODE WALKTHROUGH, EDIT & OFFLINE COMPILE                */}
            {/* ============================================================== */}
            {subTab === 'CODE_WALKTHROUGH' && (
              <div className="space-y-3">
                {/* Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditMode((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                        editMode
                          ? 'bg-sky-600 text-white border-sky-500'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {editMode
                        ? isMs
                          ? 'Mod Semak Baris'
                          : 'Switch to Line Inspector'
                        : isMs
                        ? 'Edit Kod di Sini'
                        : 'Edit Code Here'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCompileDraft}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Compile & Semak (Offline)' : 'Compile & Verify (Offline)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftCode(activeLesson.code);
                        setCompileOut(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Reset Contoh' : 'Reset Code'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openLearningLessonInIde({
                        title: isMs ? activeLesson.titleMs : activeLesson.titleEn,
                        boardId: activeLesson.boardId,
                        files: [{ name: activeLesson.sketchFileName, content: draftCode }],
                        exampleId: activeLesson.exampleId,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Uji di Editor & Simulator Utama' : 'Load into Main IDE & Sim'}</span>
                  </button>
                </div>

                {/* Live Line-by-Line Explanation Card */}
                <div className="p-3 rounded-xl border border-teal-500/40 bg-teal-500/10 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-teal-400">
                      {isMs ? `Penerangan Baris ${activeLineDoc.lineNumber}` : `Line ${activeLineDoc.lineNumber} Explanation`}
                    </span>
                    <span className="font-mono-code text-[11px] text-slate-400 truncate max-w-[60%]">
                      {activeLineDoc.lineText.trim() || '(baris kosong)'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed">
                    {isMs ? activeLineDoc.ms : activeLineDoc.en}
                  </p>
                </div>

                {/* Editable Textarea OR Clickable Numbered Lines */}
                {editMode ? (
                  <textarea
                    value={draftCode}
                    onChange={(e) => setDraftCode(e.target.value)}
                    spellCheck={false}
                    className="w-full h-72 p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-slate-950 text-emerald-300 font-mono-code text-[12px] leading-relaxed focus:outline-none focus:border-teal-500"
                  />
                ) : (
                  <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-slate-950 overflow-hidden">
                    <div className="px-3 py-1.5 border-b border-slate-800 text-[10.5px] text-slate-400 flex items-center justify-between">
                      <span>{activeLesson.sketchFileName}</span>
                      <span>
                        {isMs
                          ? 'Ketik mana-mana baris untuk melihat penerangan terperinci'
                          : 'Click any line to inspect what it does'}
                      </span>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-900/60 font-mono-code text-[11.5px]">
                      {codeLines.map((line, idx) => {
                        const lineNum = idx + 1;
                        const isSel = lineNum === selectedLine;
                        const hasCustomNote =
                          draftCode === activeLesson.code &&
                          Boolean(activeLesson.lineExplanations[lineNum]);
                        return (
                          <button
                            key={lineNum}
                            type="button"
                            onClick={() => setSelectedLine(lineNum)}
                            className={`w-full text-left px-2.5 py-1 flex items-start gap-2.5 cursor-pointer transition-colors ${
                              isSel ? 'bg-teal-500/20 text-white' : 'text-slate-300 hover:bg-slate-900'
                            }`}
                          >
                            <span className="w-7 text-right text-slate-500 select-none shrink-0 tabular-nums">
                              {lineNum}
                            </span>
                            <span className="flex-1 whitespace-pre overflow-x-auto">
                              {line || ' '}
                            </span>
                            {hasCustomNote && (
                              <span className="px-1.5 py-0.2 rounded bg-teal-500/20 text-teal-300 text-[9.5px] shrink-0">
                                {isMs ? 'Nota' : 'Note'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Compile Result Box */}
                {compileOut && (
                  <div
                    className={`p-3 rounded-xl border space-y-1.5 ${
                      compileOut.success
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-rose-500/40 bg-rose-500/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span className="flex items-center gap-1.5">
                        {compileOut.success ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-400" />
                        )}
                        <span>
                          {compileOut.success
                            ? isMs
                              ? 'Kompilasi Berjaya (Tiada Ralat)'
                              : 'Compile Succeeded (Zero Errors)'
                            : isMs
                            ? `Kompilasi Gagal (${compileOut.errors.length} Ralat)`
                            : `Compile Failed (${compileOut.errors.length} Error(s))`}
                        </span>
                      </span>
                      <span className="font-mono-code text-[11px] text-slate-400">
                        Flash: {compileOut.flashBytes} B · SRAM: {compileOut.sramBytes} B
                      </span>
                    </div>
                    {compileOut.errors.map((err, i) => (
                      <div key={i} className="text-[11px] font-mono-code text-rose-300">
                        Baris {err.line}: {err.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 3: CODE EXPLORER                                           */}
            {/* ============================================================== */}
            {subTab === 'EXPLORER' && (
              <div className="space-y-3">
                {/* Toggle between Lesson Code and User's Active Editor Sketch */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]">
                  <div className="font-semibold text-[11px] text-slate-300">
                    {isMs ? 'Sumber Analisis Code Explorer:' : 'Code Explorer Target:'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExplorerSource('LESSON')}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        explorerSource === 'LESSON'
                          ? 'bg-teal-600 text-white'
                          : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {isMs ? 'Kod Pelajaran Semasa' : 'Current Lesson Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplorerSource('ACTIVE_IDE')}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        explorerSource === 'ACTIVE_IDE'
                          ? 'bg-teal-600 text-white'
                          : 'bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]'
                      }`}
                    >
                      {isMs ? `Editor Utama (${state.sketchName})` : `Active IDE (${state.sketchName})`}
                    </button>
                  </div>
                </div>

                {/* Summary Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]">
                    <div className="text-[10.5px] text-slate-400">#include Headers</div>
                    <div className="text-base font-bold font-mono-code">{explorerAnalysis.headers.length}</div>
                  </div>
                  <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]">
                    <div className="text-[10.5px] text-slate-400">{isMs ? 'Fungsi C++' : 'C++ Functions'}</div>
                    <div className="text-base font-bold font-mono-code">
                      {explorerAnalysis.functionsDeclared.length}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]">
                    <div className="text-[10.5px] text-slate-400">{isMs ? 'Syarat if' : 'if Branches'}</div>
                    <div className="text-base font-bold font-mono-code">
                      {explorerAnalysis.controlFlow.ifCount}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]">
                    <div className="text-[10.5px] text-slate-400">{isMs ? 'Gelung for/while' : 'Loops'}</div>
                    <div className="text-base font-bold font-mono-code">
                      {explorerAnalysis.controlFlow.loopCount}
                    </div>
                  </div>
                </div>

                {/* Headers & Libraries */}
                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                  <div className="font-bold text-xs text-amber-400">
                    {isMs ? 'Header & Library (#include)' : 'Headers & Libraries (#include)'}
                  </div>
                  {explorerAnalysis.headers.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      {isMs
                        ? 'Tiada #include luaran dikesan; lakaran menggunakan pustaka teras Arduino secara automatik.'
                        : 'No explicit #include headers found; sketch uses built-in Arduino core APIs automatically.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {explorerAnalysis.headers.map((h) => (
                        <div
                          key={`${h.header}_${h.line}`}
                          className="p-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5 flex-1 min-w-[200px]">
                            <div className="flex items-center gap-2 font-mono-code font-bold text-xs">
                              <span>#include &lt;{h.header}&gt;</span>
                              <span className="text-[10px] text-slate-400">Baris {h.line}</span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {isMs ? h.purposeMs : h.purposeEn}
                            </div>
                          </div>
                          {h.installed ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10.5px] font-semibold">
                              {h.libraryName} ✓
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => installMissingLibByHeader(h.header)}
                              className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              {isMs ? `Pasang ${h.libraryName}` : `Install ${h.libraryName}`}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Declared Functions */}
                {explorerAnalysis.functionsDeclared.length > 0 && (
                  <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
                    <div className="font-bold text-xs text-sky-400">
                      {isMs ? 'Fungsi Ditakrifkan Dalam Kod' : 'Declared Functions in Sketch'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {explorerAnalysis.functionsDeclared.map((fn) => (
                        <button
                          key={`${fn.name}_${fn.line}`}
                          type="button"
                          onClick={() => {
                            if (explorerSource === 'LESSON') {
                              setSelectedLine(fn.line);
                              setSubTab('CODE_WALKTHROUGH');
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] font-mono-code text-[11px] hover:border-teal-500 cursor-pointer"
                        >
                          {fn.returnType} {fn.name}({fn.params}) · L{fn.line}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Interactive Symbol & Command Reference */}
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  <div className="md:col-span-2 p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-1.5 max-h-64 overflow-y-auto">
                    <div className="font-bold text-[11px] text-slate-400 px-1">
                      {isMs ? 'Arahan & Simbol Dikesan' : 'Detected APIs & Keywords'}
                    </div>
                    {explorerAnalysis.symbols.map((sym) => {
                      const active = activeExplorerSymbol?.token === sym.token;
                      return (
                        <button
                          key={sym.token}
                          type="button"
                          onClick={() => setSelectedSymbolToken(sym.token)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? 'bg-teal-600 text-white font-semibold'
                              : 'hover:bg-[var(--ide-header-surface)]'
                          }`}
                        >
                          <span className="font-mono-code text-[11px] truncate">{sym.token}</span>
                          <span className={`text-[10px] ${active ? 'text-white/80' : 'text-slate-400'}`}>
                            L{sym.lineNumbers.slice(0, 3).join(',')}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="md:col-span-3 p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2.5">
                    {activeExplorerSymbol ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-sm font-mono-code text-teal-400">
                            {activeExplorerSymbol.token}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-semibold">
                            {activeExplorerSymbol.kind}
                          </span>
                        </div>
                        {activeExplorerSymbol.signature && (
                          <div className="p-2 rounded-lg bg-slate-950 text-sky-300 font-mono-code text-[11px] overflow-x-auto">
                            {activeExplorerSymbol.signature}
                          </div>
                        )}
                        <p className="text-xs leading-relaxed text-slate-200">
                          {isMs ? activeExplorerSymbol.summaryMs : activeExplorerSymbol.summaryEn}
                        </p>
                        <div className="space-y-1">
                          <div className="text-[10.5px] font-semibold text-slate-400">
                            {isMs ? 'Contoh Penggunaan:' : 'Example Usage:'}
                          </div>
                          <pre className="p-2 rounded-lg bg-slate-950 text-emerald-300 font-mono-code text-[11px] overflow-x-auto">
                            {activeExplorerSymbol.exampleUsage}
                          </pre>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-slate-400">
                            {isMs ? 'Digunakan pada baris:' : 'Used at lines:'}
                          </span>
                          {activeExplorerSymbol.lineNumbers.map((ln) => (
                            <button
                              key={ln}
                              type="button"
                              onClick={() => {
                                if (explorerSource === 'LESSON') {
                                  setSelectedLine(ln);
                                  setSubTab('CODE_WALKTHROUGH');
                                }
                              }}
                              className="px-1.5 py-0.5 rounded bg-teal-600/20 text-teal-300 font-mono-code cursor-pointer"
                            >
                              L{ln}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="text-slate-400">
                        {isMs
                          ? 'Pilih mana-mana arahan di sebelah kiri untuk melihat dokumentasi lengkap.'
                          : 'Select any detected API token on the left to read its documentation.'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 4: QUIZ & LIVE CODING CHALLENGE                            */}
            {/* ============================================================== */}
            {subTab === 'QUIZ_CHALLENGE' && (
              <div className="space-y-4">
                {/* Interactive Quiz */}
                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-xs flex items-center gap-1.5 text-sky-400">
                      <HelpCircle className="w-4 h-4" />
                      <span>{isMs ? 'Kuiz Pemahaman Pantas' : 'Knowledge Check Quiz'}</span>
                    </h4>
                    {savedQuiz && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold">
                        {isMs
                          ? `Skor Terbaik: ${savedQuiz.score}/${savedQuiz.total}`
                          : `Best Score: ${savedQuiz.score}/${savedQuiz.total}`}
                      </span>
                    )}
                  </div>

                  <div className="space-y-3">
                    {activeLesson.quiz.map((q, qIdx) => {
                      const chosen = quizAnswers[q.id];
                      const options = isMs ? q.optionsMs : q.optionsEn;
                      return (
                        <div
                          key={q.id}
                          className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2"
                        >
                          <div className="font-semibold text-xs">
                            {qIdx + 1}. {isMs ? q.questionMs : q.questionEn}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {options.map((opt, optIdx) => {
                              const isChosen = chosen === optIdx;
                              const isCorrect = q.correctIndex === optIdx;
                              let btnStyle =
                                'border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500/50';
                              if (quizSubmitted) {
                                if (isCorrect) {
                                  btnStyle = 'border-emerald-500 bg-emerald-500/20 text-emerald-300';
                                } else if (isChosen && !isCorrect) {
                                  btnStyle = 'border-rose-500 bg-rose-500/20 text-rose-300';
                                }
                              } else if (isChosen) {
                                btnStyle = 'border-teal-500 bg-teal-500/20 text-teal-300';
                              }
                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  onClick={() => {
                                    setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                                    setQuizSubmitted(false);
                                  }}
                                  className={`p-2 rounded-lg border text-left text-[11px] cursor-pointer transition-colors ${btnStyle}`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {quizSubmitted && (
                            <div className="text-[11px] text-slate-300 pt-1">
                              {isMs ? q.explanationMs : q.explanationEn}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleSubmitQuiz}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                  >
                    {isMs ? 'Semak Jawapan Kuiz' : 'Check Quiz Answers'}
                  </button>
                </div>

                {/* Live Coding Challenge */}
                <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-xs flex items-center gap-1.5 text-amber-400">
                      <Wrench className="w-4 h-4" />
                      <span>{isMs ? 'Cabaran Pengekodan Interaktif' : 'Interactive Coding Challenge'}</span>
                    </h4>
                    {isChallengePassed && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold">
                        {isMs ? 'Cabaran Lulus ✓' : 'Challenge Passed ✓'}
                      </span>
                    )}
                  </div>

                  <p className="text-xs leading-relaxed text-slate-200">
                    {isMs ? activeLesson.challenge.promptMs : activeLesson.challenge.promptEn}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowChallengeHint((v) => !v)}
                      className="px-2.5 py-1 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center gap-1 cursor-pointer"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {showChallengeHint
                          ? isMs
                            ? 'Tutup Petunjuk'
                            : 'Hide Hint'
                          : isMs
                          ? 'Petunjuk'
                          : 'Show Hint'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChallengeCode(activeLesson.challenge.starterCode);
                        setChallengeEval(null);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Reset Starter' : 'Reset Starter'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChallengeCode(activeLesson.challenge.solutionCode);
                        setChallengeEval(null);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] cursor-pointer"
                    >
                      {isMs ? 'Lihat Penyelesaian Contoh' : 'Fill Sample Solution'}
                    </button>
                  </div>

                  {showChallengeHint && (
                    <div className="p-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-200">
                      {isMs ? activeLesson.challenge.hintMs : activeLesson.challenge.hintEn}
                    </div>
                  )}

                  <textarea
                    value={challengeCode}
                    onChange={(e) => setChallengeCode(e.target.value)}
                    spellCheck={false}
                    className="w-full h-56 p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-slate-950 text-emerald-300 font-mono-code text-[12px] leading-relaxed focus:outline-none focus:border-teal-500"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleEvaluateChallenge}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Semak & Uji Cabaran' : 'Compile & Check Challenge'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openLearningLessonInIde({
                          title: `${isMs ? 'Cabaran' : 'Challenge'}: ${
                            isMs ? activeLesson.titleMs : activeLesson.titleEn
                          }`,
                          boardId: activeLesson.boardId,
                          files: [{ name: activeLesson.sketchFileName, content: challengeCode }],
                          exampleId: activeLesson.exampleId,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{isMs ? 'Uji Kod Ini di Simulator' : 'Test in Main Simulator'}</span>
                    </button>
                  </div>

                  {challengeEval && (
                    <div
                      className={`p-3 rounded-xl border space-y-2 ${
                        challengeEval.passed
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-rose-500/40 bg-rose-500/10'
                      }`}
                    >
                      <div className="font-bold flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          {challengeEval.passed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-400" />
                          )}
                          <span>
                            {challengeEval.passed
                              ? isMs
                                ? 'Tahniah! Semua ujian kompilasi & syarat lulus.'
                                : 'Well done! Compiler & requirement checks passed.'
                              : isMs
                              ? 'Belum selesai — semak syarat di bawah:'
                              : 'Not quite yet — review the checks below:'}
                          </span>
                        </span>
                        <span className="font-mono-code text-[11px]">
                          {challengeEval.matchedCount}/{challengeEval.totalRequirements}{' '}
                          {isMs ? 'syarat' : 'checks'}
                        </span>
                      </div>

                      {!challengeEval.compileResult.success && (
                        <div className="space-y-1 text-[11px] font-mono-code text-rose-300">
                          {challengeEval.compileResult.errors.map((err, i) => (
                            <div key={i}>
                              Baris {err.line}: {err.message}
                            </div>
                          ))}
                        </div>
                      )}

                      {challengeEval.missingRequirements.length > 0 && (
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-rose-200">
                          {challengeEval.missingRequirements.map((req, idx) => (
                            <li key={idx}>{isMs ? req.ms : req.en}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
