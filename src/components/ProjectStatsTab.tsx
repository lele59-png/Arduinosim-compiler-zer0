import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  Cpu,
  FileCode2,
  GitBranch,
  HardDrive,
  Info,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  analyzeSketchStatistics,
  type ComplexityRating,
  type FunctionComplexityMetric,
} from '../compiler/sketchStatistics';
import { useIde } from '../state/useIdeStore';

type FunctionSortMode = 'ORDER' | 'COMPLEXITY' | 'LINES' | 'NESTING';

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

function ratingBadgeClass(rating: ComplexityRating): string {
  switch (rating) {
    case 'LOW':
      return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
    case 'MODERATE':
      return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
    case 'HIGH':
      return 'bg-orange-500/15 text-orange-500 border-orange-500/30';
    case 'VERY_HIGH':
      return 'bg-rose-500/15 text-rose-500 border-rose-500/30';
  }
}

function ratingLabel(rating: ComplexityRating, isMs: boolean): string {
  switch (rating) {
    case 'LOW':
      return isMs ? 'Rendah' : 'Low';
    case 'MODERATE':
      return isMs ? 'Sederhana' : 'Moderate';
    case 'HIGH':
      return isMs ? 'Tinggi' : 'High';
    case 'VERY_HIGH':
      return isMs ? 'Sangat Tinggi' : 'Very High';
  }
}

export const ProjectStatsTab: React.FC = () => {
  const { state, selectedBoard, jumpToCodeLine, selectFileTab } = useIde();
  const isMs = state.lang === 'ms';
  const [sortMode, setSortMode] = useState<FunctionSortMode>('COMPLEXITY');

  const report = useMemo(
    () => analyzeSketchStatistics(state.files, selectedBoard, state.compileResult),
    [state.files, selectedBoard, state.compileResult]
  );

  const sortedFunctions = useMemo(() => {
    const copy = [...report.functions];
    if (sortMode === 'COMPLEXITY') {
      copy.sort(
        (a, b) =>
          b.cyclomaticComplexity - a.cyclomaticComplexity || b.codeLines - a.codeLines
      );
    } else if (sortMode === 'LINES') {
      copy.sort((a, b) => b.totalLines - a.totalLines);
    } else if (sortMode === 'NESTING') {
      copy.sort(
        (a, b) =>
          b.maxNestingDepth - a.maxNestingDepth ||
          b.cyclomaticComplexity - a.cyclomaticComplexity
      );
    }
    return copy;
  }, [report.functions, sortMode]);

  const handleJumpFunction = (fn: FunctionComplexityMetric) => {
    jumpToCodeLine(fn.startLine, fn.fileIndex);
  };

  const { totals, complexitySummary, memory } = report;

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-xs">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="w-4 h-4 text-teal-500 shrink-0" />
          <div className="min-w-0">
            <div className="font-bold text-xs truncate">
              {isMs ? 'Papan Pemuka Statistik Projek' : 'Project Statistics Dashboard'}
            </div>
            <div className="text-[10.5px] font-mono-code text-slate-500 truncate">
              {state.sketchName} · {selectedBoard.name} ({selectedBoard.mcu})
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[10.5px] font-mono-code">
          <span
            className={`px-2 py-0.5 rounded border ${
              memory.source === 'COMPILER'
                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-500'
                : 'bg-sky-500/12 border-sky-500/30 text-sky-500'
            }`}
          >
            {memory.source === 'COMPILER'
              ? isMs
                ? 'Data Pengkompil + Statik'
                : 'Compiler + Static'
              : isMs
              ? 'Anggaran Statik Langsung'
              : 'Live Static Estimate'}
          </span>
          <span className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-slate-500">
            {totals.fileCount} {isMs ? 'fail' : totals.fileCount === 1 ? 'file' : 'files'}
          </span>
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {/* Line Counts KPI */}
        <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1 font-semibold">
              <FileCode2 className="w-3.5 h-3.5 text-sky-500" />
              <span>{isMs ? 'Baris Kod' : 'Line Counts'}</span>
            </span>
            <span className="font-mono-code text-[10px] text-sky-500 font-semibold">
              {totals.commentRatioPct}% {isMs ? 'komen' : 'docs'}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold font-mono-code tabular-nums">
              {totals.codeLines}
            </span>
            <span className="text-[10.5px] text-slate-500 font-mono-code">
              / {totals.totalLines} {isMs ? 'jumlah' : 'total'}
            </span>
          </div>
          <div className="text-[10.5px] font-mono-code text-slate-500 flex flex-wrap gap-x-2">
            <span>{totals.commentLines} {isMs ? 'komen' : 'cmt'}</span>
            <span>· {totals.blankLines} {isMs ? 'kosong' : 'blank'}</span>
            <span>· ~{totals.avgLineLength} ch/ln</span>
          </div>
        </div>

        {/* Function Complexity KPI */}
        <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1 font-semibold">
              <GitBranch className="w-3.5 h-3.5 text-violet-500" />
              <span>{isMs ? 'Kerumitan Fungsi' : 'Complexity'}</span>
            </span>
            <span className="font-mono-code text-[10px] text-violet-500 font-semibold">
              {complexitySummary.functionCount} {isMs ? 'fungsi' : 'fns'}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold font-mono-code tabular-nums">
              {complexitySummary.maxComplexity || '—'}
            </span>
            <span className="text-[10.5px] text-slate-500 font-mono-code">
              {isMs ? 'maks CC' : 'max CC'} · avg {complexitySummary.avgComplexity}
            </span>
          </div>
          <div className="text-[10.5px] font-mono-code text-slate-500 flex flex-wrap gap-x-2">
            <span>
              {isMs ? 'Kedalaman maks:' : 'Max depth:'} {complexitySummary.maxNestingDepth}
            </span>
            {complexitySummary.highComplexityCount > 0 && (
              <span className="text-amber-500 font-semibold">
                · {complexitySummary.highComplexityCount} {isMs ? 'kompleks' : 'complex'}
              </span>
            )}
          </div>
        </div>

        {/* Flash Memory KPI */}
        <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1 font-semibold">
              <HardDrive className="w-3.5 h-3.5 text-teal-500" />
              <span>Flash (ROM)</span>
            </span>
            <span
              className={`font-mono-code text-[10.5px] font-bold ${
                memory.flashPct > 85
                  ? 'text-rose-500'
                  : memory.flashPct > 65
                  ? 'text-amber-500'
                  : 'text-teal-500'
              }`}
            >
              {memory.flashPct}%
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 font-mono-code">
            <span className="text-base font-bold tabular-nums">
              {formatBytes(memory.flashTotalBytes)}
            </span>
            <span className="text-[10.5px] text-slate-500">/ {selectedBoard.flashKB} KB</span>
          </div>
          <svg
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
          >
            <rect
              x="0"
              y="0"
              width={Math.min(100, Math.max(1, memory.flashPct))}
              height="4"
              className={
                memory.flashPct > 85
                  ? 'fill-rose-500'
                  : memory.flashPct > 65
                  ? 'fill-amber-500'
                  : 'fill-teal-500'
              }
            />
          </svg>
        </div>

        {/* SRAM Memory KPI */}
        <div className="p-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1 font-semibold">
              <Cpu className="w-3.5 h-3.5 text-amber-500" />
              <span>SRAM (RAM)</span>
            </span>
            <span
              className={`font-mono-code text-[10.5px] font-bold ${
                memory.sramPct > 85
                  ? 'text-rose-500'
                  : memory.sramPct > 65
                  ? 'text-amber-500'
                  : 'text-sky-500'
              }`}
            >
              {memory.sramPct}%
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 font-mono-code">
            <span className="text-base font-bold tabular-nums">
              {formatBytes(memory.sramTotalBytes)}
            </span>
            <span className="text-[10.5px] text-slate-500">/ {selectedBoard.sramKB} KB</span>
          </div>
          <svg
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
          >
            <rect
              x="0"
              y="0"
              width={Math.min(100, Math.max(1, memory.sramPct))}
              height="4"
              className={
                memory.sramPct > 85
                  ? 'fill-rose-500'
                  : memory.sramPct > 65
                  ? 'fill-amber-500'
                  : 'fill-sky-500'
              }
            />
          </svg>
        </div>
      </div>

      {/* Main Grid: Function Complexity & Memory Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {/* Function Complexity Analysis */}
        <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-xs">
              <GitBranch className="w-3.5 h-3.5 text-violet-500" />
              <span>
                {isMs ? 'Analisis Kerumitan Fungsi' : 'Function Complexity Analysis'}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as FunctionSortMode)}
                aria-label={isMs ? 'Susun fungsi mengikut' : 'Sort functions by'}
                className="h-6 px-1.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10.5px] font-mono-code cursor-pointer"
              >
                <option value="COMPLEXITY">
                  {isMs ? 'Kerumitan (CC)' : 'Complexity (CC)'}
                </option>
                <option value="LINES">{isMs ? 'Bilangan Baris' : 'Line Count'}</option>
                <option value="NESTING">{isMs ? 'Kedalaman Sarang' : 'Nesting Depth'}</option>
                <option value="ORDER">{isMs ? 'Susunan Fail' : 'File Order'}</option>
              </select>
            </div>
          </div>

          {sortedFunctions.length === 0 ? (
            <div className="p-4 text-center text-slate-500 text-[11px]">
              {isMs
                ? 'Tiada takrifan fungsi dikesan dalam fail kod semasa.'
                : 'No function definitions detected in the current sketch files.'}
            </div>
          ) : (
            <div className="divide-y divide-[var(--ide-border-subtle)]/60 max-h-64 overflow-y-auto">
              {sortedFunctions.map((fn) => (
                <button
                  key={fn.id}
                  type="button"
                  onClick={() => handleJumpFunction(fn)}
                  title={
                    isMs
                      ? `Klik untuk lompat ke ${fn.fileName}:${fn.startLine}`
                      : `Click to jump to ${fn.fileName}:${fn.startLine}`
                  }
                  className="w-full px-3 py-2 text-left hover:bg-teal-500/8 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-mono-code text-[11.5px] font-semibold truncate">
                      <span className="text-slate-400 mr-1">{fn.returnType}</span>
                      <span className="text-sky-500 dark:text-sky-400">{fn.name}</span>
                      <span className="text-slate-400">
                        ({fn.paramsPreview.length > 22
                          ? `${fn.paramsPreview.slice(0, 22)}…`
                          : fn.paramsPreview})
                      </span>
                    </div>
                    <div className="text-[10px] font-mono-code text-slate-500 flex flex-wrap gap-x-2 mt-0.5">
                      <span>
                        {fn.fileName}:{fn.startLine}–{fn.endLine}
                      </span>
                      <span>· {fn.codeLines} LOC</span>
                      <span>· {fn.paramsCount} {isMs ? 'param' : 'params'}</span>
                      <span>· {isMs ? 'sarang' : 'depth'} {fn.maxNestingDepth}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-code text-[11px] font-bold px-1.5 py-0.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)]">
                      CC {fn.cyclomaticComplexity}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${ratingBadgeClass(
                        fn.rating
                      )}`}
                    >
                      {ratingLabel(fn.rating, isMs)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Detailed Memory Breakdown & Top Consumers */}
        <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-xs">
              <HardDrive className="w-3.5 h-3.5 text-teal-500" />
              <span>
                {isMs ? 'Pecahan Memori Flash & SRAM' : 'Flash & SRAM Breakdown'}
              </span>
            </div>
            <span className="text-[10.5px] font-mono-code text-slate-500">
              {isMs ? 'Baki SRAM:' : 'Free RAM:'} {formatBytes(memory.sramFreeBytes)}
            </span>
          </div>

          <div className="p-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-2 text-[10.5px] font-mono-code">
              <div className="p-2 rounded-lg bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] space-y-1">
                <div className="font-sans font-semibold text-teal-500 text-[11px]">
                  Flash ({formatBytes(memory.flashTotalBytes)})
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{isMs ? 'Teras/Boot' : 'Core/Boot'}</span>
                  <span>{formatBytes(memory.flashBreakdown.baseRuntimeBytes)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{isMs ? 'Kod & Fungsi' : 'Sketch Code'}</span>
                  <span>{formatBytes(memory.flashBreakdown.codeAndFunctionsBytes)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{isMs ? 'Library' : 'Libraries'}</span>
                  <span>{formatBytes(memory.flashBreakdown.librariesBytes)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>PROGMEM / Str</span>
                  <span>{formatBytes(memory.flashBreakdown.literalsAndProgmemBytes)}</span>
                </div>
              </div>

              <div className="p-2 rounded-lg bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] space-y-1">
                <div className="font-sans font-semibold text-sky-500 text-[11px]">
                  SRAM ({formatBytes(memory.sramTotalBytes)})
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{isMs ? 'Teras/Vektor' : 'Core/Vectors'}</span>
                  <span>{formatBytes(memory.sramBreakdown.baseRuntimeBytes)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{isMs ? 'Global & Array' : 'Globals/Arrays'}</span>
                  <span>{formatBytes(memory.sramBreakdown.globalsAndArraysBytes)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{isMs ? 'Teks RAM' : 'RAM Strings'}</span>
                  <span>{formatBytes(memory.sramBreakdown.ramStringsBytes)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{isMs ? 'Penimbal Lib' : 'Lib Buffers'}</span>
                  <span>{formatBytes(memory.sramBreakdown.libraryBuffersBytes)}</span>
                </div>
              </div>
            </div>

            {memory.topConsumers.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                  {isMs
                    ? 'Pengguna Memori Utama (Global, Array & Penimbal)'
                    : 'Top Memory Consumers (Globals, Arrays & Buffers)'}
                </div>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] divide-y divide-[var(--ide-border-subtle)]/50">
                  {memory.topConsumers.map((item, idx) => {
                    const targetIdx = report.files.findIndex((f) => f.fileName === item.fileName);
                    const clickable = targetIdx >= 0;
                    return (
                      <button
                        key={`${item.name}_${item.line}_${idx}`}
                        type="button"
                        disabled={!clickable}
                        onClick={() => {
                          if (clickable) jumpToCodeLine(item.line, targetIdx);
                        }}
                        className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 text-[11px] font-mono-code ${
                          clickable
                            ? 'hover:bg-teal-500/8 cursor-pointer'
                            : 'opacity-90 cursor-default'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {item.name}
                          </span>
                          <span className="text-[10px] text-slate-500 ml-1.5">
                            {item.typeLabel}
                            {clickable ? ` · ${item.fileName}:${item.line}` : ''}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            item.inProgmem
                              ? 'bg-teal-500/15 text-teal-500'
                              : 'bg-sky-500/12 text-sky-500'
                          }`}
                        >
                          {item.inProgmem ? 'FLASH ' : ''}
                          {formatBytes(item.bytes)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* File Breakdown & Optimization Tips */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {/* Per-File Line Distribution */}
        <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-xs">
              <Layers className="w-3.5 h-3.5 text-sky-500" />
              <span>{isMs ? 'Taburan Baris Mengikut Fail' : 'Per-File Line Distribution'}</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono-code text-slate-500">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-teal-500 inline-block" />
                {isMs ? 'Kod' : 'Code'}
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-sky-500 inline-block" />
                {isMs ? 'Komen' : 'Cmt'}
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-slate-500/50 inline-block" />
                {isMs ? 'Kosong' : 'Blank'}
              </span>
            </div>
          </div>
          <div className="divide-y divide-[var(--ide-border-subtle)]/60">
            {report.files.map((f) => {
              const denom = Math.max(1, f.totalLines);
              const codePct = (f.codeLines / denom) * 100;
              const cmtPct = (f.commentLines / denom) * 100;
              const blankPct = Math.max(0, 100 - codePct - cmtPct);
              return (
                <button
                  key={`${f.fileIndex}_${f.fileName}`}
                  type="button"
                  onClick={() => selectFileTab(f.fileIndex)}
                  className="w-full px-3 py-2 text-left hover:bg-teal-500/8 transition-colors space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-code">
                    <span className="font-semibold truncate">{f.fileName}</span>
                    <span className="text-slate-500 shrink-0">
                      {f.codeLines} {isMs ? 'kod' : 'code'} · {f.commentLines}{' '}
                      {isMs ? 'komen' : 'cmt'} · {f.blankLines} {isMs ? 'kosong' : 'blank'} ({f.totalLines})
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 100 4"
                    preserveAspectRatio="none"
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
                  >
                    <rect x="0" y="0" width={codePct} height="4" className="fill-teal-500" />
                    <rect x={codePct} y="0" width={cmtPct} height="4" className="fill-sky-500" />
                    <rect
                      x={codePct + cmtPct}
                      y="0"
                      width={blankPct}
                      height="4"
                      className="fill-slate-400/40"
                    />
                  </svg>
                </button>
              );
            })}
          </div>
        </section>

        {/* Insights & Optimization Recommendations */}
        <section className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-xs">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>
                {isMs ? 'Cadangan Pengoptimuman & Kualiti' : 'Insights & Optimization Tips'}
              </span>
            </div>
            {memory.includes.length > 0 && (
              <span className="text-[10px] font-mono-code text-slate-500">
                {memory.includes.length} #include
              </span>
            )}
          </div>
          <div className="p-2.5 space-y-2">
            {report.tips.length === 0 ? (
              <div className="px-2.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-[11px] flex items-center gap-2">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isMs
                    ? 'Struktur kod & anggaran memori kelihatan seimbang untuk board yang dipilih.'
                    : 'Code complexity and memory usage look well-balanced for the selected board.'}
                </span>
              </div>
            ) : (
              report.tips.map((tip, idx) => (
                <div
                  key={`${tip.titleEn}_${idx}`}
                  className={`px-2.5 py-2 rounded-lg border text-[11px] space-y-0.5 ${
                    tip.severity === 'warn'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300'
                      : 'bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {tip.severity === 'warn' ? (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Info className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{isMs ? tip.titleMs : tip.titleEn}</span>
                  </div>
                  <p className="text-[10.5px] opacity-85 pl-5">
                    {isMs ? tip.detailMs : tip.detailEn}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
