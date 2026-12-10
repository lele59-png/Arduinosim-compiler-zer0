import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Flame,
  Pause,
  Play,
  ShieldCheck,
  SkipForward,
  Square,
  StepForward,
  Wrench,
  X,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';

export const DebugCheckerPane: React.FC = () => {
  const {
    state,
    runSimulator,
    pauseSimulation,
    stopSimulation,
    stepSimulation,
    stepSimulationLine,
    continueSimulationFromBreakpoint,
    toggleBreakpoint,
    jumpToCodeLine,
    repairComponent,
    repairAllDamagedComponents,
    validationReport,
    selectBoard,
    runAutoRepairLoop,
  } = useIde();

  const isMs = state.lang === 'ms';
  const activeFileName = state.files[state.activeFileIndex]?.name ?? state.files[0]?.name ?? 'sketch.ino';
  const fileBreakpoints = state.breakpointsByFile[activeFileName] ?? [];
  const damagedComponents = state.components.filter((c) => c.runtimeState.damaged);
  const hotComponents = state.components.filter(
    (c) => !c.runtimeState.damaged && (c.runtimeState.overheated || (c.runtimeState.temperatureC ?? 25) >= 75)
  );
  const faults = state.netlist.faults;
  const totalIssues = faults.length + damagedComponents.length + hotComponents.length;

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
      {/* Execution & Stepper Controls */}
      <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]">
        <span className="flex items-center gap-1.5 font-semibold text-teal-500 mr-1">
          <Bug className="w-3.5 h-3.5" />
          <span>{isMs ? 'Penyahpepijat & Pemeriksa Litar' : 'Debugger & Circuit Checker'}</span>
        </span>

        {state.pausedAtBreakpointLine !== null ? (
          <button
            type="button"
            onClick={continueSimulationFromBreakpoint}
            className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>{isMs ? 'Teruskan' : 'Continue'}</span>
          </button>
        ) : state.simRunning && !state.simPaused ? (
          <button
            type="button"
            onClick={pauseSimulation}
            className="h-7 px-2.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Pause className="w-3 h-3" />
            <span>{isMs ? 'Jeda' : 'Pause'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={runSimulator}
            className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>{isMs ? 'Mula Debug' : 'Start Debug'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={stepSimulationLine}
          title={isMs ? 'Langkah satu baris kod sumber' : 'Step one source code line'}
          className="h-7 px-2.5 rounded-md border border-teal-500/40 bg-teal-500/12 hover:bg-teal-500/22 text-teal-600 dark:text-teal-300 font-semibold flex items-center gap-1 cursor-pointer"
        >
          <StepForward className="w-3.5 h-3.5" />
          <span>{isMs ? 'Langkah Baris' : 'Step Line'}</span>
        </button>

        <button
          type="button"
          onClick={stepSimulation}
          title={isMs ? 'Langkah satu kitaran VM' : 'Step one VM cycle'}
          className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-teal-500 font-medium flex items-center gap-1 cursor-pointer"
        >
          <SkipForward className="w-3.5 h-3.5" />
          <span>{isMs ? 'Kitaran VM' : 'Tick'}</span>
        </button>

        {state.simRunning && (
          <button
            type="button"
            onClick={stopSimulation}
            className="h-7 px-2 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Square className="w-3 h-3" />
            <span>{isMs ? 'Henti' : 'Stop'}</span>
          </button>
        )}

        <span className="ml-auto font-mono-code text-[11px] text-slate-400">
          {state.pausedAtBreakpointLine !== null
            ? `${isMs ? 'Breakpoint Baris' : 'Breakpoint Line'} ${state.pausedAtBreakpointLine}`
            : state.activeSimLine
            ? `${isMs ? 'Baris Aktif' : 'Active Line'} ${state.activeSimLine}`
            : isMs
            ? 'Klik nombor baris di editor untuk letak breakpoint'
            : 'Click line numbers in editor to toggle breakpoints'}
        </span>
      </div>

      {/* Breakpoints + Watch Variables Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/70 p-2 space-y-1.5">
          <div className="flex items-center justify-between font-semibold text-[11px]">
            <span>
              Breakpoints ({activeFileName} · {fileBreakpoints.length})
            </span>
          </div>
          {fileBreakpoints.length === 0 ? (
            <div className="text-[11px] text-slate-400 py-1">
              {isMs
                ? 'Tiada breakpoint aktif. Klik nombor baris di gutter editor untuk tambah.'
                : 'No active breakpoints. Click a line number in the editor gutter to add one.'}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {fileBreakpoints.map((ln) => (
                <div
                  key={ln}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono-code text-[11px] border ${
                    state.pausedAtBreakpointLine === ln
                      ? 'bg-rose-500 text-white border-rose-400 font-bold'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => jumpToCodeLine(ln)}
                    className="cursor-pointer hover:underline"
                  >
                    {isMs ? `Baris ${ln}` : `Line ${ln}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBreakpoint(activeFileName, ln)}
                    className="cursor-pointer opacity-80 hover:opacity-100"
                    title={isMs ? 'Buang breakpoint' : 'Remove breakpoint'}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/70 p-2 space-y-1.5">
          <div className="font-semibold text-[11px]">
            {isMs ? 'Pembolehubah Pantauan (Watch)' : 'Watch Variables'} ({state.debugWatchVars.length})
          </div>
          {state.debugWatchVars.length === 0 ? (
            <div className="text-[11px] text-slate-400 py-1">
              {isMs
                ? 'Mulakan atau jeda simulasi untuk melihat nilai pembolehubah.'
                : 'Start, pause, or step the simulation to inspect live variable values.'}
            </div>
          ) : (
            <div className="max-h-28 overflow-y-auto space-y-1 font-mono-code text-[11px]">
              {state.debugWatchVars.map((v) => (
                <div
                  key={`${v.scope}_${v.name}`}
                  className="flex items-center justify-between gap-2 px-2 py-0.5 rounded bg-[var(--ide-editor-bg)] border border-[var(--ide-border-subtle)]"
                >
                  <span className="truncate">
                    <span className="text-slate-400 mr-1.5">[{v.scope}]</span>
                    <span className="text-teal-400 font-semibold">{v.name}</span>
                    <span className="text-slate-500 ml-1">({v.type})</span>
                  </span>
                  <span className="text-amber-300 font-semibold shrink-0">{v.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Circuit Checker & Electrical Faults */}
      <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/70 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold">
            {totalIssues === 0 ? (
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-500" />
            )}
            <span>
              {isMs
                ? `Pemeriksa Kesalahan Litar & Haba (${totalIssues})`
                : `Circuit Fault & Thermal Checker (${totalIssues})`}
            </span>
          </div>
          {(damagedComponents.length > 0 || hotComponents.length > 0) && (
            <button
              type="button"
              onClick={repairAllDamagedComponents}
              className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Wrench className="w-3 h-3" />
              <span>{isMs ? 'Baiki & Sejukkan Semua' : 'Repair & Cool All'}</span>
            </button>
          )}
        </div>

        {totalIssues === 0 && state.netlist.diagnostics.length === 0 ? (
          <div className="flex items-center gap-2 text-emerald-500 text-[11px] py-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {isMs
                ? 'Tiada pintasan (short circuit), polariti terbalik, lebihan voltan, atau komponen terlampau panas dikesan.'
                : 'No short circuits, reverse polarity, overvoltage, or thermal overloads detected.'}
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {faults.map((f, idx) => (
              <div
                key={`flt_${idx}`}
                className={`p-2 rounded-md border flex items-start gap-2 text-[11px] ${
                  f.severity === 'CRITICAL'
                    ? 'bg-rose-500/12 border-rose-500/40 text-rose-400'
                    : 'bg-amber-500/12 border-amber-500/35 text-amber-400'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold font-mono-code">
                    [{f.type}] {f.pinOrNet}
                  </div>
                  <div>{isMs ? f.messageMs : f.messageEn}</div>
                </div>
                {f.componentId && (
                  <button
                    type="button"
                    onClick={() => repairComponent(f.componentId!)}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-teal-600 text-white text-[10px] font-semibold shrink-0 cursor-pointer"
                  >
                    {isMs ? 'Reset' : 'Reset'}
                  </button>
                )}
              </div>
            ))}

            {damagedComponents.map((comp) => {
              const def = state.definitions.find((d) => d.id === comp.defId);
              return (
                <div
                  key={`dmg_${comp.instanceId}`}
                  className="p-2 rounded-md border border-rose-500/45 bg-rose-500/15 text-rose-400 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Flame className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      <strong>{comp.label || def?.name || comp.defId}</strong>:{' '}
                      {isMs
                        ? `Rosak/terbakar (${Math.round(comp.runtimeState.temperatureC ?? 100)}°C, ${comp.runtimeState.currentMa.toFixed(1)}mA)`
                        : `Damaged/burnt (${Math.round(comp.runtimeState.temperatureC ?? 100)}°C, ${comp.runtimeState.currentMa.toFixed(1)}mA)`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => repairComponent(comp.instanceId)}
                    className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10.5px] font-semibold shrink-0 cursor-pointer"
                  >
                    {isMs ? 'Ganti / Baiki' : 'Replace / Repair'}
                  </button>
                </div>
              );
            })}

            {hotComponents.map((comp) => {
              const def = state.definitions.find((d) => d.id === comp.defId);
              return (
                <div
                  key={`hot_${comp.instanceId}`}
                  className="p-2 rounded-md border border-orange-500/40 bg-orange-500/12 text-orange-400 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Flame className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      <strong>{comp.label || def?.name || comp.defId}</strong>:{' '}
                      {isMs
                        ? `Amaran suhu tinggi ${Math.round(comp.runtimeState.temperatureC ?? 75)}°C (${Math.round(comp.runtimeState.powerMw ?? 0)} mW)`
                        : `High temperature warning ${Math.round(comp.runtimeState.temperatureC ?? 75)}°C (${Math.round(comp.runtimeState.powerMw ?? 0)} mW)`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => repairComponent(comp.instanceId)}
                    className="px-2 py-0.5 rounded bg-orange-600 hover:bg-orange-500 text-white text-[10.5px] font-semibold shrink-0 cursor-pointer"
                  >
                    {isMs ? 'Sejukkan' : 'Cool Down'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hardware Validation & Simulator Validation */}
      <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/70 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold">
            <ShieldCheck
              className={`w-4 h-4 ${
                validationReport.hardwareReady && validationReport.simulatorReady
                  ? 'text-emerald-500'
                  : 'text-amber-500'
              }`}
            />
            <span>
              {isMs
                ? 'Validasi Hardware & Simulator Sebenar'
                : 'Hardware & Simulator Validation'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10.5px] font-mono-code">
            <span
              className={`px-2 py-0.5 rounded font-semibold ${
                validationReport.simulatorReady
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              SIM: {validationReport.simPassCount}✓ / {validationReport.simWarnCount}! / {validationReport.simErrorCount}✗
            </span>
            <span
              className={`px-2 py-0.5 rounded font-semibold ${
                validationReport.hardwareReady
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              HW: {validationReport.hardwarePassCount}✓ / {validationReport.hardwareWarnCount}! / {validationReport.hardwareErrorCount}✗
            </span>
            {(!validationReport.hardwareReady || !validationReport.simulatorReady) && (
              <button
                type="button"
                onClick={() => void runAutoRepairLoop()}
                className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-500 text-white font-semibold cursor-pointer"
              >
                {isMs ? 'Auto Repair' : 'Auto Repair'}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          {validationReport.items.map((chk) => (
            <div
              key={chk.id}
              className={`p-2 rounded-md border flex items-start justify-between gap-2 text-[11px] ${
                chk.severity === 'error'
                  ? 'bg-rose-500/10 border-rose-500/35 text-rose-400'
                  : chk.severity === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  : 'bg-emerald-500/8 border-emerald-500/25 text-emerald-400'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <span className="font-mono-code text-[10px] px-1 rounded bg-black/20">
                    {chk.domain}
                  </span>
                  <span>{isMs ? chk.titleMs : chk.titleEn}</span>
                </div>
                <div className="opacity-90 mt-0.5">{isMs ? chk.detailMs : chk.detailEn}</div>
              </div>
              {chk.boardIdSuggestion && (
                <button
                  type="button"
                  onClick={() => selectBoard(chk.boardIdSuggestion!)}
                  className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10.5px] font-semibold shrink-0 cursor-pointer"
                >
                  {isMs ? 'Tukar Board' : 'Switch Board'}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
