import type { BoardDefinition } from '../boards/types';
import type { ComponentDefinition, PlacedComponent, WireConnection } from '../comp/types';
import {
  BREADBOARD_HOLES,
  findNearestBreadboardHole,
  getBoardPins,
  getRotatedComponentPinPos,
} from './breadboardLayout';

export type PinModeType = 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';

export interface BoardPinElectricalState {
  mode: PinModeType;
  digitalOut: 0 | 1;
  pwmDuty: number; // 0..1
  toneFreq: number;
  analogOutVoltage?: number; // True DAC voltage if pin supports DAC
}

export interface NetNodeInfo {
  netId: string;
  voltage: number | null; // null = floating
  pwmDuty: number;
  isGnd: boolean;
  isVcc: boolean;
  shortCircuit: boolean;
  members: string[];
  boardPins: string[];
}

export interface NetlistResult {
  refToNetId: Record<string, string>;
  nets: Record<string, NetNodeInfo>;
  shortCircuitDetected: boolean;
  getPinVoltage: (compId: string, pinName: string) => number | null;
  getPinPwm: (compId: string, pinName: string) => number;
  getBoardPinInputVoltage: (pinName: string) => number | null;
  getBoardPinForCompPin: (compId: string, pinName: string) => string | null;
  isCompPinConnectedToGnd: (compId: string, pinName: string) => boolean;
  isCompPinConnectedToVcc: (compId: string, pinName: string) => boolean;
}

class UnionFind {
  private parent = new Map<string, string>();

  public add(x: string) {
    if (!this.parent.has(x)) this.parent.set(x, x);
  }

  public find(x: string): string {
    this.add(x);
    let p = this.parent.get(x)!;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }

  public union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }

  public groups(): Map<string, string[]> {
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

function normalizeBoardRef(ref: string): string {
  if (ref === 'board:GND2') return 'board:GND';
  return ref;
}

export function solveCircuitNetlist(
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  wires: WireConnection[],
  boardPinStates: Record<string, BoardPinElectricalState>
): NetlistResult {
  const uf = new UnionFind();

  // 1. Register board pins
  const bPins = getBoardPins(board);
  for (const bp of bPins) {
    uf.add(normalizeBoardRef(bp.ref));
  }

  // 2. Register breadboard internal strips
  for (const h of BREADBOARD_HOLES) {
    uf.union(h.ref, h.stripId);
  }

  // 3. Register component pins, snap to breadboard holes, & apply internal conductive bridges
  for (const comp of components) {
    const def = definitions.find((d) => d.id === comp.defId);
    if (!def) continue;

    for (const p of def.pins) {
      const ref = `${comp.instanceId}:${p.name}`;
      uf.add(ref);
      const pos = getRotatedComponentPinPos(comp, def, p.name);
      const hole = findNearestBreadboardHole(pos.x, pos.y);
      if (hole) {
        uf.union(ref, hole.ref);
      }
    }

    // Internal bridges for switches and pushbuttons
    if (def.model === 'pushbutton') {
      uf.union(`${comp.instanceId}:1A`, `${comp.instanceId}:2A`);
      uf.union(`${comp.instanceId}:1B`, `${comp.instanceId}:2B`);
      if (comp.runtimeState?.pressed) {
        uf.union(`${comp.instanceId}:1A`, `${comp.instanceId}:1B`);
      }
    } else if (def.model === 'toggleswitch') {
      if (comp.runtimeState?.toggled) {
        uf.union(`${comp.instanceId}:COM`, `${comp.instanceId}:R`);
      } else {
        uf.union(`${comp.instanceId}:COM`, `${comp.instanceId}:L`);
      }
    }
  }

  // 4. Explicit wires
  for (const w of wires) {
    uf.union(normalizeBoardRef(w.fromRef), normalizeBoardRef(w.toRef));
  }

  // Note: Resistors bridge two nets passively for series LEDs / pull-ups unless one side is driven.
  // First pass: evaluate strong voltage sources on raw conductive nets
  const rawGroups = uf.groups();
  const refToRawNet: Record<string, string> = {};
  for (const [root, members] of rawGroups.entries()) {
    for (const m of members) refToRawNet[m] = root;
  }

  interface NetDrive {
    strongVoltages: number[];
    weakPullups: number[];
    pwms: number[];
    hasGnd: boolean;
    hasVcc: boolean;
    boardPins: string[];
  }

  const getNetDrive = (members: string[]): NetDrive => {
    const drive: NetDrive = {
      strongVoltages: [],
      weakPullups: [],
      pwms: [],
      hasGnd: false,
      hasVcc: false,
      boardPins: [],
    };
    for (const m of members) {
      if (m.startsWith('board:')) {
        const pinName = m.slice('board:'.length);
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
          if (st) {
            if (st.mode === 'OUTPUT') {
              if (st.analogOutVoltage !== undefined) {
                drive.strongVoltages.push(st.analogOutVoltage);
                drive.pwms.push(st.analogOutVoltage / Math.max(0.1, board.voltage));
              } else if (st.pwmDuty > 0 && st.pwmDuty < 1) {
                drive.strongVoltages.push(board.voltage * st.pwmDuty);
                drive.pwms.push(st.pwmDuty);
              } else {
                drive.strongVoltages.push(st.digitalOut ? board.voltage : 0);
                drive.pwms.push(st.digitalOut ? 1 : 0);
              }
            } else if (st.mode === 'INPUT_PULLUP') {
              drive.weakPullups.push(board.voltage);
            }
          }
        }
      }
    }
    return drive;
  };

  // Evaluate raw net voltages first
  const rawVoltage = new Map<string, number | null>();
  const rawPwm = new Map<string, number>();
  const rawGnd = new Map<string, boolean>();
  const rawVcc = new Map<string, boolean>();

  for (const [root, members] of rawGroups.entries()) {
    const d = getNetDrive(members);
    rawGnd.set(root, d.hasGnd);
    rawVcc.set(root, d.hasVcc);
    rawPwm.set(root, d.pwms.length > 0 ? d.pwms[0] : 1);

    if (d.strongVoltages.length > 0) {
      // Strong drive wins over weak pullup; if both 5V and 0V strong drives -> short circuit!
      const avg = d.strongVoltages.reduce((a, b) => a + b, 0) / d.strongVoltages.length;
      rawVoltage.set(root, avg);
    } else if (d.weakPullups.length > 0) {
      rawVoltage.set(root, d.weakPullups[0]);
    } else {
      rawVoltage.set(root, null);
    }
  }

  // Second pass: propagate active voltage sources (batteries, power supplies) & analog sensors
  for (const comp of components) {
    const def = definitions.find((d) => d.id === comp.defId);
    if (!def) continue;

    if (def.model === 'battery') {
      const vPlusNet = refToRawNet[`${comp.instanceId}:+`];
      const vMinusNet = refToRawNet[`${comp.instanceId}:-`];
      const vNom = Number(comp.params.voltage ?? def.params.voltage ?? 9);
      if (vPlusNet) {
        rawVoltage.set(vPlusNet, vNom);
        rawVcc.set(vPlusNet, true);
      }
      if (vMinusNet) {
        rawVoltage.set(vMinusNet, 0);
        rawGnd.set(vMinusNet, true);
      }
    } else if (def.model === 'power_supply') {
      const v5Net = refToRawNet[`${comp.instanceId}:5V`];
      const v33Net = refToRawNet[`${comp.instanceId}:3.3V`];
      const gndNet = refToRawNet[`${comp.instanceId}:GND`];
      if (v5Net) {
        rawVoltage.set(v5Net, 5.0);
        rawVcc.set(v5Net, true);
      }
      if (v33Net) {
        rawVoltage.set(v33Net, 3.3);
        rawVcc.set(v33Net, true);
      }
      if (gndNet) {
        rawVoltage.set(gndNet, 0);
        rawGnd.set(gndNet, true);
      }
    } else if (def.model === 'potentiometer') {
      const vccNet = refToRawNet[`${comp.instanceId}:VCC`];
      const gndNet = refToRawNet[`${comp.instanceId}:GND`];
      const sigNet = refToRawNet[`${comp.instanceId}:SIG`];
      const vcc = rawVoltage.get(vccNet) ?? null;
      const gnd = rawVoltage.get(gndNet) ?? null;
      if (sigNet && vcc !== null && gnd !== null) {
        const pct = Number(comp.runtimeState?.knobPct ?? comp.params.knobPct ?? 50) / 100;
        rawVoltage.set(sigNet, gnd + pct * (vcc - gnd));
      }
    } else if (def.model === 'ldr') {
      const vccNet = refToRawNet[`${comp.instanceId}:VCC`];
      const sigNet = refToRawNet[`${comp.instanceId}:SIG`];
      const vcc = rawVoltage.get(vccNet) ?? null;
      if (sigNet && vcc !== null) {
        const pct = Number(comp.runtimeState?.lightPct ?? comp.params.lightPct ?? 60) / 100;
        rawVoltage.set(sigNet, pct * vcc);
      }
    } else if (def.model === 'pir') {
      const vccNet = refToRawNet[`${comp.instanceId}:VCC`];
      const gndNet = refToRawNet[`${comp.instanceId}:GND`];
      const outNet = refToRawNet[`${comp.instanceId}:OUT`];
      const vcc = rawVoltage.get(vccNet) ?? null;
      const gnd = rawVoltage.get(gndNet) ?? null;
      if (outNet && vcc !== null && vcc >= 3 && gnd !== null && gnd < 1) {
        rawVoltage.set(outNet, comp.runtimeState?.motionDetected ? 3.3 : 0);
      }
    }
  }

  // Propagate through passive resistors, forward-biased diodes, and conducting transistors/MOSFETs
  for (let pass = 0; pass < 2; pass++) {
    for (const comp of components) {
      const def = definitions.find((d) => d.id === comp.defId);
      if (!def) continue;

      if (def.model === 'resistor') {
        const n1 = refToRawNet[`${comp.instanceId}:P1`];
        const n2 = refToRawNet[`${comp.instanceId}:P2`];
        if (!n1 || !n2 || n1 === n2) continue;
        const v1 = rawVoltage.get(n1) ?? null;
        const v2 = rawVoltage.get(n2) ?? null;
        if (v1 !== null && v2 === null) {
          rawVoltage.set(n2, v1);
          rawPwm.set(n2, rawPwm.get(n1) ?? 1);
          if (rawGnd.get(n1)) rawGnd.set(n2, true);
          if (rawVcc.get(n1)) rawVcc.set(n2, true);
        } else if (v2 !== null && v1 === null) {
          rawVoltage.set(n1, v2);
          rawPwm.set(n1, rawPwm.get(n2) ?? 1);
          if (rawGnd.get(n2)) rawGnd.set(n1, true);
          if (rawVcc.get(n2)) rawVcc.set(n1, true);
        }
      } else if (def.model === 'diode') {
        const nA = refToRawNet[`${comp.instanceId}:A`];
        const nK = refToRawNet[`${comp.instanceId}:K`];
        if (!nA || !nK || nA === nK) continue;
        const vA = rawVoltage.get(nA) ?? null;
        const vK = rawVoltage.get(nK) ?? null;
        if (vA !== null && vA > 0.7 && vK === null) {
          rawVoltage.set(nK, Math.max(0, vA - 0.7));
          if (rawVcc.get(nA)) rawVcc.set(nK, true);
        }
      } else if (def.model === 'transistor') {
        const nB = refToRawNet[`${comp.instanceId}:B`];
        const nC = refToRawNet[`${comp.instanceId}:C`];
        const nE = refToRawNet[`${comp.instanceId}:E`];
        if (nB && nC && nE && nC !== nE) {
          const vB = rawVoltage.get(nB) ?? null;
          const vE = rawVoltage.get(nE) ?? null;
          const vC = rawVoltage.get(nC) ?? null;
          if (vB !== null && (vE === null || vB - vE >= 0.7)) {
            if (vE !== null && vC === null) {
              rawVoltage.set(nC, vE);
              if (rawGnd.get(nE)) rawGnd.set(nC, true);
            } else if (vC !== null && vE === null) {
              rawVoltage.set(nE, Math.max(0, vC - 0.2));
              if (rawVcc.get(nC)) rawVcc.set(nE, true);
            }
          }
        }
      } else if (def.model === 'mosfet') {
        const nG = refToRawNet[`${comp.instanceId}:G`];
        const nD = refToRawNet[`${comp.instanceId}:D`];
        const nS = refToRawNet[`${comp.instanceId}:S`];
        if (nG && nD && nS && nD !== nS) {
          const vG = rawVoltage.get(nG) ?? null;
          const vS = rawVoltage.get(nS) ?? null;
          const vD = rawVoltage.get(nD) ?? null;
          if (vG !== null && (vS === null || vG - vS >= 1.8)) {
            if (vS !== null && vD === null) {
              rawVoltage.set(nD, vS);
              if (rawGnd.get(nS)) rawGnd.set(nD, true);
            } else if (vD !== null && vS === null) {
              rawVoltage.set(nS, vD);
              if (rawVcc.get(nD)) rawVcc.set(nS, true);
            }
          }
        }
      }
    }
  }

  // Build friendly net IDs & detect short circuits
  const nets: Record<string, NetNodeInfo> = {};
  const refToNetId: Record<string, string> = {};
  let shortCircuitDetected = false;
  let netCounter = 1;

  for (const [root, members] of rawGroups.entries()) {
    // Only index meaningful nets (connected to >=2 items or a board pin or component pin)
    const hasBoardOrComp = members.some((m) => m.startsWith('board:') || m.startsWith('comp_') || m.includes(':'));
    if (!hasBoardOrComp && members.length < 2) continue;

    const netId = `N${netCounter++}`;
    const d = getNetDrive(members);
    const hasHighStrong = d.strongVoltages.some((v) => v >= 2.5);
    const hasLowStrong = d.strongVoltages.some((v) => v <= 0.4);
    const shortCircuit = hasHighStrong && hasLowStrong;
    if (shortCircuit) shortCircuitDetected = true;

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

  return {
    refToNetId,
    nets,
    shortCircuitDetected,
    getPinVoltage: (compId, pinName) => {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? nets[nid]?.voltage ?? null : null;
    },
    getPinPwm: (compId, pinName) => {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? nets[nid]?.pwmDuty ?? 1 : 1;
    },
    getBoardPinInputVoltage: (pinName) => {
      const nid = refToNetId[normalizeBoardRef(`board:${pinName}`)];
      return nid ? nets[nid]?.voltage ?? null : null;
    },
    getBoardPinForCompPin: (compId, pinName) => {
      const nid = refToNetId[`${compId}:${pinName}`];
      if (!nid) return null;
      const bPinsInNet = nets[nid]?.boardPins.filter((p) => !['GND', '5V', '3.3V', 'VIN'].includes(p));
      return bPinsInNet && bPinsInNet.length > 0 ? bPinsInNet[0] : null;
    },
    isCompPinConnectedToGnd: (compId, pinName) => {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? Boolean(nets[nid]?.isGnd) : false;
    },
    isCompPinConnectedToVcc: (compId, pinName) => {
      const nid = refToNetId[`${compId}:${pinName}`];
      return nid ? Boolean(nets[nid]?.isVcc) : false;
    },
  };
}
