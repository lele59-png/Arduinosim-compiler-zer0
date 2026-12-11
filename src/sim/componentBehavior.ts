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
  neopixelStripRgbs?: Array<[number, number, number]>;
  matrixRows?: number[];
  tm1637Digits?: number[];
  shiftRegByDataPin?: Record<string, number>;
  sdActive?: boolean;
  rtcTimestampMs?: number;
  dtMs?: number;
  totalLoadMa?: number;
  gsmState?: {
    registered: boolean;
    operator: string;
    rssi: number;
    lastSms: string;
    phoneNumber: string;
    modemReady: boolean;
    txPulse: boolean;
  };
  loraState?: {
    freqMhz: number;
    rssi: number;
    lastPacket: string;
    txCount: number;
    rxCount: number;
    txPulse: boolean;
  };
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const lastStepperPhase = new Map<string, number>();

function evaluateComponentCore(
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
    case 'battery_lipo': {
      const vNom = Number(
        comp.params.voltage ?? def.params.voltage ?? (def.model === 'battery_lipo' ? 3.7 : 9)
      );
      const capMah = Math.max(100, Number(comp.params.capacityMah ?? prev.capacityMah ?? (def.model === 'battery_lipo' ? 1200 : 550)));
      const rInt = Number(comp.params.internalResistanceOhm ?? (def.model === 'battery_lipo' ? 0.08 : 1.2));
      const vPlus = nl.getPinVoltage(comp.instanceId, '+');
      const vMinus = nl.getPinVoltage(comp.instanceId, '-');
      const closedCircuit = vPlus !== null && vMinus !== null;
      const netPlus = nl.refToNetId[`${comp.instanceId}:+`];
      const shorted = Boolean(netPlus && nl.nets[netPlus]?.shortCircuit);
      const loadMa = closedCircuit ? (shorted ? 1800 : Math.max(2, ctx.totalLoadMa ?? 25)) : 0;
      const dtSec = Math.max(0, (ctx.dtMs ?? 0) / 1000);
      // Accelerated yet realistic visible drain when loaded; rapid drain on short circuit
      const drainPct = shorted
        ? dtSec * 3.5
        : (loadMa * (dtSec / 3600) / capMah) * 100 * 60;
      const nextPct = Math.max(0, Math.min(100, (prev.batteryPct ?? 100) - drainPct));
      const vOut = nextPct <= 0.5 ? 0 : round2(Math.max(0, vNom * (0.72 + 0.28 * (nextPct / 100)) - (loadMa / 1000) * rInt));
      return {
        ...prev,
        batteryPct: round2(nextPct),
        capacityMah: capMah,
        voltageDrop: vOut,
        currentMa: round1(loadMa),
      };
    }

    case 'power_supply':
      return {
        ...prev,
        voltageDrop: Number(comp.params.railVoltage ?? def.params.railVoltage ?? 5),
        currentMa: 12,
      };

    case 'gsm_sim800l': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3.2 && vcc <= 5.6 && gnd !== null && gnd < 1;
      const gsm = ctx.gsmState;
      const ma = powered ? (gsm?.txPulse ? 185 : gsm?.modemReady ? 22 : 12) : 0;
      return {
        ...prev,
        gsmModemReady: powered ? Boolean(gsm?.modemReady ?? prev.gsmModemReady) : false,
        gsmRegistered: powered ? Boolean(gsm?.registered ?? prev.gsmRegistered ?? true) : false,
        gsmOperator: gsm?.operator ?? prev.gsmOperator ?? String(comp.params.gsmOperator ?? 'SimNet-4G'),
        gsmSignalRssi: gsm?.rssi ?? prev.gsmSignalRssi ?? 24,
        gsmLastSms: gsm?.lastSms || prev.gsmLastSms || '',
        gsmPhoneNumber: gsm?.phoneNumber || prev.gsmPhoneNumber || '+60123456789',
        gsmActiveTx: powered ? Boolean(gsm?.txPulse) : false,
        currentMa: ma,
      };
    }

    case 'lora_sx1278': {
      const vcc = nl.getPinVoltage(comp.instanceId, '3.3V') ?? nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.0 && vcc <= 3.75 && gnd !== null && gnd < 1;
      const lora = ctx.loraState;
      const ma = powered ? (lora?.txPulse ? 118 : 12) : 0;
      return {
        ...prev,
        loraFreqMhz: lora?.freqMhz ?? prev.loraFreqMhz ?? Number(comp.params.loraFreqMhz ?? 433),
        loraRssi: lora?.rssi ?? prev.loraRssi ?? -58,
        loraLastPacket: lora?.lastPacket || prev.loraLastPacket || '',
        loraTxCount: lora?.txCount ?? prev.loraTxCount ?? 0,
        loraRxCount: lora?.rxCount ?? prev.loraRxCount ?? 0,
        loraActiveTx: powered ? Boolean(lora?.txPulse) : false,
        currentMa: ma,
      };
    }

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

    case 'neopixel_strip': {
      const count = Math.max(1, Number(comp.params.stripCount ?? def.params.stripCount ?? 8));
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      if (!powered) {
        return {
          ...prev,
          stripRgbs: Array.from({ length: count }, () => [0, 0, 0] as [number, number, number]),
          brightness: 0,
          currentMa: 0,
        };
      }
      const strip = ctx.neopixelStripRgbs;
      if (strip && strip.length > 0) {
        const sliced = Array.from({ length: count }, (_, idx) => strip[idx] ?? ([0, 0, 0] as [number, number, number]));
        const totalSum = sliced.reduce((acc, [r, g, b]) => acc + r + g + b, 0);
        const maxChan = sliced.reduce((mx, [r, g, b]) => Math.max(mx, r, g, b), 0);
        return {
          ...prev,
          stripRgbs: sliced,
          rgb: sliced[0] ?? [0, 0, 0],
          brightness: maxChan / 255,
          currentMa: round1((totalSum / 255) * 18 + 1),
        };
      }
      const vDin = nl.getPinVoltage(comp.instanceId, 'DIN');
      if (vDin !== null && vDin > 1.5) {
        const level = Math.round(255 * nl.getPinPwm(comp.instanceId, 'DIN'));
        const sliced = Array.from({ length: count }, () => [0, Math.round(level * 0.85), level] as [number, number, number]);
        return {
          ...prev,
          stripRgbs: sliced,
          brightness: level / 255,
          currentMa: round1((level / 255) * count * 20),
        };
      }
      return {
        ...prev,
        stripRgbs: Array.from({ length: count }, () => [0, 0, 0] as [number, number, number]),
        brightness: 0,
        currentMa: 1.5,
      };
    }

    case 'led_matrix_8x8': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1;
      if (!powered) {
        return { ...prev, matrixRows: [0, 0, 0, 0, 0, 0, 0, 0], currentMa: 0 };
      }
      const rows = ctx.matrixRows && ctx.matrixRows.length === 8 ? ctx.matrixRows : (prev.matrixRows ?? [0, 0, 0, 0, 0, 0, 0, 0]);
      let litPixels = 0;
      for (const r of rows) {
        for (let b = 0; b < 8; b++) {
          if ((r & (1 << b)) !== 0) litPixels++;
        }
      }
      return { ...prev, matrixRows: rows, currentMa: round1(3 + litPixels * 2.2) };
    }

    case 'tm1637_4digit': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      if (!powered) {
        return { ...prev, tm1637Digits: [0, 0, 0, 0], currentMa: 0 };
      }
      const digits = ctx.tm1637Digits && ctx.tm1637Digits.length === 4 ? ctx.tm1637Digits : (prev.tm1637Digits ?? [0, 0, 0, 0]);
      const litSegs = digits.reduce((acc, m) => {
        let c = 0;
        for (let i = 0; i < 8; i++) if ((m & (1 << i)) !== 0) c++;
        return acc + c;
      }, 0);
      return { ...prev, tm1637Digits: digits, currentMa: round1(2 + litSegs * 2.5) };
    }

    case 'laser_ky008': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const s = nl.getPinVoltage(comp.instanceId, 'S');
      const pwm = nl.getPinPwm(comp.instanceId, 'S');
      const powered = (vcc === null || vcc >= 2.8) && gnd !== null && gnd < 1;
      const on = powered && s !== null && s >= 2.0;
      const duty = on ? (pwm > 0 && pwm < 1 ? pwm : 1) : 0;
      return {
        ...prev,
        laserOn: on,
        brightness: duty,
        currentMa: on ? round1(28 * duty) : 0,
      };
    }

    case 'joystick_ky023': {
      const vcc = nl.getPinVoltage(comp.instanceId, '5V') ?? nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1;
      return {
        ...prev,
        joyX: prev.joyX ?? Number(comp.params.joyX ?? 50),
        joyY: prev.joyY ?? Number(comp.params.joyY ?? 50),
        currentMa: powered ? 1.5 : 0,
      };
    }

    case 'rotary_encoder': {
      const vcc = nl.getPinVoltage(comp.instanceId, '+') ?? nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? 0.5 : 0 };
    }

    case 'dip_switch_4':
    case 'tilt_switch':
      return { ...prev, currentMa: 0 };

    case 'ir_obstacle': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return {
        ...prev,
        obstacleDetected: Boolean(prev.obstacleDetected),
        currentMa: powered ? (prev.obstacleDetected ? 18 : 11) : 0,
      };
    }

    case 'flame_sensor': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return {
        ...prev,
        flameDetected: Boolean(prev.flameDetected),
        currentMa: powered ? (prev.flameDetected ? 8 : 3.5) : 0,
      };
    }

    case 'gas_mq2': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3.3 && gnd !== null && gnd < 1;
      return {
        ...prev,
        gasPpm: prev.gasPpm ?? Number(comp.params.gasPpm ?? def.params.gasPpm ?? 180),
        currentMa: powered ? 140 : 0,
      };
    }

    case 'water_level': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.5 && gnd !== null && gnd < 1;
      return {
        ...prev,
        waterLevelPct: prev.waterLevelPct ?? Number(comp.params.waterLevelPct ?? 0),
        currentMa: powered ? 4.2 : 0,
      };
    }

    case 'ds18b20': {
      const vdd = nl.getPinVoltage(comp.instanceId, 'VDD');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vdd !== null && vdd >= 2.8 && gnd !== null && gnd < 1;
      return { ...prev, currentMa: powered ? 1.2 : 0 };
    }

    case 'hall_sensor': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1;
      return {
        ...prev,
        magneticDetected: Boolean(prev.magneticDetected),
        currentMa: powered ? (prev.magneticDetected ? 6.5 : 3.0) : 0,
      };
    }

    case 'bh1750': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.2 && gnd !== null && gnd < 1;
      return {
        ...prev,
        lux: prev.lux ?? Number(comp.params.lux ?? def.params.lux ?? 450),
        currentMa: powered ? 0.15 : 0,
      };
    }

    case 'rtc_ds3231': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.3 && gnd !== null && gnd < 1;
      return {
        ...prev,
        rtcTimestampMs: ctx.rtcTimestampMs ?? Date.now(),
        currentMa: powered ? 0.3 : 0,
      };
    }

    case 'gps_neo6m': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.7 && gnd !== null && gnd < 1;
      const lat = prev.gpsLat ?? Number(comp.params.latitude ?? def.params.latitude ?? 3.139);
      const lng = prev.gpsLng ?? Number(comp.params.longitude ?? def.params.longitude ?? 101.6869);
      return {
        ...prev,
        gpsLat: lat,
        gpsLng: lng,
        gpsSats: prev.gpsSats ?? Number(comp.params.satellites ?? def.params.satellites ?? 7),
        gpsText: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        currentMa: powered ? 45 : 0,
      };
    }

    case 'inductor': {
      const v1 = nl.getPinVoltage(comp.instanceId, 'P1');
      const v2 = nl.getPinVoltage(comp.instanceId, 'P2');
      return {
        ...prev,
        voltageDrop: v1 !== null && v2 !== null ? round2(Math.abs(v1 - v2)) : 0,
        currentMa: v1 !== null && v2 !== null ? 5 : 0,
      };
    }

    case 'diode_zener': {
      const vA = nl.getPinVoltage(comp.instanceId, 'A');
      const vK = nl.getPinVoltage(comp.instanceId, 'K');
      const vz = Number(comp.params.zenerVoltage ?? def.params.zenerVoltage ?? 5.1);
      const fwd = vA !== null && vK !== null && vA - vK >= 0.65;
      const rev = vA !== null && vK !== null && vK - vA >= vz - 0.1;
      return {
        ...prev,
        voltageDrop: fwd ? round2(vA! - vK!) : rev ? round2(vK! - vA!) : 0,
        currentMa: fwd || rev ? 15 : 0,
      };
    }

    case 'transistor_pnp': {
      const vB = nl.getPinVoltage(comp.instanceId, 'B');
      const vE = nl.getPinVoltage(comp.instanceId, 'E');
      const conducting = vE !== null && (vB === null || vE - vB >= 0.7);
      return { ...prev, currentMa: conducting ? 25 : 0 };
    }

    case 'voltage_reg_7805': {
      const vin = nl.getPinVoltage(comp.instanceId, 'IN');
      const vgnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const vout = nl.getPinVoltage(comp.instanceId, 'OUT');
      const vReg = Number(comp.params.outputVoltage ?? def.params.outputVoltage ?? 5.0);
      const active = vin !== null && vgnd !== null && vgnd < 1 && vin >= vReg + 1.8;
      return {
        ...prev,
        regulatedVolts: vout ?? (active ? vReg : 0),
        voltageDrop: vin !== null && vout !== null ? round2(Math.max(0, vin - vout)) : 0,
        currentMa: active ? 25 : 0,
      };
    }

    case 'ic_74hc595': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1;
      const serPin = nl.getBoardPinForCompPin(comp.instanceId, 'SER');
      const byteVal =
        powered && serPin && ctx.shiftRegByDataPin?.[serPin] !== undefined
          ? ctx.shiftRegByDataPin[serPin]
          : prev.shiftRegByte ?? 0;
      let activeBits = 0;
      for (let i = 0; i < 8; i++) if ((byteVal & (1 << i)) !== 0) activeBits++;
      return {
        ...prev,
        shiftRegByte: byteVal,
        currentMa: powered ? round1(1 + activeBits * 4) : 0,
      };
    }

    case 'sd_card_module': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1;
      const active = powered && Boolean(ctx.sdActive);
      return {
        ...prev,
        sdActive: active,
        currentMa: powered ? (active ? 55 : 4) : 0,
      };
    }

    case 'bmp280': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 1.8 && gnd !== null && gnd < 1;
      const tempC = prev.temperatureC ?? Number(comp.params.temperatureC ?? def.params.temperatureC ?? 27.2);
      const pressHpa = prev.pressureHpa ?? Number(comp.params.pressureHpa ?? def.params.pressureHpa ?? 1013.2);
      return {
        ...prev,
        temperatureC: tempC,
        pressureHpa: pressHpa,
        currentMa: powered ? 1.1 : 0,
      };
    }

    case 'sht31': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.4 && gnd !== null && gnd < 1;
      const tempC = prev.temperatureC ?? Number(comp.params.temperatureC ?? def.params.temperatureC ?? 26.8);
      const hum = prev.humidityPct ?? Number(comp.params.humidityPct ?? def.params.humidityPct ?? 62);
      return {
        ...prev,
        temperatureC: tempC,
        humidityPct: hum,
        currentMa: powered ? 1.5 : 0,
      };
    }

    case 'vl53l0x': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.6 && gnd !== null && gnd < 1;
      return {
        ...prev,
        distanceCm: prev.distanceCm ?? Number(comp.params.distanceCm ?? def.params.distanceCm ?? 35),
        currentMa: powered ? 19 : 0,
      };
    }

    case 'hx711': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.6 && gnd !== null && gnd < 1;
      return {
        ...prev,
        weightGrams: prev.weightGrams ?? Number(comp.params.weightGrams ?? def.params.weightGrams ?? 125.4),
        currentMa: powered ? 2.2 : 0,
      };
    }

    case 'ads1115': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.0 && gnd !== null && gnd < 1;
      return {
        ...prev,
        adcVolts: prev.adcVolts ?? Number(comp.params.adcVolts ?? def.params.adcVolts ?? 1.65),
        currentMa: powered ? 0.3 : 0,
      };
    }

    case 'ina219': {
      const vcc = nl.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = nl.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.7 && gnd !== null && gnd < 1;
      return {
        ...prev,
        busVoltageV: prev.busVoltageV ?? Number(comp.params.busVoltageV ?? def.params.busVoltageV ?? 12.1),
        currentSensorMa: prev.currentSensorMa ?? Number(comp.params.currentSensorMa ?? def.params.currentSensorMa ?? 420),
        currentMa: powered ? 1.0 : 0,
      };
    }

    default:
      return prev;
  }
}

const TEMP_SENSOR_MODELS = new Set(['dht11', 'dht22', 'bme280', 'bmp280', 'sht31', 'ds18b20']);

export function evaluateComponentBehavior(
  comp: PlacedComponent,
  def: ComponentDefinition,
  ctx: NetEvaluationContext
): ComponentRuntimeState {
  const prev = comp.runtimeState;
  const nl = ctx.netlist;

  if (prev.damaged) {
    const dtSec = Math.min(0.25, Math.max(0.016, (ctx.dtMs ?? 50) / 1000));
    const coolTemp = TEMP_SENSOR_MODELS.has(def.model)
      ? prev.temperatureC
      : round1(prev.temperatureC + (25 - prev.temperatureC) * Math.min(1, dtSec / 3.0));
    return {
      ...prev,
      brightness: 0,
      rgb: [0, 0, 0],
      rpm: 0,
      relayClosed: false,
      buzzerOn: false,
      buzzerFreq: 0,
      laserOn: false,
      currentMa: 0,
      powerMw: 0,
      temperatureC: coolTemp,
      overheated: coolTemp >= 75,
      damaged: true,
    };
  }

  const next = evaluateComponentCore(comp, def, ctx);
  const dtSec = Math.min(0.25, Math.max(0.016, (ctx.dtMs ?? 50) / 1000));

  // Detect electrical faults touching this component
  let hasShort = false;
  for (const p of def.pins) {
    const nid = nl.refToNetId[`${comp.instanceId}:${p.name}`];
    if (nid && nl.nets[nid]?.shortCircuit) {
      hasShort = true;
      break;
    }
  }
  const compDiags = nl.diagnostics.filter(
    (d) => d.ref && d.ref.startsWith(`${comp.instanceId}:`)
  );
  const reverseDiag = compDiags.find((d) => d.code === 'REVERSE_POLARITY' && d.severity === 'error');
  const overvoltDiag = compDiags.find((d) => d.code === 'OVERVOLTAGE_PART');
  const ledOvercurrentDiag = compDiags.find((d) => d.code === 'OVERCURRENT_LED');

  const vEst =
    next.voltageDrop > 0.05
      ? next.voltageDrop
      : ctx.boardVoltage || 5.0;
  let effectiveMa = next.currentMa;
  if (ledOvercurrentDiag && next.brightness > 0) {
    effectiveMa = Math.max(effectiveMa, 78);
  }
  if (hasShort) {
    effectiveMa = Math.max(effectiveMa, 950);
  }
  const faultPowerBonusMw =
    (hasShort ? 2600 : 0) +
    (reverseDiag ? 2200 : 0) +
    (overvoltDiag ? 2400 : 0);
  const powerMw = round1(Math.max(0, vEst * effectiveMa + faultPowerBonusMw));

  if (TEMP_SENSOR_MODELS.has(def.model)) {
    const damaged = Boolean(reverseDiag || overvoltDiag);
    return {
      ...next,
      currentMa: round1(effectiveMa),
      powerMw,
      overheated: Boolean(reverseDiag || overvoltDiag || hasShort),
      damaged,
      faultReason: reverseDiag?.messageEn ?? overvoltDiag?.messageEn ?? (hasShort ? 'Short circuit on power rail' : null),
    };
  }

  const ambientC = 25;
  const rTherm = Number(
    comp.params.thermalResistanceCPerW ??
      def.params.thermalResistanceCPerW ??
      (def.model === 'voltage_reg_7805' || def.model === 'mosfet' || def.model === 'resistor' ? 62 : 45)
  );
  const targetTempC = ambientC + (powerMw / 1000) * rTherm;
  const nextTempC = round1(prev.temperatureC + (targetTempC - prev.temperatureC) * Math.min(1, dtSec / 2.2));
  const maxTempC = Number(comp.params.maxTempC ?? 115);

  const overheated = nextTempC >= 75 || hasShort || Boolean(ledOvercurrentDiag);
  const damaged =
    nextTempC >= maxTempC ||
    Boolean(overvoltDiag) ||
    Boolean(reverseDiag && (def.model === 'capacitor' || def.model === 'voltage_reg_7805'));

  let faultReason: string | null = null;
  if (reverseDiag) faultReason = reverseDiag.messageEn;
  else if (overvoltDiag) faultReason = overvoltDiag.messageEn;
  else if (hasShort) faultReason = 'Short circuit thermal overload';
  else if (nextTempC >= maxTempC) faultReason = `Thermal burnout (${nextTempC.toFixed(0)}°C)`;
  else if (ledOvercurrentDiag) faultReason = ledOvercurrentDiag.messageEn;

  if (damaged) {
    return {
      ...next,
      brightness: 0,
      rgb: [0, 0, 0],
      rpm: 0,
      relayClosed: false,
      buzzerOn: false,
      laserOn: false,
      currentMa: 0,
      powerMw,
      temperatureC: nextTempC,
      overheated: true,
      damaged: true,
      faultReason,
    };
  }

  return {
    ...next,
    currentMa: round1(effectiveMa),
    powerMw,
    temperatureC: nextTempC,
    overheated,
    damaged: false,
    faultReason,
  };
}

