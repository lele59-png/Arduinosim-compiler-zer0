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

  // 1e. Library Simulation Readiness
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
