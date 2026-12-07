import React from 'react';
import { Music, Pause, Play, RotateCcw, SkipForward, Square } from 'lucide-react';
import { freqToMusicalNote } from '../sim/displayRenderer';
import { useIde } from '../state/useIdeStore';

export const SimulationTransportBar: React.FC = () => {
  const {
    state,
    t,
    runSimulator,
    pauseSimulation,
    stopSimulation,
    stepSimulation,
    resetSimulation,
    setSimSpeed,
  } = useIde();

  const active = state.simRunning && !state.simPaused;
  const activeToneComp = state.components.find(
    (c) => c.runtimeState.buzzerOn && c.runtimeState.buzzerFreq > 0
  );
  const activeFreq = activeToneComp?.runtimeState.buzzerFreq ?? 0;
  const activeNote = activeFreq > 0 ? freqToMusicalNote(activeFreq) : '';

  return (
    <div className="w-full shrink-0 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] px-2.5 py-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
      <button
        type="button"
        onClick={() => (active ? pauseSimulation() : runSimulator())}
        title={active ? t.pauseSim : t.runSim}
        className="h-8 w-8 rounded-md flex items-center justify-center text-emerald-500 hover:bg-emerald-500/15 transition-colors cursor-pointer shrink-0"
      >
        {active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
      </button>

      <button
        type="button"
        onClick={stopSimulation}
        disabled={!state.simRunning}
        title={t.stopSim}
        className="h-8 w-8 rounded-md flex items-center justify-center text-rose-500 disabled:text-slate-400/50 hover:bg-rose-500/15 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default shrink-0"
      >
        <Square className="w-3.5 h-3.5 fill-current" />
      </button>

      <button
        type="button"
        onClick={stepSimulation}
        title={t.stepSim}
        className="h-8 w-8 rounded-md flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
      >
        <SkipForward className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={resetSimulation}
        title={t.resetSim}
        className="h-8 w-8 rounded-md flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
      >
        <RotateCcw className="w-4 h-4" />
      </button>

      <div className="flex items-center gap-1 pl-1 shrink-0">
        {[0.5, 1, 2].map((spd) => {
          const selected = state.simSpeed === spd;
          return (
            <button
              key={spd}
              type="button"
              onClick={() => setSimSpeed(spd)}
              className={`h-6 px-2 rounded text-[11px] font-mono-code font-medium cursor-pointer transition-colors ${
                selected
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-200/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-300/70 dark:hover:bg-slate-700/70'
              }`}
            >
              {spd}x
            </button>
          );
        })}
      </div>

      {activeFreq > 0 && (
        <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-500 font-mono-code text-[11px] font-semibold shrink-0">
          <Music className="w-3 h-3" />
          <span>
            {Math.round(activeFreq)} Hz{activeNote ? ` · ${activeNote}` : ''}
          </span>
        </span>
      )}

      <span className="ml-auto font-mono-code text-xs text-teal-600 dark:text-teal-400 shrink-0 pl-2">
        {(state.simTimeMs / 1000).toFixed(2)}s
      </span>
    </div>
  );
};
