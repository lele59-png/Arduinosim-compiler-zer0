import type {
  ArduinoLibrary,
  AutoRepairRunReport,
  BoardDefinition,
  CodeSnapshotBackup,
  CompileResult,
  DependencyDiagnosticReport,
  FailureDiagnosis,
  SketchFileTab,
  SmartAuditAutoFix,
  SmartAuditItem,
} from '../types/models';
import {
  analyzeSymbolAndSyntaxDiagnostics,
  compileArduinoSketch,
  type ASTNode,
  type CompiledProgramPayload,
} from './arduinoCompiler';
import {
  CURATED_ECOSYSTEM_REGISTRY,
  analyzeLibraryDependenciesAndConflicts,
  type RegistryLibraryEntry,
} from '../data/libraryRegistry';
import { detectBoardFromCode } from '../sim/codeCircuitSync';
import { findLibraryForHeader } from '../data/defaultLibraries';

const SYMBOL_TO_HEADER_HINTS: Array<{
  pattern: RegExp;
  header: string;
  libName: string;
  espOnly?: boolean;
}> = [
  { pattern: /\bWiFi\s*\./, header: 'WiFi.h', libName: 'WiFi (ESP32 Built-in)', espOnly: true },
  { pattern: /\bBLEDevice\b/, header: 'BLEDevice.h', libName: 'ESP32 BLE Arduino', espOnly: true },
  { pattern: /\bPubSubClient\b/, header: 'PubSubClient.h', libName: 'PubSubClient' },
  { pattern: /\bServo\b/, header: 'Servo.h', libName: 'Servo' },
  { pattern: /\bESP32Servo\b/, header: 'ESP32Servo.h', libName: 'ESP32Servo', espOnly: true },
  { pattern: /\bLiquidCrystal_I2C\b/, header: 'LiquidCrystal_I2C.h', libName: 'LiquidCrystal I2C' },
  { pattern: /\bLiquidCrystal\b/, header: 'LiquidCrystal.h', libName: 'LiquidCrystal' },
  { pattern: /\bAdafruit_SSD1306\b/, header: 'Adafruit_SSD1306.h', libName: 'Adafruit SSD1306' },
  { pattern: /\bAdafruit_NeoPixel\b/, header: 'Adafruit_NeoPixel.h', libName: 'Adafruit NeoPixel' },
  { pattern: /\bFastLED\b/, header: 'FastLED.h', libName: 'FastLED' },
  { pattern: /\bDHT\s+[A-Za-z_]/, header: 'DHT.h', libName: 'DHT sensor library' },
  { pattern: /\bMFRC522\b/, header: 'MFRC522.h', libName: 'MFRC522' },
  { pattern: /\bAdafruit_BMP280\b/, header: 'Adafruit_BMP280.h', libName: 'Adafruit BMP280 Library' },
  { pattern: /\bAdafruit_MPU6050\b/, header: 'Adafruit_MPU6050.h', libName: 'Adafruit MPU6050' },
  { pattern: /\bAdafruit_SHT31\b/, header: 'Adafruit_SHT31.h', libName: 'Adafruit SHT31 Library' },
  { pattern: /\bAccelStepper\b/, header: 'AccelStepper.h', libName: 'AccelStepper' },
  { pattern: /\bStepper\b/, header: 'Stepper.h', libName: 'Stepper' },
  { pattern: /\bHX711\b/, header: 'HX711.h', libName: 'HX711' },
  { pattern: /\bRTC_DS(?:3231|1307)\b/, header: 'RTClib.h', libName: 'RTClib' },
  { pattern: /\bStaticJsonDocument\b|\bJsonDocument\b/, header: 'ArduinoJson.h', libName: 'ArduinoJson' },
  { pattern: /\bWire\s*\./, header: 'Wire.h', libName: 'Wire' },
  { pattern: /\bSPI\s*\./, header: 'SPI.h', libName: 'SPI' },
  { pattern: /\bEEPROM\s*\./, header: 'EEPROM.h', libName: 'EEPROM' },
  { pattern: /\bPreferences\b/, header: 'Preferences.h', libName: 'Preferences', espOnly: true },
];

export interface SmartAuditOutput {
  compileResult: CompileResult;
  dependencyReport: DependencyDiagnosticReport;
  items: SmartAuditItem[];
  recommendedBoardId: string;
  errorCount: number;
  warningCount: number;
}

interface PinClaim {
  pin: string;
  role: string;
  file: string;
  line: number;
}

function collectPinClaimsInFile(file: SketchFileTab, board: BoardDefinition): PinClaim[] {
  const claims: PinClaim[] = [];
  const lines = file.content.split(/\r?\n/);
  const aliases = new Map<string, string>();

  const normPin = (raw: string): string | null => {
    const clean = raw.trim();
    if (!clean) return null;
    if (clean === 'LED_BUILTIN') return board.ledBuiltin;
    if (aliases.has(clean)) return aliases.get(clean)!;
    if (/^\d{1,2}$/.test(clean) || /^A\d{1,2}$/.test(clean)) return clean;
    if (/^D\d{1,2}$/.test(clean)) return clean.slice(1);
    return null;
  };

  for (let i = 0; i < lines.length; i++) {
    const ln = i + 1;
    const raw = lines[i].replace(/\/\/.*$/, '');
    const defM = raw.match(/^\s*#\s*define\s+([A-Za-z_]\w*)\s+\(?\s*([A-Za-z0-9_]+)\s*\)?/);
    if (defM) {
      const p = normPin(defM[2]);
      if (p) aliases.set(defM[1], p);
    }
    const varM = raw.match(
      /^\s*(?:(?:const|constexpr|static)\s+)*(?:int|byte|uint8_t|int8_t)\s+([A-Za-z_]\w*)\s*=\s*([A-Za-z0-9_]+)\s*;/
    );
    if (varM) {
      const p = normPin(varM[2]);
      if (p) aliases.set(varM[1], p);
    }

    const servoM = raw.match(/\.attach\s*\(\s*([^,\s)]+)/);
    if (servoM) {
      const p = normPin(servoM[1]);
      if (p) claims.push({ pin: p, role: 'Servo.attach', file: file.name, line: ln });
    }
    const dhtM = raw.match(/\bDHT\w*\s+[A-Za-z_]\w*\s*\(\s*([^,\s)]+)/);
    if (dhtM) {
      const p = normPin(dhtM[1]);
      if (p) claims.push({ pin: p, role: 'DHT', file: file.name, line: ln });
    }
    const swM = raw.match(/\bSoftwareSerial\s+[A-Za-z_]\w*\s*\(\s*([^,\s)]+)\s*,\s*([^,\s)]+)/);
    if (swM) {
      const p1 = normPin(swM[1]);
      const p2 = normPin(swM[2]);
      if (p1) claims.push({ pin: p1, role: 'SoftwareSerial RX', file: file.name, line: ln });
      if (p2) claims.push({ pin: p2, role: 'SoftwareSerial TX', file: file.name, line: ln });
    }
    const toneM = raw.match(/\btone\s*\(\s*([^,\s)]+)/);
    if (toneM) {
      const p = normPin(toneM[1]);
      if (p) claims.push({ pin: p, role: 'tone()', file: file.name, line: ln });
    }
    const pmM = raw.match(/\bpinMode\s*\(\s*([^,\s)]+)\s*,\s*(OUTPUT|INPUT|INPUT_PULLUP)\s*\)/i);
    if (pmM) {
      const p = normPin(pmM[1]);
      if (p) claims.push({ pin: p, role: `pinMode(${pmM[2]})`, file: file.name, line: ln });
    }
    const serialM = raw.match(/\bSerial\.begin\s*\(/);
    if (serialM && board.family === 'avr' && board.uart[0]) {
      claims.push({ pin: board.uart[0].rx, role: 'UART0 Serial RX', file: file.name, line: ln });
      claims.push({ pin: board.uart[0].tx, role: 'UART0 Serial TX', file: file.name, line: ln });
    }
    if (/\bWire\.begin\s*\(/.test(raw)) {
      claims.push({ pin: board.i2c.sda, role: 'I2C SDA', file: file.name, line: ln });
      claims.push({ pin: board.i2c.scl, role: 'I2C SCL', file: file.name, line: ln });
    }
    if (/\bSPI\.begin\s*\(|\bSD\.begin\s*\(/.test(raw)) {
      claims.push({ pin: board.spi.mosi, role: 'SPI MOSI', file: file.name, line: ln });
      claims.push({ pin: board.spi.miso, role: 'SPI MISO', file: file.name, line: ln });
      claims.push({ pin: board.spi.sck, role: 'SPI SCK', file: file.name, line: ln });
    }
  }
  return claims;
}

export function runSmartCompileAudit(params: {
  files: SketchFileTab[];
  board: BoardDefinition;
  boards: BoardDefinition[];
  libraries: ArduinoLibrary[];
  registryEntries?: RegistryLibraryEntry[];
  lang?: 'ms' | 'en';
}): SmartAuditOutput {
  const {
    files,
    board,
    boards,
    libraries,
    registryEntries = CURATED_ECOSYSTEM_REGISTRY,
    lang = 'ms',
  } = params;
  const isMs = lang === 'ms';

  const { items: baseDiags, compileResult } = analyzeSymbolAndSyntaxDiagnostics(
    files,
    board,
    libraries,
    lang
  );
  const dependencyReport = analyzeLibraryDependenciesAndConflicts({
    files,
    libraries,
    board,
    registryEntries,
  });

  const items: SmartAuditItem[] = [];
  const seen = new Set<string>();
  const pushItem = (it: SmartAuditItem) => {
    const k = `${it.category}:${it.file}:${it.line}:${it.titleEn}`;
    if (seen.has(k)) return;
    seen.add(k);
    items.push(it);
  };

  // 1. Convert compiler & symbol diagnostics into SmartAuditItems with logic-guard metadata
  for (const d of baseDiags) {
    const isLogicSensitive =
      d.id.startsWith('sym_assign_cond_') ||
      /tetapan nilai.*syarat|assignment '=' inside/i.test(d.message);
    const isMemoryErr = /Flash Overflow|SRAM \/ RAM Overflow|Memori Flash hampir|SRAM \/ RAM hampir/i.test(
      d.message
    );
    const isArchWarn = /Seni bina library|tidak serasi dengan/i.test(d.message);
    const isMissingHdr = Boolean(
      d.id.startsWith('comp_warn_') &&
        /belum dipasang|tiada dalam senarai library/i.test(d.message)
    );
    if (isMissingHdr) continue; // handled below with exact dependency + install suggestions

    let category: SmartAuditItem['category'] =
      d.category === 'SYMBOL' ? 'SYMBOL' : d.category === 'SYNTAX' ? 'SYNTAX' : 'OTHER' as never;
    if (isMemoryErr) category = 'MEMORY';
    else if (isArchWarn) category = 'ARCHITECTURE';
    else if (category !== 'SYMBOL' && category !== 'SYNTAX') category = 'SYNTAX';

    const autoFix: SmartAuditAutoFix | undefined = d.autoFix
      ? {
          id: d.autoFix.id,
          fileName: d.file,
          targetLine: d.autoFix.targetLine,
          replacementLine: d.autoFix.insertAtEnd ? undefined : d.autoFix.replacementLine,
          insertAtEnd: d.autoFix.insertAtEnd ? d.autoFix.appendText : undefined,
          requiresLogicApproval: isLogicSensitive,
          preservesLogicNoteMs: isLogicSensitive
            ? 'Menukar = kepada == mengubah logik syarat; perlukan pengesahan pengguna.'
            : 'Pembaikan sintaks selamat — logik program dikekalkan.',
          preservesLogicNoteEn: isLogicSensitive
            ? 'Changing = to == alters condition semantics; requires user confirmation.'
            : 'Safe syntax repair — program logic preserved.',
          previewBefore: d.autoFix.previewBefore,
          previewAfter: d.autoFix.previewAfter,
        }
      : undefined;

    pushItem({
      id: d.id,
      category,
      severity: d.severity,
      file: d.file,
      line: d.line,
      column: d.column,
      titleMs: d.title,
      titleEn: d.title,
      messageMs: d.message,
      messageEn: d.message,
      rootCauseMs: d.exampleFix
        ? `${d.message} (Contoh: ${d.exampleFix})`
        : d.message,
      rootCauseEn: d.exampleFix
        ? `${d.message} (Example: ${d.exampleFix})`
        : d.message,
      actionType: autoFix ? 'AUTO_FIX_LINE' : 'USER_ACTION',
      actionLabelMs: d.autoFix?.title,
      actionLabelEn: d.autoFix?.title,
      requiresLogicApproval: isLogicSensitive,
      autoFix,
    });
  }

  // 2. Missing headers & library recommendations
  const mainFile = files[0]?.name ?? 'sketch.ino';
  const allCode = files.map((f) => f.content).join('\n');
  for (const hdr of dependencyReport.missingHeaders) {
    const localLib = findLibraryForHeader(hdr, libraries);
    const regMatch = registryEntries.find((r) =>
      r.headers.some((h) => h.toLowerCase() === hdr.toLowerCase())
    );
    const libLabel = localLib?.name || regMatch?.name || hdr.replace(/\.h$/i, '');
    const incLineIdx = files[0]?.content
      .split(/\r?\n/)
      .findIndex((l) => l.includes(hdr));
    const lineNum = incLineIdx !== undefined && incLineIdx >= 0 ? incLineIdx + 1 : 1;

    pushItem({
      id: `smart_missing_hdr_${hdr}`,
      category: 'HEADER',
      severity: 'error',
      file: mainFile,
      line: lineNum,
      column: 1,
      titleMs: `Header '${hdr}' Belum Dipasang`,
      titleEn: `Missing Header '${hdr}'`,
      messageMs: `Sketch mengimport <${hdr}> tetapi library '${libLabel}' belum dipasang.`,
      messageEn: `Sketch includes <${hdr}> but library '${libLabel}' is not installed.`,
      rootCauseMs: `Fail header ${hdr} tiada dalam library aktif. Pasang '${libLabel}' supaya simbol & kelas dapat dikompil.`,
      rootCauseEn: `Header file ${hdr} is missing from installed libraries. Install '${libLabel}' to compile.`,
      actionType: 'INSTALL_LIBRARY',
      actionLabelMs: `Pasang ${libLabel}`,
      actionLabelEn: `Install ${libLabel}`,
      missingHeader: hdr,
      suggestedLibName: libLabel,
    });
  }

  // 3. Recursive dependency issues
  for (const dep of dependencyReport.missingDependencies) {
    pushItem({
      id: `smart_missing_dep_${dep.name}_${dep.requiredBy}`,
      category: 'DEPENDENCY',
      severity: 'error',
      file: mainFile,
      line: 1,
      column: 1,
      titleMs: `Dependensi Hilang: ${dep.name}`,
      titleEn: `Missing Dependency: ${dep.name}`,
      messageMs: `Library '${dep.requiredBy}' memerlukan '${dep.name}'.`,
      messageEn: `Library '${dep.requiredBy}' requires '${dep.name}'.`,
      rootCauseMs: `Tanpa dependensi '${dep.name}', kompilasi ${dep.requiredBy} akan gagal mencari fail header berkaitan.`,
      rootCauseEn: `Without '${dep.name}', compiling ${dep.requiredBy} will fail with missing header errors.`,
      actionType: 'INSTALL_LIBRARY',
      actionLabelMs: `Pasang ${dep.name}`,
      actionLabelEn: `Install ${dep.name}`,
      suggestedLibName: dep.name,
    });
  }

  // 4. Architecture mismatches & library conflicts
  for (const mm of dependencyReport.architectureMismatches) {
    pushItem({
      id: `smart_arch_${mm.libraryId}`,
      category: 'ARCHITECTURE',
      severity: 'warning',
      file: mainFile,
      line: 1,
      column: 1,
      titleMs: `Ketidakserasian Senibina: ${mm.libraryName}`,
      titleEn: `Architecture Mismatch: ${mm.libraryName}`,
      messageMs: `${mm.libraryName} hanya menyokong [${mm.supportedArchitectures.join(', ')}], tetapi board aktif ialah ${mm.boardName} (${mm.boardArchitecture}).`,
      messageEn: `${mm.libraryName} targets [${mm.supportedArchitectures.join(', ')}], incompatible with ${mm.boardName} (${mm.boardArchitecture}).`,
      rootCauseMs: `API perkakasan atau timer dalam ${mm.libraryName} dibina untuk senibina berbeza daripada MCU ${mm.boardArchitecture}.`,
      rootCauseEn: `Hardware timers or registers in ${mm.libraryName} target a different MCU architecture than ${mm.boardArchitecture}.`,
      actionType: 'USER_ACTION',
    });
  }

  for (const cf of dependencyReport.conflicts) {
    pushItem({
      id: `smart_conflict_${cf.kind}_${cf.libraryNames.join('_')}`,
      category: 'DEPENDENCY',
      severity: 'warning',
      file: mainFile,
      line: 1,
      column: 1,
      titleMs: cf.kind === 'DUPLICATE_HEADER' ? 'Konflik Header Berganda' : 'Konflik Versi Library',
      titleEn: cf.kind === 'DUPLICATE_HEADER' ? 'Duplicate Header Conflict' : 'Library Version Conflict',
      messageMs: cf.messageMs,
      messageEn: cf.messageEn,
      rootCauseMs: cf.messageMs,
      rootCauseEn: cf.messageEn,
      actionType: 'USER_ACTION',
    });
  }

  // 5. Implicit missing #include detection (symbol used without #include)
  const mainFileLines = (files[0]?.content ?? '').split(/\r?\n/);
  const existingIncludesLower = new Set(
    compileResult.includes.map((h) => h.toLowerCase())
  );
  for (const hint of SYMBOL_TO_HEADER_HINTS) {
    if (existingIncludesLower.has(hint.header.toLowerCase())) continue;
    for (let li = 0; li < mainFileLines.length; li++) {
      const lineClean = mainFileLines[li].replace(/\/\/.*$/, '');
      if (hint.pattern.test(lineClean)) {
        const libInstalled = Boolean(findLibraryForHeader(hint.header, libraries.filter((l) => l.installed)));
        const isCore = ['Wire.h', 'SPI.h', 'EEPROM.h', 'WiFi.h', 'BLEDevice.h', 'Preferences.h'].includes(hint.header);
        const firstLine = mainFileLines[0] ?? '';
        pushItem({
          id: `smart_add_inc_${hint.header}`,
          category: 'HEADER',
          severity: 'warning',
          file: mainFile,
          line: li + 1,
          column: 1,
          titleMs: `Cadangan Tambah #include <${hint.header}>`,
          titleEn: `Missing #include <${hint.header}>`,
          messageMs: `Simbol daripada '${hint.libName}' dikesan pada baris ${li + 1} tanpa #include <${hint.header}>.`,
          messageEn: `Symbol from '${hint.libName}' used on line ${li + 1} without #include <${hint.header}>.`,
          rootCauseMs: `Compiler C++ rasmi memerlukan arahan #include <${hint.header}> di bahagian atas sketch untuk mengisytiharkan kelas/objek ini.`,
          rootCauseEn: `Official C++ compilation requires #include <${hint.header}> at the top of the sketch.`,
          actionType: libInstalled || isCore ? 'ADD_INCLUDE' : 'INSTALL_LIBRARY',
          actionLabelMs: libInstalled || isCore ? `Tambah #include <${hint.header}>` : `Pasang ${hint.libName}`,
          actionLabelEn: libInstalled || isCore ? `Insert #include <${hint.header}>` : `Install ${hint.libName}`,
          missingHeader: hint.header,
          suggestedLibName: hint.libName,
          autoFix:
            libInstalled || isCore
              ? {
                  id: `fix_add_inc_${hint.header}`,
                  fileName: mainFile,
                  targetLine: 1,
                  insertAtTop: `#include <${hint.header}>`,
                  requiresLogicApproval: false,
                  preservesLogicNoteMs: 'Menambah arahan #include sahaja tanpa mengubah logik.',
                  preservesLogicNoteEn: 'Adds #include directive without modifying program logic.',
                  previewBefore: firstLine.trim() || '(baris 1)',
                  previewAfter: `#include <${hint.header}>`,
                }
              : undefined,
        });
        break;
      }
    }
  }

  // 6. Pin conflict audit across all files
  const allClaims = files.flatMap((f) => collectPinClaimsInFile(f, board));
  const claimsByPin = new Map<string, PinClaim[]>();
  for (const c of allClaims) {
    const arr = claimsByPin.get(c.pin) ?? [];
    arr.push(c);
    claimsByPin.set(c.pin, arr);
  }
  for (const [pin, claims] of claimsByPin.entries()) {
    const distinctRoles = Array.from(new Set(claims.map((c) => c.role)));
    if (distinctRoles.length > 1) {
      const first = claims[claims.length - 1];
      pushItem({
        id: `smart_pin_conflict_${pin}`,
        category: 'PIN_CONFLICT',
        severity: 'warning',
        file: first.file,
        line: first.line,
        column: 1,
        titleMs: `Konflik Pin Pada Pin ${pin}`,
        titleEn: `Pin Conflict on Pin ${pin}`,
        messageMs: `Pin ${pin} digunakan serentak oleh ${distinctRoles.join(' & ')}.`,
        messageEn: `Pin ${pin} is shared/conflicted between ${distinctRoles.join(' & ')}.`,
        rootCauseMs: `Dua fungsi atau bas perkakasan (${distinctRoles.join(', ')}) cuba mengawal pin fizikal ${pin} yang sama pada ${board.name}.`,
        rootCauseEn: `Multiple functions/peripherals (${distinctRoles.join(', ')}) claim the same physical pin ${pin} on ${board.name}.`,
        actionType: 'USER_ACTION',
      });
    }
  }

  // 7. Board mismatch detection from code APIs
  const detected = detectBoardFromCode(allCode, files, boards, board);
  if (detected.confidence === 'high' && detected.boardId !== board.id) {
    const targetB = boards.find((b) => b.id === detected.boardId);
    const sameFamilyEsp =
      targetB &&
      targetB.family === 'esp32' &&
      board.family === 'esp32' &&
      detected.boardId === 'esp32';
    if (targetB && !sameFamilyEsp) {
      pushItem({
        id: `smart_board_mismatch_${detected.boardId}`,
        category: 'ARCHITECTURE',
        severity: 'error',
        file: mainFile,
        line: 1,
        column: 1,
        titleMs: `Board Tidak Serasi (${board.name} → ${targetB.name})`,
        titleEn: `Incompatible Board (${board.name} → ${targetB.name})`,
        messageMs: `${detected.reasonMs}, tetapi board aktif ialah ${board.name}.`,
        messageEn: `${detected.reasonEn}, while active board is ${board.name}.`,
        rootCauseMs: `Kod menggunakan API/pin khusus untuk ${targetB.name} (${targetB.fqbn}) yang tidak disokong oleh ${board.name}.`,
        rootCauseEn: `Code relies on ${targetB.name} (${targetB.fqbn}) APIs/pins unsupported on ${board.name}.`,
        actionType: 'SWITCH_BOARD',
        actionLabelMs: `Tukar ke ${targetB.name}`,
        actionLabelEn: `Switch to ${targetB.name}`,
        targetBoardId: targetB.id,
      });
    }
  }

  // 8. Missing Serial.begin / ESP EEPROM.begin checks
  if (!files[0]?.name.toLowerCase().endsWith('.py')) {
    const serialPrintM = allCode.match(/\bSerial\.(?:print|println|printf|write)\s*\(/);
    if (serialPrintM && !/\bSerial\.begin\s*\(/.test(allCode)) {
      pushItem({
        id: 'smart_missing_serial_begin',
        category: 'COMPONENT',
        severity: 'warning',
        file: mainFile,
        line: 1,
        column: 1,
        titleMs: 'Serial.begin() Tiada',
        titleEn: 'Missing Serial.begin()',
        messageMs: 'Serial.print/println dipanggil tetapi Serial.begin(115200) tidak ditemui dalam setup().',
        messageEn: 'Serial.print/println is called without Serial.begin() in setup().',
        rootCauseMs: isMs
          ? 'Tanpa Serial.begin(), port UART perkakasan pada board sebenar tidak akan dimulakan.'
          : 'Without Serial.begin(), hardware UART will not initialize on physical boards.',
        rootCauseEn: 'Without Serial.begin(), hardware UART will not initialize on physical boards.',
        actionType: 'USER_ACTION',
      });
    }

    if (
      (board.family === 'esp32' || board.id === 'esp8266') &&
      /#include\s*[<"]EEPROM\.h[>"]/.test(allCode) &&
      !/\bEEPROM\.begin\s*\(/.test(allCode)
    ) {
      pushItem({
        id: 'smart_esp_eeprom_begin',
        category: 'ARCHITECTURE',
        severity: 'warning',
        file: mainFile,
        line: 1,
        column: 1,
        titleMs: 'ESP32/ESP8266 Perlukan EEPROM.begin(size)',
        titleEn: 'ESP32/ESP8266 Requires EEPROM.begin(size)',
        messageMs: 'Untuk ESP32/ESP8266, panggil EEPROM.begin(512) dalam setup() dan EEPROM.commit() selepas menulis.',
        messageEn: 'On ESP32/ESP8266, call EEPROM.begin(512) in setup() and EEPROM.commit() after writes.',
        rootCauseMs: 'ESP menggunakan storan Flash yang memerlukan saiz penimbal EEPROM dimulakan secara eksplisit.',
        rootCauseEn: 'ESP flash emulation requires explicit EEPROM.begin(size) initialization.',
        actionType: 'USER_ACTION',
      });
    }
  }

  const errorCount = items.filter((i) => i.severity === 'error').length;
  const warningCount = items.filter((i) => i.severity === 'warning').length;

  return {
    compileResult,
    dependencyReport,
    items,
    recommendedBoardId: detected.boardId,
    errorCount,
    warningCount,
  };
}

function countAstControlNodes(ast: ASTNode | null | undefined): {
  funcs: string[];
  ifCount: number;
  loopCount: number;
} {
  const funcs: string[] = [];
  let ifCount = 0;
  let loopCount = 0;
  const visit = (node: ASTNode | null | undefined) => {
    if (!node) return;
    switch (node.kind) {
      case 'Program':
        node.body.forEach(visit);
        break;
      case 'FuncDecl':
        funcs.push(node.name);
        node.body.forEach(visit);
        break;
      case 'Block':
        node.statements.forEach(visit);
        break;
      case 'If':
        ifCount += 1;
        visit(node.consequent);
        visit(node.alternate);
        break;
      case 'For':
      case 'While':
        loopCount += 1;
        visit(node.body);
        break;
      default:
        break;
    }
  };
  visit(ast);
  return { funcs, ifCount, loopCount };
}

export function verifyLogicPreservation(params: {
  beforeFiles: SketchFileTab[];
  afterFiles: SketchFileTab[];
  board: BoardDefinition;
  libraries: ArduinoLibrary[];
}): { preserved: boolean; reasonMs: string; reasonEn: string } {
  const { beforeFiles, afterFiles, board, libraries } = params;
  const countRegexBranches = (files: SketchFileTab[]) => {
    const joined = files.map((f) => f.content).join('\n');
    return {
      ifs: (joined.match(/\bif\s*\(/g) ?? []).length,
      loops: (joined.match(/\b(?:for|while)\s*\(/g) ?? []).length,
      returns: (joined.match(/\breturn\b/g) ?? []).length,
    };
  };

  const bReg = countRegexBranches(beforeFiles);
  const aReg = countRegexBranches(afterFiles);

  // Never allow safe auto-fix to remove user branches or loops
  if (aReg.ifs < bReg.ifs || aReg.loops < bReg.loops || aReg.returns < bReg.returns) {
    return {
      preserved: false,
      reasonMs: 'Amaran keselamatan: Pembaikan membuang blok kawalan if/loop/return — dibatalkan untuk lindungi logik.',
      reasonEn: 'Safety guard: Fix removed if/loop/return control flow — reverted to protect logic.',
    };
  }

  const afterCompile = compileArduinoSketch(afterFiles, board, libraries);
  const beforeCompile = compileArduinoSketch(beforeFiles, board, libraries);
  const afterPayload = afterCompile.program as CompiledProgramPayload | null;
  const beforePayload = beforeCompile.program as CompiledProgramPayload | null;

  if (beforePayload && afterPayload) {
    const bAst = countAstControlNodes(beforePayload.ast);
    const aAst = countAstControlNodes(afterPayload.ast);
    if (aAst.funcs.length < bAst.funcs.length) {
      return {
        preserved: false,
        reasonMs: 'Amaran keselamatan: Fungsi pengguna berkurang selepas pembaikan — dibatalkan.',
        reasonEn: 'Safety guard: User functions decreased after repair — reverted.',
      };
    }
  }

  return {
    preserved: true,
    reasonMs: 'Logik program (fungsi, cabang syarat, dan gelung) disahkan terpelihara.',
    reasonEn: 'Program logic (functions, branches, and loops) verified intact.',
  };
}

export function applySmartAutoFixToFiles(
  files: SketchFileTab[],
  fix: SmartAuditAutoFix
): SketchFileTab[] {
  return files.map((f) => {
    if (f.name !== fix.fileName) return f;
    if (fix.insertAtTop !== undefined) {
      const existingLines = f.content.split(/\r?\n/);
      if (existingLines.some((l) => l.trim() === fix.insertAtTop!.trim())) {
        return f;
      }
      return { ...f, content: `${fix.insertAtTop}\n${f.content}` };
    }
    if (fix.insertAtEnd !== undefined) {
      const sep = f.content.length === 0 || f.content.endsWith('\n') ? '' : '\n';
      return { ...f, content: `${f.content}${sep}${fix.insertAtEnd}` };
    }
    if (fix.replacementLine !== undefined) {
      const lines = f.content.split('\n');
      const idx = Math.max(0, Math.min(lines.length - 1, fix.targetLine - 1));
      lines[idx] = fix.replacementLine;
      return { ...f, content: lines.join('\n') };
    }
    return f;
  });
}

export function createCodeSnapshotBackup(
  files: SketchFileTab[],
  reasonMs: string,
  reasonEn: string
): CodeSnapshotBackup {
  return {
    id: `bak_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
    reasonMs,
    reasonEn,
    files: files.map((f) => ({ name: f.name, content: f.content })),
  };
}

export function diagnoseBuildOrUploadFailure(
  rawMessage: string,
  context?: { fqbn?: string; port?: string | null; stage?: 'COMPILE' | 'FIRMWARE' | 'UPLOAD' }
): FailureDiagnosis {
  const msg = String(rawMessage || '');
  const stage = context?.stage ?? 'COMPILE';

  const coreMatch = msg.match(/(?:Platform|Core)\s+['"]?([a-z0-9_-]+:[a-z0-9_-]+)['"]?/i);
  if (coreMatch || /core.*not found|platform.*not installed|Core.*Belum dipasang/i.test(msg)) {
    const missingCore =
      coreMatch?.[1] ||
      (context?.fqbn ? context.fqbn.split(':').slice(0, 2).join(':') : 'esp32:esp32');
    return {
      code: 'MISSING_CORE',
      stage,
      titleMs: `Core Board '${missingCore}' Belum Dipasang`,
      titleEn: `Board Core '${missingCore}' Not Installed`,
      rootCauseMs: `Toolchain rasmi untuk ${missingCore} belum dimuat turun ke dalam arduino-cli.`,
      rootCauseEn: `Official toolchain core ${missingCore} is not installed yet in arduino-cli.`,
      recoveryAction: 'INSTALL_CORE_RETRY',
      recoveryLabelMs: `Pasang Core ${missingCore} & Cuba Semula`,
      recoveryLabelEn: `Install Core ${missingCore} & Retry`,
      missingCore,
    };
  }

  const hdrMatch = msg.match(/fatal error:\s*([^:\n]+\.(?:h|hpp)):/i) || msg.match(/Header ['"]([^'"]+)['"]/i);
  if (hdrMatch) {
    if (/^arch\//i.test(hdrMatch[1])) {
      return {
        code: 'CORRUPT_CACHE',
        stage: 'COMPILE',
        titleMs: `Struktur Library Rosak ('${hdrMatch[1]}')`,
        titleEn: `Broken Library Structure ('${hdrMatch[1]}')`,
        rootCauseMs: `Fail ${hdrMatch[1]} hilang daripada library (selalunya fail sisa Adafruit_GFX_Library v2.0.0 yang rosak). Klik "Build Recovery & Cuba Semula" untuk memulihkan versi stabil 1.12.1.`,
        rootCauseEn: `Header ${hdrMatch[1]} is missing from the library folder (often caused by corrupted Adafruit_GFX_Library v2.0.0 files). Click "Build Recovery & Retry" to restore stable 1.12.1.`,
        recoveryAction: 'CLEAR_CACHE_RETRY',
        recoveryLabelMs: 'Pulihkan Library & Compile Semula',
        recoveryLabelEn: 'Repair Library & Rebuild',
        missingHeader: hdrMatch[1],
      };
    }
    return {
      code: 'MISSING_HEADER',
      stage: 'COMPILE',
      titleMs: `Header / Library '${hdrMatch[1]}' Tidak Ditemui`,
      titleEn: `Missing Header / Library '${hdrMatch[1]}'`,
      rootCauseMs: `Fail ${hdrMatch[1]} tiada dalam direktori library semasa kompilasi.`,
      rootCauseEn: `Header ${hdrMatch[1]} was not found in active libraries during build.`,
      recoveryAction: 'INSTALL_LIBS_RETRY',
      recoveryLabelMs: `Pasang Library '${hdrMatch[1]}' & Cuba Semula`,
      recoveryLabelEn: `Install '${hdrMatch[1]}' & Retry`,
      missingHeader: hdrMatch[1],
    };
  }

  if (/code 28|tiada pemacu|no driver|driver.*missing/i.test(msg)) {
    return {
      code: 'MISSING_DRIVER_CODE28',
      stage: 'UPLOAD',
      titleMs: 'Pemacu USB-UART (Code 28) Belum Dipasang',
      titleEn: 'USB-UART Driver Missing (Code 28)',
      rootCauseMs: 'Peranti CP210x/CH340 dikesan oleh Windows tetapi tiada port COM aktif.',
      rootCauseEn: 'USB-UART bridge detected without an installed COM port driver.',
      recoveryAction: 'INSTALL_DRIVER',
      recoveryLabelMs: 'Pasang Pemacu USB',
      recoveryLabelEn: 'Install USB Driver',
    };
  }

  if (/access is denied|permission denied|port.*busy|could not open port|used by another/i.test(msg)) {
    return {
      code: 'PORT_BUSY',
      stage: 'UPLOAD',
      titleMs: `Port ${context?.port || 'USB/COM'} Sedang Digunakan`,
      titleEn: `Port ${context?.port || 'USB/COM'} Is Busy`,
      rootCauseMs: 'Serial Monitor atau program lain sedang memegang kunci port serial.',
      rootCauseEn: 'Another monitor or process currently holds an exclusive lock on the serial port.',
      recoveryAction: 'USER_CHECK',
      recoveryLabelMs: 'Tutup Monitor Port & Cuba Upload Semula',
      recoveryLabelEn: 'Close Port Monitor & Retry Upload',
    };
  }

  if (/failed to connect to esp32|wrong boot mode|timed out waiting for packet header/i.test(msg)) {
    return {
      code: 'ESP_SYNC_TIMEOUT',
      stage: 'UPLOAD',
      titleMs: 'Bootloader ESP32 Tidak Sync (Timeout)',
      titleEn: 'ESP32 Bootloader Sync Timeout',
      rootCauseMs: 'Cip ESP32 gagal memasuki mod muat turun UART atau baud terlalu tinggi untuk kabel/litar.',
      rootCauseEn: 'ESP32 did not enter UART download mode or baud rate is unstable.',
      recoveryAction: 'LOWER_BAUD_RETRY',
      recoveryLabelMs: 'Turunkan Baud ke 115200 & Cuba Semula',
      recoveryLabelEn: 'Drop Baud to 115200 & Retry',
    };
  }

  if (/stk500_recv|not in sync|programmer is not responding/i.test(msg)) {
    return {
      code: 'AVR_STK500_SYNC',
      stage: 'UPLOAD',
      titleMs: 'Bootloader AVR (STK500) Tidak Membalas',
      titleEn: 'AVR Bootloader (STK500) Not Responding',
      rootCauseMs: 'Pilihan board/baud bootloader tidak sepadan atau kabel USB tidak menyokong DTR auto-reset.',
      rootCauseEn: 'Selected board/bootloader baud mismatches or cable lacks DTR reset pulse.',
      recoveryAction: 'LOWER_BAUD_RETRY',
      recoveryLabelMs: 'Cuba Baud 57600 / Semak Board',
      recoveryLabelEn: 'Try 57600 Baud / Check Board',
    };
  }

  if (/sketch too big|text section exceeds|Flash Overflow/i.test(msg)) {
    return {
      code: 'FLASH_OVERFLOW',
      stage: 'FIRMWARE',
      titleMs: 'Memori Flash Overflow',
      titleEn: 'Flash Memory Overflow',
      rootCauseMs: 'Binari firmware melebihi kapasiti flash mikropengawal sasaran.',
      rootCauseEn: 'Compiled firmware binary exceeds target MCU flash capacity.',
      recoveryAction: 'USER_CHECK',
      recoveryLabelMs: 'Ringankan Kod atau Tukar Board',
      recoveryLabelEn: 'Reduce Code Size or Switch Board',
    };
  }

  if (/SRAM \/ RAM Overflow|bss.*exceeds|dram.*overflow/i.test(msg)) {
    return {
      code: 'SRAM_OVERFLOW',
      stage: 'FIRMWARE',
      titleMs: 'Memori SRAM / RAM Overflow',
      titleEn: 'SRAM / RAM Overflow',
      rootCauseMs: 'Tatasusunan statik atau pemboleh ubah global melebihi RAM fizikal MCU.',
      rootCauseEn: 'Static buffers or global variables exceed physical MCU SRAM.',
      recoveryAction: 'USER_CHECK',
      recoveryLabelMs: 'Kecilkan Array atau Guna PROGMEM/F()',
      recoveryLabelEn: 'Shrink Buffers or Use PROGMEM/F()',
    };
  }

  if (/build\.options\.json|no such file.*\.o|ld returned|collect2|corrupt|arch['"]? folder/i.test(msg)) {
    return {
      code: 'CORRUPT_CACHE',
      stage: 'COMPILE',
      titleMs: 'Cache Binaan Rosak / Konflik Linker',
      titleEn: 'Stale Build Cache / Linker Conflict',
      rootCauseMs: 'Fail objek (.o/.a) atau cache binaan lama tidak sepadan dengan konfigurasi semasa.',
      rootCauseEn: 'Stale object artifacts or corrupted build cache collided during linking.',
      recoveryAction: 'CLEAR_CACHE_RETRY',
      recoveryLabelMs: 'Bersih Cache & Compile Semula',
      recoveryLabelEn: 'Clear Cache & Rebuild',
    };
  }

  if (/serial port.*not found|port.*does not exist|tiada port|Tiada peranti USB/i.test(msg)) {
    return {
      code: 'PORT_NOT_FOUND',
      stage: 'UPLOAD',
      titleMs: 'Port USB / COM Tidak Ditemui',
      titleEn: 'USB / COM Port Not Found',
      rootCauseMs: 'Kabel USB tidak disambungkan atau port COM sudah tercabut.',
      rootCauseEn: 'Board USB cable is disconnected or COM port disappeared.',
      recoveryAction: 'USER_CHECK',
      recoveryLabelMs: 'Sambung Kabel Data USB & Tekan Imbas',
      recoveryLabelEn: 'Plug USB Data Cable & Click Scan',
    };
  }

  if (/error:|sintaks|Semak gagal/i.test(msg)) {
    return {
      code: 'SYNTAX_ERROR',
      stage: 'COMPILE',
      titleMs: 'Ralat Sintaks / Kompilasi Kod',
      titleEn: 'Code Syntax / Compile Error',
      rootCauseMs: msg.split('\n')[0] || 'Terdapat ralat sintaks dalam kod sumber.',
      rootCauseEn: msg.split('\n')[0] || 'Source code contains syntax errors.',
      recoveryAction: 'AUTO_FIX_RETRY',
      recoveryLabelMs: 'Jalankan Auto Repair & Compile Semula',
      recoveryLabelEn: 'Run Auto Repair & Rebuild',
    };
  }

  return {
    code: 'UNKNOWN',
    stage,
    titleMs: 'Ralat Proses Bina / Muat Naik',
    titleEn: 'Build / Upload Failure',
    rootCauseMs: msg.slice(0, 220) || 'Operasi gagal tanpa butiran.',
    rootCauseEn: msg.slice(0, 220) || 'Operation failed without details.',
    recoveryAction: 'CLEAR_CACHE_RETRY',
    recoveryLabelMs: 'Cuba Bersih Cache & Bina Semula',
    recoveryLabelEn: 'Clear Cache & Retry Build',
  };
}

export async function runIterativeAutoRepairAndVerify(params: {
  initialFiles: SketchFileTab[];
  board: BoardDefinition;
  boards: BoardDefinition[];
  libraries: ArduinoLibrary[];
  registryEntries?: RegistryLibraryEntry[];
  lang?: 'ms' | 'en';
  maxIterations?: number;
  onInstallHeaderOrDep?: (opts: {
    missingHeader?: string;
    libName?: string;
  }) => Promise<{ installedName: string | null; updatedLibraries: ArduinoLibrary[] }>;
}): Promise<{
  finalFiles: SketchFileTab[];
  finalLibraries: ArduinoLibrary[];
  backup: CodeSnapshotBackup | null;
  report: AutoRepairRunReport;
  finalAudit: SmartAuditOutput;
}> {
  const {
    initialFiles,
    board,
    boards,
    libraries,
    registryEntries = CURATED_ECOSYSTEM_REGISTRY,
    lang = 'ms',
    maxIterations = 5,
    onInstallHeaderOrDep,
  } = params;

  let curFiles = initialFiles.map((f) => ({ ...f }));
  let curLibs = [...libraries];
  let backup: CodeSnapshotBackup | null = null;
  let repairedCount = 0;
  const installedLibraries: string[] = [];
  const addedIncludes: string[] = [];
  const stepLogs: string[] = [];
  let iterations = 0;

  let audit = runSmartCompileAudit({
    files: curFiles,
    board,
    boards,
    libraries: curLibs,
    registryEntries,
    lang,
  });
  stepLogs.push(
    `[Iterasi 0] Semak awal: ${audit.errorCount} ralat, ${audit.warningCount} amaran.`
  );

  while (iterations < maxIterations && (audit.errorCount > 0 || audit.items.some((i) => i.autoFix && !i.requiresLogicApproval))) {
    iterations += 1;
    let madeProgress = false;

    // Step A: Dependency & missing library resolution first
    if (onInstallHeaderOrDep) {
      const depTargets = audit.items.filter(
        (it) => it.actionType === 'INSTALL_LIBRARY' && (it.missingHeader || it.suggestedLibName)
      );
      for (const dt of depTargets) {
        const res = await onInstallHeaderOrDep({
          missingHeader: dt.missingHeader,
          libName: dt.suggestedLibName,
        });
        curLibs = res.updatedLibraries;
        if (res.installedName) {
          installedLibraries.push(res.installedName);
          stepLogs.push(`[Iterasi ${iterations}] Pasang library/dependensi: ${res.installedName}`);
          madeProgress = true;
        }
      }
    }

    // Step B: Safe logic-preserving auto-fixes (apply from bottom line -> top line per file)
    const safeFixItems = audit.items.filter(
      (it) => it.autoFix && !it.requiresLogicApproval
    );

    if (safeFixItems.length > 0) {
      if (!backup) {
        backup = createCodeSnapshotBackup(
          initialFiles,
          'Backup automatik sebelum Auto Repair',
          'Automatic backup before Auto Repair'
        );
      }

      // Group safe line fixes bottom-up so target line indices don't shift within the same pass
      const orderedFixes = [...safeFixItems].sort((a, b) => {
        if (a.autoFix!.insertAtTop && !b.autoFix!.insertAtTop) return 1;
        if (!a.autoFix!.insertAtTop && b.autoFix!.insertAtTop) return -1;
        if (a.autoFix!.insertAtEnd && !b.autoFix!.insertAtEnd) return 1;
        if (!a.autoFix!.insertAtEnd && b.autoFix!.insertAtEnd) return -1;
        return b.line - a.line;
      });

      const appliedLines = new Set<string>();
      const candidateFiles = curFiles.map((f) => ({ ...f }));
      let passFiles = candidateFiles;
      let passRepairs = 0;

      for (const item of orderedFixes) {
        const fix = item.autoFix!;
        const lineKey = `${fix.fileName}:${fix.insertAtTop || fix.insertAtEnd || fix.targetLine}`;
        if (appliedLines.has(lineKey)) continue;
        appliedLines.add(lineKey);

        const nextAttempt = applySmartAutoFixToFiles(passFiles, fix);
        const logicCheck = verifyLogicPreservation({
          beforeFiles: passFiles,
          afterFiles: nextAttempt,
          board,
          libraries: curLibs,
        });
        if (logicCheck.preserved) {
          passFiles = nextAttempt;
          passRepairs += 1;
          if (fix.insertAtTop) {
            addedIncludes.push(fix.insertAtTop);
          }
          stepLogs.push(
            `[Iterasi ${iterations}] Baiki ${fix.fileName}:${fix.targetLine} — ${item.titleMs}`
          );
        } else {
          stepLogs.push(
            `[Iterasi ${iterations}] Dilangkau (${fix.fileName}:${fix.targetLine}): ${logicCheck.reasonMs}`
          );
        }
      }

      if (passRepairs > 0) {
        curFiles = passFiles;
        repairedCount += passRepairs;
        madeProgress = true;
      }
    }

    // Re-verify immediately after every repair pass
    audit = runSmartCompileAudit({
      files: curFiles,
      board,
      boards,
      libraries: curLibs,
      registryEntries,
      lang,
    });
    stepLogs.push(
      `[Verifikasi #${iterations}] Baki: ${audit.errorCount} ralat, ${audit.warningCount} amaran.`
    );

    if (!madeProgress || (audit.errorCount === 0 && !audit.items.some((i) => i.autoFix && !i.requiresLogicApproval))) {
      break;
    }
  }

  const userActionRequired = audit.items.filter(
    (it) => it.severity === 'error' || it.requiresLogicApproval || it.category === 'PIN_CONFLICT'
  );

  return {
    finalFiles: curFiles,
    finalLibraries: curLibs,
    backup,
    finalAudit: audit,
    report: {
      timestampMs: Date.now(),
      iterations,
      repairedCount,
      installedLibraries: Array.from(new Set(installedLibraries)),
      addedIncludes: Array.from(new Set(addedIncludes)),
      clearedCache: false,
      verifiedClean: audit.errorCount === 0,
      backupId: backup?.id ?? null,
      remainingItems: audit.items,
      userActionRequired,
      stepLogs,
    },
  };
}
