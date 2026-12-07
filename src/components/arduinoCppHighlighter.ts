import { Prism } from './prismInit';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-python';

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
  | 'operator'
  | 'match';

export interface HighlightSpan {
  text: string;
  type: HighlightTokenType;
}

const ARDUINO_CPP_GRAMMAR = Prism.languages.extend('cpp', {
  'class-name': [
    ...(Array.isArray(Prism.languages.cpp['class-name'])
      ? Prism.languages.cpp['class-name']
      : Prism.languages.cpp['class-name']
      ? [Prism.languages.cpp['class-name']]
      : []),
    /\b(?:String|byte|word|boolean|size_t|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|Servo|LiquidCrystal|LiquidCrystal_I2C|Adafruit_SSD1306|Adafruit_NeoPixel|DHT|NewPing|MFRC522|Keypad|IRrecv|WiFiClient|PubSubClient|HTTPClient|BluetoothSerial|MPU6050|Adafruit_BME280)\b/,
  ],
  builtin:
    /\b(?:setup|loop|pinMode|digitalWrite|digitalRead|analogRead|analogWrite|dacWrite|ledcSetup|ledcAttachPin|ledcWrite|tone|noTone|pulseIn|shiftOut|shiftIn|delay|delayMicroseconds|millis|micros|map|constrain|min|max|abs|sqrt|pow|sin|cos|random|randomSeed|Serial|Wire|SPI|WiFi|BLEDevice|ESP)\b/,
  constant:
    /\b(?:HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|INPUT_PULLDOWN|LED_BUILTIN|NULL|nullptr|DHT11|DHT22|SSD1306_SWITCHCAPVCC|WHITE|BLACK|WIFI_STA|WIFI_AP|WIFI_AP_STA|WL_CONNECTED|A0|A1|A2|A3|A4|A5|A6|A7|SDA|SCL|MOSI|MISO|SCK|SS)\b/,
});

const pyGrammar = Prism.languages.python as Record<
  string,
  Prism.GrammarValue | undefined
>;
const pyBuiltin = pyGrammar.builtin;

const ARDUINO_PY_GRAMMAR = Prism.languages.extend('python', {
  builtin: [
    ...(Array.isArray(pyBuiltin) ? pyBuiltin : pyBuiltin ? [pyBuiltin] : []),
    /\b(?:Pin|PWM|ADC|I2C|SPI|UART|sleep|sleep_ms|sleep_us|ticks_ms|ticks_us|NeoPixel)\b/,
  ],
});

function mapPrismType(prismType: string, fallback: HighlightTokenType): HighlightTokenType {
  switch (prismType) {
    case 'keyword':
    case 'module':
      return 'keyword';
    case 'class-name':
      return 'type';
    case 'builtin':
    case 'function':
      return 'api';
    case 'constant':
    case 'boolean':
      return 'constant';
    case 'macro':
    case 'directive':
    case 'directive-hash':
    case 'property':
      return 'preproc';
    case 'string':
    case 'char':
    case 'triple-quoted-string':
    case 'string-interpolation':
      return 'string';
    case 'comment':
    case 'prolog':
    case 'doctype':
      return 'comment';
    case 'number':
      return 'number';
    case 'operator':
    case 'punctuation':
      return 'operator';
    default:
      return fallback;
  }
}

function flattenPrismTokens(
  tokens: Array<string | Prism.Token>,
  inheritedType: HighlightTokenType = 'plain',
  out: HighlightSpan[] = []
): HighlightSpan[] {
  for (const tok of tokens) {
    if (typeof tok === 'string') {
      if (!tok) continue;
      const prev = out[out.length - 1];
      if (prev && prev.type === inheritedType) {
        prev.text += tok;
      } else {
        out.push({ text: tok, type: inheritedType });
      }
      continue;
    }

    const mappedType = mapPrismType(tok.type, inheritedType);
    if (typeof tok.content === 'string') {
      const prev = out[out.length - 1];
      if (prev && prev.type === mappedType) {
        prev.text += tok.content;
      } else {
        out.push({ text: tok.content, type: mappedType });
      }
    } else if (Array.isArray(tok.content)) {
      flattenPrismTokens(tok.content, mappedType, out);
    } else {
      flattenPrismTokens([tok.content], mappedType, out);
    }
  }
  return out;
}

function applyFindHighlight(
  spans: HighlightSpan[],
  query: string,
  caseSensitive = false
): HighlightSpan[] {
  if (!query) return spans;
  const qNeedle = caseSensitive ? query : query.toLowerCase();
  const out: HighlightSpan[] = [];
  for (const sp of spans) {
    const haystack = caseSensitive ? sp.text : sp.text.toLowerCase();
    let idx = 0;
    let pos = haystack.indexOf(qNeedle, idx);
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
      pos = haystack.indexOf(qNeedle, idx);
    }
    if (idx < sp.text.length) {
      out.push({ text: sp.text.slice(idx), type: sp.type });
    }
  }
  return out;
}

export function highlightCodeLinesWithPrism(
  code: string,
  isPython: boolean,
  findQuery = '',
  caseSensitive = false
): HighlightSpan[][] {
  const grammar = isPython ? ARDUINO_PY_GRAMMAR : ARDUINO_CPP_GRAMMAR;
  const tokens = Prism.tokenize(code, grammar);
  const flatSpans = flattenPrismTokens(tokens);

  const lines: HighlightSpan[][] = [[]];
  for (const span of flatSpans) {
    const parts = span.text.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) {
        lines.push([]);
      }
      const chunk = parts[i];
      if (chunk) {
        const curLine = lines[lines.length - 1];
        const prev = curLine[curLine.length - 1];
        if (prev && prev.type === span.type) {
          prev.text += chunk;
        } else {
          curLine.push({ text: chunk, type: span.type });
        }
      }
    }
  }

  if (!findQuery) return lines;
  return lines.map((lineSpans) => applyFindHighlight(lineSpans, findQuery, caseSensitive));
}

export function highlightArduinoLine(
  line: string,
  isPython: boolean,
  findQuery = '',
  caseSensitive = false
): HighlightSpan[] {
  return highlightCodeLinesWithPrism(line, isPython, findQuery, caseSensitive)[0] ?? [];
}
