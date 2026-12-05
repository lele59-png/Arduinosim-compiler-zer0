import type { BoardDefinition, PinFunctionTag } from './types';
import { getBoardPinCapabilities } from '../sim/breadboardLayout';

export type PinRefSection = 'DIGITAL' | 'OUTPUT' | 'ANALOG' | 'DAC' | 'POWER' | 'GND';

export interface PinReferenceDetail {
  pinName: string;
  refCode: string;
  section: PinRefSection;
  sectionLabelMs: string;
  sectionLabelEn: string;
  functions: PinFunctionTag[];
  gpioAlias?: string;
  noteMs: string;
  noteEn: string;
}

export interface BoardPinReferenceSummary {
  digitalList: string;
  outputPwmList: string;
  analogInputList: string;
  dacList: string;
  i2cLabel: string;
  spiLabel: string;
  uartLabel: string;
  powerLabel: string;
  ledBuiltinLabel: string;
  adcResolutionLabel: string;
}

const ESP32_CLASSIC_ADC_MAP: Record<string, string> = {
  A0: 'GPIO36 (VP · ADC1_CH0)',
  A3: 'GPIO39 (VN · ADC1_CH3)',
  A4: 'GPIO32 (ADC1_CH4)',
  A5: 'GPIO33 (ADC1_CH5)',
  A6: 'GPIO34 (ADC1_CH6)',
  A7: 'GPIO35 (ADC1_CH7)',
};

const ESP32_S2_S3_ADC_MAP: Record<string, string> = {
  A0: 'GPIO1 (ADC1_CH0)',
  A1: 'GPIO2 (ADC1_CH1)',
  A2: 'GPIO3 (ADC1_CH2)',
  A3: 'GPIO4 (ADC1_CH3)',
  A4: 'GPIO5 (ADC1_CH4)',
  A5: 'GPIO6 (ADC1_CH5)',
  A6: 'GPIO7 (ADC1_CH6)',
  A7: 'GPIO8 (ADC1_CH7)',
};

const ESP32_RISCV_ADC_MAP: Record<string, string> = {
  A0: 'GPIO0 (ADC1_CH0)',
  A1: 'GPIO1 (ADC1_CH1)',
  A2: 'GPIO2 (ADC1_CH2)',
  A3: 'GPIO3 (ADC1_CH3)',
  A4: 'GPIO4 (ADC1_CH4)',
  A5: 'GPIO5 (ADC1_CH5)',
  A6: 'GPIO6 (ADC1_CH6)',
};

export function getAnalogPinAlias(board: BoardDefinition, pinName: string): string | undefined {
  if (board.id === 'esp32' || board.id === 'esp32_wroom_32' || board.id === 'esp32_wrover' || board.id === 'esp32_cam') {
    return ESP32_CLASSIC_ADC_MAP[pinName];
  }
  if (board.id === 'esp32_s2' || board.id === 'esp32_s3_devkit') {
    return ESP32_S2_S3_ADC_MAP[pinName];
  }
  if (board.id === 'esp32_c3_supermini' || board.id === 'esp32_c6' || board.id === 'esp32_h2') {
    return ESP32_RISCV_ADC_MAP[pinName];
  }
  if (board.id === 'esp8266') {
    return pinName === 'A0' ? 'ADC0 (0–1.0V / NodeMCU 0–3.3V)' : undefined;
  }
  if (board.id === 'pico' || board.id === 'pico_w') {
    const map: Record<string, string> = { A0: 'GP26 (ADC0)', A1: 'GP27 (ADC1)', A2: 'GP28 (ADC2)' };
    return map[pinName];
  }
  if (board.family === 'arduino' && (board.id === 'uno' || board.id === 'uno_r4_minima' || board.id === 'uno_r4_wifi' || board.id === 'nano' || board.id === 'nano_every' || board.id === 'pro_mini')) {
    const idx = parseInt(pinName.replace('A', ''), 10);
    if (!Number.isNaN(idx) && idx <= 5) {
      const dacNote = (board.dacPins || []).includes(pinName) ? ' · DAC Output' : '';
      return `D${14 + idx}${dacNote}`;
    }
  }
  return undefined;
}

export function getBoardPinReference(
  board: BoardDefinition,
  pinName: string
): PinReferenceDetail {
  const functions = getBoardPinCapabilities(board, pinName);
  const isEspFamily = board.family === 'esp32' || board.id === 'esp8266';

  if (pinName === 'GND' || pinName === 'GND2') {
    return {
      pinName: 'GND',
      refCode: 'GND (0V)',
      section: 'GND',
      sectionLabelMs: 'BUMI / RUJUKAN 0V (GND)',
      sectionLabelEn: 'GROUND / 0V REFERENCE',
      functions,
      noteMs: 'Sambung ke terminal negatif (−) dan rel hitam/biru breadboard.',
      noteEn: 'Connect to circuit negative (−) and breadboard ground rail.',
    };
  }

  if (pinName === '5V' || pinName === '3.3V' || pinName === 'VIN') {
    const descMs =
      pinName === 'VIN'
        ? 'Input kuasa luaran (7–12V pada Arduino; 5V melalui pengatur pada ESP32).'
        : pinName === '5V'
          ? board.voltage === 3.3
            ? 'Rel 5V daripada USB (JANGAN hantar 5V ke pin GPIO 3.3V!).'
            : 'Bekalan keluaran 5.0V terkawal untuk sensor dan modul.'
          : 'Bekalan keluaran 3.3V terkawal untuk modul logik 3.3V.';
    const descEn =
      pinName === 'VIN'
        ? 'External power input (7–12V on Arduino; 5V regulator input on ESP32).'
        : pinName === '5V'
          ? board.voltage === 3.3
            ? 'USB 5V rail (do NOT feed 5V signals into 3.3V GPIO pins!).'
            : 'Regulated 5.0V power output for sensors and modules.'
          : 'Regulated 3.3V supply rail for 3.3V logic modules.';

    return {
      pinName,
      refCode: `PWR · ${pinName}`,
      section: 'POWER',
      sectionLabelMs: 'KUASA (POWER)',
      sectionLabelEn: 'POWER RAIL',
      functions,
      noteMs: descMs,
      noteEn: descEn,
    };
  }

  const isDac = (board.dacPins || []).some((d) => String(d) === pinName);
  const isAnalog = board.analogPins.includes(pinName);
  const isPwm = board.pwmPins.some((p) => String(p) === pinName);
  const gpioAlias = getAnalogPinAlias(board, pinName);

  if (isAnalog) {
    const maxVal = (1 << (board.adcBits || 10)) - 1;
    return {
      pinName,
      refCode: gpioAlias ? `${pinName} · ${gpioAlias}` : `ANALOG ${pinName}`,
      section: isDac && pinName !== 'A0' ? 'DAC' : 'ANALOG',
      sectionLabelMs: isDac ? 'INPUT ANALOG (ADC) & DAC' : 'INPUT ANALOG (ADC)',
      sectionLabelEn: isDac ? 'ANALOG INPUT (ADC) & DAC' : 'ANALOG INPUT (ADC)',
      functions,
      gpioAlias,
      noteMs: `Baca voltan 0–${board.voltage}V melalui analogRead(${pinName}) → julat 0–${maxVal} (${board.adcBits || 10}-bit).`,
      noteEn: `Reads 0–${board.voltage}V via analogRead(${pinName}) → 0–${maxVal} (${board.adcBits || 10}-bit).`,
    };
  }

  if (isDac) {
    const prefixPin = isEspFamily ? `GPIO${pinName}` : pinName;
    return {
      pinName,
      refCode: `${prefixPin} · DAC`,
      section: 'DAC',
      sectionLabelMs: 'OUTPUT ANALOG SEBENAR (DAC)',
      sectionLabelEn: 'TRUE ANALOG OUTPUT (DAC)',
      functions,
      noteMs: `Keluarkan voltan analog sebenar 0–${board.voltage}V menggunakan dacWrite(${pinName}, 0..255).`,
      noteEn: `Outputs true 0–${board.voltage}V analog voltage via dacWrite(${pinName}, 0..255).`,
    };
  }

  const refPrefix = isEspFamily ? `GPIO${pinName}` : `D${pinName}`;
  const extras: string[] = [];
  if (String(board.ledBuiltin) === pinName) extras.push('LED_BUILTIN');
  if (String(board.i2c.sda) === pinName) extras.push('I2C SDA');
  if (String(board.i2c.scl) === pinName) extras.push('I2C SCL');
  if (String(board.spi.mosi) === pinName) extras.push('SPI MOSI');
  if (String(board.spi.miso) === pinName) extras.push('SPI MISO');
  if (String(board.spi.sck) === pinName) extras.push('SPI SCK');
  if (String(board.spi.ss) === pinName) extras.push('SPI SS');
  if (board.uart.some((u) => String(u.tx) === pinName)) extras.push('UART TX');
  if (board.uart.some((u) => String(u.rx) === pinName)) extras.push('UART RX');

  const extraText = extras.length > 0 ? ` [${extras.join(', ')}]` : '';

  if (isPwm) {
    return {
      pinName,
      refCode: `${refPrefix} (~PWM)${extraText}`,
      section: 'OUTPUT',
      sectionLabelMs: 'DIGITAL / OUTPUT (~PWM)',
      sectionLabelEn: 'DIGITAL / OUTPUT (~PWM)',
      functions,
      noteMs: `GPIO Digital I/O & Output PWM (~): analogWrite(${pinName}, 0..255) / digitalWrite(${pinName}, HIGH).`,
      noteEn: `Digital I/O & PWM Output (~): analogWrite(${pinName}, 0..255) / digitalWrite(${pinName}, HIGH).`,
    };
  }

  return {
    pinName,
    refCode: `${refPrefix}${extraText}`,
    section: 'DIGITAL',
    sectionLabelMs: 'DIGITAL I/O (GPIO)',
    sectionLabelEn: 'DIGITAL I/O (GPIO)',
    functions,
    noteMs: `Pin Digital: pinMode(${pinName}, INPUT/OUTPUT) · digitalRead / digitalWrite (logik ${board.voltage}V).`,
    noteEn: `Digital pin: pinMode(${pinName}, INPUT/OUTPUT) · digitalRead / digitalWrite (${board.voltage}V logic).`,
  };
}

export function getBoardPinReferenceSummary(board: BoardDefinition): BoardPinReferenceSummary {
  const isEspFamily = board.family === 'esp32' || board.id === 'esp8266';
  const prefix = isEspFamily ? 'GPIO' : 'D';

  const digitalList = board.digitalPins
    .map((p) => {
      const s = String(p);
      const isPwm = board.pwmPins.some((pw) => String(pw) === s);
      return `${prefix}${s}${isPwm ? '~' : ''}`;
    })
    .join(', ');

  const outputPwmList = board.pwmPins.map((p) => `${prefix}${p} (~)`).join(', ');

  const analogInputList = board.analogPins
    .map((a) => {
      const alias = getAnalogPinAlias(board, a);
      return alias ? `${a} (${alias})` : a;
    })
    .join(' · ');

  const dacList =
    board.dacPins && board.dacPins.length > 0
      ? board.dacPins.map((d) => (isEspFamily ? `GPIO${d} (DAC)` : String(d))).join(', ')
      : '—';

  const i2cLabel = `SDA: ${isEspFamily ? `GPIO${board.i2c.sda}` : board.i2c.sda} · SCL: ${
    isEspFamily ? `GPIO${board.i2c.scl}` : board.i2c.scl
  }`;

  const spiLabel = `MOSI: ${board.spi.mosi} · MISO: ${board.spi.miso} · SCK: ${board.spi.sck} · SS: ${board.spi.ss}`;

  const uartLabel = board.uart.map((u, idx) => `UART${idx}(TX:${u.tx}/RX:${u.rx})`).join(' · ');

  const powerLabel =
    board.voltage === 3.3
      ? '3.3V (Out/Logik) · VIN/5V (Bekalan USB) · GND (0V)'
      : '5V (Teratur) · 3.3V (Out) · VIN (7–12V) · GND (0V)';

  const ledBuiltinLabel =
    typeof board.ledBuiltin === 'number'
      ? `${prefix}${board.ledBuiltin}`
      : String(board.ledBuiltin);

  const bits = board.adcBits || 10;
  const adcResolutionLabel = `${bits}-bit (0–${(1 << bits) - 1} @ ${board.voltage}V)`;

  return {
    digitalList,
    outputPwmList,
    analogInputList,
    dacList,
    i2cLabel,
    spiLabel,
    uartLabel,
    powerLabel,
    ledBuiltinLabel,
    adcResolutionLabel,
  };
}
