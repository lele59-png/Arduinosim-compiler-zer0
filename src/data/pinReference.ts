import type { BoardDefinition } from '../types/models';

export interface BoardPinReferenceInfo {
  pinName: string;
  refCode: string;
  section: string;
  sectionLabelMs: string;
  sectionLabelEn: string;
  functions: string[];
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

function formatPinRange(pins: string[]): string {
  if (pins.length === 0) return '—';
  if (pins.length > 14) {
    const nums = pins.map((p) => Number(p)).filter((n) => Number.isInteger(n)).sort((a, b) => a - b);
    if (nums.length === pins.length && nums.every((v, i) => i === 0 || v === nums[i - 1] + 1)) {
      return `D${nums[0]}–D${nums[nums.length - 1]} (${pins.length} pin)`;
    }
  }
  return pins.map((p) => `D${p}`).join(', ');
}

function formatAnalogPinRange(pins: string[]): string {
  if (pins.length === 0) return '—';
  if (pins.length > 10) return `${pins[0]}–${pins[pins.length - 1]} (${pins.length} ch)`;
  return pins.join(', ');
}

export function getBoardPinReference(
  board: BoardDefinition,
  pinName: string
): BoardPinReferenceInfo {
  const isGnd = pinName === 'GND';
  const isPower = ['5V', '3.3V', 'VIN', 'VBUS'].includes(pinName);
  const isAnalog = board.analogPins.includes(pinName) || pinName.startsWith('A');
  const isDigital = board.digitalPins.includes(pinName);
  const isPwm = board.pwmPins.includes(pinName);
  const isDac = board.dacPins.includes(pinName);
  const isBuiltin = pinName === board.ledBuiltin;

  const functions: string[] = [];
  const busNotesMs: string[] = [];
  const busNotesEn: string[] = [];

  if (isGnd) {
    functions.push('GND');
    return {
      pinName,
      refCode: 'PWR-GND',
      section: 'power',
      sectionLabelMs: 'KUASA (GROUND / 0V)',
      sectionLabelEn: 'POWER (GROUND / 0V)',
      functions,
      noteMs: 'Rujukan 0V untuk semua komponen dan sensor.',
      noteEn: '0V reference ground for all components and sensors.',
    };
  }

  if (isPower) {
    functions.push('POWER');
    const voltage = pinName === '3.3V' ? '3.3V' : pinName === '5V' || pinName === 'VBUS' ? '5.0V' : '7–12V';
    return {
      pinName,
      refCode: `PWR-${pinName}`,
      section: 'power',
      sectionLabelMs: `KUASA (${voltage})`,
      sectionLabelEn: `POWER (${voltage})`,
      functions,
      noteMs: `Bekalan kuasa terkawal ${voltage} daripada board.`,
      noteEn: `Regulated ${voltage} power supply output from board.`,
    };
  }

  if (isDigital) functions.push('GPIO');
  if (isPwm) functions.push('~PWM');
  if (isAnalog) functions.push(`ADC ${board.adcBits}-bit`);
  if (isDac) functions.push('DAC');

  if (board.i2c.sda === pinName) {
    functions.push('I2C SDA');
    busNotesMs.push('Bas I2C (SDA)');
    busNotesEn.push('I2C bus (SDA)');
  }
  if (board.i2c.scl === pinName) {
    functions.push('I2C SCL');
    busNotesMs.push('Bas I2C (SCL)');
    busNotesEn.push('I2C bus (SCL)');
  }
  if (board.spi.mosi === pinName) {
    functions.push('SPI MOSI');
    busNotesMs.push('SPI MOSI');
    busNotesEn.push('SPI MOSI');
  }
  if (board.spi.miso === pinName) {
    functions.push('SPI MISO');
    busNotesMs.push('SPI MISO');
    busNotesEn.push('SPI MISO');
  }
  if (board.spi.sck === pinName) {
    functions.push('SPI SCK');
    busNotesMs.push('SPI SCK');
    busNotesEn.push('SPI SCK');
  }
  if (board.spi.ss === pinName) {
    functions.push('SPI SS');
    busNotesMs.push('SPI SS');
    busNotesEn.push('SPI SS');
  }
  board.uart.forEach((u, idx) => {
    if (u.tx === pinName) {
      functions.push(`UART${idx} TX`);
      busNotesMs.push(`UART${idx} TX`);
      busNotesEn.push(`UART${idx} TX`);
    }
    if (u.rx === pinName) {
      functions.push(`UART${idx} RX`);
      busNotesMs.push(`UART${idx} RX`);
      busNotesEn.push(`UART${idx} RX`);
    }
  });

  if (isBuiltin) {
    functions.push('LED_BUILTIN');
    busNotesMs.push('LED terbina pada board');
    busNotesEn.push('Onboard built-in LED');
  }

  const numPin = Number(pinName);
  if (board.family === 'esp32' && [34, 35, 36, 39].includes(numPin)) {
    functions.push('INPUT_ONLY');
    busNotesMs.push('Input sahaja (tiada output/pullup dalaman)');
    busNotesEn.push('Input-only GPIO (no output driver or internal pull-up)');
  }

  const section = isDac ? 'dac' : isAnalog && !isDigital ? 'analog' : isPwm ? 'pwm' : 'digital';
  let refCode = isAnalog && !isDigital ? pinName : `D${pinName}`;
  if (isPwm) refCode += ' (~PWM)';
  if (isAnalog && isDigital) refCode += ' / ADC';
  if (isDac) refCode += ' / DAC';

  const sectionLabel =
    isAnalog && !isDigital
      ? `ANALOG INPUT (${board.adcBits}-bit ADC)`
      : isPwm
      ? 'OUTPUT (~PWM) / DIGITAL I/O'
      : isDac
      ? 'DAC ANALOG OUTPUT / DIGITAL I/O'
      : 'DIGITAL INPUT / OUTPUT';

  const baseMs =
    isAnalog && !isDigital
      ? `Bacaan voltan analog (0–${board.voltage}V) melalui analogRead(${pinName}).`
      : isPwm
      ? `Sokong OUTPUT digital, INPUT, dan PWM analogWrite(${pinName}, 0..255).`
      : isDac
      ? `Sokong DAC tulen dacWrite(${pinName}, 0..255) serta digital I/O.`
      : 'Pin digital am untuk pinMode(), digitalWrite(), digitalRead().';

  const baseEn =
    isAnalog && !isDigital
      ? `Analog voltage input (0–${board.voltage}V) via analogRead(${pinName}).`
      : isPwm
      ? `Supports digital OUTPUT, INPUT, and PWM analogWrite(${pinName}, 0..255).`
      : isDac
      ? `Supports true analog DAC dacWrite(${pinName}, 0..255) plus digital I/O.`
      : 'General digital I/O pin for pinMode(), digitalWrite(), digitalRead().';

  return {
    pinName,
    refCode,
    section,
    sectionLabelMs: sectionLabel,
    sectionLabelEn: sectionLabel,
    functions: Array.from(new Set(functions)),
    noteMs: busNotesMs.length > 0 ? `${baseMs} ${busNotesMs.join(' · ')}.` : baseMs,
    noteEn: busNotesEn.length > 0 ? `${baseEn} ${busNotesEn.join(' · ')}.` : baseEn,
  };
}

export function getBoardPinReferenceSummary(board: BoardDefinition): BoardPinReferenceSummary {
  const pwmText =
    board.pwmPins.length === 0
      ? '—'
      : board.pwmPins.length > 10
      ? `~D${board.pwmPins[0]}–D${board.pwmPins[board.pwmPins.length - 1]} (${board.pwmPins.length} PWM)`
      : board.pwmPins.map((p) => `~D${p}`).join(', ');

  const adcMax = (1 << board.adcBits) - 1;
  const powerText = board.voltage <= 3.3 ? '3.3V · VBUS/5V · GND' : '5V · 3.3V · VIN · GND';

  return {
    digitalList: formatPinRange(board.digitalPins),
    outputPwmList: pwmText,
    analogInputList: formatAnalogPinRange(board.analogPins),
    dacList:
      board.dacPins.length === 0
        ? '—'
        : board.dacPins
            .map((it) => (it.startsWith('A') || it.startsWith('DAC') ? it : `GPIO${it}`))
            .join(', '),
    i2cLabel: `SDA ${board.i2c.sda} / SCL ${board.i2c.scl}`,
    spiLabel: `MOSI ${board.spi.mosi} · MISO ${board.spi.miso} · SCK ${board.spi.sck} · SS ${board.spi.ss}`,
    uartLabel:
      board.uart.length === 0
        ? '—'
        : board.uart.map((u, i) => `UART${i} TX:${u.tx} RX:${u.rx}`).join(' / '),
    powerLabel: powerText,
    ledBuiltinLabel: `Pin ${board.ledBuiltin}`,
    adcResolutionLabel: `${board.adcBits}-bit (0–${adcMax})`,
  };
}
