import type {
  BoardDefinition,
  ComponentDefinition,
  PlacedComponent,
  WireConnection,
} from '../types/models';
import {
  BREADBOARD_HOLES,
  findNearestBreadboardHole,
  getBoardPins,
  getRotatedComponentPinPos,
} from './breadboardLayout';

export type PinModeType = 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';

export interface BoardPinElectricalState {
  mode: PinModeType;
  digitalOut: number;
  pwmDuty: number;
  toneFreq: number;
  analogOutVoltage?: number | null;
}

export interface NetNodeInfo {
  netId: string;
  voltage: number | null;
  pwmDuty: number;
  isGnd: boolean;
  isVcc: boolean;
  shortCircuit: boolean;
  members: string[];
  boardPins: string[];
}

export interface RefInfo {
  netId: string | null;
  connected: boolean;
  voltage: number | null;
  shortCircuit: boolean;
}

export interface CircuitDiagnostic {
  severity: 'error' | 'warning';
  code: string;
  messageMs: string;
  messageEn: string;
  ref?: string;
}

export interface ElectricalFault {
  type: string;
  severity: 'CRITICAL' | 'WARNING';
  pinOrNet: string;
  componentId?: string;
  messageMs: string;
  messageEn: string;
}

export interface NetlistResult {
  refToNetId: Record<string, string>;
  nets: Record<string, NetNodeInfo>;
  shortCircuitDetected: boolean;
  diagnostics: CircuitDiagnostic[];
  faults: ElectricalFault[];
  getRefInfo(ref: string): RefInfo;
  getPinVoltage(compId: string, pinName: string): number | null;
  getPinPwm(compId: string, pinName: string): number;
  getBoardPinInputVoltage(pinName: string): number | null;
  getBoardPinForCompPin(compId: string, pinName: string): string | null;
  isCompPinConnectedToGnd(compId: string, pinName: string): boolean;
  isCompPinConnectedToVcc(compId: string, pinName: string): boolean;
}

function normalizeBoardRef(ref: string): string {
  return ref === 'board:GND2' ? 'board:GND' : ref;
}

class UnionFind {
  private parent = new Map<string, string>();

  add(x: string): void {
    if (!this.parent.has(x)) this.parent.set(x, x);
  }

  find(x: string): string {
    this.add(x);
    let p = this.parent.get(x)!;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }

  groups(): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const k of this.parent.keys()) {
      const r = this.find(k);
      const list = map.get(r);
      if (list) list.push(k);
      else map.set(r, [k]);
    }
    return map;
  }
}

interface NetDrive {
  strongVoltages: number[];
  weakPullups: number[];
  pwms: number[];
  hasGnd: boolean;
  hasVcc: boolean;
  boardPins: string[];
  outputPinCount: number;
}

export function solveCircuitNetlist(
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  wires: WireConnection[],
  boardPinStates: Record<string, BoardPinElectricalState>
): NetlistResult {
  const uf = new UnionFind();
  const defById = new Map(definitions.map((d) => [d.id, d]));

  for (const bp of getBoardPins(board)) {
    uf.add(normalizeBoardRef(bp.ref));
  }

  for (const h of BREADBOARD_HOLES) {
    uf.union(h.ref, h.stripId);
  }

  for (const comp of components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    for (const p of def.pins) {
      const ref = `${comp.instanceId}:${p.name}`;
      uf.add(ref);
      const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
      const hole = findNearestBreadboardHole(px, py);
      if (hole) {
        uf.union(ref, hole.ref);
      }
    }
    if (def.model === 'pushbutton') {
      uf.union(`${comp.instanceId}:1A`, `${comp.instanceId}:2A`);
      uf.union(`${comp.instanceId}:1B`, `${comp.instanceId}:2B`);
      if (comp.runtimeState.pressed) {
        uf.union(`${comp.instanceId}:1A`, `${comp.instanceId}:1B`);
      }
    } else if (def.model === 'toggleswitch') {
      if (comp.runtimeState.toggled) {
        uf.union(`${comp.instanceId}:COM`, `${comp.instanceId}:R`);
      } else {
        uf.union(`${comp.instanceId}:COM`, `${comp.instanceId}:L`);
      }
    } else if (def.model === 'dip_switch_4') {
      const dips = comp.runtimeState.dipStates ?? [false, false, false, false];
      for (let i = 0; i < 4; i++) {
        if (dips[i]) {
          uf.union(`${comp.instanceId}:A${i + 1}`, `${comp.instanceId}:B${i + 1}`);
        }
      }
    } else if (def.model === 'tilt_switch') {
      if (comp.runtimeState.toggled || comp.runtimeState.pressed) {
        uf.union(`${comp.instanceId}:P1`, `${comp.instanceId}:P2`);
      }
    }
  }

  for (const w of wires) {
    uf.union(normalizeBoardRef(w.fromRef), normalizeBoardRef(w.toRef));
  }

  const rawGroups = uf.groups();
  const refToRawNet = new Map<string, string>();
  for (const [root, members] of rawGroups.entries()) {
    for (const m of members) refToRawNet.set(m, root);
  }

  const compById = new Map(components.map((c) => [c.instanceId, c]));

  const getNetDrive = (members: string[]): NetDrive => {
    const drive: NetDrive = {
      strongVoltages: [],
      weakPullups: [],
      pwms: [],
      hasGnd: false,
      hasVcc: false,
      boardPins: [],
      outputPinCount: 0,
    };
    for (const m of members) {
      if (m.startsWith('board:')) {
        const pinName = m.slice(6);
        drive.boardPins.push(pinName);
        if (pinName === 'GND') {
          drive.strongVoltages.push(0);
          drive.hasGnd = true;
        } else if (pinName === '5V' || pinName === 'VIN') {
          drive.strongVoltages.push(board.voltage);
          drive.hasVcc = true;
        } else if (pinName === '3.3V') {
          drive.strongVoltages.push(3.3);
          drive.hasVcc = true;
        } else {
          const st = boardPinStates[pinName];
          if (!st) continue;
          if (st.mode === 'OUTPUT') {
            drive.outputPinCount++;
            if (st.analogOutVoltage !== undefined && st.analogOutVoltage !== null) {
              drive.strongVoltages.push(st.analogOutVoltage);
              drive.pwms.push(st.analogOutVoltage / Math.max(0.1, board.voltage));
            } else if (st.pwmDuty > 0 && st.pwmDuty < 1) {
              drive.strongVoltages.push(board.voltage * st.pwmDuty);
              drive.pwms.push(st.pwmDuty);
            } else {
              drive.strongVoltages.push(st.digitalOut !== 0 ? board.voltage : 0);
              drive.pwms.push(st.digitalOut !== 0 ? 1 : 0);
            }
          } else if (st.mode === 'INPUT_PULLUP') {
            drive.weakPullups.push(board.voltage);
          }
        }
        continue;
      }

      const sep = m.indexOf(':');
      if (sep > 0) {
        const compId = m.slice(0, sep);
        const pinName = m.slice(sep + 1);
        const comp = compById.get(compId);
        const def = comp ? defById.get(comp.defId) : undefined;
        if (comp && def) {
          if (def.model === 'battery' || def.model === 'battery_lipo') {
            if (pinName === '+') {
              const vNom = Number(
                comp.params.voltage ?? def.params.voltage ?? (def.model === 'battery_lipo' ? 3.7 : 9)
              );
              const pct = Math.max(0, Math.min(100, comp.runtimeState.batteryPct ?? 100));
              const rInt = Number(
                comp.params.internalResistanceOhm ?? (def.model === 'battery_lipo' ? 0.08 : 1.2)
              );
              const iLoadA = Math.max(0, (comp.runtimeState.currentMa ?? 0) / 1000);
              const vNoLoad =
                def.model === 'battery_lipo'
                  ? vNom * (0.86 + 0.27 * (pct / 100))
                  : vNom * (0.65 + 0.35 * (pct / 100));
              const vOut = pct <= 0.5 ? 0 : Math.max(0, vNoLoad - iLoadA * rInt);
              drive.strongVoltages.push(vOut);
              drive.hasVcc = true;
            } else if (pinName === '-') {
              drive.strongVoltages.push(0);
              drive.hasGnd = true;
            }
          } else if (def.model === 'power_supply') {
            if (pinName === '5V') {
              drive.strongVoltages.push(5);
              drive.hasVcc = true;
            } else if (pinName === '3.3V') {
              drive.strongVoltages.push(3.3);
              drive.hasVcc = true;
            } else if (pinName === 'GND') {
              drive.strongVoltages.push(0);
              drive.hasGnd = true;
            }
          }
        }
      }
    }
    return drive;
  };

  const rawVoltage = new Map<string, number | null>();
  const rawPwm = new Map<string, number>();
  const rawGnd = new Map<string, boolean>();
  const rawVcc = new Map<string, boolean>();

  for (const [root, members] of rawGroups.entries()) {
    const d = getNetDrive(members);
    rawGnd.set(root, d.hasGnd);
    rawVcc.set(root, d.hasVcc);
    rawPwm.set(root, d.pwms[0] ?? 1);
    if (d.strongVoltages.length > 0) {
      const avg = d.strongVoltages.reduce((a, b) => a + b, 0) / d.strongVoltages.length;
      rawVoltage.set(root, avg);
    } else if (d.weakPullups.length > 0) {
      rawVoltage.set(root, d.weakPullups[0]);
    } else {
      rawVoltage.set(root, null);
    }
  }

  // Active sources & analog sensors
  for (const comp of components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    if (def.model === 'battery' || def.model === 'battery_lipo') {
      const vPlusNet = refToRawNet.get(`${comp.instanceId}:+`);
      const vMinusNet = refToRawNet.get(`${comp.instanceId}:-`);
      const vNom = Number(
        comp.params.voltage ?? def.params.voltage ?? (def.model === 'battery_lipo' ? 3.7 : 9)
      );
      const pct = Math.max(0, Math.min(100, comp.runtimeState.batteryPct ?? 100));
      const rInt = Number(
        comp.params.internalResistanceOhm ?? (def.model === 'battery_lipo' ? 0.08 : 1.2)
      );
      const iLoadA = Math.max(0, (comp.runtimeState.currentMa ?? 0) / 1000);
      const vNoLoad =
        def.model === 'battery_lipo'
          ? vNom * (0.86 + 0.27 * (pct / 100))
          : vNom * (0.65 + 0.35 * (pct / 100));
      const vOut = pct <= 0.5 ? 0 : Math.max(0, vNoLoad - iLoadA * rInt);
      if (vPlusNet) {
        rawVoltage.set(vPlusNet, vOut);
        rawVcc.set(vPlusNet, true);
      }
      if (vMinusNet) {
        rawVoltage.set(vMinusNet, 0);
        rawGnd.set(vMinusNet, true);
      }
    } else if (def.model === 'power_supply') {
      const n5 = refToRawNet.get(`${comp.instanceId}:5V`);
      const n33 = refToRawNet.get(`${comp.instanceId}:3.3V`);
      const nG = refToRawNet.get(`${comp.instanceId}:GND`);
      if (n5) {
        rawVoltage.set(n5, 5);
        rawVcc.set(n5, true);
      }
      if (n33) {
        rawVoltage.set(n33, 3.3);
        rawVcc.set(n33, true);
      }
      if (nG) {
        rawVoltage.set(nG, 0);
        rawGnd.set(nG, true);
      }
    } else if (def.model === 'potentiometer') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const sigNet = refToRawNet.get(`${comp.instanceId}:SIG`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (sigNet && vcc !== null && gnd !== null) {
        const pct = comp.runtimeState.knobPct / 100;
        rawVoltage.set(sigNet, gnd + pct * (vcc - gnd));
      }
    } else if (def.model === 'ldr') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const sigNet = refToRawNet.get(`${comp.instanceId}:SIG`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : 0;
      if (sigNet && vcc !== null && gnd !== null) {
        const pct = comp.runtimeState.lightPct / 100;
        rawVoltage.set(sigNet, gnd + pct * (vcc - gnd));
      }
    } else if (def.model === 'pir') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const outNet = refToRawNet.get(`${comp.instanceId}:OUT`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (outNet && vcc !== null && vcc >= 3 && gnd !== null && gnd < 1) {
        rawVoltage.set(outNet, comp.runtimeState.motionDetected ? 3.3 : 0);
      }
    } else if (def.model === 'touch_ttp223') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const sigNet = refToRawNet.get(`${comp.instanceId}:SIG`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (sigNet && vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1) {
        rawVoltage.set(sigNet, comp.runtimeState.pressed ? Math.min(vcc, 3.3) : 0);
      }
    } else if (def.model === 'soil_moisture') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const aoNet = refToRawNet.get(`${comp.instanceId}:AO`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (aoNet && vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1) {
        const moisture = Math.max(0, Math.min(100, comp.runtimeState.moisturePct ?? 45)) / 100;
        rawVoltage.set(aoNet, gnd + moisture * (vcc - gnd));
      }
    } else if (def.model === 'mic_sound') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const aoNet = refToRawNet.get(`${comp.instanceId}:AO`);
      const doNet = refToRawNet.get(`${comp.instanceId}:DO`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1) {
        const levelPct = Math.max(0, Math.min(100, comp.runtimeState.soundLevelPct ?? Number(comp.params.soundLevelPct ?? 25)));
        const threshPct = Math.max(0, Math.min(100, Number(comp.params.soundThresholdPct ?? def.params.soundThresholdPct ?? 55)));
        if (aoNet) {
          rawVoltage.set(aoNet, gnd + (levelPct / 100) * (vcc - gnd));
        }
        if (doNet) {
          rawVoltage.set(doNet, levelPct >= threshPct ? Math.min(vcc, 3.3) : 0);
        }
      }
    } else if (def.model === 'joystick_ky023') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:5V`) ?? refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const vrxNet = refToRawNet.get(`${comp.instanceId}:VRX`);
      const vryNet = refToRawNet.get(`${comp.instanceId}:VRY`);
      const swNet = refToRawNet.get(`${comp.instanceId}:SW`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1) {
        const jx = Math.max(0, Math.min(100, comp.runtimeState.joyX ?? 50)) / 100;
        const jy = Math.max(0, Math.min(100, comp.runtimeState.joyY ?? 50)) / 100;
        if (vrxNet) rawVoltage.set(vrxNet, gnd + jx * (vcc - gnd));
        if (vryNet) rawVoltage.set(vryNet, gnd + jy * (vcc - gnd));
        if (swNet) rawVoltage.set(swNet, comp.runtimeState.pressed ? 0 : vcc);
      } else if (swNet && comp.runtimeState.pressed && gnd !== null && gnd < 1) {
        rawVoltage.set(swNet, 0);
      }
    } else if (def.model === 'rotary_encoder') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:+`) ?? refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const clkNet = refToRawNet.get(`${comp.instanceId}:CLK`);
      const dtNet = refToRawNet.get(`${comp.instanceId}:DT`);
      const swNet = refToRawNet.get(`${comp.instanceId}:SW`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      const hi = vcc !== null ? Math.min(vcc, 3.3) : board.voltage;
      if (gnd !== null && gnd < 1) {
        if (clkNet) rawVoltage.set(clkNet, comp.runtimeState.rotaryPhaseA ? hi : 0);
        if (dtNet) rawVoltage.set(dtNet, comp.runtimeState.rotaryPhaseB ? hi : 0);
        if (swNet) rawVoltage.set(swNet, comp.runtimeState.pressed ? 0 : hi);
      }
    } else if (def.model === 'ir_obstacle') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const outNet = refToRawNet.get(`${comp.instanceId}:OUT`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (outNet && vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1) {
        rawVoltage.set(outNet, comp.runtimeState.obstacleDetected ? 0 : Math.min(vcc, 3.3));
      }
    } else if (def.model === 'flame_sensor') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const aoNet = refToRawNet.get(`${comp.instanceId}:AO`);
      const doNet = refToRawNet.get(`${comp.instanceId}:DO`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1) {
        const flame = Boolean(comp.runtimeState.flameDetected);
        if (aoNet) rawVoltage.set(aoNet, flame ? gnd + 0.85 * (vcc - gnd) : gnd + 0.08 * (vcc - gnd));
        if (doNet) rawVoltage.set(doNet, flame ? Math.min(vcc, 3.3) : 0);
      }
    } else if (def.model === 'gas_mq2') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const aoNet = refToRawNet.get(`${comp.instanceId}:AO`);
      const doNet = refToRawNet.get(`${comp.instanceId}:DO`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (vcc !== null && vcc >= 3.3 && gnd !== null && gnd < 1) {
        const ppm = Math.max(100, Math.min(2000, comp.runtimeState.gasPpm ?? 180));
        const ratio = (ppm - 100) / 1900;
        if (aoNet) rawVoltage.set(aoNet, gnd + ratio * (vcc - gnd));
        if (doNet) rawVoltage.set(doNet, ppm >= 500 ? Math.min(vcc, 3.3) : 0);
      }
    } else if (def.model === 'water_level') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const sigNet = refToRawNet.get(`${comp.instanceId}:SIG`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (sigNet && vcc !== null && vcc >= 2.5 && gnd !== null && gnd < 1) {
        const pct = Math.max(0, Math.min(100, comp.runtimeState.waterLevelPct ?? 0)) / 100;
        rawVoltage.set(sigNet, gnd + pct * (vcc - gnd));
      }
    } else if (def.model === 'hall_sensor') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const outNet = refToRawNet.get(`${comp.instanceId}:OUT`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      if (outNet && vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1) {
        rawVoltage.set(outNet, comp.runtimeState.magneticDetected ? 0 : Math.min(vcc, 3.3));
      }
    } else if (def.model === 'voltage_reg_7805') {
      const inNet = refToRawNet.get(`${comp.instanceId}:IN`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const outNet = refToRawNet.get(`${comp.instanceId}:OUT`);
      const vin = inNet ? rawVoltage.get(inNet) ?? null : null;
      const vgnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      const vReg = Number(comp.params.outputVoltage ?? def.params.outputVoltage ?? 5.0);
      if (outNet && vin !== null && vgnd !== null && vgnd < 1) {
        if (vin >= vReg + 1.8) {
          rawVoltage.set(outNet, vReg);
          rawVcc.set(outNet, true);
        } else if (vin >= 2.0) {
          rawVoltage.set(outNet, Math.max(0, vin - 1.8));
        }
      }
    } else if (def.model === 'ic_74hc595') {
      const vccNet = refToRawNet.get(`${comp.instanceId}:VCC`);
      const gndNet = refToRawNet.get(`${comp.instanceId}:GND`);
      const oeNet = refToRawNet.get(`${comp.instanceId}:OE`);
      const vcc = vccNet ? rawVoltage.get(vccNet) ?? null : null;
      const gnd = gndNet ? rawVoltage.get(gndNet) ?? null : null;
      const vOe = oeNet ? rawVoltage.get(oeNet) ?? null : null;
      const enabled = vOe === null || vOe < 1.5;
      if (vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1 && enabled) {
        const regByte = comp.runtimeState.shiftRegByte ?? 0;
        for (let b = 0; b < 8; b++) {
          const qNet = refToRawNet.get(`${comp.instanceId}:Q${b}`);
          if (qNet) {
            rawVoltage.set(qNet, (regByte & (1 << b)) !== 0 ? vcc : 0);
          }
        }
      }
    }
  }

  // Passive propagation through resistors, diodes, NPN transistors, MOSFETs
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    for (const comp of components) {
      const def = defById.get(comp.defId);
      if (!def) continue;
      if (def.model === 'resistor') {
        const n1 = refToRawNet.get(`${comp.instanceId}:P1`);
        const n2 = refToRawNet.get(`${comp.instanceId}:P2`);
        if (!n1 || !n2 || n1 === n2) continue;
        const v1 = rawVoltage.get(n1) ?? null;
        const v2 = rawVoltage.get(n2) ?? null;
        if (v1 !== null && v2 === null) {
          rawVoltage.set(n2, v1);
          rawPwm.set(n2, rawPwm.get(n1) ?? 1);
          if (rawGnd.get(n1)) rawGnd.set(n2, true);
          if (rawVcc.get(n1)) rawVcc.set(n2, true);
          changed = true;
        } else if (v2 !== null && v1 === null) {
          rawVoltage.set(n1, v2);
          rawPwm.set(n1, rawPwm.get(n2) ?? 1);
          if (rawGnd.get(n2)) rawGnd.set(n1, true);
          if (rawVcc.get(n2)) rawVcc.set(n1, true);
          changed = true;
        }
      } else if (def.model === 'diode') {
        const nA = refToRawNet.get(`${comp.instanceId}:A`);
        const nK = refToRawNet.get(`${comp.instanceId}:K`);
        if (!nA || !nK || nA === nK) continue;
        const vA = rawVoltage.get(nA) ?? null;
        const vK = rawVoltage.get(nK) ?? null;
        if (vA !== null && vA > 0.7 && vK === null) {
          rawVoltage.set(nK, Math.max(0, vA - 0.7));
          if (rawVcc.get(nA)) rawVcc.set(nK, true);
          changed = true;
        }
      } else if (def.model === 'transistor') {
        const nB = refToRawNet.get(`${comp.instanceId}:B`);
        const nC = refToRawNet.get(`${comp.instanceId}:C`);
        const nE = refToRawNet.get(`${comp.instanceId}:E`);
        if (!nB || !nC || !nE || nC === nE) continue;
        const vB = rawVoltage.get(nB) ?? null;
        const vE = rawVoltage.get(nE) ?? null;
        const vC = rawVoltage.get(nC) ?? null;
        if (vB !== null && (vE === null || vB - vE >= 0.7)) {
          if (vE !== null && vC === null) {
            rawVoltage.set(nC, vE);
            if (rawGnd.get(nE)) rawGnd.set(nC, true);
            changed = true;
          } else if (vC !== null && vE === null) {
            rawVoltage.set(nE, Math.max(0, vC - 0.2));
            if (rawVcc.get(nC)) rawVcc.set(nE, true);
            changed = true;
          }
        }
      } else if (def.model === 'mosfet') {
        const nG = refToRawNet.get(`${comp.instanceId}:G`);
        const nD = refToRawNet.get(`${comp.instanceId}:D`);
        const nS = refToRawNet.get(`${comp.instanceId}:S`);
        if (!nG || !nD || !nS || nD === nS) continue;
        const vG = rawVoltage.get(nG) ?? null;
        const vS = rawVoltage.get(nS) ?? null;
        const vD = rawVoltage.get(nD) ?? null;
        if (vG !== null && (vS === null || vG - vS >= 1.8)) {
          if (vS !== null && vD === null) {
            rawVoltage.set(nD, vS);
            if (rawGnd.get(nS)) rawGnd.set(nD, true);
            changed = true;
          } else if (vD !== null && vS === null) {
            rawVoltage.set(nS, vD);
            if (rawVcc.get(nD)) rawVcc.set(nS, true);
            changed = true;
          }
        }
      } else if (def.model === 'inductor') {
        const n1 = refToRawNet.get(`${comp.instanceId}:P1`);
        const n2 = refToRawNet.get(`${comp.instanceId}:P2`);
        if (!n1 || !n2 || n1 === n2) continue;
        const v1 = rawVoltage.get(n1) ?? null;
        const v2 = rawVoltage.get(n2) ?? null;
        if (v1 !== null && v2 === null) {
          rawVoltage.set(n2, v1);
          rawPwm.set(n2, rawPwm.get(n1) ?? 1);
          if (rawGnd.get(n1)) rawGnd.set(n2, true);
          if (rawVcc.get(n1)) rawVcc.set(n2, true);
          changed = true;
        } else if (v2 !== null && v1 === null) {
          rawVoltage.set(n1, v2);
          rawPwm.set(n1, rawPwm.get(n2) ?? 1);
          if (rawGnd.get(n2)) rawGnd.set(n1, true);
          if (rawVcc.get(n2)) rawVcc.set(n1, true);
          changed = true;
        }
      } else if (def.model === 'diode_zener') {
        const nA = refToRawNet.get(`${comp.instanceId}:A`);
        const nK = refToRawNet.get(`${comp.instanceId}:K`);
        if (!nA || !nK || nA === nK) continue;
        const vA = rawVoltage.get(nA) ?? null;
        const vK = rawVoltage.get(nK) ?? null;
        const vz = Number(comp.params.zenerVoltage ?? def.params.zenerVoltage ?? 5.1);
        if (vA !== null && vA > 0.7 && vK === null) {
          rawVoltage.set(nK, Math.max(0, vA - 0.7));
          if (rawVcc.get(nA)) rawVcc.set(nK, true);
          changed = true;
        } else if (vK !== null && vA !== null && vK - vA > vz && !rawGnd.get(nK)) {
          rawVoltage.set(nK, vA + vz);
          changed = true;
        } else if (vK !== null && vA === null && vK >= vz) {
          rawVoltage.set(nA, Math.max(0, vK - vz));
          changed = true;
        }
      } else if (def.model === 'transistor_pnp') {
        const nB = refToRawNet.get(`${comp.instanceId}:B`);
        const nC = refToRawNet.get(`${comp.instanceId}:C`);
        const nE = refToRawNet.get(`${comp.instanceId}:E`);
        if (!nB || !nC || !nE || nC === nE) continue;
        const vB = rawVoltage.get(nB) ?? null;
        const vE = rawVoltage.get(nE) ?? null;
        const vC = rawVoltage.get(nC) ?? null;
        if (vE !== null && (vB === null || vE - vB >= 0.7)) {
          if (vC === null) {
            rawVoltage.set(nC, Math.max(0, vE - 0.2));
            if (rawVcc.get(nE)) rawVcc.set(nC, true);
            changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }

  const nets: Record<string, NetNodeInfo> = {};
  const refToNetId: Record<string, string> = {};
  const diagnostics: CircuitDiagnostic[] = [];
  let shortCircuitDetected = false;
  let netCounter = 1;

  for (const [root, members] of rawGroups.entries()) {
    const hasBoardOrComp = members.some(
      (m) => m.startsWith('board:') || m.startsWith('comp_') || m.includes(':')
    );
    if (!hasBoardOrComp && members.length < 2) continue;

    const netId = `N${netCounter++}`;
    const d = getNetDrive(members);
    const shortCircuit =
      d.strongVoltages.some((v) => v >= 2.5) && d.strongVoltages.some((v) => v <= 0.4);
    if (shortCircuit) {
      shortCircuitDetected = true;
      diagnostics.push({
        severity: 'error',
        code: 'SHORT_CIRCUIT',
        messageMs: `Litar pintas dikesan pada ${netId} (${d.boardPins.join(', ') || 'nod kuasa/GND'})`,
        messageEn: `Short circuit detected on ${netId} (${d.boardPins.join(', ') || 'power/GND rail'})`,
        ref: members[0],
      });
    } else if (d.outputPinCount > 1) {
      diagnostics.push({
        severity: 'warning',
        code: 'PIN_CONFLICT',
        messageMs: `Konflik pin: ${d.outputPinCount} pin OUTPUT memacu nod yang sama (${d.boardPins.join(', ')})`,
        messageEn: `Pin conflict: ${d.outputPinCount} OUTPUT pins driving the same net (${d.boardPins.join(', ')})`,
        ref: members[0],
      });
    }

    nets[netId] = {
      netId,
      voltage: rawVoltage.get(root) ?? null,
      pwmDuty: rawPwm.get(root) ?? 1,
      isGnd: rawGnd.get(root) ?? false,
      isVcc: rawVcc.get(root) ?? false,
      shortCircuit,
      members,
      boardPins: d.boardPins,
    };
    for (const m of members) {
      refToNetId[m] = netId;
    }
  }

  // Open-circuit / disconnected component diagnostics
  const hasRealElectricalPeer = (members: string[], selfNorm: string): boolean => {
    const strips = new Set<string>();
    for (const m of members) {
      if (m === selfNorm) continue;
      if (m.startsWith('bb_')) {
        strips.add(m);
        continue;
      }
      if (m.startsWith('bb:')) continue;
      return true;
    }
    if (selfNorm.startsWith('board:')) {
      return strips.size > 0;
    }
    return strips.size > 1;
  };

  for (const comp of components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    const unlinkedPins = def.pins.filter((p) => {
      const ref = `${comp.instanceId}:${p.name}`;
      const nid = refToNetId[ref];
      if (!nid) return true;
      const n = nets[nid];
      return !n || !hasRealElectricalPeer(n.members, ref);
    });
    if (def.pins.length > 0 && unlinkedPins.length === def.pins.length) {
      diagnostics.push({
        severity: 'warning',
        code: 'OPEN_COMPONENT',
        messageMs: `${def.nameMs} tiada sambungan litar (terapung / open circuit).`,
        messageEn: `${def.name} has no circuit connections (floating / open circuit).`,
        ref: `${comp.instanceId}:${def.pins[0].name}`,
      });
    }
  }

  // Advanced Circuit Checker: Overvoltage GPIO (3.3V MCUs), Reverse Polarity, Part Overvoltage, Unresisted LED
  const resistorNets = new Set<string>();
  for (const comp of components) {
    const def = defById.get(comp.defId);
    if (!def || def.model !== 'resistor') continue;
    const n1 = refToNetId[`${comp.instanceId}:P1`];
    const n2 = refToNetId[`${comp.instanceId}:P2`];
    if (n1) resistorNets.add(n1);
    if (n2) resistorNets.add(n2);
  }

  const powerPinNames = new Set(['GND', 'GND2', '5V', '3.3V', 'VIN']);
  if (board.voltage <= 3.6) {
    for (const bp of getBoardPins(board)) {
      if (powerPinNames.has(bp.pinName)) continue;
      const nid = refToNetId[normalizeBoardRef(bp.ref)];
      if (!nid) continue;
      const v = nets[nid]?.voltage ?? null;
      if (v !== null && v > 3.65) {
        diagnostics.push({
          severity: 'error',
          code: 'OVERVOLTAGE_GPIO',
          messageMs: `Voltan berlebihan (${v.toFixed(1)}V) pada pin 3.3V ${bp.pinName} (${board.name})! Risiko kerosakan MCU.`,
          messageEn: `Overvoltage (${v.toFixed(1)}V) on 3.3V pin ${bp.pinName} (${board.name})! Risk of MCU pin damage.`,
          ref: bp.ref,
        });
      }
    }
  }

  const getVolt = (compId: string, pinName: string): number | null => {
    const nid = refToNetId[`${compId}:${pinName}`];
    return nid ? nets[nid]?.voltage ?? null : null;
  };

  for (const comp of components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    const label = comp.label ? `${def.nameMs} (${comp.label})` : def.nameMs;
    const labelEn = comp.label ? `${def.name} (${comp.label})` : def.name;

    if (def.model === 'capacitor') {
      const isPol = Boolean(comp.params.polarized ?? def.params.polarized);
      const pPos = isPol ? '+' : (def.pins[0]?.name ?? 'P1');
      const pNeg = isPol ? '-' : (def.pins[1]?.name ?? 'P2');
      const vPos = getVolt(comp.instanceId, pPos);
      const vNeg = getVolt(comp.instanceId, pNeg);
      const rating = Number(comp.params.voltageRating ?? def.params.voltageRating ?? 25);
      if (vPos !== null && vNeg !== null) {
        if (isPol && vNeg - vPos >= 1.0) {
          diagnostics.push({
            severity: 'error',
            code: 'REVERSE_POLARITY',
            messageMs: `Kekutuban terbalik pada ${label}: pin '-' lebih tinggi (${(vNeg - vPos).toFixed(1)}V) daripada '+'.`,
            messageEn: `Reverse polarity on ${labelEn}: '-' pin is ${(vNeg - vPos).toFixed(1)}V above '+'.`,
            ref: `${comp.instanceId}:${pPos}`,
          });
        }
        if (Math.abs(vPos - vNeg) > rating) {
          diagnostics.push({
            severity: 'error',
            code: 'OVERVOLTAGE_PART',
            messageMs: `Voltan melebihi had (${Math.abs(vPos - vNeg).toFixed(1)}V > ${rating}V) pada ${label}.`,
            messageEn: `Voltage exceeds rating (${Math.abs(vPos - vNeg).toFixed(1)}V > ${rating}V) on ${labelEn}.`,
            ref: `${comp.instanceId}:${pPos}`,
          });
        }
      }
    } else if (def.model === 'led' || def.model === 'custom_led') {
      const vA = getVolt(comp.instanceId, 'A');
      const vK = getVolt(comp.instanceId, 'K');
      const vf = Number(comp.params.forwardVoltage ?? def.params.forwardVoltage ?? 2.0);
      if (vA !== null && vK !== null) {
        if (vK - vA >= 4.5) {
          diagnostics.push({
            severity: 'warning',
            code: 'REVERSE_POLARITY',
            messageMs: `LED ${label} dipasang terbalik (Katod ${(vK - vA).toFixed(1)}V > Anod).`,
            messageEn: `LED ${labelEn} is reverse-biased (Cathode ${(vK - vA).toFixed(1)}V > Anode).`,
            ref: `${comp.instanceId}:A`,
          });
        } else if (vA - vK >= vf + 0.8) {
          const nidA = refToNetId[`${comp.instanceId}:A`];
          const nidK = refToNetId[`${comp.instanceId}:K`];
          if ((!nidA || !resistorNets.has(nidA)) && (!nidK || !resistorNets.has(nidK))) {
            diagnostics.push({
              severity: 'warning',
              code: 'OVERCURRENT_LED',
              messageMs: `${label} tiada perintang siri pada ${(vA - vK).toFixed(1)}V — arus berlebihan, risiko LED terbakar!`,
              messageEn: `${labelEn} has no series resistor at ${(vA - vK).toFixed(1)}V — excessive current may burn the LED!`,
              ref: `${comp.instanceId}:A`,
            });
          }
        }
      }
    } else if (def.model === 'voltage_reg_7805') {
      const vin = getVolt(comp.instanceId, 'IN');
      const vgnd = getVolt(comp.instanceId, 'GND');
      if (vin !== null && vgnd !== null && vgnd - vin >= 0.8) {
        diagnostics.push({
          severity: 'error',
          code: 'REVERSE_POLARITY',
          messageMs: `Kekutuban terbalik pada ${label} (GND > IN).`,
          messageEn: `Reverse polarity on ${labelEn} (GND > IN).`,
          ref: `${comp.instanceId}:IN`,
        });
      }
    } else {
      const vccPin = def.pins.find((p) => p.name === 'VCC' || p.name === '3.3V' || p.name === 'VDD');
      const gndPin = def.pins.find((p) => p.name === 'GND' || p.name === 'VSS');
      if (vccPin && gndPin) {
        const vVcc = getVolt(comp.instanceId, vccPin.name);
        const vGnd = getVolt(comp.instanceId, gndPin.name);
        if (vVcc !== null && vGnd !== null && vGnd - vVcc >= 0.8) {
          diagnostics.push({
            severity: 'error',
            code: 'REVERSE_POLARITY',
            messageMs: `Kekutuban kuasa terbalik pada ${label} (${gndPin.name} > ${vccPin.name})!`,
            messageEn: `Power polarity reversed on ${labelEn} (${gndPin.name} > ${vccPin.name})!`,
            ref: `${comp.instanceId}:${vccPin.name}`,
          });
        }
        const maxVolt =
          def.model === 'lora_sx1278' || def.model === 'rfid_rc522' || def.model === 'wifi_esp01' || def.model === 'bme280'
            ? 3.75
            : def.model === 'gsm_sim800l'
            ? 5.5
            : def.model === 'oled_ssd1306' || def.model === 'lcd_i2c' || def.model === 'ultrasonic' || def.model === 'dht11' || def.model === 'dht22' || def.model === 'servo'
            ? 5.8
            : null;
        if (maxVolt !== null && vVcc !== null && vVcc > maxVolt) {
          diagnostics.push({
            severity: 'error',
            code: 'OVERVOLTAGE_PART',
            messageMs: `Voltan ${vVcc.toFixed(1)}V melebihi had maks ${maxVolt}V pada ${label}!`,
            messageEn: `Supply ${vVcc.toFixed(1)}V exceeds max ${maxVolt}V rating on ${labelEn}!`,
            ref: `${comp.instanceId}:${vccPin.name}`,
          });
        }
      }
    }
  }

  const faults: ElectricalFault[] = diagnostics.map((d) => {
    const refStr = d.ref || '';
    const colonIdx = refStr.indexOf(':');
    const compId =
      colonIdx > 0 && !refStr.startsWith('board:') && !refStr.startsWith('bb:')
        ? refStr.slice(0, colonIdx)
        : undefined;
    return {
      type: d.code,
      severity: d.severity === 'error' ? 'CRITICAL' : 'WARNING',
      pinOrNet: refStr || d.code,
      componentId: compId,
      messageMs: d.messageMs,
      messageEn: d.messageEn,
    };
  });

  return {
    refToNetId,
    nets,
    shortCircuitDetected,
    diagnostics,
    faults,
    getRefInfo(ref: string): RefInfo {
      const norm = normalizeBoardRef(ref);
      const nid = refToNetId[norm] ?? null;
      if (!nid) {
        return { netId: null, connected: false, voltage: null, shortCircuit: false };
      }
      const node = nets[nid];
      return {
        netId: nid,
        connected: hasRealElectricalPeer(node.members, norm),
        voltage: node.voltage,
        shortCircuit: node.shortCircuit,
      };
    },
    getPinVoltage(compId: string, pinName: string): number | null {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? nets[nid]?.voltage ?? null : null;
    },
    getPinPwm(compId: string, pinName: string): number {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? nets[nid]?.pwmDuty ?? 1 : 1;
    },
    getBoardPinInputVoltage(pinName: string): number | null {
      const nid = refToNetId[normalizeBoardRef(`board:${pinName}`)];
      return nid ? nets[nid]?.voltage ?? null : null;
    },
    getBoardPinForCompPin(compId: string, pinName: string): string | null {
      const nid = refToNetId[`${compId}:${pinName}`];
      if (!nid) return null;
      const powerNames = new Set(['GND', '5V', '3.3V', 'VIN']);
      return nets[nid]?.boardPins.find((p) => !powerNames.has(p)) ?? null;
    },
    isCompPinConnectedToGnd(compId: string, pinName: string): boolean {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? nets[nid]?.isGnd ?? false : false;
    },
    isCompPinConnectedToVcc(compId: string, pinName: string): boolean {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? nets[nid]?.isVcc ?? false : false;
    },
  };
}
