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
  getRotatedComponentPinPos,
} from './breadboardLayout';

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

interface PlannedPart {
  key: string;
  defId: string;
  pinBindings: Array<[string, string]>;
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
  const usesEsp32HighGpio = /(?:^|[^\w])(?:21|22|23|25|26|27|32|33|34|35|36|39)(?:[^\w]|$)/.test(src) &&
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

  for (const m of src.matchAll(/#define\s+([A-Za-z_]\w*)\s+([A-Za-z0-9_]+)/g)) {
    const [, name, valStr] = m;
    if (isPinToken(valStr)) map.set(name, [normalizePin(valStr, board), name]);
  }

  for (const m of src.matchAll(
    /(?:const\s+)?(?:int|byte|uint8_t|short|unsigned\s+int)\s+([A-Za-z_]\w*)\s*=\s*([A-Za-z0-9_]+)\s*;/g
  )) {
    const [, name, valStr] = m;
    if (isPinToken(valStr)) map.set(name, [normalizePin(valStr, board), name]);
  }

  // MicroPython Pin(...) assignments
  for (const m of src.matchAll(/([A-Za-z_]\w*)\s*=\s*(?:machine\.)?Pin\(\s*([A-Za-z0-9_"']+)/g)) {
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

function buildPlan(
  src: string,
  aliases: Map<string, [string, string]>,
  board: BoardDefinition
): PlannedPart[] {
  const parts: PlannedPart[] = [];
  const assignedPins = new Set<string>();
  const vccPin = board.voltage <= 3.3 ? '3.3V' : '5V';

  if (src.includes('LiquidCrystal_I2C')) {
    parts.push({
      key: 'lcd_i2c',
      defId: 'lcd_i2c',
      pinBindings: [
        ['GND', 'GND'],
        ['VCC', vccPin],
        ['SDA', board.i2c.sda],
        ['SCL', board.i2c.scl],
      ],
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  const lcdParMatch = src.match(/LiquidCrystal\s+\w+\s*\(\s*([^)]+)\)/);
  if (lcdParMatch) {
    const args = lcdParMatch[1]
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
      });
      [rs, en, d4, d5, d6, d7].forEach((p) => assignedPins.add(p));
    }
  }

  if (
    src.includes('Adafruit_SSD1306') ||
    src.includes('U8G2_SSD1306') ||
    src.includes('U8g2lib')
  ) {
    parts.push({
      key: 'oled_ssd1306',
      defId: 'oled_ssd1306',
      pinBindings: [
        ['GND', 'GND'],
        ['VCC', vccPin],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (src.includes('Adafruit_BME280') || /\bbme280\b/i.test(src)) {
    parts.push({
      key: 'bme280',
      defId: 'bme280',
      pinBindings: [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (src.includes('Adafruit_MPU6050') || /\bmpu6050\b/i.test(src)) {
    parts.push({
      key: 'mpu6050',
      defId: 'mpu6050',
      pinBindings: [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  if (
    src.includes('Adafruit_ILI9341') ||
    src.includes('TFT_eSPI') ||
    src.includes('Adafruit_ST7735')
  ) {
    parts.push({
      key: 'tft_ili9341',
      defId: 'tft_ili9341',
      pinBindings: [
        ['VCC', vccPin],
        ['GND', 'GND'],
        ['CS', board.spi.ss],
        ['DC', board.digitalPins[5] ?? '9'],
        ['MOSI', board.spi.mosi],
        ['SCK', board.spi.sck],
      ],
    });
    [board.spi.ss, board.spi.mosi, board.spi.sck].forEach((p) => assignedPins.add(p));
  }

  const mfrcMatch = src.match(/MFRC522\s+\w+\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)\s*\)/);
  if (mfrcMatch || src.includes('MFRC522')) {
    const ss = mfrcMatch ? resolveToken(mfrcMatch[1], aliases, board)?.[0] ?? board.spi.ss : board.spi.ss;
    const rst = mfrcMatch ? resolveToken(mfrcMatch[2], aliases, board)?.[0] ?? '9' : '9';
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
    });
    [ss, rst, board.spi.sck, board.spi.mosi, board.spi.miso].forEach((p) => assignedPins.add(p));
  }

  const dhtMatch = src.match(/DHT\w*\s+\w+\s*\(\s*([^,\s)]+)(?:\s*,\s*([^,\s)]+))?/);
  if (dhtMatch) {
    const p = resolveToken(dhtMatch[1], aliases, board)?.[0];
    const isDht22 =
      Boolean(dhtMatch[2] && /DHT22|AM2302/i.test(dhtMatch[2])) || /\bDHT22\b|\bAM2302\b/i.test(src);
    if (p) {
      parts.push({
        key: `${isDht22 ? 'dht22' : 'dht11'}_${p}`,
        defId: isDht22 ? 'dht22' : 'dht11',
        pinBindings: [
          ['VCC', vccPin],
          ['DATA', p],
          ['GND', 'GND'],
        ],
      });
      assignedPins.add(p);
    }
  }

  const neoMatch =
    src.match(/Adafruit_NeoPixel\s+\w+\s*\(\s*[^,]+,\s*([^,\s)]+)/) ||
    src.match(/FastLED\.addLeds\s*<[^>]+,\s*([^,\s>]+)/);
  if (neoMatch) {
    const p = resolveToken(neoMatch[1], aliases, board)?.[0];
    if (p) {
      parts.push({
        key: `neopixel_${p}`,
        defId: 'neopixel_ws2812',
        pinBindings: [
          ['VCC', '5V'],
          ['DIN', p],
          ['GND', 'GND'],
        ],
      });
      assignedPins.add(p);
    }
  }

  const irMatch = src.match(/IRrecv\s+\w+\s*\(\s*([^,\s)]+)\s*\)/);
  if (irMatch) {
    const p = resolveToken(irMatch[1], aliases, board)?.[0];
    if (p) {
      parts.push({
        key: `ir_${p}`,
        defId: 'ir_vs1838b',
        pinBindings: [
          ['VCC', vccPin],
          ['GND', 'GND'],
          ['OUT', p],
        ],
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
      const p = resolveToken(m[1], aliases, board)?.[0];
      if (p) {
        parts.push({
          key: `servo_${p}`,
          defId: 'servo_sg90',
          pinBindings: [
            ['SIG', p],
            ['VCC', '5V'],
            ['GND', 'GND'],
          ],
        });
        assignedPins.add(p);
      }
    }
  }

  const pulseMatch = src.match(/pulseIn\s*\(\s*([^,\s)]+)/);
  if (pulseMatch) {
    const echo = resolveToken(pulseMatch[1], aliases, board)?.[0];
    let trig: string | undefined;
    for (const [k, [p]] of aliases.entries()) {
      if (k.toLowerCase().includes('trig')) {
        trig = p;
        break;
      }
    }
    if (!trig) {
      for (const m of src.matchAll(/digitalWrite\s*\(\s*([^,\s)]+)\s*,\s*HIGH/g)) {
        const candidate = resolveToken(m[1], aliases, board)?.[0];
        if (candidate && candidate !== echo) {
          trig = candidate;
          break;
        }
      }
    }
    if (echo && trig) {
      parts.push({
        key: `hcsr04_${trig}_${echo}`,
        defId: 'hcsr04',
        pinBindings: [
          ['VCC', '5V'],
          ['TRIG', trig],
          ['ECHO', echo],
          ['GND', 'GND'],
        ],
      });
      assignedPins.add(trig);
      assignedPins.add(echo);
    }
  }

  for (const m of src.matchAll(/\btone\s*\(\s*([^,\s)]+)/g)) {
    const p = resolveToken(m[1], aliases, board)?.[0];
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
    if (low.includes('soil') || low.includes('moist') || low.includes('tanah')) {
      parts.push({
        key: `soil_${pin}`,
        defId: 'soil_moisture',
        pinBindings: [
          ['VCC', vccPin],
          ['GND', 'GND'],
          ['AO', pin],
        ],
      });
    } else if (low.includes('ldr') || low.includes('light') || low.includes('cahaya')) {
      parts.push({
        key: `ldr_${pin}`,
        defId: 'ldr',
        pinBindings: [
          ['VCC', vccPin],
          ['SIG', pin],
        ],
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

  const seenIn = new Set<string>();
  for (const [pin, hint] of inputPins) {
    if (seenIn.has(pin) || assignedPins.has(pin)) continue;
    seenIn.add(pin);
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    if (low.includes('touch') || low.includes('sentuh') || low.includes('ttp')) {
      parts.push({
        key: `touch_${pin}`,
        defId: 'touch_ttp223',
        pinBindings: [
          ['VCC', vccPin],
          ['SIG', pin],
          ['GND', 'GND'],
        ],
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
      });
    } else {
      parts.push({
        key: `btn_${pin}`,
        defId: 'pushbutton',
        pinBindings: [
          ['1A', pin],
          ['2A', 'GND'],
        ],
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

  for (const [pin, hint] of filteredOut.slice(0, 6)) {
    if (assignedPins.has(pin)) continue;
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    if (low.includes('relay') || low.includes('geganti')) {
      parts.push({
        key: `relay_${pin}`,
        defId: 'relay',
        pinBindings: [
          ['VCC', '5V'],
          ['GND', 'GND'],
          ['IN', pin],
        ],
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
      });
    } else if (low.includes('buz')) {
      parts.push({
        key: `buzzer_active_${pin}`,
        defId: 'buzzer_active',
        pinBindings: [
          ['+', pin],
          ['-', 'GND'],
        ],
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
        bPin === '5V' && analysisBoard.voltage <= 3.3 && !part.defId.includes('servo') && part.defId !== 'hcsr04'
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
  return plan
    .map((p) => {
      const binds = [...p.pinBindings]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => `${k}=${v}`)
        .join(',');
      return `${p.defId}:${binds}`;
    })
    .join('|');
}

export function synthesizeCircuit(
  files: SketchFileTab[],
  board: BoardDefinition,
  definitions: ComponentDefinition[]
): CircuitState | null {
  const raw = files.map((f) => f.content).join('\n');
  if (!raw.trim()) return null;

  const stripped = stripComments(raw);
  const aliases = parseAliases(stripped, board);
  const plan = buildPlan(stripped, aliases, board);
  if (plan.length === 0) return null;

  const placed: PlacedComponent[] = [];
  const wires: WireConnection[] = [];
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

  let wireIdx = 1;
  const addWireSafe = (fromRef: string, toRef: string, color: string) => {
    if (fromRef === toRef) return;
    wires.push({
      id: `autosync_w_${wireIdx++}`,
      fromRef,
      toRef,
      color,
    });
  };

  let topGndFed = false;
  let topVccFed = false;
  let botGndFed = false;
  let botVccFed = false;
  const botRows = new Set(['F', 'G', 'H', 'I', 'J']);

  const pickFreeRailRef = (prefix: 'TN' | 'TP' | 'BN' | 'BP', preferredCol: number, blocked: Set<string>): string => {
    for (let offset = 0; offset < 30; offset++) {
      for (const candidateCol of [preferredCol + offset, preferredCol - offset]) {
        if (candidateCol < 1 || candidateCol > 30) continue;
        const ref = `bb:${prefix}_${candidateCol}`;
        if (!occupiedHoleRefs.has(ref) && !blocked.has(ref)) {
          return ref;
        }
      }
    }
    return `bb:${prefix}_${Math.min(30, Math.max(1, preferredCol))}`;
  };

  const ensureTopGndRail = (blocked: Set<string>) => {
    if (topGndFed) return;
    topGndFed = true;
    const feedRef = pickFreeRailRef('TN', 1, blocked);
    occupiedHoleRefs.add(feedRef);
    addWireSafe('board:GND', feedRef, '#1e293b');
  };

  const ensureTopVccRail = (blocked: Set<string>) => {
    if (topVccFed) return;
    topVccFed = true;
    const feedRef = pickFreeRailRef('TP', 2, blocked);
    occupiedHoleRefs.add(feedRef);
    addWireSafe(`board:${powerPin}`, feedRef, '#ef4444');
  };

  const ensureBotGndRail = (blocked: Set<string>) => {
    if (botGndFed) return;
    botGndFed = true;
    const gndRef = hasBoardPin('GND2') ? 'board:GND2' : 'board:GND';
    const feedRef = pickFreeRailRef('BN', 1, blocked);
    occupiedHoleRefs.add(feedRef);
    addWireSafe(gndRef, feedRef, '#1e293b');
  };

  const ensureBotVccRail = (blocked: Set<string>) => {
    if (botVccFed) return;
    botVccFed = true;
    const feedRef = pickFreeRailRef('BP', 2, blocked);
    occupiedHoleRefs.add(feedRef);
    addWireSafe(`board:${powerPin}`, feedRef, '#ef4444');
  };

  const resolveBoardPinName = (boardPinName: string): string | undefined => {
    if (boardPinName === 'GND') return 'GND';
    if (boardPinName === '5V' || boardPinName === 'VCC') return powerPin;
    return boardPins.find(
      (p) => p.pinName.toUpperCase() === boardPinName.toUpperCase()
    )?.pinName;
  };

  const pendingBindings: Array<{
    comp: PlacedComponent;
    def: ComponentDefinition;
    bindings: Array<[string, string]>;
  }> = [];

  plan.forEach((part, idx) => {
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

    for (const p of def.pins) {
      const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
      const hole = findNearestBreadboardHole(px, py, 2.0);
      if (hole) occupiedHoleRefs.add(hole.ref);
    }

    pendingBindings.push({ comp, def, bindings: part.pinBindings });
  });

  // Compute component body footprints AFTER all parts are placed so no wire passes beneath any component
  const blockedHoleRefs = getBlockedHoleRefs(placed, definitions, 4.5);

  for (const { comp, def, bindings } of pendingBindings) {
    for (const [compPin, bPin] of bindings) {
      const targetPin = resolveBoardPinName(bPin);
      if (!targetPin) continue;

      const color = getBindingWireColor(compPin, bPin);
      const [px, py] = getRotatedComponentPinPos(comp, def, compPin);
      const pinHole = findNearestBreadboardHole(px, py, 2.0);

      if (pinHole) {
        const openHole =
          findOpenHoleOnStrip(pinHole.ref, occupiedHoleRefs, true, blockedHoleRefs) ?? pinHole;
        occupiedHoleRefs.add(openHole.ref);

        if (bPin === 'GND') {
          if (botRows.has(pinHole.rowLabel)) {
            ensureBotGndRail(blockedHoleRefs);
            const railRef = pickFreeRailRef('BN', pinHole.col, blockedHoleRefs);
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          } else {
            ensureTopGndRail(blockedHoleRefs);
            const railRef = pickFreeRailRef('TN', pinHole.col, blockedHoleRefs);
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          }
        } else if (bPin === '5V' || bPin === '3.3V' || bPin === 'VCC') {
          if (botRows.has(pinHole.rowLabel)) {
            ensureBotVccRail(blockedHoleRefs);
            const railRef = pickFreeRailRef('BP', pinHole.col, blockedHoleRefs);
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          } else {
            ensureTopVccRail(blockedHoleRefs);
            const railRef = pickFreeRailRef('TP', pinHole.col, blockedHoleRefs);
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          }
        } else {
          addWireSafe(openHole.ref, `board:${targetPin}`, color);
        }
      } else {
        addWireSafe(`${comp.instanceId}:${compPin}`, `board:${targetPin}`, color);
      }
    }
  }

  return { components: placed, wires };
}
