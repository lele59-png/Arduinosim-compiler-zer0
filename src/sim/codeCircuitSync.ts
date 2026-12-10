import {
  defaultRuntimeState,
  type BoardDefinition,
  type CircuitState,
  type ComponentDefinition,
  type ComponentParams,
  type PlacedComponent,
  type SketchFileTab,
  type WireConnection,
} from '../types/models';
import {
  findFreeBreadboardPlacement,
  findNearestBreadboardHole,
  findOpenHoleOnStrip,
  getBlockedHoleRefs,
  getBoardPins,
  getHoleByRef,
  getRotatedComponentPinPos,
} from './breadboardLayout';
import { getComponentLabelPrefix, resolveComponentLabels } from './componentLabels';

export interface BoardDetectionResult {
  boardId: string;
  boardName: string;
  confidence: 'high' | 'medium' | 'fallback';
  reasonMs: string;
  reasonEn: string;
}

export interface WiringStep {
  componentName: string;
  componentDefId: string;
  componentPin: string;
  boardPin: string;
  wireColor: string;
  noteMs?: string;
  noteEn?: string;
}

export interface DetectedHardwareSummary {
  recommendedBoard: BoardDetectionResult;
  components: Array<{ defId: string; name: string; count: number }>;
  wiringSteps: WiringStep[];
}

export interface MatchedLabelConnection {
  instanceId: string;
  label: string;
  defId: string;
  matchedSymbol: string;
  bindings: Array<[string, string]>;
}

export interface LabelWireSyncResult {
  wires: WireConnection[];
  matched: MatchedLabelConnection[];
  changed: boolean;
}

interface PlannedPart {
  key: string;
  defId: string;
  pinBindings: Array<[string, string]>;
  hintNames: string[];
  extraParams?: ComponentParams;
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/#[^\n]*/g, (line) =>
      line.startsWith('#define') || line.startsWith('#include') ? line : ' '
    );
}

function isPinToken(tok: string): boolean {
  return tok === 'LED_BUILTIN' || /^\d{1,2}$/.test(tok) || /^[AD]\d{1,2}$/.test(tok);
}

function normalizePin(raw: string, board: BoardDefinition): string {
  if (raw === 'LED_BUILTIN') return board.ledBuiltin;
  if (raw.startsWith('D') && /^\d+$/.test(raw.slice(1))) return raw.slice(1);
  return raw;
}

export function normalizeSymbolKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stripPinAffix(norm: string): string {
  if (norm.endsWith('pin') && norm.length > 3) return norm.slice(0, -3);
  if (norm.startsWith('pin') && norm.length > 3) return norm.slice(3);
  return '';
}

function doesSymbolMatchLabel(labelNorm: string, candidates: string[]): string | null {
  if (!labelNorm) return null;
  for (const raw of candidates) {
    const sym = normalizeSymbolKey(raw);
    if (!sym) continue;
    if (sym === labelNorm) return raw;
    const stripped = stripPinAffix(sym);
    if (stripped && stripped === labelNorm) return raw;
    const labelStripped = stripPinAffix(labelNorm);
    if (labelStripped && labelStripped === sym) return raw;
  }
  return null;
}

function uniqueHints(items: Array<string | undefined | null>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item) continue;
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function detectBoardFromCode(
  rawSrc: string,
  files: SketchFileTab[],
  boards: BoardDefinition[],
  fallbackBoard: BoardDefinition
): BoardDetectionResult {
  const src = rawSrc || '';
  const hasPy =
    files.some((f) => f.name.toLowerCase().endsWith('.py')) ||
    /\bfrom\s+machine\s+import\b|\bimport\s+machine\b/.test(src);

  const pick = (
    id: string,
    confidence: 'high' | 'medium' | 'fallback',
    reasonMs: string,
    reasonEn: string
  ): BoardDetectionResult => {
    const found = boards.find((b) => b.id === id) ?? fallbackBoard;
    return {
      boardId: found.id,
      boardName: found.name,
      confidence,
      reasonMs,
      reasonEn,
    };
  };

  if (hasPy) {
    if (/\bnetwork\b|WLAN\s*\(/.test(src)) {
      return pick('pico_w', 'high', 'Kod MicroPython dengan Wi-Fi WLAN dikesan', 'MicroPython Wi-Fi WLAN detected');
    }
    return pick('pico', 'high', 'Kod MicroPython machine.Pin dikesan', 'MicroPython machine.Pin detected');
  }

  if (/#include\s*["<]esp_camera\.h[">]|CAMERA_MODEL_/.test(src)) {
    return pick('esp32_cam', 'high', 'Pustaka kamera ESP32-CAM dikesan', 'ESP32-CAM camera header detected');
  }
  if (/ESP32S3|ARDUINO_ESP32S3|USBSerial/.test(src)) {
    return pick('esp32_s3_devkit', 'high', 'Sasaran ESP32-S3 dikesan', 'ESP32-S3 target detected');
  }
  if (/ESP32C3|ARDUINO_ESP32C3/.test(src)) {
    return pick('esp32_c3_supermini', 'high', 'Sasaran ESP32-C3 dikesan', 'ESP32-C3 target detected');
  }
  if (/ESP32C6|ARDUINO_ESP32C6/.test(src)) {
    return pick('esp32_c6', 'high', 'Sasaran ESP32-C6 dikesan', 'ESP32-C6 target detected');
  }
  if (/ESP32H2|ARDUINO_ESP32H2/.test(src)) {
    return pick('esp32_h2', 'high', 'Sasaran ESP32-H2 dikesan', 'ESP32-H2 target detected');
  }
  if (/ESP32S2|ARDUINO_ESP32S2/.test(src)) {
    return pick('esp32_s2', 'high', 'Sasaran ESP32-S2 dikesan', 'ESP32-S2 target detected');
  }
  if (/#include\s*["<]ESP8266(?:WiFi|WebServer|HTTPClient)\.h[">]/.test(src)) {
    return pick('esp8266', 'high', 'Pustaka ESP8266 Wi-Fi dikesan', 'ESP8266 Wi-Fi header detected');
  }

  const esp32Signals =
    /#include\s*["<](?:WiFi|BluetoothSerial|BLEDevice|WiFiClientSecure|esp_now)\.h[">]|\bledcSetup\b|\bledcAttach(?:Pin)?\b|\bledcWrite\b|\bdacWrite\b|\btouchRead\b|ESP\.getChipModel/.test(
      src
    );
  const usesEsp32HighGpio =
    /(?:^|[^\w])(?:21|22|23|25|26|27|32|33|34|35|36|39)(?:[^\w]|$)/.test(src) &&
    /(?:pinMode|digitalWrite|digitalRead|analogRead|DHT|NeoPixel|Servo|attach)\s*\(/.test(src);

  if (esp32Signals || usesEsp32HighGpio) {
    const preferredEspId = fallbackBoard.family === 'esp32' ? fallbackBoard.id : 'esp32';
    return pick(
      preferredEspId,
      'high',
      esp32Signals ? 'API/Wi-Fi/LEDC/DAC ESP32 dikesan' : 'Pin GPIO khas ESP32 (GPIO 21-39) dikesan',
      esp32Signals ? 'ESP32 Wi-Fi/LEDC/DAC API detected' : 'ESP32 GPIO pins (21-39) detected'
    );
  }

  if (/#include\s*["<]WiFiS3\.h[">]|ArduinoLEDMatrix/.test(src)) {
    return pick('uno_r4_wifi', 'high', 'Pustaka Uno R4 WiFi / LED Matrix dikesan', 'Uno R4 WiFi / LED Matrix detected');
  }
  if (/STM32|PC13|PB\d{1,2}/.test(src)) {
    return pick('bluepill', 'high', 'Pin/ikonfigurasi STM32 BluePill dikesan', 'STM32 BluePill pinout detected');
  }
  if (/Teensy|CORE_TEENSY|Serial7/.test(src)) {
    return pick('teensy_41', 'high', 'Sasaran Teensy dikesan', 'Teensy target detected');
  }
  if (/\bSerial[123]\b|\b(?:A8|A9|A10|A11|A12|A13|A14|A15)\b/.test(src)) {
    return pick('mega2560', 'high', 'Port Serial tambahan / pin Mega dikesan', 'Multiple HardwareSerial / Mega pins detected');
  }
  if (/\bA[67]\b/.test(src)) {
    return pick('nano', 'medium', 'Pin analog A6/A7 Arduino Nano dikesan', 'Arduino Nano analog pin A6/A7 detected');
  }

  return {
    boardId: fallbackBoard.id,
    boardName: fallbackBoard.name,
    confidence: 'fallback',
    reasonMs: `Menggunakan board aktif (${fallbackBoard.name})`,
    reasonEn: `Using active board (${fallbackBoard.name})`,
  };
}

function parseAliases(src: string, board: BoardDefinition): Map<string, [string, string]> {
  const map = new Map<string, [string, string]>();
  map.set('LED_BUILTIN', [board.ledBuiltin, 'LED_BUILTIN']);

  for (const m of src.matchAll(/#define\s+([A-Za-z_]\w*)\s+\(?\s*([A-Za-z0-9_]+)\s*\)?/g)) {
    const [, name, valStr] = m;
    if (isPinToken(valStr)) map.set(name, [normalizePin(valStr, board), name]);
  }

  for (const m of src.matchAll(
    /(?:(?:const|constexpr|static)\s+)*(?:int|byte|uint8_t|int8_t|uint16_t|short|unsigned\s+int|long)\s+([A-Za-z_]\w*)\s*=\s*([A-Za-z0-9_]+)\s*;/g
  )) {
    const [, name, valStr] = m;
    if (isPinToken(valStr)) map.set(name, [normalizePin(valStr, board), name]);
  }

  // MicroPython Pin(...), ADC(...), PWM(Pin(...)) assignments
  for (const m of src.matchAll(
    /([A-Za-z_]\w*)\s*=\s*(?:machine\.)?(?:PWM\s*\(\s*(?:machine\.)?)?(?:Pin|ADC)\(\s*([A-Za-z0-9_"']+)/g
  )) {
    const name = m[1];
    const rawPin = m[2].replace(/["']/g, '');
    if (isPinToken(rawPin)) map.set(name, [normalizePin(rawPin, board), name]);
  }

  return map;
}

function resolveToken(
  tok: string,
  aliases: Map<string, [string, string]>,
  board: BoardDefinition
): [string, string] | null {
  const clean = tok.trim().replace(/["']/g, '');
  const found = aliases.get(clean);
  if (found) return found;
  if (isPinToken(clean)) return [normalizePin(clean, board), clean];
  return null;
}

function buildPinToAliasesMap(aliases: Map<string, [string, string]>): Map<string, string[]> {
  const byPin = new Map<string, string[]>();
  for (const [name, [pin]] of aliases.entries()) {
    const arr = byPin.get(pin);
    if (arr) arr.push(name);
    else byPin.set(pin, [name]);
  }
  return byPin;
}

function buildPlan(
  src: string,
  aliases: Map<string, [string, string]>,
  board: BoardDefinition
): PlannedPart[] {
  const parts: PlannedPart[] = [];
  const assignedPins = new Set<string>();
  const pinAliases = buildPinToAliasesMap(aliases);
  const vccPin = board.voltage <= 3.3 ? '3.3V' : '5V';

  const aliasesForPin = (pin: string, extra?: string): string[] => {
    const list = pinAliases.get(pin) ?? [];
    return uniqueHints([extra, ...list]);
  };

  if (src.includes('LiquidCrystal_I2C')) {
    const vars = Array.from(src.matchAll(/LiquidCrystal_I2C\s+([A-Za-z_]\w*)/g)).map((m) => m[1]);
    parts.push({
      key: 'lcd_i2c',
      defId: 'lcd_i2c',
      pinBindings: [
        ['GND', 'GND'],
        ['VCC', vccPin],
        ['SDA', board.i2c.sda],
        ['SCL', board.i2c.scl],
      ],
      hintNames: uniqueHints([...vars, 'lcd', 'lcd_i2c']),
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  const lcdParMatch = src.match(/LiquidCrystal\s+([A-Za-z_]\w*)\s*\(\s*([^)]+)\)/);
  if (lcdParMatch) {
    const lcdVar = lcdParMatch[1];
    const args = lcdParMatch[2]
      .split(',')
      .map((s) => resolveToken(s, aliases, board)?.[0])
      .filter((x): x is string => Boolean(x));
    if (args.length >= 6) {
      const [rs, en, d4, d5, d6, d7] = args;
      parts.push({
        key: 'lcd_parallel',
        defId: 'lcd_parallel',
        pinBindings: [
          ['VSS', 'GND'],
          ['VDD', vccPin],
          ['RS', rs],
          ['E', en],
          ['D4', d4],
          ['D5', d5],
          ['D6', d6],
          ['D7', d7],
        ],
        hintNames: uniqueHints([lcdVar, 'lcd', 'lcd_parallel']),
      });
      [rs, en, d4, d5, d6, d7].forEach((p) => assignedPins.add(p));
    }
  }

  if (
    src.includes('Adafruit_SSD1306') ||
    src.includes('U8G2_SSD1306') ||
    src.includes('U8g2lib')
  ) {
    const oledVars = [
      ...Array.from(src.matchAll(/Adafruit_SSD1306\s+([A-Za-z_]\w*)/g)).map((m) => m[1]),
      ...Array.from(src.matchAll(/U8G2_[^\s]+\s+([A-Za-z_]\w*)/g)).map((m) => m[1]),
    ];
    parts.push({
      key: 'oled_ssd1306',
      defId: 'oled_ssd1306',
      pinBindings: [
        ['GND', 'GND'],
        ['VCC', vccPin],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
      hintNames: uniqueHints([...oledVars, 'oled', 'display', 'ssd1306', 'u8g2']),
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (src.includes('Adafruit_BME280') || /\bbme280\b/i.test(src)) {
    const bmeVars = Array.from(src.matchAll(/Adafruit_BME280\s+([A-Za-z_]\w*)/g)).map((m) => m[1]);
    parts.push({
      key: 'bme280',
      defId: 'bme280',
      pinBindings: [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
      hintNames: uniqueHints([...bmeVars, 'bme', 'bme280']),
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (src.includes('Adafruit_MPU6050') || /\bmpu6050\b/i.test(src)) {
    const mpuVars = Array.from(src.matchAll(/(?:Adafruit_)?MPU6050\s+([A-Za-z_]\w*)/g)).map((m) => m[1]);
    parts.push({
      key: 'mpu6050',
      defId: 'mpu6050',
      pinBindings: [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
      hintNames: uniqueHints([...mpuVars, 'mpu', 'mpu6050', 'imu']),
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (src.includes('BH1750') || /\bbh1750\b/i.test(src)) {
    const bhVars = Array.from(src.matchAll(/BH1750\s+([A-Za-z_]\w*)/g)).map((m) => m[1]);
    parts.push({
      key: 'bh1750',
      defId: 'bh1750',
      pinBindings: [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
      hintNames: uniqueHints([...bhVars, 'bh1750', 'lux', 'lightmeter']),
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (src.includes('RTC_DS3231') || src.includes('RTC_DS1307') || /\brtclib\b/i.test(src)) {
    const rtcVars = Array.from(src.matchAll(/RTC_DS(?:3231|1307)\s+([A-Za-z_]\w*)/g)).map((m) => m[1]);
    parts.push({
      key: 'rtc_ds3231',
      defId: 'rtc_ds3231',
      pinBindings: [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
      hintNames: uniqueHints([...rtcVars, 'rtc', 'ds3231', 'clock']),
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (src.includes('LedControl')) {
    const lcMatch = src.match(/LedControl\s+([A-Za-z_]\w*)\s*(?:=\s*LedControl\s*)?\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*,\s*([^,\s)]+)/);
    const din = lcMatch ? resolveToken(lcMatch[2], aliases, board)?.[0] ?? board.spi.mosi : board.spi.mosi;
    const clk = lcMatch ? resolveToken(lcMatch[3], aliases, board)?.[0] ?? board.spi.sck : board.spi.sck;
    const cs = lcMatch ? resolveToken(lcMatch[4], aliases, board)?.[0] ?? board.spi.ss : board.spi.ss;
    parts.push({
      key: `led_matrix_8x8_${din}_${clk}_${cs}`,
      defId: 'led_matrix_8x8',
      pinBindings: [
        ['VCC', '5V'],
        ['GND', 'GND'],
        ['DIN', din],
        ['CS', cs],
        ['CLK', clk],
      ],
      hintNames: uniqueHints([lcMatch?.[1], 'matrix', 'max7219']),
    });
    [din, clk, cs].forEach((p) => assignedPins.add(p));
  }

  if (src.includes('TM1637Display')) {
    const tmMatch = src.match(/TM1637Display\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*\)/);
    const clk = tmMatch ? resolveToken(tmMatch[2], aliases, board)?.[0] ?? '2' : '2';
    const dio = tmMatch ? resolveToken(tmMatch[3], aliases, board)?.[0] ?? '3' : '3';
    parts.push({
      key: `tm1637_${clk}_${dio}`,
      defId: 'tm1637_4digit',
      pinBindings: [
        ['CLK', clk],
        ['DIO', dio],
        ['VCC', vccPin],
        ['GND', 'GND'],
      ],
      hintNames: uniqueHints([tmMatch?.[1], 'tm1637', 'display']),
    });
    assignedPins.add(clk);
    assignedPins.add(dio);
  }

  if (src.includes('OneWire') || src.includes('DallasTemperature')) {
    const owMatch = src.match(/OneWire\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)\s*\)/);
    const dq = owMatch ? resolveToken(owMatch[2], aliases, board)?.[0] ?? '2' : '2';
    parts.push({
      key: `ds18b20_${dq}`,
      defId: 'ds18b20',
      pinBindings: [
        ['GND', 'GND'],
        ['DQ', dq],
        ['VDD', vccPin],
      ],
      hintNames: uniqueHints([owMatch?.[1], 'ds18b20', 'onewire', 'temp']),
    });
    assignedPins.add(dq);
  }

  if (/\bSD\.begin\s*\(/.test(src) || src.includes('<SD.h>') || src.includes('"SD.h"')) {
    const sdMatch = src.match(/SD\.begin\s*\(\s*([^)\s]+)\s*\)/);
    const cs = sdMatch ? resolveToken(sdMatch[1], aliases, board)?.[0] ?? board.spi.ss : board.spi.ss;
    parts.push({
      key: `sd_card_${cs}`,
      defId: 'sd_card_module',
      pinBindings: [
        ['CS', cs],
        ['SCK', board.spi.sck],
        ['MOSI', board.spi.mosi],
        ['MISO', board.spi.miso],
        ['VCC', '5V'],
        ['GND', 'GND'],
      ],
      hintNames: uniqueHints(['sd', 'sdcard', 'microsd']),
    });
    [cs, board.spi.sck, board.spi.mosi, board.spi.miso].forEach((p) => assignedPins.add(p));
  }

  if (src.includes('TinyGPS')) {
    const gpsVars = Array.from(src.matchAll(/TinyGPS(?:Plus|\+\+)\s+([A-Za-z_]\w*)/g)).map((m) => m[1]);
    const uartTx = board.uart[0]?.tx ?? '1';
    const uartRx = board.uart[0]?.rx ?? '0';
    parts.push({
      key: 'gps_neo6m',
      defId: 'gps_neo6m',
      pinBindings: [
        ['VCC', vccPin],
        ['RX', uartTx],
        ['TX', uartRx],
        ['GND', 'GND'],
      ],
      hintNames: uniqueHints([...gpsVars, 'gps', 'neo6m']),
    });
  }

  if (src.includes('Encoder.h') || /\bEncoder\s+[A-Za-z_]\w*\s*\(/.test(src)) {
    const encMatch = src.match(/Encoder\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*\)/);
    if (encMatch) {
      const p1 = resolveToken(encMatch[2], aliases, board)?.[0] ?? '2';
      const p2 = resolveToken(encMatch[3], aliases, board)?.[0] ?? '3';
      parts.push({
        key: `rotary_${p1}_${p2}`,
        defId: 'rotary_encoder',
        pinBindings: [
          ['CLK', p1],
          ['DT', p2],
          ['+', vccPin],
          ['GND', 'GND'],
        ],
        hintNames: uniqueHints([encMatch[1], 'encoder', 'rotary']),
      });
      assignedPins.add(p1);
      assignedPins.add(p2);
    }
  }

  if (
    src.includes('Adafruit_ILI9341') ||
    src.includes('TFT_eSPI') ||
    src.includes('Adafruit_ST7735')
  ) {
    const tftVars = [
      ...Array.from(src.matchAll(/(?:Adafruit_ILI9341|Adafruit_ST7735|TFT_eSPI)\s+([A-Za-z_]\w*)/g)).map(
        (m) => m[1]
      ),
    ];
    const iliArgs = src.match(/(?:Adafruit_ILI9341|Adafruit_ST7735)\s+\w+\s*(?:=\s*(?:Adafruit_ILI9341|Adafruit_ST7735)\s*)?\(\s*([^)]+)\)/);
    let csPin = board.spi.ss;
    let dcPin = board.digitalPins[5] ?? '9';
    let rstPin: string | undefined;
    if (iliArgs) {
      const vals = iliArgs[1].split(',').map((s) => resolveToken(s, aliases, board)?.[0]);
      if (vals[0]) csPin = vals[0];
      if (vals[1]) dcPin = vals[1];
      if (vals[2]) rstPin = vals[2];
    }
    const tftBindings: Array<[string, string]> = [
      ['VCC', vccPin],
      ['GND', 'GND'],
      ['CS', csPin],
      ['DC', dcPin],
      ['MOSI', board.spi.mosi],
      ['SCK', board.spi.sck],
    ];
    if (rstPin) {
      tftBindings.push(['RST', rstPin]);
      assignedPins.add(rstPin);
    }
    parts.push({
      key: 'tft_ili9341',
      defId: 'tft_ili9341',
      pinBindings: tftBindings,
      hintNames: uniqueHints([...tftVars, 'tft', 'ili9341']),
    });
    [csPin, dcPin, board.spi.mosi, board.spi.sck].forEach((p) => assignedPins.add(p));
  }

  const mfrcMatch = src.match(/MFRC522\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*\)/);
  if (mfrcMatch || src.includes('MFRC522')) {
    const rfidVar = mfrcMatch?.[1];
    const ssRes = mfrcMatch ? resolveToken(mfrcMatch[2], aliases, board) : null;
    const rstRes = mfrcMatch ? resolveToken(mfrcMatch[3], aliases, board) : null;
    const ss = ssRes?.[0] ?? board.spi.ss;
    const rst = rstRes?.[0] ?? '9';
    parts.push({
      key: 'rfid_rc522',
      defId: 'rfid_rc522',
      pinBindings: [
        ['3.3V', '3.3V'],
        ['GND', 'GND'],
        ['SDA', ss],
        ['SCK', board.spi.sck],
        ['MOSI', board.spi.mosi],
        ['MISO', board.spi.miso],
        ['RST', rst],
      ],
      hintNames: uniqueHints([rfidVar, 'rfid', 'mfrc522']),
    });
    [ss, rst, board.spi.sck, board.spi.mosi, board.spi.miso].forEach((p) => assignedPins.add(p));
  }

  if (src.includes('LoRa.h') || /\bLoRa\.(?:begin|setPins|beginPacket)\b/.test(src)) {
    const pinsMatch = src.match(/LoRa\.setPins\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)/);
    const nss = (pinsMatch && resolveToken(pinsMatch[1], aliases, board)?.[0]) || board.spi.ss;
    const rst = (pinsMatch && resolveToken(pinsMatch[2], aliases, board)?.[0]) || '9';
    parts.push({
      key: 'lora_sx1278',
      defId: 'lora_sx1278',
      pinBindings: [
        ['3.3V', '3.3V'],
        ['GND', 'GND'],
        ['NSS', nss],
        ['MOSI', board.spi.mosi],
        ['MISO', board.spi.miso],
        ['SCK', board.spi.sck],
        ['RST', rst],
      ],
      hintNames: ['lora', 'sx1278', 'ra02'],
    });
    [nss, rst, board.spi.sck, board.spi.mosi, board.spi.miso].forEach((p) => assignedPins.add(p));
  }

  if (/\bsim800|gsm\b|AT\+CMGS|AT\+CSQ/i.test(src)) {
    const swMatch = src.match(/SoftwareSerial\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)/);
    const rxPin = (swMatch && resolveToken(swMatch[2], aliases, board)?.[0]) || '7';
    const txPin = (swMatch && resolveToken(swMatch[3], aliases, board)?.[0]) || '8';
    parts.push({
      key: 'gsm_sim800l',
      defId: 'gsm_sim800l',
      pinBindings: [
        ['VCC', '5V'],
        ['GND', 'GND'],
        ['TXD', rxPin],
        ['RXD', txPin],
      ],
      hintNames: uniqueHints([swMatch?.[1], 'sim800', 'sim800l', 'gsm']),
    });
    assignedPins.add(rxPin);
    assignedPins.add(txPin);
  }

  for (const dhtMatch of src.matchAll(/\bDHT\w*\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)(?:\s*,\s*([^,\s)]+))?/g)) {
    const dhtVar = dhtMatch[1];
    const resolved = resolveToken(dhtMatch[2], aliases, board);
    const p = resolved?.[0];
    const isDht22 =
      Boolean(dhtMatch[3] && /DHT22|AM2302/i.test(dhtMatch[3])) ||
      /\bDHT22\b|\bAM2302\b/i.test(src);
    if (p) {
      parts.push({
        key: `${isDht22 ? 'dht22' : 'dht11'}_${dhtVar}_${p}`,
        defId: isDht22 ? 'dht22' : 'dht11',
        pinBindings: [
          ['VCC', vccPin],
          ['DATA', p],
          ['GND', 'GND'],
        ],
        hintNames: uniqueHints([dhtVar, ...aliasesForPin(p, resolved?.[1]), isDht22 ? 'dht22' : 'dht11', 'dht']),
      });
      assignedPins.add(p);
    }
  }

  const neoMatch =
    src.match(/Adafruit_NeoPixel\s+([A-Za-z_]\w*)\s*\(\s*[^,]+,\s*([^,\s)]+)/) ||
    src.match(/FastLED\.addLeds\s*<[^>]+,\s*([^,\s>]+)/);
  if (neoMatch) {
    const isNeo = neoMatch.length >= 3;
    const neoVar = isNeo ? neoMatch[1] : undefined;
    const rawTok = isNeo ? neoMatch[2] : neoMatch[1];
    const resolved = resolveToken(rawTok, aliases, board);
    const p = resolved?.[0];
    if (p) {
      parts.push({
        key: `neopixel_${p}`,
        defId: 'neopixel_ws2812',
        pinBindings: [
          ['VCC', '5V'],
          ['DIN', p],
          ['GND', 'GND'],
        ],
        hintNames: uniqueHints([neoVar, ...aliasesForPin(p, resolved?.[1]), 'neopixel', 'strip', 'pixels']),
      });
      assignedPins.add(p);
    }
  }

  for (const irMatch of src.matchAll(/\bIRrecv\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)\s*\)/g)) {
    const irVar = irMatch[1];
    const resolved = resolveToken(irMatch[2], aliases, board);
    const p = resolved?.[0];
    if (p) {
      parts.push({
        key: `ir_${irVar}_${p}`,
        defId: 'ir_vs1838b',
        pinBindings: [
          ['VCC', vccPin],
          ['GND', 'GND'],
          ['OUT', p],
        ],
        hintNames: uniqueHints([irVar, ...aliasesForPin(p, resolved?.[1]), 'irrecv', 'ir']),
      });
      assignedPins.add(p);
    }
  }

  const servoVars = new Set<string>();
  for (const m of src.matchAll(/Servo\s+([A-Za-z_]\w*)/g)) {
    servoVars.add(m[1]);
  }
  for (const v of servoVars) {
    const attachRe = new RegExp(`${v}\\s*\\.\\s*attach\\s*\\(\\s*([^,\\s)]+)`);
    const m = src.match(attachRe);
    if (m) {
      const resolved = resolveToken(m[1], aliases, board);
      const p = resolved?.[0];
      if (p) {
        parts.push({
          key: `servo_${v}_${p}`,
          defId: 'servo_sg90',
          pinBindings: [
            ['SIG', p],
            ['VCC', '5V'],
            ['GND', 'GND'],
          ],
          hintNames: uniqueHints([v, ...aliasesForPin(p, resolved?.[1])]),
        });
        assignedPins.add(p);
      }
    }
  }

  for (const stMatch of src.matchAll(
    /Stepper\s+([A-Za-z_]\w*)\s*\(\s*[^,]+,\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*\)/g
  )) {
    const stVar = stMatch[1];
    const p1 = resolveToken(stMatch[2], aliases, board)?.[0];
    const p2 = resolveToken(stMatch[3], aliases, board)?.[0];
    const p3 = resolveToken(stMatch[4], aliases, board)?.[0];
    const p4 = resolveToken(stMatch[5], aliases, board)?.[0];
    if (p1 && p2 && p3 && p4) {
      parts.push({
        key: `stepper_${stVar}_${p1}`,
        defId: 'stepper_28byj48',
        pinBindings: [
          ['VCC', '5V'],
          ['GND', 'GND'],
          ['IN1', p1],
          ['IN2', p2],
          ['IN3', p3],
          ['IN4', p4],
        ],
        hintNames: uniqueHints([stVar, 'stepper']),
      });
      [p1, p2, p3, p4].forEach((p) => assignedPins.add(p));
    }
  }

  // Ultrasonic: NewPing var(trig, echo) or pulseIn(echo)
  const newPingMatch = src.match(/NewPing\s+([A-Za-z_]\w*)\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)/);
  if (newPingMatch) {
    const npVar = newPingMatch[1];
    const trigRes = resolveToken(newPingMatch[2], aliases, board);
    const echoRes = resolveToken(newPingMatch[3], aliases, board);
    if (trigRes && echoRes) {
      parts.push({
        key: `hcsr04_${trigRes[0]}_${echoRes[0]}`,
        defId: 'hcsr04',
        pinBindings: [
          ['VCC', '5V'],
          ['TRIG', trigRes[0]],
          ['ECHO', echoRes[0]],
          ['GND', 'GND'],
        ],
        hintNames: uniqueHints([npVar, trigRes[1], echoRes[1], 'sonar', 'ultrasonic', 'hcsr04']),
      });
      assignedPins.add(trigRes[0]);
      assignedPins.add(echoRes[0]);
    }
  } else {
    const pulseMatch = src.match(/pulseIn\s*\(\s*([^,\s)]+)/);
    if (pulseMatch) {
      const echoResolved = resolveToken(pulseMatch[1], aliases, board);
      const echo = echoResolved?.[0];
      let trig: string | undefined;
      let trigName: string | undefined;
      for (const [k, [p]] of aliases.entries()) {
        if (k.toLowerCase().includes('trig')) {
          trig = p;
          trigName = k;
          break;
        }
      }
      if (!trig) {
        for (const m of src.matchAll(/digitalWrite\s*\(\s*([^,\s)]+)\s*,\s*HIGH/g)) {
          const candidate = resolveToken(m[1], aliases, board);
          if (candidate && candidate[0] !== echo) {
            trig = candidate[0];
            trigName = candidate[1];
            break;
          }
        }
      }
      if (echo && trig) {
        const prefixMatch = (trigName ?? '').match(/^([A-Za-z0-9]+?)(?:_?trig.*)$/i);
        parts.push({
          key: `hcsr04_${trig}_${echo}`,
          defId: 'hcsr04',
          pinBindings: [
            ['VCC', '5V'],
            ['TRIG', trig],
            ['ECHO', echo],
            ['GND', 'GND'],
          ],
          hintNames: uniqueHints([
            prefixMatch?.[1],
            trigName,
            echoResolved?.[1],
            'ultrasonic',
            'hcsr04',
            'sonar',
          ]),
        });
        assignedPins.add(trig);
        assignedPins.add(echo);
      }
    }
  }

  for (const m of src.matchAll(/\btone\s*\(\s*([^,\s)]+)/g)) {
    const resolved = resolveToken(m[1], aliases, board);
    const p = resolved?.[0];
    if (p && !assignedPins.has(`buz_${p}`)) {
      assignedPins.add(`buz_${p}`);
      assignedPins.add(p);
      parts.push({
        key: `buzzer_${p}`,
        defId: 'buzzer_passive',
        pinBindings: [
          ['SIG', p],
          ['GND', 'GND'],
        ],
        hintNames: aliasesForPin(p, resolved?.[1]),
      });
    }
  }

  for (const m of src.matchAll(/\banalogRead\s*\(\s*([^)]+)\)/g)) {
    const resolved = resolveToken(m[1], aliases, board);
    if (!resolved) continue;
    const [pin, hint] = resolved;
    if (assignedPins.has(pin)) continue;
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    const hints = aliasesForPin(pin, hint);
    if (low.includes('mic') || low.includes('sound') || low.includes('bunyi') || low.includes('suara') || low.includes('audio') || low.includes('ky037') || low.includes('max4466')) {
      parts.push({
        key: `mic_${pin}`,
        defId: 'mic_sound',
        pinBindings: [
          ['VCC', vccPin],
          ['GND', 'GND'],
          ['AO', pin],
        ],
        hintNames: uniqueHints([...hints, 'mic', 'sound', 'microphone']),
      });
    } else if (low.includes('gas') || low.includes('mq2') || low.includes('smoke') || low.includes('asap')) {
      parts.push({
        key: `mq2_${pin}`,
        defId: 'gas_mq2',
        pinBindings: [
          ['VCC', '5V'],
          ['GND', 'GND'],
          ['AO', pin],
        ],
        hintNames: uniqueHints([...hints, 'gas', 'mq2', 'smoke']),
      });
    } else if (low.includes('water') || low.includes('rain') || low.includes('air') || low.includes('hujan')) {
      parts.push({
        key: `water_${pin}`,
        defId: 'water_level',
        pinBindings: [
          ['SIG', pin],
          ['VCC', vccPin],
          ['GND', 'GND'],
        ],
        hintNames: uniqueHints([...hints, 'water', 'rain']),
      });
    } else if (low.includes('flame') || low.includes('fire') || low.includes('api')) {
      parts.push({
        key: `flame_${pin}`,
        defId: 'flame_sensor',
        pinBindings: [
          ['AO', pin],
          ['GND', 'GND'],
          ['VCC', vccPin],
        ],
        hintNames: uniqueHints([...hints, 'flame', 'fire']),
      });
    } else if (low.includes('soil') || low.includes('moist') || low.includes('tanah')) {
      parts.push({
        key: `soil_${pin}`,
        defId: 'soil_moisture',
        pinBindings: [
          ['VCC', vccPin],
          ['GND', 'GND'],
          ['AO', pin],
        ],
        hintNames: hints,
      });
    } else if (low.includes('ldr') || low.includes('light') || low.includes('cahaya')) {
      parts.push({
        key: `ldr_${pin}`,
        defId: 'ldr',
        pinBindings: [
          ['VCC', vccPin],
          ['SIG', pin],
        ],
        hintNames: hints,
      });
    } else {
      parts.push({
        key: `pot_${pin}`,
        defId: 'potentiometer',
        pinBindings: [
          ['VCC', vccPin],
          ['SIG', pin],
          ['GND', 'GND'],
        ],
        hintNames: hints,
      });
    }
  }

  const inputPins: Array<[string, string]> = [];
  for (const m of src.matchAll(/pinMode\s*\(\s*([^,\s)]+)\s*,\s*(INPUT|INPUT_PULLUP)\s*\)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) inputPins.push(r);
  }
  for (const m of src.matchAll(/digitalRead\s*\(\s*([^)]+)\)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) inputPins.push(r);
  }
  for (const m of src.matchAll(/touchRead\s*\(\s*([^)]+)\)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) inputPins.push([r[0], `touch_${r[1]}`]);
  }
  for (const m of src.matchAll(/Pin\(\s*([A-Za-z0-9_"']+)\s*,\s*Pin\.IN/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) inputPins.push(r);
  }

  const seenIn = new Set<string>();
  for (const [pin, hint] of inputPins) {
    if (seenIn.has(pin) || assignedPins.has(pin)) continue;
    seenIn.add(pin);
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    const hints = aliasesForPin(pin, hint);
    if (low.includes('mic') || low.includes('sound') || low.includes('bunyi') || low.includes('suara') || low.includes('audio') || low.includes('ky037') || low.includes('clap')) {
      const existingMic = parts.find((pt) => pt.defId === 'mic_sound' && !pt.pinBindings.some(([pName]) => pName === 'DO'));
      if (existingMic) {
        existingMic.pinBindings.push(['DO', pin]);
        existingMic.hintNames = uniqueHints([...existingMic.hintNames, ...hints]);
      } else {
        parts.push({
          key: `mic_do_${pin}`,
          defId: 'mic_sound',
          pinBindings: [
            ['VCC', vccPin],
            ['GND', 'GND'],
            ['DO', pin],
          ],
          hintNames: uniqueHints([...hints, 'mic', 'sound', 'microphone']),
        });
      }
    } else if (low.includes('touch') || low.includes('sentuh') || low.includes('ttp')) {
      parts.push({
        key: `touch_${pin}`,
        defId: 'touch_ttp223',
        pinBindings: [
          ['VCC', vccPin],
          ['SIG', pin],
          ['GND', 'GND'],
        ],
        hintNames: hints,
      });
    } else if (low.includes('pir') || low.includes('motion') || low.includes('gerak')) {
      parts.push({
        key: `pir_${pin}`,
        defId: 'pir',
        pinBindings: [
          ['VCC', vccPin],
          ['OUT', pin],
          ['GND', 'GND'],
        ],
        hintNames: hints,
      });
    } else if (low.includes('obstacle') || low.includes('halangan') || low.includes('fc51')) {
      parts.push({
        key: `obs_${pin}`,
        defId: 'ir_obstacle',
        pinBindings: [
          ['OUT', pin],
          ['GND', 'GND'],
          ['VCC', vccPin],
        ],
        hintNames: uniqueHints([...hints, 'obstacle', 'ir']),
      });
    } else if (low.includes('hall') || low.includes('magnet')) {
      parts.push({
        key: `hall_${pin}`,
        defId: 'hall_sensor',
        pinBindings: [
          ['OUT', pin],
          ['GND', 'GND'],
          ['VCC', vccPin],
        ],
        hintNames: uniqueHints([...hints, 'hall', 'magnet']),
      });
    } else if (low.includes('tilt') || low.includes('condong')) {
      parts.push({
        key: `tilt_${pin}`,
        defId: 'tilt_sw520d',
        pinBindings: [
          ['P1', pin],
          ['P2', 'GND'],
        ],
        hintNames: uniqueHints([...hints, 'tilt']),
      });
    } else {
      parts.push({
        key: `btn_${pin}`,
        defId: 'pushbutton',
        pinBindings: [
          ['1A', pin],
          ['2A', 'GND'],
        ],
        hintNames: hints,
      });
    }
  }

  const outputPins: Array<[string, string]> = [];
  for (const m of src.matchAll(/pinMode\s*\(\s*([^,\s)]+)\s*,\s*OUTPUT\s*\)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) outputPins.push(r);
  }
  for (const m of src.matchAll(/(?:digitalWrite|analogWrite|dacWrite)\s*\(\s*([^,\s)]+)\s*,/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) outputPins.push(r);
  }
  for (const m of src.matchAll(/ledcAttach(?:Pin)?\s*\(\s*([^,\s)]+)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) outputPins.push(r);
  }
  // MicroPython Pin(X, Pin.OUT)
  for (const m of src.matchAll(/Pin\(\s*([A-Za-z0-9_"']+)\s*,\s*Pin\.OUT/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) outputPins.push(r);
  }

  const uniqueOutputs: Array<[string, string]> = [];
  const seenOut = new Set<string>();
  for (const item of outputPins) {
    if (!seenOut.has(item[0]) && !assignedPins.has(item[0])) {
      seenOut.add(item[0]);
      uniqueOutputs.push(item);
    }
  }

  const filteredOut = uniqueOutputs.filter(
    ([pin]) => pin !== board.ledBuiltin || uniqueOutputs.length === 1
  );

  for (const [pin, hint] of filteredOut.slice(0, 8)) {
    if (assignedPins.has(pin)) continue;
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    const hints = aliasesForPin(pin, hint);
    if (low.includes('relay') || low.includes('geganti')) {
      parts.push({
        key: `relay_${pin}`,
        defId: 'relay',
        pinBindings: [
          ['VCC', '5V'],
          ['GND', 'GND'],
          ['IN', pin],
        ],
        hintNames: hints,
      });
    } else if (low.includes('motor') || low.includes('fan') || low.includes('kipas')) {
      parts.push({
        key: `motor_${pin}`,
        defId: 'dc_motor_l298n',
        pinBindings: [
          ['VCC', '5V'],
          ['GND', 'GND'],
          ['IN1', pin],
          ['ENA', '5V'],
        ],
        hintNames: hints,
      });
    } else if (low.includes('buz')) {
      parts.push({
        key: `buzzer_active_${pin}`,
        defId: 'buzzer_active',
        pinBindings: [
          ['+', pin],
          ['-', 'GND'],
        ],
        hintNames: hints,
      });
    } else {
      const ledDef =
        low.includes('green') || low.includes('hijau')
          ? 'led_green'
          : low.includes('blue') || low.includes('biru')
          ? 'led_blue'
          : low.includes('yellow') || low.includes('kuning')
          ? 'led_yellow'
          : 'led_red';
      parts.push({
        key: `led_${ledDef}_${pin}`,
        defId: ledDef,
        pinBindings: [
          ['A', pin],
          ['K', 'GND'],
        ],
        hintNames: hints,
      });
    }
  }

  return parts;
}

function getBindingWireColor(compPin: string, boardPin: string): string {
  if (boardPin === 'GND') return '#1e293b';
  if (boardPin === '5V' || boardPin === '3.3V' || boardPin === 'VCC') return '#ef4444';
  if (compPin === 'SDA' || compPin === 'MOSI') return '#3b82f6';
  if (compPin === 'SCL' || compPin === 'SCK') return '#eab308';
  if (compPin === 'DATA' || compPin === 'DIN' || compPin === 'SIG') return '#14b8a6';
  return '#22c55e';
}

function isPartCompatibleWithComponent(partDefId: string, compDef: ComponentDefinition): boolean {
  if (partDefId === compDef.id) return true;
  if (
    (partDefId.startsWith('led_') || partDefId === 'custom_led') &&
    (compDef.model === 'led' || compDef.model === 'custom_led')
  ) {
    return true;
  }
  if (partDefId.startsWith('buzzer_') && compDef.model === 'buzzer') return true;
  if (partDefId.startsWith('dht') && (compDef.model === 'dht11' || compDef.model === 'dht22')) {
    return true;
  }
  return false;
}

function adaptBindingsToComponent(
  rawBindings: Array<[string, string]>,
  comp: PlacedComponent,
  compDef: ComponentDefinition,
  vccPin: string
): Array<[string, string]> {
  const hasPin = (name: string) => compDef.pins.some((p) => p.name === name);

  if (compDef.model === 'buzzer') {
    const sigTarget =
      rawBindings.find(([p]) => p === '+' || p === 'SIG')?.[1] ??
      rawBindings.find(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')?.[1];
    if (!sigTarget) return rawBindings;
    return hasPin('+')
      ? [
          ['+', sigTarget],
          ['-', 'GND'],
        ]
      : [
          ['SIG', sigTarget],
          ['GND', 'GND'],
        ];
  }

  if (compDef.model === 'toggleswitch') {
    const sigTarget = rawBindings.find(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')?.[1];
    if (!sigTarget) return rawBindings;
    return [
      ['COM', sigTarget],
      ['L', 'GND'],
    ];
  }

  if (compDef.model === 'led' || compDef.model === 'custom_led') {
    const sigTarget = rawBindings.find(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')?.[1];
    if (!sigTarget) return rawBindings;
    return [
      ['A', sigTarget],
      ['K', 'GND'],
    ];
  }

  if (compDef.model === 'pushbutton') {
    const sigTarget = rawBindings.find(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')?.[1];
    if (!sigTarget) return rawBindings;
    return [
      ['1A', sigTarget],
      ['2A', 'GND'],
    ];
  }

  if (compDef.model === 'relay') {
    const sigTarget = rawBindings.find(([, b]) => b !== 'GND' && b !== '5V' && b !== '3.3V')?.[1];
    if (!sigTarget) return rawBindings;
    return [
      ['VCC', vccPin === '3.3V' ? '5V' : vccPin],
      ['GND', 'GND'],
      ['IN', sigTarget],
    ];
  }

  return rawBindings.filter(([pinName]) => hasPin(pinName));
}

function buildBindingsForDirectPinAlias(
  comp: PlacedComponent,
  compDef: ComponentDefinition,
  pin: string,
  board: BoardDefinition
): Array<[string, string]> | null {
  const vccPin = board.voltage <= 3.3 ? '3.3V' : '5V';
  const hasPin = (name: string) => compDef.pins.some((p) => p.name === name);

  switch (compDef.model) {
    case 'led':
    case 'custom_led':
      return [
        ['A', pin],
        ['K', 'GND'],
      ];
    case 'pushbutton':
      return [
        ['1A', pin],
        ['2A', 'GND'],
      ];
    case 'toggleswitch':
      return [
        ['COM', pin],
        ['L', 'GND'],
      ];
    case 'buzzer':
      return hasPin('+')
        ? [
            ['+', pin],
            ['-', 'GND'],
          ]
        : [
            ['SIG', pin],
            ['GND', 'GND'],
          ];
    case 'servo':
      return [
        ['SIG', pin],
        ['VCC', '5V'],
        ['GND', 'GND'],
      ];
    case 'relay':
      return [
        ['VCC', '5V'],
        ['GND', 'GND'],
        ['IN', pin],
      ];
    case 'potentiometer':
      return [
        ['VCC', vccPin],
        ['SIG', pin],
        ['GND', 'GND'],
      ];
    case 'ldr':
      return [
        ['VCC', vccPin],
        ['SIG', pin],
      ];
    case 'soil_moisture':
      return [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['AO', pin],
      ];
    case 'pir':
      return [
        ['VCC', vccPin],
        ['OUT', pin],
        ['GND', 'GND'],
      ];
    case 'touch_ttp223':
      return [
        ['VCC', vccPin],
        ['SIG', pin],
        ['GND', 'GND'],
      ];
    case 'dht11':
    case 'dht22':
      return [
        ['VCC', vccPin],
        ['DATA', pin],
        ['GND', 'GND'],
      ];
    case 'neopixel':
      return [
        ['VCC', '5V'],
        ['DIN', pin],
        ['GND', 'GND'],
      ];
    case 'ir_receiver':
      return [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['OUT', pin],
      ];
    case 'dc_motor':
      return [
        ['VCC', '5V'],
        ['GND', 'GND'],
        ['IN1', pin],
        ['ENA', '5V'],
      ];
    case 'resistor':
      return [
        ['P1', pin],
        ['P2', 'GND'],
      ];
    default:
      return null;
  }
}

function resolveMultiPinAliasMatch(
  comp: PlacedComponent,
  compDef: ComponentDefinition,
  labelNorm: string,
  aliases: Map<string, [string, string]>,
  board: BoardDefinition
): { bindings: Array<[string, string]>; matchedSymbol: string } | null {
  const vccPin = board.voltage <= 3.3 ? '3.3V' : '5V';

  const findAliasSuffix = (suffixes: string[]): [string, string] | null => {
    for (const [aliasName, [pin]] of aliases.entries()) {
      const sym = normalizeSymbolKey(aliasName);
      for (const sfx of suffixes) {
        if (sym === `${labelNorm}${sfx}` || sym === `${sfx}${labelNorm}`) {
          return [pin, aliasName];
        }
      }
    }
    return null;
  };

  if (compDef.model === 'ultrasonic') {
    const trig = findAliasSuffix(['trig', 'trigpin', 'trigger']);
    const echo = findAliasSuffix(['echo', 'echopin']);
    if (trig && echo) {
      return {
        matchedSymbol: `${trig[1]} / ${echo[1]}`,
        bindings: [
          ['VCC', '5V'],
          ['TRIG', trig[0]],
          ['ECHO', echo[0]],
          ['GND', 'GND'],
        ],
      };
    }
  }

  if (compDef.model === 'led_rgb') {
    const r = findAliasSuffix(['r', 'red', 'merah']);
    const g = findAliasSuffix(['g', 'green', 'hijau']);
    const b = findAliasSuffix(['b', 'blue', 'biru']);
    if (r || g || b) {
      const bindings: Array<[string, string]> = [];
      const names: string[] = [];
      if (r) {
        bindings.push(['R', r[0]]);
        names.push(r[1]);
      }
      if (g) {
        bindings.push(['G', g[0]]);
        names.push(g[1]);
      }
      if (b) {
        bindings.push(['B', b[0]]);
        names.push(b[1]);
      }
      bindings.push(['COM', comp.params.commonCathode === false ? vccPin : 'GND']);
      return {
        matchedSymbol: names.join(', '),
        bindings,
      };
    }
  }

  if (compDef.model === 'dc_motor') {
    const in1 = findAliasSuffix(['in1', 'a']);
    const in2 = findAliasSuffix(['in2', 'b']);
    const ena = findAliasSuffix(['ena', 'en', 'pwm', 'speed']);
    if (in1 || in2 || ena) {
      const bindings: Array<[string, string]> = [
        ['VCC', '5V'],
        ['GND', 'GND'],
      ];
      const names: string[] = [];
      if (in1) {
        bindings.push(['IN1', in1[0]]);
        names.push(in1[1]);
      }
      if (in2) {
        bindings.push(['IN2', in2[0]]);
        names.push(in2[1]);
      }
      if (ena) {
        bindings.push(['ENA', ena[0]]);
        names.push(ena[1]);
      } else {
        bindings.push(['ENA', '5V']);
      }
      return {
        matchedSymbol: names.join(', '),
        bindings,
      };
    }
  }

  return null;
}

const CANONICAL_SINGLETON_OBJECT_MODELS = new Set([
  'lcd_i2c',
  'lcd_parallel',
  'oled_ssd1306',
  'bme280',
  'mpu6050',
  'tft_ili9341',
  'rfid_rc522',
]);

function resolveComponentLabelMatch(
  comp: PlacedComponent,
  compDef: ComponentDefinition,
  label: string,
  plan: PlannedPart[],
  aliases: Map<string, [string, string]>,
  board: BoardDefinition,
  claimedPlanKeys: Set<string>,
  allLabelsNorm: Set<string>
): { bindings: Array<[string, string]>; matchedSymbol: string; planKey?: string } | null {
  const vccPin = board.voltage <= 3.3 ? '3.3V' : '5V';
  const labelNorm = normalizeSymbolKey(label);
  if (!labelNorm) return null;

  // 1. Exact/Pin-affix match against PlannedPart (preferring unclaimed parts)
  const orderedParts = [
    ...plan.filter((p) => !claimedPlanKeys.has(p.key)),
    ...plan.filter((p) => claimedPlanKeys.has(p.key)),
  ];

  for (const part of orderedParts) {
    const matchedSym = doesSymbolMatchLabel(labelNorm, part.hintNames);
    if (!matchedSym) continue;
    if (!isPartCompatibleWithComponent(part.defId, compDef)) {
      // Allow alias fallback below if part was inferred as generic LED/BTN while placed comp is Relay/Buzzer/Servo
      continue;
    }
    return {
      matchedSymbol: matchedSym,
      bindings: adaptBindingsToComponent(part.pinBindings, comp, compDef, vccPin),
      planKey: part.key,
    };
  }

  // 2. Direct alias match (#define / const int / int / MicroPython Pin) using placed component's real model!
  for (const [aliasName, [pin]] of aliases.entries()) {
    const matched = doesSymbolMatchLabel(labelNorm, [aliasName]);
    if (!matched) continue;
    const directBindings = buildBindingsForDirectPinAlias(comp, compDef, pin, board);
    if (directBindings && directBindings.length > 0) {
      return {
        matchedSymbol: aliasName,
        bindings: directBindings,
      };
    }
  }

  // 3. Multi-pin prefixed alias match (e.g., US1_TRIG / US1_ECHO, RGB1_R / RGB1_G / RGB1_B, M1_IN1 / M1_IN2)
  const multiMatch = resolveMultiPinAliasMatch(comp, compDef, labelNorm, aliases, board);
  if (multiMatch) return multiMatch;

  // 4. Canonical index-1 library module fallback (e.g., LCD1 <-> LiquidCrystal_I2C lcd, OLED1 <-> Adafruit_SSD1306 oled)
  if (CANONICAL_SINGLETON_OBJECT_MODELS.has(compDef.model)) {
    const expectedAuto1 = normalizeSymbolKey(`${getComponentLabelPrefix(compDef)}1`);
    if (labelNorm === expectedAuto1) {
      const part = plan.find(
        (p) => !claimedPlanKeys.has(p.key) && isPartCompatibleWithComponent(p.defId, compDef)
      );
      if (part) {
        const anyExactOther = part.hintNames.some((h) => allLabelsNorm.has(normalizeSymbolKey(h)));
        if (!anyExactOther) {
          return {
            matchedSymbol: part.hintNames[0] ?? part.defId,
            bindings: adaptBindingsToComponent(part.pinBindings, comp, compDef, vccPin),
            planKey: part.key,
          };
        }
      }
    }
  }

  return null;
}

export function analyzeSketchHardware(
  files: SketchFileTab[],
  boards: BoardDefinition[],
  currentBoard: BoardDefinition,
  definitions: ComponentDefinition[]
): DetectedHardwareSummary {
  const raw = files.map((f) => f.content).join('\n');
  const recommendedBoard = detectBoardFromCode(raw, files, boards, currentBoard);
  const analysisBoard = boards.find((b) => b.id === recommendedBoard.boardId) ?? currentBoard;
  const stripped = stripComments(raw);
  const aliases = parseAliases(stripped, analysisBoard);
  const plan = buildPlan(stripped, aliases, analysisBoard);

  const countMap = new Map<string, { defId: string; name: string; count: number }>();
  const wiringSteps: WiringStep[] = [];

  for (const part of plan) {
    const def = definitions.find((d) => d.id === part.defId);
    const name = def?.name ?? part.defId;
    const prev = countMap.get(part.defId);
    if (prev) {
      prev.count += 1;
    } else {
      countMap.set(part.defId, { defId: part.defId, name, count: 1 });
    }

    for (const [compPin, bPin] of part.pinBindings) {
      const targetBoardPin =
        bPin === '5V' &&
        analysisBoard.voltage <= 3.3 &&
        !part.defId.includes('servo') &&
        part.defId !== 'hcsr04'
          ? '3.3V'
          : bPin;
      wiringSteps.push({
        componentName: name,
        componentDefId: part.defId,
        componentPin: compPin,
        boardPin: targetBoardPin,
        wireColor: getBindingWireColor(compPin, targetBoardPin),
        noteMs:
          targetBoardPin === '3.3V' && analysisBoard.family === 'esp32'
            ? 'Guna rel 3.3V ESP32'
            : undefined,
        noteEn:
          targetBoardPin === '3.3V' && analysisBoard.family === 'esp32'
            ? 'Use ESP32 3.3V rail'
            : undefined,
      });
    }
  }

  return {
    recommendedBoard,
    components: Array.from(countMap.values()),
    wiringSteps,
  };
}

export function computeCircuitFingerprint(
  files: SketchFileTab[],
  board: BoardDefinition
): string {
  const stripped = stripComments(files.map((f) => f.content).join('\n'));
  const aliases = parseAliases(stripped, board);
  const plan = buildPlan(stripped, aliases, board);
  const planKey = plan
    .map((p) => {
      const binds = [...p.pinBindings]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => `${k}=${v}`)
        .join(',');
      return `${p.defId}:${p.hintNames.join('~')}:${binds}`;
    })
    .join('|');
  const aliasKey = Array.from(aliases.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, [pin]]) => `${k}=${pin}`)
    .join(',');
  return `${planKey}::${aliasKey}`;
}

interface WireRouterContext {
  board: BoardDefinition;
  wires: WireConnection[];
  occupiedHoleRefs: Set<string>;
  blockedHoleRefs: Set<string>;
  topGndFed: boolean;
  topVccFed: boolean;
  botGndFed: boolean;
  botVccFed: boolean;
  powerPin: string;
  hasBoardPin: (name: string) => boolean;
  resolveBoardPinName: (boardPinName: string) => string | undefined;
  wireIdx: number;
}

const BOT_ROWS = new Set(['F', 'G', 'H', 'I', 'J']);

function createWireRouterContext(
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  initialWires: WireConnection[]
): WireRouterContext {
  const wires = [...initialWires];
  const occupiedHoleRefs = new Set<string>();
  const boardPins = getBoardPins(board);
  const hasBoardPin = (name: string) =>
    boardPins.some(
      (p) => p.pinName.toUpperCase() === name.toUpperCase() || p.ref === `board:${name}`
    );
  const powerPin =
    board.voltage <= 3.3 && hasBoardPin('3.3V')
      ? '3.3V'
      : hasBoardPin('5V')
      ? '5V'
      : '3.3V';

  const defById = new Map(definitions.map((d) => [d.id, d]));
  for (const comp of components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    for (const p of def.pins) {
      const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
      const hole = findNearestBreadboardHole(px, py, 6);
      if (hole) occupiedHoleRefs.add(hole.ref);
    }
  }
  for (const w of wires) {
    if (w.fromRef.startsWith('bb:')) occupiedHoleRefs.add(w.fromRef);
    if (w.toRef.startsWith('bb:')) occupiedHoleRefs.add(w.toRef);
  }

  const hasRailFeed = (prefix: 'TN' | 'TP' | 'BN' | 'BP', boardTargets: string[]) =>
    wires.some((w) => {
      const aRail = w.fromRef.startsWith(`bb:${prefix}_`);
      const bRail = w.toRef.startsWith(`bb:${prefix}_`);
      if (!aRail && !bRail) return false;
      const other = aRail ? w.toRef : w.fromRef;
      return boardTargets.includes(other);
    });

  return {
    board,
    wires,
    occupiedHoleRefs,
    blockedHoleRefs: getBlockedHoleRefs(components, definitions, 4.5),
    topGndFed: hasRailFeed('TN', ['board:GND', 'board:GND2']),
    topVccFed: hasRailFeed('TP', [`board:${powerPin}`, 'board:5V', 'board:3.3V']),
    botGndFed: hasRailFeed('BN', ['board:GND', 'board:GND2']),
    botVccFed: hasRailFeed('BP', [`board:${powerPin}`, 'board:5V', 'board:3.3V']),
    powerPin,
    hasBoardPin,
    resolveBoardPinName: (boardPinName: string): string | undefined => {
      if (boardPinName === 'GND') return 'GND';
      if (boardPinName === '5V' || boardPinName === 'VCC') return powerPin;
      return boardPins.find((p) => p.pinName.toUpperCase() === boardPinName.toUpperCase())?.pinName;
    },
    wireIdx: 1,
  };
}

function pickFreeRailRef(
  ctx: WireRouterContext,
  prefix: 'TN' | 'TP' | 'BN' | 'BP',
  preferredCol: number
): string {
  for (let offset = 0; offset < 30; offset++) {
    for (const candidateCol of [preferredCol + offset, preferredCol - offset]) {
      if (candidateCol < 1 || candidateCol > 30) continue;
      const ref = `bb:${prefix}_${candidateCol}`;
      if (!ctx.occupiedHoleRefs.has(ref) && !ctx.blockedHoleRefs.has(ref)) {
        return ref;
      }
    }
  }
  return `bb:${prefix}_${Math.min(30, Math.max(1, preferredCol))}`;
}

function addWireSafe(
  ctx: WireRouterContext,
  idPrefix: string,
  fromRef: string,
  toRef: string,
  color: string
) {
  if (fromRef === toRef) return;
  const exists = ctx.wires.some(
    (w) =>
      (w.fromRef === fromRef && w.toRef === toRef) ||
      (w.fromRef === toRef && w.toRef === fromRef)
  );
  if (exists) return;
  ctx.wires.push({
    id: `${idPrefix}_${ctx.wireIdx++}`,
    fromRef,
    toRef,
    color,
  });
}

function routeComponentBindings(
  ctx: WireRouterContext,
  comp: PlacedComponent,
  def: ComponentDefinition,
  bindings: Array<[string, string]>,
  wireIdPrefix: string,
  railIdPrefix: string
) {
  for (const [compPin, bPin] of bindings) {
    const targetPin = ctx.resolveBoardPinName(bPin);
    if (!targetPin) continue;

    const color = getBindingWireColor(compPin, bPin);
    const [px, py] = getRotatedComponentPinPos(comp, def, compPin);
    const pinHole = findNearestBreadboardHole(px, py, 6);

    // Check if an existing manual/preserved wire ALREADY connects this strip (or direct pin) to the exact same target!
    const pinDirectRef = `${comp.instanceId}:${compPin}`;
    const alreadyConnectedToTarget = ctx.wires.some((w) => {
      const checkEndpointMatchesPin = (ref: string) => {
        if (ref === pinDirectRef) return true;
        if (!pinHole) return false;
        const h = getHoleByRef(ref);
        return Boolean(h && h.stripId === pinHole.stripId);
      };
      const checkEndpointMatchesTarget = (ref: string) => {
        if (bPin === 'GND') {
          return (
            ref === 'board:GND' ||
            ref === 'board:GND2' ||
            ref.startsWith('bb:TN_') ||
            ref.startsWith('bb:BN_')
          );
        }
        if (bPin === '5V' || bPin === '3.3V' || bPin === 'VCC') {
          return (
            ref === `board:${ctx.powerPin}` ||
            ref === 'board:5V' ||
            ref === 'board:3.3V' ||
            ref.startsWith('bb:TP_') ||
            ref.startsWith('bb:BP_')
          );
        }
        return ref === `board:${targetPin}`;
      };
      return (
        (checkEndpointMatchesPin(w.fromRef) && checkEndpointMatchesTarget(w.toRef)) ||
        (checkEndpointMatchesPin(w.toRef) && checkEndpointMatchesTarget(w.fromRef))
      );
    });
    if (alreadyConnectedToTarget) continue;

    if (pinHole) {
      const openHole =
        findOpenHoleOnStrip(pinHole.ref, ctx.occupiedHoleRefs, true, ctx.blockedHoleRefs) ?? pinHole;
      ctx.occupiedHoleRefs.add(openHole.ref);

      if (bPin === 'GND') {
        if (BOT_ROWS.has(pinHole.rowLabel)) {
          if (!ctx.botGndFed) {
            ctx.botGndFed = true;
            const gndRef = ctx.hasBoardPin('GND2') ? 'board:GND2' : 'board:GND';
            const feedRef = pickFreeRailRef(ctx, 'BN', 1);
            ctx.occupiedHoleRefs.add(feedRef);
            addWireSafe(ctx, railIdPrefix, gndRef, feedRef, '#1e293b');
          }
          const railRef = pickFreeRailRef(ctx, 'BN', pinHole.col);
          ctx.occupiedHoleRefs.add(railRef);
          addWireSafe(ctx, wireIdPrefix, openHole.ref, railRef, color);
        } else {
          if (!ctx.topGndFed) {
            ctx.topGndFed = true;
            const feedRef = pickFreeRailRef(ctx, 'TN', 1);
            ctx.occupiedHoleRefs.add(feedRef);
            addWireSafe(ctx, railIdPrefix, 'board:GND', feedRef, '#1e293b');
          }
          const railRef = pickFreeRailRef(ctx, 'TN', pinHole.col);
          ctx.occupiedHoleRefs.add(railRef);
          addWireSafe(ctx, wireIdPrefix, openHole.ref, railRef, color);
        }
      } else if (bPin === '5V' || bPin === '3.3V' || bPin === 'VCC') {
        if (BOT_ROWS.has(pinHole.rowLabel)) {
          if (!ctx.botVccFed) {
            ctx.botVccFed = true;
            const feedRef = pickFreeRailRef(ctx, 'BP', 2);
            ctx.occupiedHoleRefs.add(feedRef);
            addWireSafe(ctx, railIdPrefix, `board:${ctx.powerPin}`, feedRef, '#ef4444');
          }
          const railRef = pickFreeRailRef(ctx, 'BP', pinHole.col);
          ctx.occupiedHoleRefs.add(railRef);
          addWireSafe(ctx, wireIdPrefix, openHole.ref, railRef, color);
        } else {
          if (!ctx.topVccFed) {
            ctx.topVccFed = true;
            const feedRef = pickFreeRailRef(ctx, 'TP', 2);
            ctx.occupiedHoleRefs.add(feedRef);
            addWireSafe(ctx, railIdPrefix, `board:${ctx.powerPin}`, feedRef, '#ef4444');
          }
          const railRef = pickFreeRailRef(ctx, 'TP', pinHole.col);
          ctx.occupiedHoleRefs.add(railRef);
          addWireSafe(ctx, wireIdPrefix, openHole.ref, railRef, color);
        }
      } else {
        addWireSafe(ctx, wireIdPrefix, openHole.ref, `board:${targetPin}`, color);
      }
    } else {
      addWireSafe(ctx, wireIdPrefix, pinDirectRef, `board:${targetPin}`, color);
    }
  }
}

function getComponentPinTouchSet(
  comp: PlacedComponent,
  def: ComponentDefinition
): { directRefs: Set<string>; stripIds: Set<string> } {
  const directRefs = new Set<string>();
  const stripIds = new Set<string>();
  for (const p of def.pins) {
    directRefs.add(`${comp.instanceId}:${p.name}`);
    const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
    const hole = findNearestBreadboardHole(px, py, 6);
    if (hole) stripIds.add(hole.stripId);
  }
  return { directRefs, stripIds };
}

function wireTouchesComponent(
  w: WireConnection,
  touch: { directRefs: Set<string>; stripIds: Set<string> }
): boolean {
  const check = (ref: string) => {
    if (touch.directRefs.has(ref)) return true;
    const h = getHoleByRef(ref);
    return Boolean(h && touch.stripIds.has(h.stripId));
  };
  return check(w.fromRef) || check(w.toRef);
}

function wiresSignature(wires: WireConnection[]): string {
  return wires
    .map((w) => {
      const pair = w.fromRef < w.toRef ? `${w.fromRef}->${w.toRef}` : `${w.toRef}->${w.fromRef}`;
      return `${pair}:${w.color}`;
    })
    .sort()
    .join('|');
}

export function connectMatchingLabeledComponents(
  files: SketchFileTab[],
  board: BoardDefinition,
  definitions: ComponentDefinition[],
  components: PlacedComponent[],
  existingWires: WireConnection[],
  options?: {
    targetInstanceIds?: string[];
  }
): LabelWireSyncResult {
  if (components.length === 0) {
    return { wires: existingWires, matched: [], changed: false };
  }

  const raw = files.map((f) => f.content).join('\n');
  if (!raw.trim()) {
    return { wires: existingWires, matched: [], changed: false };
  }

  const stripped = stripComments(raw);
  const aliases = parseAliases(stripped, board);
  const plan = buildPlan(stripped, aliases, board);

  const labelMap = resolveComponentLabels(components, definitions);
  const defById = new Map(definitions.map((d) => [d.id, d]));
  const allLabelsNorm = new Set<string>();
  for (const lbl of labelMap.values()) {
    const n = normalizeSymbolKey(lbl);
    if (n) allLabelsNorm.add(n);
  }

  const targetFilter = options?.targetInstanceIds ? new Set(options.targetInstanceIds) : null;
  const claimedPlanKeys = new Set<string>();
  const matched: MatchedLabelConnection[] = [];

  for (const comp of components) {
    if (targetFilter && !targetFilter.has(comp.instanceId)) continue;
    const def = defById.get(comp.defId);
    if (!def) continue;
    const label = labelMap.get(comp.instanceId) ?? comp.label ?? '';
    if (!label.trim()) continue;

    const match = resolveComponentLabelMatch(
      comp,
      def,
      label,
      plan,
      aliases,
      board,
      claimedPlanKeys,
      allLabelsNorm
    );
    if (!match || match.bindings.length === 0) continue;

    if (match.planKey) claimedPlanKeys.add(match.planKey);
    matched.push({
      instanceId: comp.instanceId,
      label,
      defId: comp.defId,
      matchedSymbol: match.matchedSymbol,
      bindings: match.bindings,
    });
  }

  if (matched.length === 0) {
    return { wires: existingWires, matched: [], changed: false };
  }

  const matchedCompMap = new Map(matched.map((m) => [m.instanceId, m]));
  const matchedTouchSets = matched.map((m) => {
    const comp = components.find((c) => c.instanceId === m.instanceId)!;
    const def = defById.get(m.defId)!;
    return {
      instanceId: m.instanceId,
      touch: getComponentPinTouchSet(comp, def),
    };
  });

  // Remove stale label-sync/auto-sync wires for matched components so pin updates re-route cleanly,
  // while preserving manual user wires and all wires for unmatched components.
  const keptWires = existingWires.filter((w) => {
    for (const { instanceId, touch } of matchedTouchSets) {
      if (w.id.startsWith(`labelsync_${instanceId}__`)) return false;
      if (w.id.startsWith('autosync_') && wireTouchesComponent(w, touch)) return false;
    }
    return true;
  });

  const ctx = createWireRouterContext(board, components, definitions, keptWires);

  for (const comp of components) {
    const m = matchedCompMap.get(comp.instanceId);
    if (!m) continue;
    const def = defById.get(comp.defId);
    if (!def) continue;
    routeComponentBindings(
      ctx,
      comp,
      def,
      m.bindings,
      `labelsync_${comp.instanceId}__w`,
      'labelsync_rail'
    );
  }

  const changed = wiresSignature(existingWires) !== wiresSignature(ctx.wires);
  return {
    wires: changed ? ctx.wires : existingWires,
    matched,
    changed,
  };
}

export function synthesizeCircuit(
  files: SketchFileTab[],
  board: BoardDefinition,
  definitions: ComponentDefinition[],
  existingCircuit?: { components: PlacedComponent[]; wires: WireConnection[] }
): CircuitState | null {
  const raw = files.map((f) => f.content).join('\n');
  if (!raw.trim()) return null;

  const stripped = stripComments(raw);
  const aliases = parseAliases(stripped, board);
  const plan = buildPlan(stripped, aliases, board);

  const existingComps = existingCircuit?.components ?? [];
  const existingWires = existingCircuit?.wires ?? [];
  const existingLabelMap = resolveComponentLabels(existingComps, definitions);
  const defById = new Map(definitions.map((d) => [d.id, d]));

  const allLabelsNorm = new Set<string>();
  for (const lbl of existingLabelMap.values()) {
    const n = normalizeSymbolKey(lbl);
    if (n) allLabelsNorm.add(n);
  }

  // Keep user-placed or explicitly user-labeled components intact on the breadboard
  const preservedUserComps = existingComps.filter(
    (c) => !c.instanceId.startsWith('autosync_') || Boolean(c.label?.trim())
  );

  const placed: PlacedComponent[] = [...preservedUserComps];
  const pendingBindings: Array<{
    comp: PlacedComponent;
    def: ComponentDefinition;
    bindings: Array<[string, string]>;
    prefix: string;
  }> = [];

  const claimedPlanKeys = new Set<string>();
  const matchedExistingIds = new Set<string>();

  // Step 1: Match existing preserved components whose label matches code
  for (const comp of preservedUserComps) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    const label = existingLabelMap.get(comp.instanceId) ?? comp.label ?? '';
    if (!label.trim()) continue;

    const match = resolveComponentLabelMatch(
      comp,
      def,
      label,
      plan,
      aliases,
      board,
      claimedPlanKeys,
      allLabelsNorm
    );
    if (match && match.bindings.length > 0) {
      if (match.planKey) claimedPlanKeys.add(match.planKey);
      matchedExistingIds.add(comp.instanceId);
      pendingBindings.push({
        comp,
        def,
        bindings: match.bindings,
        prefix: `labelsync_${comp.instanceId}__w`,
      });
    }
  }

  // Step 2: Spawn autosync parts for any remaining unclaimed code hardware
  plan.forEach((part, idx) => {
    if (claimedPlanKeys.has(part.key)) return;
    const def = definitions.find((d) => d.id === part.defId);
    if (!def) return;
    const [x, y] = findFreeBreadboardPlacement(def, placed, definitions);
    const instanceId = `autosync_${part.defId}_${idx + 1}`;
    const params = part.extraParams ?? def.params;
    const comp: PlacedComponent = {
      instanceId,
      defId: def.id,
      x,
      y,
      rotation: 0,
      params,
      runtimeState: defaultRuntimeState(params),
    };
    placed.push(comp);
    pendingBindings.push({
      comp,
      def,
      bindings: part.pinBindings,
      prefix: 'autosync_w',
    });
  });

  if (placed.length === 0) return null;

  // Preserve manual wires for preserved components (drop all previous autosync_ wires and stale labelsync wires of matched comps)
  const preservedIds = new Set(preservedUserComps.map((c) => c.instanceId));
  const keptWires = existingWires.filter((w) => {
    if (w.id.startsWith('autosync_')) return false;
    for (const id of matchedExistingIds) {
      if (w.id.startsWith(`labelsync_${id}__`)) return false;
    }
    // Keep manual user wires & labelsync wires for preserved components
    if (preservedIds.size > 0) return true;
    return false;
  });

  const ctx = createWireRouterContext(board, placed, definitions, keptWires);

  for (const { comp, def, bindings, prefix } of pendingBindings) {
    routeComponentBindings(
      ctx,
      comp,
      def,
      bindings,
      prefix,
      prefix === 'autosync_w' ? 'autosync_w' : 'labelsync_rail'
    );
  }

  return { components: placed, wires: ctx.wires };
}
