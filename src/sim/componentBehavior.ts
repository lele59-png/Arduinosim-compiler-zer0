import type {
  ComponentDefinition,
  ComponentRuntimeState,
  DisplayFrameBuffer,
  PlacedComponent,
} from '../types/models';
import type { NetlistResult } from './netlistSolver';

export interface BuzzerState {
  on: boolean;
  freq: number;
}

export interface LcdDisplayState {
  lines: [string, string];
  backlight: boolean;
}

export interface NetEvaluationContext {
  netlist: NetlistResult;
  boardVoltage: number;
  servoAnglesByPin: Record<string, number>;
  lcdI2cState: LcdDisplayState;
  lcdI2cCustomChars?: number[][];
  lcdParallelState: LcdDisplayState;
  lcdParallelCustomChars?: number[][];
  oledLines: string[];
  oledFrame?: DisplayFrameBuffer;
  tftLines?: string[];
  tftFrame?: DisplayFrameBuffer;
  buzzerStateByPin: Record<string, BuzzerState>;
  neopixelRgb?: [number, number, number];
  dtMs?: number;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const lastStepperPhase = new Map<string, number>();

export function evaluateComponentBehavior(
  comp: PlacedComponent,
  def: ComponentDefinition,
  ctx: NetEvaluationContext
): ComponentRuntimeState {
  const prev = comp.runtimeState;
  const nl = ctx.netlist;

  switch (def.model) {
    case 'led':
    case 'custom_led': {
      const vA = nl.getPinVoltage(comp.instanceId, 'A');
      const vK = nl.getPinVoltage(comp.instanceId, 'K');
      const pwmA = nl.getPinPwm(comp.instanceId, 'A');
      const vf = Number(comp.params.forwardVoltage ?? def.params.forwardVoltage ?? 2.0);
      if (vA !== null && vK !== null) {
        const diff = vA - vK;
        if (diff >= vf - 0.2) {
          const factor = Math.min(1, Math.max(0.15, (diff - vf + 0.5) / 2.5));
          const duty = pwmA > 0 && pwmA < 1 ? pwmA : 1;
          const brightness = Math.min(1, factor * duty);
          let ma = round1(((diff - vf) / 0.22) * duty);
          if (ma < 1) ma = round1(12 * duty);
          return {
            ...prev,
            brightness,
            voltageDrop: Math.min(diff, vf),
            currentMa: ma,
          };
        }
        return {
          ...prev,
          brightness: 0,
          voltageDrop: Math.max(0, diff),
          currentMa: 0,
        };
      }
      return { ...prev, brightness: 0, currentMa: 0 };
    }

    case 'led_rgb': {
      const vCom =
        nl.getPinVoltage(comp.instanceId, 'COM') ?? nl.getPinVoltage(comp.instanceId, 'GND');
      const commonAnode = comp.params.commonCathode === false || (vCom !== null && vCom >= 2.5);
      const evalChan = (pin: string): number => {
        const v = nl.getPinVoltage(comp.instanceId, pin);
        const pwm = nl.getPinPwm(comp.instanceId, pin);
        if (v === null || vCom === null) return 0;
        if (commonAnode) {
          if (vCom - v >= 1.6) {
            const duty = pwm > 0 && pwm < 1 ? 1 - pwm : 1;
            return Math.round(255 * duty);
          }
        } else if (v - vCom >= 1.6) {
          const duty = pwm > 0 && pwm < 1 ? pwm : 1;
          return Math.round(255 * duty);
        }
        return 0;
      };
      const r = evalChan('R');
      const g = evalChan('G');
      const b = evalChan('B');
      return {
        ...prev,
        rgb: [r, g, b],
        brightness: Math.max(r, g, b) / 255,
        currentMa: round1(((r + g + b) / 255) * 15),
      };
    }

    case 'resistor': {
      const v1 = nl.getPinVoltage(comp.instanceId, 'P1');
      const v2 = nl.getPinVoltage(comp.instanceId, 'P2');
      const r = Math.max(1, Number(comp.params.resistanceOhm ?? def.params.resistanceOhm ?? 220));
      if (v1 !== null && v2 !== null) {
        const dv = Math.abs(v1 - v2);
        return { ...prev, voltageDrop: round2(dv), currentMa: round2((dv / r) * 1000) };
      }
      return { ...prev, voltageDrop: 0, currentMa: 0 };
    }

    case 'potentiometer':
      return { ...prev, voltageDrop: round2((prev.knobPct / 100) * ctx.boardVoltage) };

    case 'ldr':
      return { ...prev, voltageDrop: round2((prev.lightPct / 100) * ctx.boardVoltage) };

    case 'buzzer': {
      const posPin = def.pins[0]?.name ?? '+';
      const negPin = def.pins[1]?.name ?? '-';
      const vPos = nl.getPinVoltage(comp.instanceId, posPin);
      const vNeg = nl.getPinVoltage(comp.instanceId, negPin);
      const boardPin = nl.getBoardPinForCompPin(comp.instanceId, posPin);
      const toneState = boardPin ? ctx.buzzerStateByPin[boardPin] : undefined;
      if (toneState && toneState.on && vNeg !== null && vNeg < 1) {
        return { ...prev, buzzerOn: true, buzzerFreq: toneState.freq, currentMa: 18 };
      }
      if (vPos !== null && vNeg !== null && vPos - vNeg >= 2.2) {
        const freq = Number(comp.params.defaultFreqHz ?? def.params.defaultFreqHz ?? 2000);
        return { ...prev, buzzerOn: true, buzzerFreq: freq, currentMa: 22 };
      }
      return { ...prev, buzzerOn: false, buzzerFreq: 0, currentMa: 0 };
    }

    case 'servo': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const sigBoardPin = nl.getBoardPinForCompPin(comp.instanceId, 'SIG');
      if (vcc !== null && vcc >= 3 && gnd !== null && gnd < 1 && sigBoardPin) {
        const targetAngle = ctx.servoAnglesByPin[sigBoardPin];
        return targetAngle !== undefined
          ? { ...prev, angleDeg: targetAngle, currentMa: 45 }
          : prev;
      }
      return { ...prev, currentMa: 0 };
    }

    case 'dc_motor': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const in1 = nl.getPinVoltage(comp.instanceId, 'IN1') ?? 0;
      const in2 = nl.getPinVoltage(comp.instanceId, 'IN2') ?? 0;
      const enaPwm = nl.getPinPwm(comp.instanceId, 'ENA');
      const enaV = nl.getPinVoltage(comp.instanceId, 'ENA');
      const speedScale =
        enaV !== null ? (enaV > 1.5 ? (enaPwm > 0 && enaPwm < 1 ? enaPwm : 1) : 0) : 1;
      const maxRpm = Number(comp.params.maxRpm ?? 240);
      const dtSec = Math.max(0, ctx.dtMs ?? 0) / 1000;
      if (vcc !== null && vcc >= 3 && gnd !== null && gnd < 1) {
        let rpm = 0;
        let currentMa = 5;
        if (in1 > 2 && in2 < 1) {
          rpm = Math.round(maxRpm * speedScale);
          currentMa = Math.round(110 * speedScale);
        } else if (in2 > 2 && in1 < 1) {
          rpm = -Math.round(maxRpm * speedScale);
          currentMa = Math.round(110 * speedScale);
        }
        const nextAngle =
          dtSec > 0 && rpm !== 0
            ? (((prev.angleDeg + rpm * 6 * dtSec) % 360) + 360) % 360
            : prev.angleDeg;
        return {
          ...prev,
          rpm,
          angleDeg: nextAngle,
          currentMa,
        };
      }
      return { ...prev, rpm: 0, currentMa: 0 };
    }

    case 'relay': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const inV = nl.getPinVoltage(comp.instanceId, 'IN');
      const powered = vcc !== null && vcc >= 3 && gnd !== null && gnd < 1;
      const activeHigh = comp.params.activeHigh !== false;
      const triggered = inV !== null && (activeHigh ? inV >= 2.2 : inV <= 0.8);
      const closed = powered && triggered;
      return { ...prev, relayClosed: closed, currentMa: closed ? 65 : powered ? 2 : 0 };
    }

    case 'ultrasonic': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? 15 : 0 };
    }

    case 'dht11':
    case 'dht22': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? 2.5 : 0 };
    }

    case 'bme280': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.2 && gnd !== null && gnd < 1;
      return {
        ...prev,
        pressureHpa: prev.pressureHpa ?? Number(comp.params.pressureHpa ?? def.params.pressureHpa ?? 1013.2),
        currentMa: powered ? 0.8 : 0,
      };
    }

    case 'neopixel': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      if (!powered) {
        return { ...prev, rgb: [0, 0, 0], brightness: 0, currentMa: 0 };
      }
      const vmRgb = ctx.neopixelRgb;
      if (vmRgb && Math.max(vmRgb[0], vmRgb[1], vmRgb[2]) > 0) {
        return {
          ...prev,
          rgb: vmRgb,
          brightness: Math.max(...vmRgb) / 255,
          currentMa: round1(((vmRgb[0] + vmRgb[1] + vmRgb[2]) / 255) * 18),
        };
      }
      const vDin = nl.getPinVoltage(comp.instanceId, 'DIN');
      const pwmDin = nl.getPinPwm(comp.instanceId, 'DIN');
      if (vDin !== null && vDin > 1.5) {
        const level = Math.round(255 * (pwmDin > 0 && pwmDin < 1 ? pwmDin : 1));
        return {
          ...prev,
          rgb: [0, Math.round(level * 0.85), level],
          brightness: level / 255,
          currentMa: round1((level / 255) * 28),
        };
      }
      return { ...prev, rgb: [0, 0, 0], brightness: 0, currentMa: 1 };
    }

    case 'touch_ttp223': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? (prev.pressed ? 2.2 : 0.4) : 0 };
    }

    case 'soil_moisture': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return {
        ...prev,
        moisturePct: prev.moisturePct ?? Number(comp.params.moisturePct ?? def.params.moisturePct ?? 45),
        currentMa: powered ? 4.5 : 0,
      };
    }

    case 'mpu6050': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? 3.8 : 0 };
    }

    case 'pir': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? (prev.motionDetected ? 8 : 0.8) : 0 };
    }

    case 'mic_sound': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1;
      const lvl = prev.soundLevelPct ?? Number(comp.params.soundLevelPct ?? def.params.soundLevelPct ?? 25);
      const thresh = Number(comp.params.soundThresholdPct ?? def.params.soundThresholdPct ?? 55);
      return {
        ...prev,
        soundLevelPct: lvl,
        currentMa: powered ? (lvl >= thresh ? 6.5 : 3.2) : 0,
      };
    }

    case 'lcd_i2c': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3 && gnd !== null && gnd < 1;
      if (powered) {
        return {
          ...prev,
          lcdLines: ctx.lcdI2cState.lines,
          lcdBacklight: ctx.lcdI2cState.backlight,
          lcdCustomChars: ctx.lcdI2cCustomChars,
          currentMa: ctx.lcdI2cState.backlight ? 24 : 4,
        };
      }
      return { ...prev, lcdLines: ['', ''], lcdBacklight: false, currentMa: 0 };
    }

    case 'lcd_parallel': {
      const vdd = nl.getPinVoltage(comp.instanceId, 'VDD');
      const vss = nl.getPinVoltage(comp.instanceId, 'VSS');
      const powered = vdd !== null && vdd >= 3 && vss !== null && vss < 1;
      if (powered) {
        return {
          ...prev,
          lcdLines: ctx.lcdParallelState.lines,
          lcdBacklight: true,
          lcdCustomChars: ctx.lcdParallelCustomChars,
          currentMa: 20,
        };
      }
      return { ...prev, lcdLines: ['', ''], lcdBacklight: false, currentMa: 0 };
    }

    case 'oled_ssd1306': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return powered
        ? { ...prev, oledLines: ctx.oledLines, oledFrame: ctx.oledFrame, currentMa: 14 }
        : { ...prev, oledLines: [], oledFrame: undefined, currentMa: 0 };
    }

    case 'seven_seg': {
      const comV = nl.getPinVoltage(comp.instanceId, 'COM');
      const commonAnode = comp.params.commonCathode === false;
      const segNames = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'];
      let mask = 0;
      let litCount = 0;
      segNames.forEach((seg, idx) => {
        const v = nl.getPinVoltage(comp.instanceId, seg);
        const lit =
          v !== null &&
          comV !== null &&
          (commonAnode ? comV - v >= 1.6 : v - comV >= 1.6);
        if (lit) {
          mask |= 1 << idx;
          litCount++;
        }
      });
      return { ...prev, sevenSegBits: mask, currentMa: litCount * 8 };
    }

    case 'capacitor': {
      const p1 = def.pins[0]?.name ?? 'P1';
      const p2 = def.pins[1]?.name ?? 'P2';
      const v1 = nl.getPinVoltage(comp.instanceId, p1);
      const v2 = nl.getPinVoltage(comp.instanceId, p2);
      return {
        ...prev,
        voltageDrop: v1 !== null && v2 !== null ? round2(Math.abs(v1 - v2)) : 0,
        currentMa: 0,
      };
    }

    case 'diode': {
      const vA = nl.getPinVoltage(comp.instanceId, 'A');
      const vK = nl.getPinVoltage(comp.instanceId, 'K');
      const conducting = vA !== null && vK !== null && vA - vK >= 0.65;
      return {
        ...prev,
        voltageDrop: conducting ? round2((vA as number) - (vK as number)) : 0,
        currentMa: conducting ? 15 : 0,
      };
    }

    case 'transistor': {
      const vB = nl.getPinVoltage(comp.instanceId, 'B');
      const vE = nl.getPinVoltage(comp.instanceId, 'E');
      const conducting = vB !== null && (vE === null || vB - vE >= 0.7);
      return { ...prev, currentMa: conducting ? 25 : 0 };
    }

    case 'mosfet': {
      const vG = nl.getPinVoltage(comp.instanceId, 'G');
      const vS = nl.getPinVoltage(comp.instanceId, 'S');
      const conducting = vG !== null && (vS === null || vG - vS >= 1.8);
      return { ...prev, currentMa: conducting ? 180 : 0 };
    }

    case 'stepper': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const in1 = (nl.getPinVoltage(comp.instanceId, 'IN1') ?? 0) > 2 ? 1 : 0;
      const in2 = (nl.getPinVoltage(comp.instanceId, 'IN2') ?? 0) > 2 ? 1 : 0;
      const in3 = (nl.getPinVoltage(comp.instanceId, 'IN3') ?? 0) > 2 ? 1 : 0;
      const in4 = (nl.getPinVoltage(comp.instanceId, 'IN4') ?? 0) > 2 ? 1 : 0;
      const activeCoils = in1 + in2 + in3 + in4;
      if (vcc !== null && vcc >= 3 && gnd !== null && gnd < 1 && activeCoils > 0) {
        const phase = in1 + in2 * 2 + in3 * 4 + in4 * 8;
        const prevPhase = lastStepperPhase.get(comp.instanceId);
        lastStepperPhase.set(comp.instanceId, phase);
        let stepDelta = 0;
        if (prevPhase !== undefined && prevPhase !== phase) {
          const order = [1, 3, 2, 6, 4, 12, 8, 9];
          const iPrev = order.indexOf(prevPhase);
          const iCur = order.indexOf(phase);
          if (iPrev >= 0 && iCur >= 0) {
            const diff = (iCur - iPrev + order.length) % order.length;
            stepDelta = diff <= order.length / 2 ? 5.625 : -5.625;
          } else {
            stepDelta = 5.625;
          }
        }
        return {
          ...prev,
          angleDeg: (((prev.angleDeg + stepDelta) % 360) + 360) % 360,
          currentMa: activeCoils * 45,
        };
      }
      lastStepperPhase.delete(comp.instanceId);
      return { ...prev, currentMa: 0 };
    }

    case 'tft_ili9341': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      if (powered) {
        return {
          ...prev,
          tftLines: ctx.tftLines ?? [],
          tftFrame: ctx.tftFrame,
          lcdBacklight: true,
          currentMa: 42,
        };
      }
      return { ...prev, tftLines: [], tftFrame: undefined, lcdBacklight: false, currentMa: 0 };
    }

    case 'battery':
      return {
        ...prev,
        voltageDrop: Number(comp.params.voltage ?? def.params.voltage ?? 9),
        currentMa: 0,
      };

    case 'power_supply':
      return {
        ...prev,
        voltageDrop: Number(comp.params.railVoltage ?? def.params.railVoltage ?? 5),
        currentMa: 12,
      };

    case 'bluetooth_hc05':
    case 'wifi_esp01': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return {
        ...prev,
        currentMa: powered ? (def.model === 'wifi_esp01' ? 75 : 35) : 0,
      };
    }

    case 'rfid_rc522': {
      const vcc = nl.getPinVoltage(comp.instanceId, '3.3V');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.5 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? 18 : 0 };
    }

    case 'ir_receiver': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? 1.5 : 0 };
    }

    default:
      return prev;
  }
}
