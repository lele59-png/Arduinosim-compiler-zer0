export type HighlightTokenType =
  | 'plain'
  | 'keyword'
  | 'type'
  | 'api'
  | 'constant'
  | 'preproc'
  | 'string'
  | 'comment'
  | 'number'
  | 'match';

export interface HighlightSpan {
  text: string;
  type: HighlightTokenType;
}

const KEYWORDS = new Set([
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'default',
  'break',
  'continue',
  'return',
  'struct',
  'class',
  'enum',
  'typedef',
  'using',
  'const',
  'static',
  'volatile',
  'unsigned',
  'signed',
  'def',
  'import',
  'from',
  'as',
  'elif',
  'in',
  'and',
  'or',
  'not',
  'pass',
]);

const TYPES = new Set([
  'void',
  'int',
  'long',
  'short',
  'float',
  'double',
  'bool',
  'boolean',
  'char',
  'byte',
  'word',
  'String',
  'size_t',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'Servo',
  'LiquidCrystal',
  'LiquidCrystal_I2C',
  'Adafruit_SSD1306',
  'DHT',
  'NewPing',
  'MFRC522',
  'Keypad',
  'IRrecv',
  'WiFiClient',
  'PubSubClient',
  'HTTPClient',
  'BluetoothSerial',
  'Pin',
  'PWM',
  'ADC',
]);

const APIS = new Set([
  'setup',
  'loop',
  'pinMode',
  'digitalWrite',
  'digitalRead',
  'analogRead',
  'analogWrite',
  'dacWrite',
  'tone',
  'noTone',
  'pulseIn',
  'delay',
  'delayMicroseconds',
  'millis',
  'micros',
  'map',
  'constrain',
  'min',
  'max',
  'abs',
  'sqrt',
  'pow',
  'sin',
  'cos',
  'random',
  'Serial',
  'Wire',
  'SPI',
  'WiFi',
  'BLEDevice',
  'print',
  'println',
  'sleep',
  'sleep_ms',
  'ticks_ms',
  'range',
  'len',
]);

const CONSTANTS = new Set([
  'HIGH',
  'LOW',
  'INPUT',
  'OUTPUT',
  'INPUT_PULLUP',
  'LED_BUILTIN',
  'true',
  'false',
  'True',
  'False',
  'None',
  'NULL',
  'nullptr',
  'DHT11',
  'DHT22',
  'SSD1306_SWITCHCAPVCC',
  'WHITE',
  'WIFI_STA',
  'WIFI_AP',
  'WIFI_AP_STA',
  'WL_CONNECTED',
  'A0',
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
]);

export function highlightArduinoLine(
  line: string,
  isPython: boolean,
  findQuery = ''
): HighlightSpan[] {
  const spans: HighlightSpan[] = [];
  const trimmed = line.trimStart();

  if (!isPython && trimmed.startsWith('#')) {
    spans.push({ text: line, type: 'preproc' });
    return applyFindHighlight(spans, findQuery);
  }

  let i = 0;
  const pushPlain = (txt: string) => {
    if (!txt) return;
    const prev = spans[spans.length - 1];
    if (prev && prev.type === 'plain') prev.text += txt;
    else spans.push({ text: txt, type: 'plain' });
  };

  while (i < line.length) {
    // Line comments
    if ((isPython && line[i] === '#') || (!isPython && line[i] === '/' && line[i + 1] === '/')) {
      spans.push({ text: line.slice(i), type: 'comment' });
      break;
    }
    if (!isPython && line[i] === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end >= 0) {
        spans.push({ text: line.slice(i, end + 2), type: 'comment' });
        i = end + 2;
        continue;
      }
      spans.push({ text: line.slice(i), type: 'comment' });
      break;
    }
    // Strings
    if (line[i] === '"' || line[i] === "'") {
      const q = line[i];
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === q) {
          j++;
          break;
        }
        j++;
      }
      spans.push({ text: line.slice(i, j), type: 'string' });
      i = j;
      continue;
    }
    // Numbers
    if (/[0-9]/.test(line[i])) {
      const m = line.slice(i).match(/^(?:0x[0-9a-fA-F]+|0b[01]+|\d+(?:\.\d+)?)[uUlLfF]*/);
      if (m) {
        spans.push({ text: m[0], type: 'number' });
        i += m[0].length;
        continue;
      }
    }
    // Identifiers
    if (/[A-Za-z_]/.test(line[i])) {
      const m = line.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (m) {
        const word = m[0];
        let type: HighlightTokenType = 'plain';
        if (KEYWORDS.has(word)) type = 'keyword';
        else if (TYPES.has(word)) type = 'type';
        else if (APIS.has(word)) type = 'api';
        else if (CONSTANTS.has(word)) type = 'constant';
        spans.push({ text: word, type });
        i += word.length;
        continue;
      }
    }
    pushPlain(line[i]);
    i++;
  }

  return applyFindHighlight(spans, findQuery);
}

function applyFindHighlight(spans: HighlightSpan[], query: string): HighlightSpan[] {
  if (!query) return spans;
  const qLower = query.toLowerCase();
  const out: HighlightSpan[] = [];
  for (const sp of spans) {
    const lower = sp.text.toLowerCase();
    let idx = 0;
    let pos = lower.indexOf(qLower, idx);
    if (pos === -1) {
      out.push(sp);
      continue;
    }
    while (pos !== -1) {
      if (pos > idx) {
        out.push({ text: sp.text.slice(idx, pos), type: sp.type });
      }
      out.push({ text: sp.text.slice(pos, pos + query.length), type: 'match' });
      idx = pos + query.length;
      pos = lower.indexOf(qLower, idx);
    }
    if (idx < sp.text.length) {
      out.push({ text: sp.text.slice(idx), type: sp.type });
    }
  }
  return out;
}
