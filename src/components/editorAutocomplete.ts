export type AutocompleteKind =
  | 'format'
  | 'serial'
  | 'keyword'
  | 'type'
  | 'arduino'
  | 'preproc'
  | 'library'
  | 'symbol';

export interface AutocompleteSuggestion {
  insert: string;
  label?: string;
  kind: AutocompleteKind;
  detail?: string;
  cursorOffsetFromStart?: number;
  cursorBack?: number;
}

export const PRINTF_SPECIFIER_SUGGESTIONS: AutocompleteSuggestion[] = [
  { insert: '%d', kind: 'format', detail: 'int (nombor bulat)' },
  { insert: '%i', kind: 'format', detail: 'int (bertanda)' },
  { insert: '%u', kind: 'format', detail: 'unsigned int' },
  { insert: '%ld', kind: 'format', detail: 'long int' },
  { insert: '%lu', kind: 'format', detail: 'unsigned long (millis)' },
  { insert: '%lld', kind: 'format', detail: 'long long int' },
  { insert: '%f', kind: 'format', detail: 'float / double' },
  { insert: '%.1f', kind: 'format', detail: 'float 1 perpuluhan' },
  { insert: '%.2f', kind: 'format', detail: 'float 2 perpuluhan' },
  { insert: '%.3f', kind: 'format', detail: 'float 3 perpuluhan' },
  { insert: '%s', kind: 'format', detail: 'char* / String.c_str()' },
  { insert: '%c', kind: 'format', detail: 'char (1 aksara)' },
  { insert: '%x', kind: 'format', detail: 'hex huruf kecil (a-f)' },
  { insert: '%X', kind: 'format', detail: 'HEX huruf besar (A-F)' },
  { insert: '%02X', kind: 'format', detail: 'HEX 2-digit (cth: 0F)' },
  { insert: '%04X', kind: 'format', detail: 'HEX 4-digit (cth: 00FF)' },
  { insert: '%b', kind: 'format', detail: 'binari (asas 2, cth: 1010)' },
  { insert: '%08b', kind: 'format', detail: 'binari 8-bit (cth: 00001010)' },
  { insert: '%o', kind: 'format', detail: 'octal (asas 8)' },
  { insert: '%p', kind: 'format', detail: 'alamat pointer' },
  { insert: '%%', kind: 'format', detail: 'aksara % literal' },
];

export const SERIAL_MONITOR_SUGGESTIONS: AutocompleteSuggestion[] = [
  {
    insert: 'Serial.begin(115200);',
    kind: 'serial',
    detail: 'Mulakan Serial Monitor (115200 baud)',
  },
  {
    insert: 'Serial.begin(9600);',
    kind: 'serial',
    detail: 'Mulakan Serial Monitor (9600 baud)',
  },
  {
    insert: 'Serial.println();',
    kind: 'serial',
    detail: 'Cetak baris baharu ke Serial Monitor',
    cursorBack: 2,
  },
  {
    insert: 'Serial.print();',
    kind: 'serial',
    detail: 'Cetak teks/nilai tanpa baris baharu',
    cursorBack: 2,
  },
  {
    insert: 'Serial.printf("%d\\n", );',
    kind: 'serial',
    detail: 'Cetak format (%) ke Serial Monitor',
    cursorBack: 2,
  },
  {
    insert: 'Serial.printf("%.2f\\n", );',
    kind: 'serial',
    detail: 'Cetak float 2 perpuluhan ke Serial',
    cursorBack: 2,
  },
  {
    insert: 'Serial.printf("%s: %d\\n", , );',
    kind: 'serial',
    detail: 'Cetak label + nilai ke Serial',
    cursorBack: 4,
  },
  {
    insert: 'Serial.write();',
    kind: 'serial',
    detail: 'Hantar bait mentah ke Serial',
    cursorBack: 2,
  },
  {
    insert: 'Serial.available()',
    kind: 'serial',
    detail: 'Bilangan bait sedia dibaca',
  },
  {
    insert: 'Serial.read()',
    kind: 'serial',
    detail: 'Baca 1 bait daripada Serial',
  },
  {
    insert: 'Serial.readString()',
    kind: 'serial',
    detail: 'Baca keseluruhan String dari Serial',
  },
  {
    insert: "Serial.readStringUntil('\\n')",
    kind: 'serial',
    detail: 'Baca String hingga baris baharu',
  },
  {
    insert: 'Serial.parseInt()',
    kind: 'serial',
    detail: 'Hurai integer daripada Serial',
  },
  {
    insert: 'Serial.parseFloat()',
    kind: 'serial',
    detail: 'Hurai float daripada Serial',
  },
  {
    insert: 'Serial.peek()',
    kind: 'serial',
    detail: 'Intip bait seterusnya tanpa buang',
  },
  {
    insert: 'Serial.flush();',
    kind: 'serial',
    detail: 'Tunggu penghantaran Serial selesai',
  },
  {
    insert: 'Serial.setTimeout(1000);',
    kind: 'serial',
    detail: 'Tetapkan had masa bacaan (ms)',
    cursorBack: 2,
  },
  {
    insert: 'sprintf(buf, "%d", );',
    kind: 'serial',
    detail: 'Format teks ke penimbal char[]',
    cursorBack: 2,
  },
  {
    insert: 'snprintf(buf, sizeof(buf), "%d", );',
    kind: 'serial',
    detail: 'Format teks selamat mengikut saiz buf',
    cursorBack: 2,
  },
];

export const CPP_ARDUINO_CATALOG: AutocompleteSuggestion[] = [
  // C++ Control Flow & Snippets
  {
    insert: 'if () {\n  \n}',
    label: 'if (...) { ... }',
    kind: 'keyword',
    detail: 'Cabang syarat if',
    cursorOffsetFromStart: 4,
  },
  {
    insert: 'else if () {\n  \n}',
    label: 'else if (...) { ... }',
    kind: 'keyword',
    detail: 'Cabang syarat alternatif',
    cursorOffsetFromStart: 9,
  },
  {
    insert: 'else {\n  \n}',
    label: 'else { ... }',
    kind: 'keyword',
    detail: 'Cabang lalai jika syarat palsu',
    cursorBack: 2,
  },
  {
    insert: 'for (int i = 0; i < ; i++) {\n  \n}',
    label: 'for (int i = 0; i < N; i++)',
    kind: 'keyword',
    detail: 'Gelung pembilang for',
    cursorOffsetFromStart: 20,
  },
  {
    insert: 'while () {\n  \n}',
    label: 'while (...) { ... }',
    kind: 'keyword',
    detail: 'Gelung syarat while',
    cursorOffsetFromStart: 7,
  },
  {
    insert: 'do {\n  \n} while ();',
    label: 'do { ... } while (...);',
    kind: 'keyword',
    detail: 'Gelung do-while',
    cursorBack: 2,
  },
  {
    insert: 'switch () {\n  case 0:\n    break;\n  default:\n    break;\n}',
    label: 'switch (...) { case ... }',
    kind: 'keyword',
    detail: 'Pilihan berbilang kes',
    cursorOffsetFromStart: 8,
  },
  { insert: 'case :', kind: 'keyword', detail: 'Kes switch', cursorBack: 1 },
  { insert: 'default:', kind: 'keyword', detail: 'Kes lalai switch' },
  { insert: 'break;', kind: 'keyword', detail: 'Keluar daripada gelung/switch' },
  { insert: 'continue;', kind: 'keyword', detail: 'Lompat ke lelaran seterusnya' },
  { insert: 'return ;', kind: 'keyword', detail: 'Pulangkan nilai fungsi', cursorBack: 1 },
  { insert: 'sizeof()', kind: 'keyword', detail: 'Saiz bait pembolehubah/jenis', cursorBack: 1 },
  { insert: 'true', kind: 'keyword', detail: 'Boolean benar (1)' },
  { insert: 'false', kind: 'keyword', detail: 'Boolean palsu (0)' },
  { insert: 'nullptr', kind: 'keyword', detail: 'Penuding null C++' },

  // C++ / Arduino Types
  {
    insert: 'void setup() {\n  \n}',
    label: 'void setup() { ... }',
    kind: 'arduino',
    detail: 'Fungsi permulaan Arduino',
    cursorBack: 2,
  },
  {
    insert: 'void loop() {\n  \n}',
    label: 'void loop() { ... }',
    kind: 'arduino',
    detail: 'Gelung utama Arduino',
    cursorBack: 2,
  },
  { insert: 'void ', kind: 'type', detail: 'Fungsi tanpa nilai pulangan' },
  { insert: 'int ', kind: 'type', detail: 'Integer bertanda' },
  { insert: 'unsigned int ', kind: 'type', detail: 'Integer tanpa tanda' },
  { insert: 'long ', kind: 'type', detail: 'Integer panjang (32-bit)' },
  { insert: 'unsigned long ', kind: 'type', detail: 'Integer panjang tanpa tanda (millis)' },
  { insert: 'uint8_t ', kind: 'type', detail: '8-bit tanpa tanda (0..255)' },
  { insert: 'uint16_t ', kind: 'type', detail: '16-bit tanpa tanda' },
  { insert: 'uint32_t ', kind: 'type', detail: '32-bit tanpa tanda' },
  { insert: 'float ', kind: 'type', detail: 'Nombor titik apung' },
  { insert: 'double ', kind: 'type', detail: 'Titik apung berketepatan tinggi' },
  { insert: 'bool ', kind: 'type', detail: 'Boolean (true/false)' },
  { insert: 'boolean ', kind: 'type', detail: 'Arduino boolean' },
  { insert: 'byte ', kind: 'type', detail: 'Arduino 8-bit unsigned' },
  { insert: 'char ', kind: 'type', detail: 'Aksara tunggal' },
  { insert: 'String ', kind: 'type', detail: 'Objek teks Arduino String' },
  { insert: 'const ', kind: 'type', detail: 'Pemalar tidak berubah' },
  { insert: 'static ', kind: 'type', detail: 'Pembolehubah statik' },
  { insert: 'struct ', kind: 'type', detail: 'Struktur data C++' },
  { insert: 'enum ', kind: 'type', detail: 'Enumerasi pemalar' },
  { insert: 'PROGMEM', kind: 'keyword', detail: 'Simpan data dalam memori Flash' },

  // Preprocessor Directives
  { insert: '#include <Arduino.h>', kind: 'preproc', detail: 'Pustaka teras Arduino' },
  { insert: '#include <Wire.h>', kind: 'preproc', detail: 'Komunikasi I2C' },
  { insert: '#include <SPI.h>', kind: 'preproc', detail: 'Komunikasi SPI' },
  { insert: '#include <WiFi.h>', kind: 'preproc', detail: 'Rangkaian WiFi ESP32' },
  { insert: '#include <Servo.h>', kind: 'preproc', detail: 'Kawalan motor servo' },
  { insert: '#define ', kind: 'preproc', detail: 'Takrif makro / pemalar' },
  { insert: '#ifdef ', kind: 'preproc', detail: 'Syarat jika makro ditakrif' },
  { insert: '#ifndef ', kind: 'preproc', detail: 'Syarat jika makro belum ditakrif' },
  { insert: '#if ', kind: 'preproc', detail: 'Ungkapan syarat prapemproses' },
  { insert: '#else', kind: 'preproc', detail: 'Cabang prapemproses' },
  { insert: '#elif ', kind: 'preproc', detail: 'Cabang syarat prapemproses' },
  { insert: '#endif', kind: 'preproc', detail: 'Tamat blok #if/#ifdef' },

  // Serial Monitor API
  ...SERIAL_MONITOR_SUGGESTIONS,

  // Arduino Core I/O & Timing
  {
    insert: 'pinMode(, OUTPUT);',
    kind: 'arduino',
    detail: 'Tetapkan mod pin (OUTPUT/INPUT)',
    cursorOffsetFromStart: 8,
  },
  {
    insert: 'pinMode(, INPUT_PULLUP);',
    kind: 'arduino',
    detail: 'Tetapkan pin input pull-up dalaman',
    cursorOffsetFromStart: 8,
  },
  {
    insert: 'digitalWrite(, HIGH);',
    kind: 'arduino',
    detail: 'Tulis aras digital pin (HIGH/LOW)',
    cursorOffsetFromStart: 13,
  },
  { insert: 'digitalRead()', kind: 'arduino', detail: 'Baca aras digital pin', cursorBack: 1 },
  { insert: 'analogRead()', kind: 'arduino', detail: 'Baca nilai ADC analog', cursorBack: 1 },
  {
    insert: 'analogWrite(, );',
    kind: 'arduino',
    detail: 'Keluaran PWM pada pin',
    cursorOffsetFromStart: 12,
  },
  {
    insert: 'dacWrite(, );',
    kind: 'arduino',
    detail: 'Keluaran DAC analog (ESP32)',
    cursorOffsetFromStart: 9,
  },
  { insert: 'delay();', kind: 'arduino', detail: 'Jeda dalam milisaat', cursorBack: 2 },
  {
    insert: 'delayMicroseconds();',
    kind: 'arduino',
    detail: 'Jeda dalam mikrosaat',
    cursorBack: 2,
  },
  { insert: 'millis()', kind: 'arduino', detail: 'Masa berlalu sejak boot (ms)' },
  { insert: 'micros()', kind: 'arduino', detail: 'Masa berlalu sejak boot (us)' },
  { insert: 'map(, 0, 1023, 0, 255)', kind: 'arduino', detail: 'Skalakan julat nilai', cursorOffsetFromStart: 4 },
  { insert: 'constrain(, 0, 255)', kind: 'arduino', detail: 'Hadkan nilai min/max', cursorOffsetFromStart: 10 },
  { insert: 'tone(, );', kind: 'arduino', detail: 'Hasilkan nada buzzer (Hz)', cursorOffsetFromStart: 5 },
  { insert: 'noTone();', kind: 'arduino', detail: 'Hentikan nada buzzer', cursorBack: 2 },
  {
    insert: 'attachInterrupt(digitalPinToInterrupt(), , RISING);',
    kind: 'arduino',
    detail: 'Pasang fungsi sampukan (ISR)',
    cursorOffsetFromStart: 38,
  },
  { insert: 'pulseIn(, HIGH)', kind: 'arduino', detail: 'Ukur lebar denyut (us)', cursorOffsetFromStart: 8 },
  { insert: 'random(0, 100)', kind: 'arduino', detail: 'Nombor rawak dalam julat' },
  { insert: 'randomSeed(analogRead(A0));', kind: 'arduino', detail: 'Mulakan benih rawak' },

  // Constants
  { insert: 'HIGH', kind: 'arduino', detail: 'Aras logik tinggi (1)' },
  { insert: 'LOW', kind: 'arduino', detail: 'Aras logik rendah (0)' },
  { insert: 'OUTPUT', kind: 'arduino', detail: 'Mod keluaran pin' },
  { insert: 'INPUT', kind: 'arduino', detail: 'Mod masukan pin' },
  { insert: 'INPUT_PULLUP', kind: 'arduino', detail: 'Input dengan perintang pull-up' },
  { insert: 'LED_BUILTIN', kind: 'arduino', detail: 'Pin LED terbina papan' },
  { insert: 'HEX', kind: 'serial', detail: 'Format perenambelasan Serial' },
  { insert: 'BIN', kind: 'serial', detail: 'Format binari Serial' },
  { insert: 'DEC', kind: 'serial', detail: 'Format perpuluhan Serial' },
  { insert: 'OCT', kind: 'serial', detail: 'Format perlapanan Serial' },

  // Common Libraries & Displays
  { insert: 'Wire.begin();', kind: 'library', detail: 'Mulakan bas I2C' },
  { insert: 'WiFi.begin(, );', kind: 'library', detail: 'Sambung rangkaian WiFi', cursorOffsetFromStart: 11 },
  { insert: 'Servo', kind: 'library', detail: 'Kelas motor servo' },
  { insert: 'LiquidCrystal_I2C', kind: 'library', detail: 'Paparan LCD I2C' },
  { insert: 'Adafruit_SSD1306', kind: 'library', detail: 'Paparan OLED SSD1306' },
  { insert: 'Adafruit_ILI9341', kind: 'library', detail: 'Paparan TFT ILI9341' },
  { insert: 'TFT_eSPI', kind: 'library', detail: 'Pustaka TFT ESP32 pantas' },
  { insert: 'U8G2_SSD1306_128X64_NONAME_F_HW_I2C', kind: 'library', detail: 'OLED U8g2' },
  { insert: 'display.clearDisplay();', kind: 'library', detail: 'Kosongkan penimbal OLED' },
  { insert: 'display.display();', kind: 'library', detail: 'Papar penimbal ke OLED' },
  { insert: 'display.drawBitmap(', kind: 'library', detail: 'Lukis bitmap ke OLED' },
  { insert: 'display.drawXBitmap(', kind: 'library', detail: 'Lukis XBitmap ke OLED' },
  { insert: 'display.fillCircle(', kind: 'library', detail: 'Lukis bulatan penuh' },
  { insert: 'display.drawRect(', kind: 'library', detail: 'Lukis segi empat' },
  { insert: 'display.setTextSize(', kind: 'library', detail: 'Saiz teks OLED' },
  { insert: 'display.setTextColor(WHITE);', kind: 'library', detail: 'Warna teks OLED' },
  { insert: 'tft.fillScreen(TFT_BLACK);', kind: 'library', detail: 'Kosongkan skrin TFT' },
  { insert: 'tft.drawRGBBitmap(', kind: 'library', detail: 'Lukis bitmap warna RGB' },
  { insert: 'tft.drawString(', kind: 'library', detail: 'Lukis teks pada TFT' },
  { insert: 'lcd.createChar(', kind: 'library', detail: 'Cipta aksara tersuai LCD' },
  { insert: 'lcd.setCursor(', kind: 'library', detail: 'Tetapkan kursor LCD (kol, baris)' },
  { insert: 'TFT_BLACK', kind: 'library', detail: 'Warna TFT hitam' },
  { insert: 'TFT_WHITE', kind: 'library', detail: 'Warna TFT putih' },
  { insert: 'TFT_CYAN', kind: 'library', detail: 'Warna TFT sian' },
  { insert: 'TFT_YELLOW', kind: 'library', detail: 'Warna TFT kuning' },
  { insert: 'TFT_RED', kind: 'library', detail: 'Warna TFT merah' },
  { insert: 'TFT_GREEN', kind: 'library', detail: 'Warna TFT hijau' },
  { insert: 'Pin(', kind: 'library', detail: 'MicroPython machine.Pin' },
  { insert: 'time.sleep(', kind: 'library', detail: 'MicroPython sleep (saat)' },
];

export function isPositionInsideStringLiteral(textBeforeCursor: string): boolean {
  let inDouble = false;
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = 0; i < textBeforeCursor.length; i++) {
    const ch = textBeforeCursor[i];
    const next = textBeforeCursor[i + 1] ?? '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inDouble || inSingle) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '\n') {
        inDouble = false;
        inSingle = false;
        continue;
      }
      if (inDouble && ch === '"') inDouble = false;
      else if (inSingle && ch === "'") inSingle = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
    } else if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === "'") {
      inSingle = true;
    }
  }

  return inDouble || inSingle;
}

export function countUnclosedBraces(source: string): number {
  let balance = 0;
  let inDouble = false;
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1] ?? '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inDouble || inSingle) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (inDouble && ch === '"') inDouble = false;
      else if (inSingle && ch === "'") inSingle = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
    } else if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '{') {
      balance++;
    } else if (ch === '}') {
      balance--;
    }
  }

  return balance;
}

export function extractSketchSymbols(code: string): AutocompleteSuggestion[] {
  const seen = new Set<string>();
  const out: AutocompleteSuggestion[] = [];

  const addSym = (name: string, detail: string) => {
    if (!name || name.length < 2 || seen.has(name)) return;
    seen.add(name);
    out.push({ insert: name, kind: 'symbol', detail });
  };

  let m: RegExpExecArray | null;
  const defineRe = /^\s*#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
  while ((m = defineRe.exec(code)) !== null) {
    addSym(m[1], 'Makro #define');
  }

  const funcRe =
    /^\s*(?:void|int|long|unsigned\s+long|unsigned\s+int|float|double|bool|boolean|byte|char|String|uint8_t|uint16_t|uint32_t)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm;
  while ((m = funcRe.exec(code)) !== null) {
    const fn = m[1];
    if (fn !== 'setup' && fn !== 'loop') {
      addSym(`${fn}()`, 'Fungsi lakaran');
    }
  }

  const varRe =
    /\b(?:const\s+|static\s+)?(?:int|long|unsigned\s+long|unsigned\s+int|float|double|bool|boolean|byte|char|String|uint8_t|uint16_t|uint32_t)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:=|;|\[|,)/g;
  while ((m = varRe.exec(code)) !== null) {
    addSym(m[1], 'Pembolehubah lakaran');
  }

  return out;
}

export function extractWordPrefixBeforeCursor(beforeCursor: string): string {
  const m = beforeCursor.match(/(%[0-9.#+-]*[A-Za-z]*|[A-Za-z_#][A-Za-z0-9_.<]*)$/);
  return m ? m[0] : '';
}

export function buildAutocompleteSuggestions(params: {
  wordPrefix: string;
  beforeCursor: string;
  catalog: AutocompleteSuggestion[];
}): AutocompleteSuggestion[] {
  const { wordPrefix, beforeCursor, catalog } = params;
  if (!wordPrefix) return [];

  const low = wordPrefix.toLowerCase();

  // Triggered by '%' (either inside printf string OR typed as quick Serial/format trigger)
  if (wordPrefix.startsWith('%')) {
    const insideString = isPositionInsideStringLiteral(beforeCursor);
    const matchingFormats = PRINTF_SPECIFIER_SUGGESTIONS.filter(
      (item) => low === '%' || item.insert.toLowerCase().startsWith(low)
    );
    if (insideString || wordPrefix.length > 1) {
      return matchingFormats.slice(0, 24);
    }
    // Typed bare '%' outside string -> offer Serial Monitor functions + '%' format specifiers
    const quickSerial = SERIAL_MONITOR_SUGGESTIONS.slice(0, 8);
    return [...quickSerial, ...matchingFormats].slice(0, 24);
  }

  const isImmediateTrigger =
    wordPrefix.startsWith('#') || wordPrefix.includes('.');

  if (!isImmediateTrigger && wordPrefix.length < 2) {
    return [];
  }

  const startsWithMatches: AutocompleteSuggestion[] = [];
  const containsMatches: AutocompleteSuggestion[] = [];
  const seen = new Set<string>();

  for (const item of catalog) {
    const candidate = item.insert.toLowerCase();
    const labelLow = (item.label ?? item.insert).toLowerCase();
    if (candidate === low) continue;
    if (seen.has(item.insert)) continue;

    if (candidate.startsWith(low) || labelLow.startsWith(low)) {
      seen.add(item.insert);
      startsWithMatches.push(item);
    } else if (
      wordPrefix.length >= 2 &&
      (candidate.includes(low) || labelLow.includes(low))
    ) {
      seen.add(item.insert);
      containsMatches.push(item);
    }
  }

  return [...startsWithMatches, ...containsMatches].slice(0, 14);
}

export function getSuggestionCursorPos(
  replaceStart: number,
  sugg: AutocompleteSuggestion
): number {
  if (typeof sugg.cursorOffsetFromStart === 'number') {
    return replaceStart + sugg.cursorOffsetFromStart;
  }
  return replaceStart + sugg.insert.length - (sugg.cursorBack ?? 0);
}

export interface MatchingBracketInfo {
  activeOffset: number;
  partnerOffset: number | null;
  activeChar: string;
  partnerChar: string | null;
  matched: boolean;
  activeLine: number;
  activeCol: number;
  partnerLine: number | null;
  partnerCol: number | null;
}

function offsetToLineCol(code: string, offset: number): { line: number; col: number } {
  const safe = Math.max(0, Math.min(code.length, offset));
  const before = code.slice(0, safe);
  const line = (before.match(/\n/g)?.length ?? 0) + 1;
  const lastNl = before.lastIndexOf('\n');
  return { line, col: safe - lastNl };
}

/**
 * Finds the matching pair for any bracket (, ), {, }, [, ] either immediately adjacent to cursorPos
 * (checks code[cursorPos] then code[cursorPos - 1]) OR the innermost enclosing pair containing cursorPos,
 * ignoring brackets inside strings/comments.
 */
export function findMatchingBracket(
  code: string,
  cursorPos: number,
  isPython = false
): MatchingBracketInfo | null {
  const pos = Math.max(0, Math.min(code.length, cursorPos));
  const isBracketChar = (ch: string | undefined): ch is string =>
    Boolean(ch && (ch === '(' || ch === ')' || ch === '{' || ch === '}' || ch === '[' || ch === ']'));

  const pairOpenToClose: Record<string, string> = { '(': ')', '{': '}', '[': ']' };
  const pairCloseToOpen: Record<string, string> = { ')': '(', '}': '{', ']': '[' };

  const stack: Array<{ offset: number; ch: string }> = [];
  const matches = new Map<number, number>();
  const matchedPairs: Array<{ open: number; close: number }> = [];
  const codeBrackets = new Set<number>();

  let inDouble = false;
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1] ?? '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inDouble || inSingle) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '\n') {
        inDouble = false;
        inSingle = false;
        continue;
      }
      if (inDouble && ch === '"') inDouble = false;
      else if (inSingle && ch === "'") inSingle = false;
      continue;
    }

    if (!isPython && ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (!isPython && ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (isPython && ch === '#') {
      inLineComment = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }

    if (pairOpenToClose[ch]) {
      codeBrackets.add(i);
      stack.push({ offset: i, ch });
    } else if (pairCloseToOpen[ch]) {
      codeBrackets.add(i);
      const expectedOpen = pairCloseToOpen[ch];
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].ch === expectedOpen) {
          const openItem = stack[s];
          stack.splice(s);
          matches.set(openItem.offset, i);
          matches.set(i, openItem.offset);
          matchedPairs.push({ open: openItem.offset, close: i });
          break;
        }
      }
    }
  }

  let targetOffset: number | null = null;
  if (isBracketChar(code[pos]) && codeBrackets.has(pos)) {
    targetOffset = pos;
  } else if (pos > 0 && isBracketChar(code[pos - 1]) && codeBrackets.has(pos - 1)) {
    targetOffset = pos - 1;
  } else {
    // Find innermost enclosing matched bracket pair when cursor is anywhere inside (...), {...}, [...]
    let bestPair: { open: number; close: number } | null = null;
    for (const pair of matchedPairs) {
      if (pair.open < pos && pos <= pair.close) {
        if (
          !bestPair ||
          pair.close - pair.open < bestPair.close - bestPair.open
        ) {
          bestPair = pair;
        }
      }
    }
    if (bestPair) {
      targetOffset = bestPair.open;
    } else if (stack.length > 0) {
      // Unclosed opener enclosing cursor
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].offset < pos) {
          targetOffset = stack[s].offset;
          break;
        }
      }
    }
  }

  if (targetOffset === null) return null;

  const activeChar = code[targetOffset];
  const partnerOffset = matches.get(targetOffset) ?? null;
  const activeLC = offsetToLineCol(code, targetOffset);
  const partnerLC =
    partnerOffset !== null ? offsetToLineCol(code, partnerOffset) : null;

  return {
    activeOffset: targetOffset,
    partnerOffset,
    activeChar,
    partnerChar: partnerOffset !== null ? code[partnerOffset] : null,
    matched: partnerOffset !== null,
    activeLine: activeLC.line,
    activeCol: activeLC.col,
    partnerLine: partnerLC?.line ?? null,
    partnerCol: partnerLC?.col ?? null,
  };
}

export function toggleLineComment(
  code: string,
  selStart: number,
  selEnd: number,
  isPython = false
): { nextCode: string; nextSelStart: number; nextSelEnd: number; commented: boolean } {
  const token = isPython ? '#' : '//';
  const blockStart = code.lastIndexOf('\n', selStart - 1) + 1;
  const effectiveEnd =
    selEnd > selStart && code[selEnd - 1] === '\n' ? selEnd - 1 : selEnd;
  const nextNl = code.indexOf('\n', effectiveEnd);
  const blockEnd = nextNl === -1 ? code.length : nextNl;

  const blockText = code.slice(blockStart, blockEnd);
  const lines = blockText.split('\n');

  const nonEmptyIndices = lines
    .map((line, idx) => ({ line, idx }))
    .filter(({ line }) => line.trim().length > 0)
    .map(({ idx }) => idx);

  const targetIndices =
    nonEmptyIndices.length > 0 ? nonEmptyIndices : lines.map((_, idx) => idx);

  const escapedToken = isPython ? '#' : '\\/\\/';
  const commentedRe = new RegExp(`^(\\s*)${escapedToken} ?`);
  const allCommented = targetIndices.every((idx) => commentedRe.test(lines[idx]));

  // Calculate line start offsets relative to full `code`
  const lineStarts: number[] = [];
  let cursor = blockStart;
  for (const line of lines) {
    lineStarts.push(cursor);
    cursor += line.length + 1;
  }

  let startDelta = 0;
  let endDelta = 0;
  let minIndent = Infinity;
  if (!allCommented) {
    for (const idx of targetIndices) {
      const indentLen = lines[idx].match(/^(\s*)/)?.[1].length ?? 0;
      if (indentLen < minIndent) minIndent = indentLen;
    }
    if (!Number.isFinite(minIndent)) minIndent = 0;
  }

  const nextLines = lines.map((line, idx) => {
    if (nonEmptyIndices.length > 0 && line.trim().length === 0) {
      return line;
    }

    const lineStart = lineStarts[idx];

    if (allCommented) {
      const m = line.match(commentedRe);
      if (!m) return line;
      const removeAt = lineStart + m[1].length;
      const removedLen = m[0].length - m[1].length;
      if (selStart > removeAt) {
        startDelta -= Math.min(removedLen, selStart - removeAt);
      }
      if (selEnd > removeAt) {
        endDelta -= Math.min(removedLen, selEnd - removeAt);
      }
      return `${m[1]}${line.slice(m[0].length)}`;
    }

    const insertCol = Math.min(line.length, minIndent);
    const insertAt = lineStart + insertCol;
    const prefix = `${token} `;
    if (selStart >= insertAt) {
      startDelta += prefix.length;
    }
    if (selEnd >= insertAt) {
      endDelta += prefix.length;
    }
    return `${line.slice(0, insertCol)}${prefix}${line.slice(insertCol)}`;
  });

  const nextBlock = nextLines.join('\n');
  const nextCode = `${code.slice(0, blockStart)}${nextBlock}${code.slice(blockEnd)}`;
  const nextSelStart = Math.max(0, Math.min(nextCode.length, selStart + startDelta));
  const nextSelEnd = Math.max(nextSelStart, Math.min(nextCode.length, selEnd + endDelta));

  return {
    nextCode,
    nextSelStart,
    nextSelEnd,
    commented: !allCommented,
  };
}

