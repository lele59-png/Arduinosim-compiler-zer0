import type { ComponentDefinition, PlacedComponent, ComponentRuntimeState } from './types';

export interface NetEvaluationContext {
  getPinVoltage: (compId: string, pinName: string) => number | null; // null = floating
  getPinPwm: (compId: string, pinName: string) => number; // 0..1 duty cycle
  isConnectedToGnd: (compId: string, pinName: string) => boolean;
  isConnectedToVcc: (compId: string, pinName: string) => boolean;
  boardVoltage: number;
  // Shared library peripheral state written by the VM
  servoAnglesByPin: Record<string, number>;
  lcdI2cState: { lines: [string, string]; backlight: boolean };
  lcdParallelState: { lines: [string, string]; backlight: boolean };
  oledLines: string[];
  buzzerStateByPin: Record<string, { on: boolean; freq: number }>;
  getBoardPinForCompPin: (compId: string, pinName: string) => string | null;
}

export function evaluateComponentBehavior(
  comp: PlacedComponent,
  def: ComponentDefinition,
  ctx: NetEvaluationContext
): ComponentRuntimeState {
  const prev = comp.runtimeState || {};
  const next: ComponentRuntimeState = { ...prev };

  switch (def.model) {
    case 'led':
    case 'custom_led': {
      const vA = ctx.getPinVoltage(comp.instanceId, 'A');
      const vK = ctx.getPinVoltage(comp.instanceId, 'K');
      const pwmA = ctx.getPinPwm(comp.instanceId, 'A');
      const vf = Number(comp.params.forwardVoltage ?? def.params.forwardVoltage ?? 2.0);
      if (vA !== null && vK !== null) {
        const diff = vA - vK;
        if (diff >= vf - 0.2) {
          const factor = Math.min(1, Math.max(0.15, (diff - vf + 0.5) / 2.5));
          const duty = pwmA > 0 && pwmA < 1 ? pwmA : 1;
          next.brightness = Math.min(1, factor * duty);
          next.voltageDrop = Math.min(diff, vf);
          next.currentMa = Number((((diff - vf) / 0.22) * duty).toFixed(1));
          if (next.currentMa < 1) next.currentMa = Number((12 * duty).toFixed(1));
        } else {
          next.brightness = 0;
          next.voltageDrop = Math.max(0, diff);
          next.currentMa = 0;
        }
      } else {
        next.brightness = 0;
        next.currentMa = 0;
      }
      break;
    }

    case 'led_rgb': {
      const vGnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const evalChan = (pin: string) => {
        const v = ctx.getPinVoltage(comp.instanceId, pin);
        const pwm = ctx.getPinPwm(comp.instanceId, pin);
        if (v !== null && vGnd !== null && v - vGnd >= 1.6) {
          return Math.round(255 * (pwm > 0 && pwm < 1 ? pwm : 1));
        }
        return 0;
      };
      const r = evalChan('R');
      const g = evalChan('G');
      const b = evalChan('B');
      next.rgb = [r, g, b];
      next.brightness = Math.max(r, g, b) / 255;
      next.currentMa = Number((((r + g + b) / 255) * 15).toFixed(1));
      break;
    }

    case 'resistor': {
      const v1 = ctx.getPinVoltage(comp.instanceId, 'P1');
      const v2 = ctx.getPinVoltage(comp.instanceId, 'P2');
      const r = Math.max(1, Number(comp.params.resistanceOhm ?? def.params.resistanceOhm ?? 220));
      if (v1 !== null && v2 !== null) {
        const dv = Math.abs(v1 - v2);
        next.voltageDrop = Number(dv.toFixed(2));
        next.currentMa = Number(((dv / r) * 1000).toFixed(2));
      } else {
        next.voltageDrop = 0;
        next.currentMa = 0;
      }
      break;
    }

    case 'potentiometer': {
      const pct = Number(prev.knobPct ?? comp.params.knobPct ?? def.params.knobPct ?? 50);
      next.knobPct = pct;
      next.voltageDrop = Number(((pct / 100) * ctx.boardVoltage).toFixed(2));
      break;
    }

    case 'ldr': {
      const pct = Number(prev.lightPct ?? comp.params.lightPct ?? def.params.lightPct ?? 60);
      next.lightPct = pct;
      next.voltageDrop = Number(((pct / 100) * ctx.boardVoltage).toFixed(2));
      break;
    }

    case 'buzzer': {
      const posPin = def.pins[0]?.name || '+';
      const negPin = def.pins[1]?.name || '-';
      const vPos = ctx.getPinVoltage(comp.instanceId, posPin);
      const vNeg = ctx.getPinVoltage(comp.instanceId, negPin);
      const boardPin = ctx.getBoardPinForCompPin(comp.instanceId, posPin);
      const toneState = boardPin ? ctx.buzzerStateByPin[boardPin] : undefined;
      if (toneState && toneState.on && vNeg !== null && vNeg < 1.0) {
        next.buzzerOn = true;
        next.buzzerFreq = toneState.freq;
        next.currentMa = 18;
      } else if (vPos !== null && vNeg !== null && vPos - vNeg >= 2.2) {
        next.buzzerOn = true;
        next.buzzerFreq = Number(comp.params.defaultFreqHz ?? def.params.defaultFreqHz ?? 2000);
        next.currentMa = 22;
      } else {
        next.buzzerOn = false;
        next.buzzerFreq = 0;
        next.currentMa = 0;
      }
      break;
    }

    case 'servo': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const sigBoardPin = ctx.getBoardPinForCompPin(comp.instanceId, 'SIG');
      if (vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0 && sigBoardPin) {
        if (ctx.servoAnglesByPin[sigBoardPin] !== undefined) {
          next.angleDeg = ctx.servoAnglesByPin[sigBoardPin];
          next.currentMa = 45;
        }
      } else {
        next.currentMa = 0;
      }
      break;
    }

    case 'dc_motor': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const in1 = ctx.getPinVoltage(comp.instanceId, 'IN1') ?? 0;
      const in2 = ctx.getPinVoltage(comp.instanceId, 'IN2') ?? 0;
      const enaPwm = ctx.getPinPwm(comp.instanceId, 'ENA');
      const enaV = ctx.getPinVoltage(comp.instanceId, 'ENA');
      const speedScale = enaV !== null ? (enaV > 1.5 ? (enaPwm > 0 && enaPwm < 1 ? enaPwm : 1) : 0) : 1;
      const maxRpm = Number(comp.params.maxRpm ?? 240);
      if (vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0) {
        if (in1 > 2.0 && in2 < 1.0) {
          next.rpm = Math.round(maxRpm * speedScale);
          next.currentMa = Math.round(110 * speedScale);
        } else if (in2 > 2.0 && in1 < 1.0) {
          next.rpm = -Math.round(maxRpm * speedScale);
          next.currentMa = Math.round(110 * speedScale);
        } else {
          next.rpm = 0;
          next.currentMa = 5;
        }
      } else {
        next.rpm = 0;
        next.currentMa = 0;
      }
      break;
    }

    case 'relay': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const inV = ctx.getPinVoltage(comp.instanceId, 'IN');
      const powered = vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0;
      const closed = powered && inV !== null && inV >= 2.2;
      next.relayClosed = closed;
      next.currentMa = closed ? 65 : powered ? 2 : 0;
      break;
    }

    case 'ultrasonic': {
      next.distanceCm = Number(prev.distanceCm ?? comp.params.distanceCm ?? 42);
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      next.currentMa = vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0 ? 15 : 0;
      break;
    }

    case 'dht11': {
      next.temperatureC = Number(prev.temperatureC ?? comp.params.temperatureC ?? 28);
      next.humidityPct = Number(prev.humidityPct ?? comp.params.humidityPct ?? 65);
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      next.currentMa = vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0 ? 2.5 : 0;
      break;
    }

    case 'pir': {
      next.motionDetected = Boolean(prev.motionDetected ?? comp.params.motionDetected ?? false);
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      next.currentMa = vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0 ? (next.motionDetected ? 8 : 0.8) : 0;
      break;
    }

    case 'lcd_i2c': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0;
      if (powered) {
        next.lcdLines = ctx.lcdI2cState.lines;
        next.lcdBacklight = ctx.lcdI2cState.backlight;
        next.currentMa = next.lcdBacklight ? 24 : 4;
      } else {
        next.lcdLines = ['', ''];
        next.lcdBacklight = false;
        next.currentMa = 0;
      }
      break;
    }

    case 'lcd_parallel': {
      const vdd = ctx.getPinVoltage(comp.instanceId, 'VDD');
      const vss = ctx.getPinVoltage(comp.instanceId, 'VSS');
      const powered = vdd !== null && vdd >= 3.0 && vss !== null && vss < 1.0;
      if (powered) {
        next.lcdLines = ctx.lcdParallelState.lines;
        next.lcdBacklight = true;
        next.currentMa = 20;
      } else {
        next.lcdLines = ['', ''];
        next.lcdBacklight = false;
        next.currentMa = 0;
      }
      break;
    }

    case 'oled_ssd1306': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1.0;
      if (powered) {
        next.oledLines = ctx.oledLines;
        next.currentMa = 14;
      } else {
        next.oledLines = [];
        next.currentMa = 0;
      }
      break;
    }

    case 'seven_seg': {
      const comV = ctx.getPinVoltage(comp.instanceId, 'COM');
      const segNames = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'];
      let mask = 0;
      let litCount = 0;
      segNames.forEach((seg, idx) => {
        const v = ctx.getPinVoltage(comp.instanceId, seg);
        if (v !== null && comV !== null && v - comV >= 1.6) {
          mask |= 1 << idx;
          litCount++;
        }
      });
      next.sevenSegBits = mask;
      next.currentMa = litCount * 8;
      break;
    }

    case 'capacitor': {
      const p1 = def.pins[0]?.name || 'P1';
      const p2 = def.pins[1]?.name || 'P2';
      const v1 = ctx.getPinVoltage(comp.instanceId, p1);
      const v2 = ctx.getPinVoltage(comp.instanceId, p2);
      next.voltageDrop = v1 !== null && v2 !== null ? Number(Math.abs(v1 - v2).toFixed(2)) : 0;
      next.currentMa = 0;
      break;
    }

    case 'diode': {
      const vA = ctx.getPinVoltage(comp.instanceId, 'A');
      const vK = ctx.getPinVoltage(comp.instanceId, 'K');
      const conducting = vA !== null && vK !== null && vA - vK >= 0.65;
      next.conducting = conducting;
      next.voltageDrop = conducting && vA !== null && vK !== null ? Number((vA - vK).toFixed(2)) : 0;
      next.currentMa = conducting ? 15 : 0;
      break;
    }

    case 'transistor': {
      const vB = ctx.getPinVoltage(comp.instanceId, 'B');
      const vE = ctx.getPinVoltage(comp.instanceId, 'E');
      const conducting = vB !== null && (vE === null || vB - vE >= 0.7);
      next.conducting = conducting;
      next.currentMa = conducting ? 25 : 0;
      break;
    }

    case 'mosfet': {
      const vG = ctx.getPinVoltage(comp.instanceId, 'G');
      const vS = ctx.getPinVoltage(comp.instanceId, 'S');
      const conducting = vG !== null && (vS === null || vG - vS >= 1.8);
      next.conducting = conducting;
      next.currentMa = conducting ? 180 : 0;
      break;
    }

    case 'stepper': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const in1 = (ctx.getPinVoltage(comp.instanceId, 'IN1') ?? 0) > 2.0 ? 1 : 0;
      const in2 = (ctx.getPinVoltage(comp.instanceId, 'IN2') ?? 0) > 2.0 ? 1 : 0;
      const in3 = (ctx.getPinVoltage(comp.instanceId, 'IN3') ?? 0) > 2.0 ? 1 : 0;
      const in4 = (ctx.getPinVoltage(comp.instanceId, 'IN4') ?? 0) > 2.0 ? 1 : 0;
      const activeCoils = in1 + in2 + in3 + in4;
      if (vcc !== null && vcc >= 3.0 && gnd !== null && gnd < 1.0 && activeCoils > 0) {
        const phase = in1 * 1 + in2 * 2 + in3 * 4 + in4 * 8;
        const stepDelta = phase % 2 === 0 ? 4 : 6;
        next.angleDeg = ((prev.angleDeg ?? 0) + stepDelta) % 360;
        next.currentMa = activeCoils * 45;
      } else {
        next.currentMa = 0;
      }
      break;
    }

    case 'tft_ili9341': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1.0;
      if (powered) {
        next.tftLines = ctx.oledLines.length > 0 ? ctx.oledLines : ['ILI9341 320x240', 'SPI READY'];
        next.lcdBacklight = true;
        next.currentMa = 42;
      } else {
        next.tftLines = [];
        next.lcdBacklight = false;
        next.currentMa = 0;
      }
      break;
    }

    case 'battery': {
      next.voltageDrop = Number(comp.params.voltage ?? def.params.voltage ?? 9);
      next.currentMa = 0;
      break;
    }

    case 'power_supply': {
      next.voltageDrop = Number(comp.params.railVoltage ?? def.params.railVoltage ?? 5);
      next.currentMa = 12;
      break;
    }

    case 'bluetooth_hc05':
    case 'wifi_esp01': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      const powered = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1.0;
      next.rfActive = powered;
      next.currentMa = powered ? (def.model === 'wifi_esp01' ? 75 : 35) : 0;
      break;
    }

    case 'rfid_rc522': {
      const vcc = ctx.getPinVoltage(comp.instanceId, '3.3V');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      next.currentMa = vcc !== null && vcc >= 2.5 && gnd !== null && gnd < 1.0 ? 18 : 0;
      break;
    }

    case 'ir_receiver': {
      const vcc = ctx.getPinVoltage(comp.instanceId, 'VCC');
      const gnd = ctx.getPinVoltage(comp.instanceId, 'GND');
      next.currentMa = vcc !== null && vcc >= 2.8 && gnd !== null && gnd < 1.0 ? 1.5 : 0;
      break;
    }

    default:
      break;
  }

  return next;
}

export function parseCustomComponentPlugin(
  jsonText: string,
  svgText: string
): ComponentDefinition {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed.id !== 'string' || typeof parsed.name !== 'string' || !Array.isArray(parsed.pins)) {
    throw new Error('INVALID_SCHEMA');
  }
  const width = Number(parsed.width) || 64;
  const height = Number(parsed.height) || 64;
  const pins = parsed.pins.map((p: { name?: string; type?: string; x?: number; y?: number }, idx: number) => ({
    name: String(p.name || `P${idx + 1}`),
    type: (p.type as ComponentDefinition['pins'][number]['type']) || 'passive',
    x: typeof p.x === 'number' ? p.x : Math.round(((idx + 1) / (parsed.pins.length + 1)) * width),
    y: typeof p.y === 'number' ? p.y : height - 4,
  }));

  return {
    id: parsed.id.trim(),
    name: parsed.name.trim(),
    nameMs: parsed.nameMs ? String(parsed.nameMs) : parsed.name.trim(),
    category: 'plugin',
    width,
    height,
    pins,
    model: parsed.model || 'custom_led',
    params: parsed.params || {},
    svg: svgText.trim(),
    isCustomPlugin: true,
  };
}
