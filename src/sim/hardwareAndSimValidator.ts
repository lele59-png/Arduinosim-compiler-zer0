import type {
  BoardDefinition,
  CircuitState,
  CompileResult,
  ComponentDefinition,
  DependencyDiagnosticReport,
  DetectedHardwareProfile,
  HardwareUploadUiState,
  SketchFileTab,
  ValidationCheckItem,
  ValidationReport,
} from '../types/models';
import { analyzeSketchHardware } from './codeCircuitSync';
import { getComponentSimCapability } from './autoComponentFactory';
import type { NetlistResult } from './netlistSolver';

const VOLTAGE_SENSITIVE_3V3_DEF_IDS = new Set([
  'lora_sx1278',
  'rfid_rc522',
  'wifi_esp01',
  'bme280',
]);

function componentFamilyMatches(placedDefId: string, requiredDefId: string): boolean {
  if (placedDefId === requiredDefId) return true;
  if (requiredDefId.startsWith('led_') && placedDefId.startsWith('led_')) return true;
  if (requiredDefId === 'dht11' && (placedDefId === 'dht11' || placedDefId === 'dht22')) return true;
  if (requiredDefId === 'dht22' && (placedDefId === 'dht11' || placedDefId === 'dht22')) return true;
  return false;
}

export function validateHardwareAndSimulator(params: {
  files: SketchFileTab[];
  board: BoardDefinition;
  boards: BoardDefinition[];
  circuit: CircuitState;
  definitions: ComponentDefinition[];
  netlist: NetlistResult;
  compileResult: CompileResult;
  dependencyReport: DependencyDiagnosticReport;
  hardware: Pick<
    HardwareUploadUiState,
    'usbDevices' | 'selectedUsbPortId' | 'usbSupported' | 'missingDriverHints' | 'missingCore' | 'installedCores'
  >;
  detectedProfile?: DetectedHardwareProfile | null;
}): ValidationReport {
  const {
    files,
    board,
    boards,
    circuit,
    definitions,
    netlist,
    compileResult,
    dependencyReport,
    hardware,
    detectedProfile,
  } = params;

  const items: ValidationCheckItem[] = [];
  const defById = new Map(definitions.map((d) => [d.id, d]));

  // =========================================================================
  // 1. SIMULATOR VALIDATION (Netlist + Physical Faults + Code-vs-Breadboard)
  // =========================================================================

  // 1a. Short circuit & netlist electrical diagnostics
  if (netlist.shortCircuitDetected) {
    items.push({
      id: 'sim-short-circuit',
      domain: 'SIMULATOR',
      severity: 'error',
      titleMs: 'Litar Pintas (Short Circuit) Dikesan',
      titleEn: 'Short Circuit Detected',
      detailMs: 'Terdapat sambungan terus VCC/5V/3.3V ke GND atau dua output bertentangan pada net yang sama.',
      detailEn: 'Direct VCC/5V/3.3V to GND short or opposing output drivers detected on the same net.',
    });
  } else {
    items.push({
      id: 'sim-no-short',
      domain: 'SIMULATOR',
      severity: 'pass',
      titleMs: 'Tiada Litar Pintas Kuasa',
      titleEn: 'No Power Short Circuits',
      detailMs: 'Semua rel kuasa dan GND terasing dengan selamat dalam netlist semasa.',
      detailEn: 'All power rails and GND nets are safely isolated in the current netlist.',
    });
  }

  for (let i = 0; i < netlist.diagnostics.length; i++) {
    const diag = netlist.diagnostics[i];
    if (diag.code === 'SHORT_CIRCUIT') continue; // Already summarized above
    items.push({
      id: `sim-net-${diag.code}-${i}`,
      domain: 'SIMULATOR',
      severity: diag.severity === 'error' ? 'error' : 'warning',
      titleMs: `Diagnostik Litar: ${diag.code}`,
      titleEn: `Circuit Diagnostic: ${diag.code}`,
      detailMs: diag.messageMs,
      detailEn: diag.messageEn,
      pinOrRef: diag.ref,
    });
  }

  // 1b. Overheated or damaged components
  for (const comp of circuit.components) {
    if (comp.runtimeState.damaged || comp.runtimeState.overheated) {
      const def = defById.get(comp.defId);
      const name = comp.label || def?.name || comp.defId;
      items.push({
        id: `sim-thermal-${comp.instanceId}`,
        domain: 'SIMULATOR',
        severity: comp.runtimeState.damaged ? 'error' : 'warning',
        titleMs: comp.runtimeState.damaged
          ? `Komponen Rosak: ${name}`
          : `Komponen Terlalu Panas: ${name}`,
        titleEn: comp.runtimeState.damaged
          ? `Damaged Component: ${name}`
          : `Overheating Component: ${name}`,
        detailMs:
          comp.runtimeState.faultReason ||
          (comp.runtimeState.damaged
            ? `${name} rosak akibat lebihan arus/voltan.`
            : `${name} menghampiri had terma atau arus maksimum.`),
        detailEn:
          comp.runtimeState.faultReason ||
          (comp.runtimeState.damaged
            ? `${name} was damaged by overcurrent or overvoltage.`
            : `${name} is approaching thermal or current limits.`),
        componentId: comp.instanceId,
      });
    }
  }

  // 1c. Floating components (no pins connected to any electrical peer)
  for (const comp of circuit.components) {
    const def = defById.get(comp.defId);
    if (!def || def.pins.length === 0) continue;
    const connectedPins = def.pins.filter(
      (p) => netlist.getRefInfo(`${comp.instanceId}:${p.name}`).connected
    );
    if (connectedPins.length === 0) {
      const name = comp.label || def.name;
      items.push({
        id: `sim-floating-${comp.instanceId}`,
        domain: 'SIMULATOR',
        severity: 'warning',
        titleMs: `Komponen Terapung: ${name}`,
        titleEn: `Unwired Component: ${name}`,
        detailMs: `Tiada pin ${name} disambung ke papan atau wayar litar.`,
        detailEn: `No pins on ${name} are connected to the board or breadboard circuit.`,
        componentId: comp.instanceId,
      });
    }
  }

  // 1d. Code vs Breadboard matching via real code analyzer
  const hardwareSummary = analyzeSketchHardware(files, boards, board, definitions);
  if (hardwareSummary.components.length > 0) {
    const missingParts: string[] = [];
    for (const req of hardwareSummary.components) {
      const placedCount = circuit.components.filter((c) =>
        componentFamilyMatches(c.defId, req.defId)
      ).length;
      if (placedCount === 0) {
        missingParts.push(req.name);
      }
    }
    if (missingParts.length > 0) {
      items.push({
        id: 'sim-code-missing-parts',
        domain: 'SIMULATOR',
        severity: 'warning',
        titleMs: 'Komponen Kod Belum Ada Pada Litar',
        titleEn: 'Sketch Components Missing on Circuit',
        detailMs: `Kod merujuk kepada ${missingParts.join(', ')} tetapi komponen tersebut belum diletakkan di simulator.`,
        detailEn: `Code references ${missingParts.join(', ')}, which are not yet placed in the simulator.`,
      });
    } else {
      // Verify signal pin wiring matches between code plan and placed components
      let unwiredSignals = 0;
      const sampleNotes: string[] = [];
      for (const step of hardwareSummary.wiringSteps) {
        if (['5V', '3.3V', 'VIN', 'GND'].includes(step.boardPin)) continue;
        const candidates = circuit.components.filter((c) =>
          componentFamilyMatches(c.defId, step.componentDefId)
        );
        const anyMatched = candidates.some((c) => {
          const boundPin = netlist.getBoardPinForCompPin(c.instanceId, step.componentPin);
          return boundPin === step.boardPin;
        });
        if (!anyMatched && candidates.length > 0) {
          unwiredSignals += 1;
          if (sampleNotes.length < 3) {
            sampleNotes.push(`${step.componentName}:${step.componentPin} -> D${step.boardPin}`);
          }
        }
      }

      if (unwiredSignals > 0) {
        items.push({
          id: 'sim-pin-mismatch',
          domain: 'SIMULATOR',
          severity: 'warning',
          titleMs: `${unwiredSignals} Sambungan Pin Kod Tidak Padan`,
          titleEn: `${unwiredSignals} Sketch-to-Circuit Pin Mismatches`,
          detailMs: `Pendawaian simulator belum menyambungkan pin seperti dalam kod (${sampleNotes.join(', ')}).`,
          detailEn: `Simulator wiring does not match sketch pins yet (${sampleNotes.join(', ')}).`,
        });
      } else {
        items.push({
          id: 'sim-code-circuit-match',
          domain: 'SIMULATOR',
          severity: 'pass',
          titleMs: 'Komponen & Pendawaian Padan Dengan Kod',
          titleEn: 'Components & Wiring Match Sketch',
          detailMs: `Semua ${hardwareSummary.components.length} jenis komponen dalam kod wujud dan disambung pada pin yang betul.`,
          detailEn: `All ${hardwareSummary.components.length} code-referenced component types are placed and wired to expected pins.`,
        });
      }
    }
  } else {
    items.push({
      id: 'sim-code-no-external',
      domain: 'SIMULATOR',
      severity: 'pass',
      titleMs: 'Litar Simulator Sedia',
      titleEn: 'Simulator Circuit Ready',
      detailMs:
        circuit.components.length > 0
          ? `${circuit.components.length} komponen dan ${circuit.wires.length} wayar aktif.`
          : 'Tiada komponen luaran diwajibkan oleh kod (menggunakan pin terbina dalam papan).',
      detailEn:
        circuit.components.length > 0
          ? `${circuit.components.length} components and ${circuit.wires.length} wires active.`
          : 'No external components required by the sketch (uses built-in board pins).',
    });
  }

  // 1e. Unpowered active components (signal wired, missing VCC or GND)
  for (const comp of circuit.components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    const pwrPins = def.pins.filter((p) => p.type.toUpperCase() === 'POWER');
    const gndPins = def.pins.filter((p) => p.type.toUpperCase() === 'GROUND');
    const sigConnected = def.pins.some(
      (p) =>
        p.type.toUpperCase() !== 'POWER' &&
        p.type.toUpperCase() !== 'GROUND' &&
        netlist.getRefInfo(`${comp.instanceId}:${p.name}`).connected
    );
    if (!sigConnected) continue;
    const name = comp.label || def.name;
    if (pwrPins.length > 0) {
      const hasPwr = pwrPins.some((p) => {
        const v = netlist.getPinVoltage(comp.instanceId, p.name);
        const bp = netlist.getBoardPinForCompPin(comp.instanceId, p.name);
        return (v !== null && v >= 1.5) || bp === '5V' || bp === '3.3V' || bp === 'VIN';
      });
      if (!hasPwr) {
        items.push({
          id: `sim-missing-vcc-${comp.instanceId}`,
          domain: 'SIMULATOR',
          severity: 'error',
          titleMs: `Bekalan VCC Tiada: ${name}`,
          titleEn: `Missing VCC Supply: ${name}`,
          detailMs: `${name} disambung ke pin isyarat tetapi pin kuasa (${pwrPins.map((p) => p.name).join('/')}) belum disambung ke rel VCC/5V/3.3V.`,
          detailEn: `${name} has signal wiring but power pin (${pwrPins.map((p) => p.name).join('/')}) is not connected to VCC/5V/3.3V.`,
          componentId: comp.instanceId,
        });
      }
    }
    if (gndPins.length > 0) {
      const hasGnd = gndPins.some((p) => {
        const v = netlist.getPinVoltage(comp.instanceId, p.name);
        const bp = netlist.getBoardPinForCompPin(comp.instanceId, p.name);
        return (v !== null && v <= 0.2) || bp === 'GND' || bp === 'GND2';
      });
      if (!hasGnd) {
        items.push({
          id: `sim-missing-gnd-${comp.instanceId}`,
          domain: 'SIMULATOR',
          severity: 'error',
          titleMs: `Sambungan GND Tiada: ${name}`,
          titleEn: `Missing GND Reference: ${name}`,
          detailMs: `${name} memerlukan sambungan GND untuk melengkapkan litar.`,
          detailEn: `${name} requires a GND connection to complete the circuit.`,
          componentId: comp.instanceId,
        });
      }
    }
  }

  // 1f. Duplicate non-bus GPIO claims across placed components
  const gpioClaims = new Map<string, Array<{ compId: string; compName: string; pinName: string }>>();
  for (const comp of circuit.components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    const compName = comp.label || def.name;
    for (const p of def.pins) {
      const pType = p.type.toUpperCase();
      if (pType === 'POWER' || pType === 'GROUND' || pType === 'I2C') continue;
      if (pType === 'SPI' && (p.name === 'SCK' || p.name === 'MOSI' || p.name === 'MISO' || p.name === 'SO' || p.name === 'SI')) {
        continue;
      }
      const bPin = netlist.getBoardPinForCompPin(comp.instanceId, p.name);
      if (!bPin || ['5V', '3.3V', 'VIN', 'GND', 'GND2'].includes(bPin)) continue;
      const arr = gpioClaims.get(bPin) ?? [];
      arr.push({ compId: comp.instanceId, compName, pinName: p.name });
      gpioClaims.set(bPin, arr);
    }
  }
  for (const [gpio, claims] of gpioClaims.entries()) {
    const uniqueCompIds = new Set(claims.map((c) => c.compId));
    if (uniqueCompIds.size > 1) {
      items.push({
        id: `sim-pin-conflict-${gpio}`,
        domain: 'SIMULATOR',
        severity: 'error',
        titleMs: `Konflik Pin GPIO ${gpio}`,
        titleEn: `GPIO ${gpio} Pin Conflict`,
        detailMs: `Pin ${gpio} dikongsi oleh ${claims.map((c) => `${c.compName} (${c.pinName})`).join(' & ')}. Tukar salah satu sambungan ke pin lain.`,
        detailEn: `Pin ${gpio} is claimed by multiple non-bus pins: ${claims.map((c) => `${c.compName} (${c.pinName})`).join(' & ')}.`,
        pinOrRef: `board:${gpio}`,
      });
    }
  }

  // 1g. I2C address collision detection across placed I2C modules
  const i2cAddrMap = new Map<string, string[]>();
  for (const comp of circuit.components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    const isI2c = def.pins.some((p) => p.type.toUpperCase() === 'I2C');
    const rawAddr = comp.params.address ?? def.params.address;
    if (isI2c && typeof rawAddr === 'string' && rawAddr.trim()) {
      const normAddr = rawAddr.trim().toUpperCase();
      const arr = i2cAddrMap.get(normAddr) ?? [];
      arr.push(comp.label || def.name);
      i2cAddrMap.set(normAddr, arr);
    }
  }
  for (const [addr, names] of i2cAddrMap.entries()) {
    if (names.length > 1) {
      items.push({
        id: `sim-i2c-collision-${addr}`,
        domain: 'SIMULATOR',
        severity: 'error',
        titleMs: `Konflik Alamat I2C ${addr}`,
        titleEn: `I2C Address Collision (${addr})`,
        detailMs: `${names.join(' & ')} berkongsi alamat I2C ${addr} yang sama pada bas SDA/SCL.`,
        detailEn: `${names.join(' & ')} share identical I2C address ${addr} on the same bus.`,
      });
    }
  }

  // 1h. Explicit Simulator Capability Summary (SIMULATED vs VISUAL_ONLY vs HARDWARE_ONLY)
  const simCapCounts = { SIMULATED: 0, VISUAL_ONLY: 0, HARDWARE_ONLY: 0 };
  const visualNames: string[] = [];
  const hwOnlyNames: string[] = [];
  for (const comp of circuit.components) {
    const def = defById.get(comp.defId);
    if (!def) continue;
    const { capability } = getComponentSimCapability(def);
    simCapCounts[capability] += 1;
    if (capability === 'VISUAL_ONLY') visualNames.push(comp.label || def.name);
    if (capability === 'HARDWARE_ONLY') hwOnlyNames.push(comp.label || def.name);
  }
  if (hwOnlyNames.length > 0) {
    items.push({
      id: 'sim-cap-hw-only',
      domain: 'SIMULATOR',
      severity: 'warning',
      titleMs: `Komponen Perkakasan Sahaja (${hwOnlyNames.length})`,
      titleEn: `Hardware-Only Components (${hwOnlyNames.length})`,
      detailMs: `${hwOnlyNames.join(', ')} tidak disimulasikan penuh secara fizikal/RF — pinout disahkan atau diletakkan untuk rujukan pendawaian sahaja.`,
      detailEn: `${hwOnlyNames.join(', ')} require real hardware for RF/protocol behavior — placed with verified/minimal pinout only.`,
    });
  }
  if (visualNames.length > 0) {
    items.push({
      id: 'sim-cap-visual-only',
      domain: 'SIMULATOR',
      severity: 'warning',
      titleMs: `Komponen Visual Sahaja (${visualNames.length})`,
      titleEn: `Visual-Only Components (${visualNames.length})`,
      detailMs: `${visualNames.join(', ')} disimulasikan secara visual/DC asas tanpa model frekuensi tinggi penuh.`,
      detailEn: `${visualNames.join(', ')} use visual/basic DC representation without full high-frequency physics.`,
    });
  }

  // 1i. Library Simulation Readiness
  if (dependencyReport.hardwareOnlyLibraries.length > 0) {
    const names = dependencyReport.hardwareOnlyLibraries.map((h) => h.name).join(', ');
    items.push({
      id: 'sim-hw-only-libs',
      domain: 'SIMULATOR',
      severity: 'warning',
      titleMs: 'Library Perlukan Hardware Sebenar',
      titleEn: 'Hardware-Only Libraries Used',
      detailMs: `${names} tidak mempunyai model penuh dalam simulator dan memerlukan papan sebenar untuk ujian fizikal.`,
      detailEn: `${names} require physical hardware for full behavior verification.`,
    });
  }

  // =========================================================================
  // 2. HARDWARE VALIDATION (Compiler + Memory + Architecture + USB + 3.3V/5V)
  // =========================================================================

  // 2a. Compile & Memory Budget
  if (!compileResult.success) {
    items.push({
      id: 'hw-compile-failed',
      domain: 'HARDWARE',
      severity: 'error',
      titleMs: `Kompilasi Gagal (${compileResult.errors.length} Ralat)`,
      titleEn: `Compilation Failed (${compileResult.errors.length} Errors)`,
      detailMs: compileResult.errors[0]?.message || 'Kod mengandungi ralat dan tidak boleh dimuat naik ke hardware.',
      detailEn: compileResult.errors[0]?.message || 'Sketch has compile errors and cannot be flashed to hardware.',
    });
  } else {
    const flashPct = Math.round((compileResult.flashBytes / Math.max(1, compileResult.flashMaxBytes)) * 100);
    const sramPct = Math.round((compileResult.sramBytes / Math.max(1, compileResult.sramMaxBytes)) * 100);
    if (flashPct > 100 || sramPct > 100) {
      items.push({
        id: 'hw-memory-overflow',
        domain: 'HARDWARE',
        severity: 'error',
        titleMs: 'Memori Board Overflow (Flash/SRAM)',
        titleEn: 'Board Memory Overflow (Flash/SRAM)',
        detailMs: `Anggaran Flash ${flashPct}% / SRAM ${sramPct}% melebihi kapasiti ${board.name}.`,
        detailEn: `Estimated Flash ${flashPct}% / SRAM ${sramPct}% exceeds ${board.name} capacity.`,
      });
    } else if (flashPct >= 85 || sramPct >= 85) {
      items.push({
        id: 'hw-memory-tight',
        domain: 'HARDWARE',
        severity: 'warning',
        titleMs: 'Penggunaan Memori Tinggi',
        titleEn: 'High Memory Utilization',
        detailMs: `Anggaran Flash ${flashPct}% & SRAM ${sramPct}% pada ${board.name} — pantau kestabilan tindanan.`,
        detailEn: `Estimated Flash ${flashPct}% & SRAM ${sramPct}% on ${board.name} — watch stack stability.`,
      });
    } else {
      items.push({
        id: 'hw-compile-ok',
        domain: 'HARDWARE',
        severity: 'pass',
        titleMs: 'Kompilasi & Memori Lulus',
        titleEn: 'Compilation & Memory Budget Passed',
        detailMs: `Flash ${flashPct}% (${compileResult.flashBytes}/${compileResult.flashMaxBytes} B), SRAM ${sramPct}%.`,
        detailEn: `Flash ${flashPct}% (${compileResult.flashBytes}/${compileResult.flashMaxBytes} B), SRAM ${sramPct}%.`,
      });
    }
  }

  // 2b. Architecture & Library Dependencies
  if (
    dependencyReport.missingHeaders.length > 0 ||
    dependencyReport.missingDependencies.length > 0
  ) {
    items.push({
      id: 'hw-missing-deps',
      domain: 'HARDWARE',
      severity: 'error',
      titleMs: 'Header atau Dependensi Hilang',
      titleEn: 'Missing Headers or Dependencies',
      detailMs: `Hilang: ${[
        ...dependencyReport.missingHeaders,
        ...dependencyReport.missingDependencies.map((d) => d.name),
      ].join(', ')}.`,
      detailEn: `Missing: ${[
        ...dependencyReport.missingHeaders,
        ...dependencyReport.missingDependencies.map((d) => d.name),
      ].join(', ')}.`,
    });
  } else if (dependencyReport.architectureMismatches.length > 0) {
    const mm = dependencyReport.architectureMismatches[0];
    items.push({
      id: 'hw-arch-mismatch',
      domain: 'HARDWARE',
      severity: 'error',
      titleMs: `Ketidakserasian Architecture: ${mm.libraryName}`,
      titleEn: `Architecture Mismatch: ${mm.libraryName}`,
      detailMs: `${mm.libraryName} hanya menyokong [${mm.supportedArchitectures.join(', ')}], tidak serasi dengan ${mm.boardName} (${mm.boardArchitecture}).`,
      detailEn: `${mm.libraryName} supports [${mm.supportedArchitectures.join(', ')}], incompatible with ${mm.boardName} (${mm.boardArchitecture}).`,
    });
  } else {
    items.push({
      id: 'hw-deps-ok',
      domain: 'HARDWARE',
      severity: 'pass',
      titleMs: 'Semua Library & Architecture Serasi',
      titleEn: 'All Libraries & Architecture Compatible',
      detailMs: `Keserasian disahkan untuk ${board.name} (${board.family}).`,
      detailEn: `Compatibility verified for ${board.name} (${board.family}).`,
    });
  }

  // 2c. 5V Board Logic / Supply compatibility with 3.3V-only modules (e.g. RC522, SX1278, BME280, ESP-01)
  if (board.voltage >= 4.5) {
    const unsafe3v3 = circuit.components.filter((c) => VOLTAGE_SENSITIVE_3V3_DEF_IDS.has(c.defId));
    for (const comp of unsafe3v3) {
      const def = defById.get(comp.defId);
      const name = comp.label || def?.name || comp.defId;
      const vVcc =
        netlist.getPinVoltage(comp.instanceId, 'VCC') ??
        netlist.getPinVoltage(comp.instanceId, '3.3V');
      if (vVcc !== null && vVcc > 3.75) {
        items.push({
          id: `hw-3v3-vcc-${comp.instanceId}`,
          domain: 'HARDWARE',
          severity: 'error',
          titleMs: `Voltan 5V Bahaya Pada Modul 3.3V (${name})`,
          titleEn: `5V Supply Hazard on 3.3V Module (${name})`,
          detailMs: `${name} disambung ke ${vVcc.toFixed(1)}V sedangkan modul ini hanya menyokong 3.3V (risiko terbakar).`,
          detailEn: `${name} is wired to ${vVcc.toFixed(1)}V while rated strictly for 3.3V (damage risk).`,
          componentId: comp.instanceId,
        });
      } else {
        items.push({
          id: `hw-3v3-logic-${comp.instanceId}`,
          domain: 'HARDWARE',
          severity: 'warning',
          titleMs: `Amaran Paras Logik 5V -> 3.3V (${name})`,
          titleEn: `5V -> 3.3V Logic Level Warning (${name})`,
          detailMs: `${board.name} menggunakan logik 5V sedangkan ${name} ialah modul 3.3V. Gunakan Logic Level Shifter atau pembahagi voltan untuk sambungan fizikal.`,
          detailEn: `${board.name} uses 5V logic while ${name} is a 3.3V module. Use a logic level shifter on physical hardware.`,
          componentId: comp.instanceId,
        });
      }
    }
  }

  // 2c-2. Board-Specific GPIO Electrical Compatibility (ESP32 input-only/flash/strapping/ADC2+WiFi, AVR PWM)
  const combinedSrc = files.map((f) => f.content).join('\n');
  if (board.family === 'esp32') {
    const espInputOnly = new Set(['34', '35', '36', '39']);
    const espFlashPins = new Set(['6', '7', '8', '9', '10', '11']);
    const espStrappingPins = new Set(['0', '2', '12', '15']);
    const espAdc2Pins = new Set(['0', '2', '4', '12', '13', '14', '15', '25', '26', '27']);
    const usesWifi =
      /#include\s*[<"](?:WiFi|WiFiClientSecure|esp_now|WebServer|HTTPClient)\.h[">]|\bWiFi\.begin\b/.test(combinedSrc);

    for (const [gpio, claims] of gpioClaims.entries()) {
      if (espFlashPins.has(gpio) && (board.id === 'esp32' || board.id === 'esp32_cam')) {
        items.push({
          id: `hw-esp32-flash-${gpio}`,
          domain: 'HARDWARE',
          severity: 'error',
          titleMs: `Pin Flash Dalaman ESP32 (GPIO ${gpio})`,
          titleEn: `ESP32 Internal SPI Flash Pin (GPIO ${gpio})`,
          detailMs: `GPIO ${gpio} bersambung terus ke memori SPI Flash dalaman ESP32 dan boleh menyebabkan boot crash (${claims.map((c) => c.compName).join(', ')}).`,
          detailEn: `GPIO ${gpio} is wired to ESP32 internal SPI flash and can cause boot failure (${claims.map((c) => c.compName).join(', ')}).`,
          pinOrRef: `board:${gpio}`,
        });
      }
      if (espInputOnly.has(gpio)) {
        const compUsingAsOut = claims.some((cl) => {
          const comp = circuit.components.find((c) => c.instanceId === cl.compId);
          const def = comp ? defById.get(comp.defId) : undefined;
          const pinDef = def?.pins.find((p) => p.name === cl.pinName);
          const pType = pinDef?.type.toUpperCase() ?? '';
          const isInputModule = def?.category === 'input' || def?.category === 'sensor';
          return !isInputModule && (pType === 'INPUT' || pType === 'PWM' || pType === 'BIDIRECTIONAL' || def?.category === 'output' || def?.category === 'actuator');
        });
        if (compUsingAsOut) {
          items.push({
            id: `hw-esp32-inputonly-${gpio}`,
            domain: 'HARDWARE',
            severity: 'error',
            titleMs: `GPIO ${gpio} ESP32 Input Sahaja`,
            titleEn: `ESP32 GPIO ${gpio} is Input-Only`,
            detailMs: `GPIO ${gpio} hanya menyokong input dan tidak boleh memacu output/PWM/Servo (${claims.map((c) => c.compName).join(', ')}).`,
            detailEn: `GPIO ${gpio} on ESP32 is input-only and cannot drive outputs/PWM/Servo (${claims.map((c) => c.compName).join(', ')}).`,
            pinOrRef: `board:${gpio}`,
          });
        }
      }
      if (espStrappingPins.has(gpio)) {
        items.push({
          id: `hw-esp32-strap-${gpio}`,
          domain: 'HARDWARE',
          severity: 'warning',
          titleMs: `Pin Strapping Boot ESP32 (GPIO ${gpio})`,
          titleEn: `ESP32 Boot Strapping Pin (GPIO ${gpio})`,
          detailMs: `GPIO ${gpio} mempengaruhi mod boot ESP32; pastikan litar luaran tidak menarik paras salah semasa reset.`,
          detailEn: `GPIO ${gpio} affects ESP32 boot mode; avoid holding strong pull states during reset.`,
          pinOrRef: `board:${gpio}`,
        });
      }
      if (usesWifi && espAdc2Pins.has(gpio)) {
        const hasAdcRead = new RegExp(`analogRead\\s*\\(\\s*(?:GPIO)?${gpio}\\b`).test(combinedSrc) ||
          claims.some((cl) => {
            const comp = circuit.components.find((c) => c.instanceId === cl.compId);
            const def = comp ? defById.get(comp.defId) : undefined;
            const pinDef = def?.pins.find((p) => p.name === cl.pinName);
            return pinDef?.type.toUpperCase() === 'ANALOG';
          });
        if (hasAdcRead) {
          items.push({
            id: `hw-esp32-adc2-wifi-${gpio}`,
            domain: 'HARDWARE',
            severity: 'error',
            titleMs: `Konflik ADC2 + Wi-Fi (GPIO ${gpio})`,
            titleEn: `ESP32 ADC2 + Wi-Fi Conflict (GPIO ${gpio})`,
            detailMs: `GPIO ${gpio} berada pada ADC2 yang tidak boleh digunakan untuk analogRead apabila Wi-Fi aktif. Guna pin ADC1 (GPIO 32–39).`,
            detailEn: `GPIO ${gpio} uses ADC2, which fails when Wi-Fi is active. Move analog input to ADC1 (GPIO 32–39).`,
            pinOrRef: `board:${gpio}`,
          });
        }
      }
    }

    // Also catch direct sketch code calls on ESP32 input-only pins (34,35,36,39) and ADC2+WiFi even without wires
    for (const m of combinedSrc.matchAll(
      /\b(?:pinMode\s*\(\s*(?:GPIO)?(\d{1,2})\s*,\s*OUTPUT|digitalWrite\s*\(\s*(?:GPIO)?(\d{1,2})\s*,|analogWrite\s*\(\s*(?:GPIO)?(\d{1,2})\s*,)/g
    )) {
      const gpio = m[1] || m[2] || m[3];
      if (!gpio || !espInputOnly.has(gpio)) continue;
      if (items.some((i) => i.id === `hw-esp32-inputonly-${gpio}`)) continue;
      items.push({
        id: `hw-esp32-inputonly-${gpio}`,
        domain: 'HARDWARE',
        severity: 'error',
        titleMs: `GPIO ${gpio} ESP32 Input Sahaja`,
        titleEn: `ESP32 GPIO ${gpio} is Input-Only`,
        detailMs: `Kod memanggil output pada GPIO ${gpio}, tetapi pin ini pada ESP32 hanya menyokong input.`,
        detailEn: `Code drives output on GPIO ${gpio}, which on ESP32 is strictly input-only.`,
        pinOrRef: `board:${gpio}`,
      });
    }

    if (usesWifi) {
      for (const m of combinedSrc.matchAll(/\banalogRead\s*\(\s*(?:GPIO)?(\d{1,2})\s*\)/g)) {
        const gpio = m[1];
        if (!gpio || !espAdc2Pins.has(gpio)) continue;
        if (items.some((i) => i.id === `hw-esp32-adc2-wifi-${gpio}`)) continue;
        items.push({
          id: `hw-esp32-adc2-wifi-${gpio}`,
          domain: 'HARDWARE',
          severity: 'error',
          titleMs: `Konflik ADC2 + Wi-Fi (GPIO ${gpio})`,
          titleEn: `ESP32 ADC2 + Wi-Fi Conflict (GPIO ${gpio})`,
          detailMs: `Kod membaca analogRead(GPIO ${gpio}) pada ADC2 semasa Wi-Fi aktif. Pindahkan ke ADC1 (GPIO 32–39).`,
          detailEn: `Code calls analogRead(${gpio}) on ADC2 while Wi-Fi is active. Move analog input to ADC1 (GPIO 32–39).`,
          pinOrRef: `board:${gpio}`,
        });
      }
    }
  } else if (board.family === 'avr') {
    const pwmSet = new Set(board.pwmPins);
    for (const m of combinedSrc.matchAll(/\banalogWrite\s*\(\s*(\d{1,2})\s*,/g)) {
      const pStr = m[1];
      if (!pwmSet.has(pStr)) {
        items.push({
          id: `hw-avr-nonpwm-${pStr}`,
          domain: 'HARDWARE',
          severity: 'warning',
          titleMs: `Pin ${pStr} Bukan PWM Perkakasan`,
          titleEn: `Pin ${pStr} Lacks Hardware PWM`,
          detailMs: `Pin ${pStr} pada ${board.name} bukan pin PWM (${board.pwmPins.join(', ')}); analogWrite akan jatuh ke HIGH/LOW sahaja.`,
          detailEn: `Pin ${pStr} on ${board.name} is not PWM-capable (${board.pwmPins.join(', ')}); analogWrite acts digital only.`,
          pinOrRef: `board:${pStr}`,
        });
      }
    }
  }

  // 2d. Real USB / OTG / COM Port, Driver & Core readiness
  if (hardware.missingDriverHints.length > 0) {
    items.push({
      id: 'hw-driver-missing',
      domain: 'HARDWARE',
      severity: 'error',
      titleMs: 'Pemacu USB-UART (Code 28) Tiada',
      titleEn: 'USB-UART Driver Missing (Code 28)',
      detailMs: hardware.missingDriverHints.join(' | '),
      detailEn: hardware.missingDriverHints.join(' | '),
    });
  }

  if (hardware.missingCore) {
    items.push({
      id: 'hw-core-missing',
      domain: 'HARDWARE',
      severity: 'error',
      titleMs: `Board Core Belum Dipasang (${hardware.missingCore})`,
      titleEn: `Board Core Not Installed (${hardware.missingCore})`,
      detailMs: `Pakej teras ${hardware.missingCore} diperlukan untuk membina firmware fizikal ${board.name}.`,
      detailEn: `Core package ${hardware.missingCore} is required to build physical firmware for ${board.name}.`,
    });
  }

  if (hardware.usbDevices.length === 0) {
    items.push({
      id: 'hw-no-usb',
      domain: 'HARDWARE',
      severity: 'warning',
      titleMs: 'Tiada Peranti USB / OTG Dikesan',
      titleEn: 'No Physical USB / OTG Device Connected',
      detailMs: hardware.usbSupported
        ? 'Sambungkan papan melalui kabel data USB atau OTG dan imbas port sebelum muat naik.'
        : 'Web Serial tiada pada persekitaran ini — gunakan aplikasi desktop (.exe) atau bridge tempatan untuk muat naik hardware.',
      detailEn: hardware.usbSupported
        ? 'Connect board via USB/OTG data cable and scan port before flashing.'
        : 'Web Serial unavailable here — use desktop app (.exe) or local bridge for physical upload.',
    });
  } else {
    if (detectedProfile && detectedProfile.boardId !== board.id && detectedProfile.confidence === 'high') {
      items.push({
        id: 'hw-board-port-mismatch',
        domain: 'HARDWARE',
        severity: 'warning',
        titleMs: `Papan Terkesan (${detectedProfile.boardName}) Berbeza Dengan Sasaran`,
        titleEn: `Detected Hardware (${detectedProfile.boardName}) Differs From Target`,
        detailMs: `Port ${detectedProfile.portPath || 'USB'} mengesan ${detectedProfile.boardName} (${detectedProfile.uploadProtocol}), manakala IDE diset kepada ${board.name}.`,
        detailEn: `Port ${detectedProfile.portPath || 'USB'} detected ${detectedProfile.boardName} (${detectedProfile.uploadProtocol}), while IDE is set to ${board.name}.`,
        boardIdSuggestion: detectedProfile.boardId,
      });
    } else {
      items.push({
        id: 'hw-usb-ready',
        domain: 'HARDWARE',
        severity: 'pass',
        titleMs: 'Port USB / Bootloader Hardware Sedia',
        titleEn: 'Hardware USB / Bootloader Port Ready',
        detailMs: detectedProfile
          ? `${detectedProfile.chipLabel} · ${detectedProfile.uploadProtocol} @ ${detectedProfile.recommendedBaud} baud`
          : `${hardware.usbDevices.length} peranti USB dikesan.`,
        detailEn: detectedProfile
          ? `${detectedProfile.chipLabel} · ${detectedProfile.uploadProtocol} @ ${detectedProfile.recommendedBaud} baud`
          : `${hardware.usbDevices.length} USB device(s) detected.`,
      });
    }
  }

  const hwItems = items.filter((i) => i.domain === 'HARDWARE');
  const simItems = items.filter((i) => i.domain === 'SIMULATOR');

  const hardwarePassCount = hwItems.filter((i) => i.severity === 'pass').length;
  const hardwareWarnCount = hwItems.filter((i) => i.severity === 'warning').length;
  const hardwareErrorCount = hwItems.filter((i) => i.severity === 'error').length;

  const simPassCount = simItems.filter((i) => i.severity === 'pass').length;
  const simWarnCount = simItems.filter((i) => i.severity === 'warning').length;
  const simErrorCount = simItems.filter((i) => i.severity === 'error').length;

  return {
    checkedAt: Date.now(),
    hardwareReady: hardwareErrorCount === 0 && compileResult.success,
    simulatorReady: simErrorCount === 0,
    hardwarePassCount,
    hardwareWarnCount,
    hardwareErrorCount,
    simPassCount,
    simWarnCount,
    simErrorCount,
    items,
  };
}
