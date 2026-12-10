import React, { useMemo } from 'react';
import { Activity, AlertTriangle, Cpu, Flame, Zap } from 'lucide-react';
import { useIde } from '../state/useIdeStore';

export const GpioMonitorPane: React.FC = () => {
  const { state, selectedBoard } = useIde();
  const isMs = state.lang === 'ms';

  const pinList = useMemo(() => {
    const seen = new Set<string>();
    const combined: Array<{ pin: string; isAnalog: boolean; isPwm: boolean }> = [];
    for (const p of selectedBoard.digitalPins) {
      if (seen.has(p)) continue;
      seen.add(p);
      combined.push({
        pin: p,
        isAnalog: selectedBoard.analogPins.includes(p),
        isPwm: selectedBoard.pwmPins.includes(p),
      });
    }
    for (const p of selectedBoard.analogPins) {
      if (seen.has(p)) continue;
      seen.add(p);
      combined.push({
        pin: p,
        isAnalog: true,
        isPwm: selectedBoard.pwmPins.includes(p),
      });
    }
    return combined;
  }, [selectedBoard]);

  const metrics = useMemo(() => {
    let totalMa = 0;
    let totalMw = 0;
    let maxTemp = 25;
    let overheatedCount = 0;
    let damagedCount = 0;
    for (const c of state.components) {
      totalMa += Math.max(0, c.runtimeState.currentMa ?? 0);
      totalMw += Math.max(0, c.runtimeState.powerMw ?? 0);
      const temp = c.runtimeState.temperatureC ?? 25;
      if (temp > maxTemp) maxTemp = temp;
      if (c.runtimeState.overheated) overheatedCount++;
      if (c.runtimeState.damaged) damagedCount++;
    }
    return { totalMa, totalMw, maxTemp, overheatedCount, damagedCount };
  }, [state.components]);

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
      {/* Board Summary Strip */}
      <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-mono-code">
        <span className="flex items-center gap-1.5 font-semibold text-teal-500">
          <Cpu className="w-3.5 h-3.5" />
          <span>{selectedBoard.name}</span>
          <span className="text-slate-400">({selectedBoard.voltage}V)</span>
        </span>
        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 flex items-center gap-1">
          <Zap className="w-3 h-3" />
          {metrics.totalMa.toFixed(1)} mA · {(metrics.totalMw / 1000).toFixed(2)} W
        </span>
        <span
          className={`px-1.5 py-0.5 rounded flex items-center gap-1 ${
            metrics.maxTemp >= 75
              ? 'bg-orange-500/20 text-orange-400 font-bold'
              : 'bg-slate-500/15 text-slate-400'
          }`}
        >
          <Flame className="w-3 h-3" />
          {metrics.maxTemp.toFixed(1)}°C
        </span>
        {(state.netlist.faults.length > 0 || metrics.damagedCount > 0) && (
          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-bold flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            {state.netlist.faults.length + metrics.damagedCount} {isMs ? 'Ralat Litar' : 'Faults'}
          </span>
        )}
        <span className="ml-auto text-slate-400 flex items-center gap-1">
          <Activity className="w-3 h-3 text-emerald-400" />
          {(state.simTimeMs / 1000).toFixed(2)}s
        </span>
      </div>

      {/* Live GPIO Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-1.5">
        {pinList.map(({ pin, isAnalog, isPwm }) => {
          const pst = state.pinStates[pin];
          const refInfo = state.netlist.getRefInfo(`board:${pin}`);
          const inputV = state.netlist.getBoardPinInputVoltage(pin);
          const pwmPct = Math.round((pst?.pwmDuty ?? 0) * 100);
          const isHigh = Boolean(pst?.digitalOut) || (inputV !== null && inputV > selectedBoard.voltage * 0.5);
          const displayVoltage =
            pst?.analogOutVoltage !== undefined && pst.analogOutVoltage !== null
              ? pst.analogOutVoltage
              : pst?.mode === 'OUTPUT'
              ? (pst.pwmDuty > 0 && pst.pwmDuty < 1 ? pst.pwmDuty : pst.digitalOut ? 1 : 0) *
                selectedBoard.voltage
              : inputV;

          return (
            <div
              key={pin}
              className={`p-2 rounded-lg border font-mono-code transition-colors ${
                refInfo.shortCircuit
                  ? 'border-rose-500/60 bg-rose-500/12'
                  : isHigh
                  ? 'border-emerald-500/50 bg-emerald-500/10'
                  : refInfo.connected
                  ? 'border-teal-500/35 bg-[var(--ide-header-surface)]'
                  : 'border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)]/60 opacity-80'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-[11.5px] text-slate-800 dark:text-slate-100">
                  {pin}
                </span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold ${
                    refInfo.shortCircuit
                      ? 'bg-rose-600 text-white'
                      : pwmPct > 0 && pwmPct < 100
                      ? 'bg-amber-500/20 text-amber-400'
                      : isHigh
                      ? 'bg-emerald-500/25 text-emerald-400'
                      : 'bg-slate-700/40 text-slate-400'
                  }`}
                >
                  {refInfo.shortCircuit
                    ? 'SHORT'
                    : pwmPct > 0 && pwmPct < 100
                    ? `PWM ${pwmPct}%`
                    : isHigh
                    ? 'HIGH'
                    : 'LOW'}
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>
                  {pst?.mode ?? (refInfo.connected ? 'CONNECTED' : 'IDLE')}
                  {isPwm && !pst?.mode ? '·PWM' : ''}
                  {isAnalog && !pst?.mode ? '·ADC' : ''}
                </span>
                <span className="text-slate-200 font-semibold">
                  {displayVoltage !== null ? `${displayVoltage.toFixed(2)}V` : '—'}
                </span>
              </div>

              {pwmPct > 0 && (
                <div className="mt-1 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.min(100, Math.max(0, pwmPct))}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
