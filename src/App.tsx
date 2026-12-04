import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  FolderOpen,
  Maximize2,
  PackagePlus,
  Play,
  Puzzle,
  Save,
  Settings,
  Usb,
  X,
} from 'lucide-react';
import boardsJson from './boards/boards.json';
import type { BoardDefinition } from './boards/types';
import { compileArduinoSketch, type CompileResult } from './build/compiler';
import { BUILTIN_COMPONENTS } from './comp/definitions';
import { evaluateComponentBehavior } from './comp/models';
import type { ComponentDefinition, PlacedComponent, WireConnection } from './comp/types';
import { CodeEditor } from './editor/CodeEditor';
import { HardwareUploadModal } from './hardware/HardwareUploadModal';
import { getTranslation, type LanguageCode } from './i18n';
import { DEFAULT_LIBRARIES, type ArduinoLibrary } from './libs/libraries';
import { SerialPanel } from './serial/SerialPanel';
import { BreadboardCanvas } from './sim/BreadboardCanvas';
import { Simulator3DViewport } from './sim3d/Simulator3DViewport';
import { ArduinoVM, type SerialOutputLine } from './sim/engine';
import { solveCircuitNetlist, type BoardPinElectricalState } from './sim/netlist';
import { BUILTIN_EXAMPLES, type BuiltInExample, type SketchFileTab } from './storage/examples';
import {
  exportSketchAsZip,
  loadRecentSketches,
  saveSketchToRecent,
  type SavedSketch,
} from './storage/sketchStorage';
import { ManagersModal, type ActiveModalType } from './ui/ManagersModal';

const BOARDS = boardsJson as BoardDefinition[];

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('ms');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [fontSize, setFontSize] = useState<number>(13);
  const [layoutMode, setLayoutMode] = useState<'tablet' | 'phone'>('tablet');
  const [simViewMode, setSimViewMode] = useState<'3d' | '2d'>('3d');
  const [buzzerAudio, setBuzzerAudio] = useState<boolean>(false);

  const t = useMemo(() => getTranslation(lang), [lang]);

  // Sync theme class on document.documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = lang;
  }, [theme, lang]);

  // Core IDE State (initialized with Blink example)
  const initialEx = BUILTIN_EXAMPLES[0];
  const [sketchId, setSketchId] = useState<string>('sketch_blink');
  const [sketchName, setSketchName] = useState<string>('Blink');
  const [selectedBoardId, setSelectedBoardId] = useState<string>(initialEx.boardId);
  const [files, setFiles] = useState<SketchFileTab[]>(initialEx.files);
  const [activeFileIndex, setActiveFileIndex] = useState<number>(0);

  const [definitions, setDefinitions] = useState<ComponentDefinition[]>(BUILTIN_COMPONENTS);
  const [components, setComponents] = useState<PlacedComponent[]>(initialEx.circuit.components);
  const [wires, setWires] = useState<WireConnection[]>(initialEx.circuit.wires);

  const [libraries, setLibraries] = useState<ArduinoLibrary[]>(DEFAULT_LIBRARIES);
  const [recentSketches, setRecentSketches] = useState<SavedSketch[]>(() => loadRecentSketches());
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [hasUnsaved, setHasUnsaved] = useState<boolean>(false);

  // Compile & Simulator State
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [jumpToLine, setJumpToLine] = useState<{ line: number; token: number } | null>(null);
  const [simRunning, setSimRunning] = useState<boolean>(false);
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const [simTimeMs, setSimTimeMs] = useState<number>(0);
  const [activeSimLine, setActiveSimLine] = useState<number | null>(null);
  const [pinStates, setPinStates] = useState<Record<string, BoardPinElectricalState>>({});

  // Serial Monitor & Plotter State
  const [serialLines, setSerialLines] = useState<SerialOutputLine[]>([]);
  const [baudRate, setBaudRate] = useState<number>(9600);
  const [serialTab, setSerialTab] = useState<'monitor' | 'plotter' | 'compile'>('monitor');

  // Navigation / Responsive Landscape Split / Modals
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);
  const [showHardwareUpload, setShowHardwareUpload] = useState<boolean>(false);
  const [serialCollapsed, setSerialCollapsed] = useState<boolean>(false);
  const [splitPct, setSplitPct] = useState<number>(36); // Coding left 36%, Simulator right 64%
  const [isPortraitPhone, setIsPortraitPhone] = useState<boolean>(false);
  const [landscapeHintDismissed, setLandscapeHintDismissed] = useState<boolean>(false);
  const workspaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const checkOrient = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitPhone(w < h && w < 560);
    };
    checkOrient();
    window.addEventListener('resize', checkOrient);
    window.addEventListener('orientationchange', checkOrient);
    return () => {
      window.removeEventListener('resize', checkOrient);
      window.removeEventListener('orientationchange', checkOrient);
    };
  }, []);

  useEffect(() => {
    setSplitPct(layoutMode === 'phone' ? 33 : 36);
  }, [layoutMode]);

  const selectedBoard = useMemo(
    () => BOARDS.find((b) => b.id === selectedBoardId) || BOARDS[0],
    [selectedBoardId]
  );

  // Refs for real-time 60fps simulation loop
  const vmRef = useRef<ArduinoVM | null>(null);
  const serialRxQueueRef = useRef<number[]>([]);
  const serialCounterRef = useRef<number>(1);
  const partialLineIdRef = useRef<number | null>(null);
  const componentsRef = useRef<PlacedComponent[]>(components);
  const wiresRef = useRef<WireConnection[]>(wires);
  const defsRef = useRef<ComponentDefinition[]>(definitions);
  const boardRef = useRef<BoardDefinition>(selectedBoard);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);

  useEffect(() => {
    componentsRef.current = components;
  }, [components]);
  useEffect(() => {
    wiresRef.current = wires;
  }, [wires]);
  useEffect(() => {
    defsRef.current = definitions;
  }, [definitions]);
  useEffect(() => {
    boardRef.current = selectedBoard;
  }, [selectedBoard]);

  // Solve electrical netlist reactively when circuit or pinStates change
  const netlist = useMemo(
    () => solveCircuitNetlist(selectedBoard, components, definitions, wires, pinStates),
    [selectedBoard, components, definitions, wires, pinStates]
  );

  // Auto-save every 30 seconds
  const saveCurrentSketch = useCallback(
    (customName?: string) => {
      const targetName = customName || sketchName;
      const saved: SavedSketch = {
        id: customName ? `sketch_${Date.now()}` : sketchId,
        name: targetName,
        boardId: selectedBoardId,
        updatedAt: Date.now(),
        files,
        circuit: { components, wires },
      };
      if (customName) {
        setSketchId(saved.id);
        setSketchName(targetName);
      }
      const nextRecent = saveSketchToRecent(saved);
      setRecentSketches(nextRecent);
      setLastSavedAt(Date.now());
      setHasUnsaved(false);
    },
    [sketchId, sketchName, selectedBoardId, files, components, wires]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      if (hasUnsaved) {
        saveCurrentSketch();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [hasUnsaved, saveCurrentSketch]);

  // Compile Sketch (Verify)
  const handleVerify = useCallback((): CompileResult => {
    const res = compileArduinoSketch(files, selectedBoard, libraries);
    setCompileResult(res);
    if (!res.success) {
      setSerialTab('compile');
      setSerialCollapsed(false);
    }
    return res;
  }, [files, selectedBoard, libraries]);

  // Run in Simulator
  const handleRunSimulator = useCallback(() => {
    if (simRunning && simPaused && vmRef.current) {
      vmRef.current.paused = false;
      setSimPaused(false);
      return;
    }

    const res = handleVerify();
    if (!res.success || !res.ast) return;

    setSerialLines([]);
    partialLineIdRef.current = null;
    serialRxQueueRef.current = [];

    const vm = new ArduinoVM(res.ast, res.defines, {
      board: boardRef.current,
      getNetlist: () =>
        solveCircuitNetlist(
          boardRef.current,
          componentsRef.current,
          defsRef.current,
          wiresRef.current,
          vm.pinStates
        ),
      getComponents: () => componentsRef.current,
      onSerialPrint: (chunk, isNewline) => {
        if (!isNewline) {
          setSerialLines((prev) => {
            if (partialLineIdRef.current !== null) {
              return prev.map((l) =>
                l.id === partialLineIdRef.current ? { ...l, text: l.text + chunk } : l
              );
            }
            const id = serialCounterRef.current++;
            partialLineIdRef.current = id;
            return [...prev.slice(-200), { id, text: chunk, timestampMs: vm.simTimeMs }];
          });
        } else {
          setSerialLines((prev) => {
            if (partialLineIdRef.current !== null) {
              const targetId = partialLineIdRef.current;
              partialLineIdRef.current = null;
              return prev.map((l) => (l.id === targetId ? { ...l, text: chunk } : l));
            }
            const id = serialCounterRef.current++;
            return [...prev.slice(-200), { id, text: chunk, timestampMs: vm.simTimeMs }];
          });
        }
      },
      serialAvailable: () => serialRxQueueRef.current.length,
      consumeSerialByte: () =>
        serialRxQueueRef.current.length > 0 ? serialRxQueueRef.current.shift()! : -1,
    });

    vm.running = true;
    vm.paused = false;
    vmRef.current = vm;
    setSimRunning(true);
    setSimPaused(false);
    setSimTimeMs(0);
    setPinStates({});
    if (serialTab === 'compile') setSerialTab('monitor');
  }, [handleVerify, simRunning, simPaused, serialTab]);

  const stopAudio = useCallback(() => {
    if (oscRef.current) {
      try {
        oscRef.current.stop();
        oscRef.current.disconnect();
      } catch {
        // ignore
      }
      oscRef.current = null;
    }
  }, []);

  const handleStopSim = useCallback(() => {
    if (vmRef.current) {
      vmRef.current.running = false;
      vmRef.current.paused = false;
    }
    setSimRunning(false);
    setSimPaused(false);
    setActiveSimLine(null);
    setPinStates({});
    stopAudio();
  }, [stopAudio]);

  const handlePauseSim = useCallback(() => {
    if (vmRef.current) {
      vmRef.current.paused = true;
    }
    setSimPaused(true);
    stopAudio();
  }, [stopAudio]);

  const handleStepSim = useCallback(() => {
    if (!vmRef.current) {
      handleRunSimulator();
      const created = vmRef.current as ArduinoVM | null;
      if (created) {
        created.paused = true;
        setSimPaused(true);
      }
      return;
    }
    vmRef.current.paused = true;
    setSimPaused(true);
    vmRef.current.stepOnce();
  }, [handleRunSimulator]);

  const handleResetSim = useCallback(() => {
    handleStopSim();
    setSimTimeMs(0);
    setSerialLines([]);
    setComponents((prev) =>
      prev.map((c) => ({
        ...c,
        runtimeState: {
          ...c.runtimeState,
          brightness: 0,
          rgb: [0, 0, 0],
          rpm: 0,
          relayClosed: false,
          buzzerOn: false,
          lcdLines: ['', ''],
          oledLines: [],
          sevenSegBits: 0,
        },
      }))
    );
  }, [handleStopSim]);

  // Real-time Animation & Circuit Evaluation Loop (throttled React state commits to prevent 60fps mobile lag)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSyncTs = 0;
    let lastSimTimeSyncTs = 0;
    let lastLine = -1;
    let lastPinSig = '';

    const statesEqual = (
      a: PlacedComponent['runtimeState'] | undefined,
      b: PlacedComponent['runtimeState'] | undefined
    ): boolean => {
      if (a === b) return true;
      if (!a || !b) return false;
      return (
        a.brightness === b.brightness &&
        a.angleDeg === b.angleDeg &&
        a.rpm === b.rpm &&
        a.relayClosed === b.relayClosed &&
        a.buzzerOn === b.buzzerOn &&
        a.buzzerFreq === b.buzzerFreq &&
        a.sevenSegBits === b.sevenSegBits &&
        a.lcdBacklight === b.lcdBacklight &&
        a.rgb?.[0] === b.rgb?.[0] &&
        a.rgb?.[1] === b.rgb?.[1] &&
        a.rgb?.[2] === b.rgb?.[2] &&
        a.lcdLines?.[0] === b.lcdLines?.[0] &&
        a.lcdLines?.[1] === b.lcdLines?.[1] &&
        (a.oledLines?.length || 0) === (b.oledLines?.length || 0) &&
        (a.oledLines?.join('|') || '') === (b.oledLines?.join('|') || '')
      );
    };

    const frame = (now: number) => {
      const dt = Math.min(50, now - lastTs);
      lastTs = now;

      const vm = vmRef.current;
      if (vm && simRunning && !simPaused) {
        vm.tick(dt * simSpeed);

        if (now - lastSimTimeSyncTs >= 100) {
          lastSimTimeSyncTs = now;
          setSimTimeMs(vm.simTimeMs);
        }

        if (vm.currentLine !== lastLine) {
          lastLine = vm.currentLine;
          setActiveSimLine(vm.currentLine);
        }

        // Build compact pin state signature to avoid redundant React reconciliations
        let pinSig = '';
        for (const k in vm.pinStates) {
          const ps = vm.pinStates[k];
          pinSig += `${k}:${ps.mode}:${ps.digitalOut}:${ps.pwmDuty.toFixed(2)};`;
        }
        const pinsChanged = pinSig !== lastPinSig;

        if (pinsChanged || now - lastUiSyncTs >= 45) {
          lastUiSyncTs = now;
          if (pinsChanged) {
            lastPinSig = pinSig;
            setPinStates({ ...vm.pinStates });
          }

          const solved = solveCircuitNetlist(
            boardRef.current,
            componentsRef.current,
            defsRef.current,
            wiresRef.current,
            vm.pinStates
          );

          let activeBuzzerFreq = 0;
          let anyCompChanged = false;
          const nextComps = componentsRef.current.map((comp) => {
            const def = defsRef.current.find((d) => d.id === comp.defId);
            if (!def) return comp;
            const nextState = evaluateComponentBehavior(comp, def, {
              getPinVoltage: solved.getPinVoltage,
              getPinPwm: solved.getPinPwm,
              isConnectedToGnd: solved.isCompPinConnectedToGnd,
              isConnectedToVcc: solved.isCompPinConnectedToVcc,
              boardVoltage: boardRef.current.voltage,
              servoAnglesByPin: vm.servoAnglesByPin,
              lcdI2cState: vm.lcdI2cState,
              lcdParallelState: vm.lcdParallelState,
              oledLines: vm.oledLines,
              buzzerStateByPin: vm.buzzerStateByPin,
              getBoardPinForCompPin: solved.getBoardPinForCompPin,
            });
            if (nextState.buzzerOn && nextState.buzzerFreq) {
              activeBuzzerFreq = nextState.buzzerFreq;
            }
            if (!statesEqual(comp.runtimeState, nextState)) {
              anyCompChanged = true;
              return { ...comp, runtimeState: nextState };
            }
            return comp;
          });

          if (anyCompChanged) {
            componentsRef.current = nextComps;
            setComponents(nextComps);
          }

          // Optional Web Audio Buzzer Output
          if (buzzerAudio && activeBuzzerFreq > 0) {
            try {
              if (!audioCtxRef.current) {
                audioCtxRef.current = new AudioContext();
              }
              if (!oscRef.current && audioCtxRef.current) {
                const osc = audioCtxRef.current.createOscillator();
                const gain = audioCtxRef.current.createGain();
                gain.gain.value = 0.04;
                osc.type = 'square';
                osc.frequency.value = activeBuzzerFreq;
                osc.connect(gain);
                gain.connect(audioCtxRef.current.destination);
                osc.start();
                oscRef.current = osc;
              } else if (oscRef.current) {
                oscRef.current.frequency.value = activeBuzzerFreq;
              }
            } catch {
              // ignore Web Audio block
            }
          } else {
            stopAudio();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      stopAudio();
    };
  }, [simRunning, simPaused, simSpeed, buzzerAudio, stopAudio]);

  // Handlers for Editor & Sketch
  const handleCodeChange = (idx: number, nextCode: string) => {
    setFiles((prev) => prev.map((f, i) => (i === idx ? { ...f, content: nextCode } : f)));
    setHasUnsaved(true);
  };

  const handleAddFileTab = (name: string) => {
    if (files.some((f) => f.name === name)) return;
    const next = [...files, { name, content: `// ${name}\n` }];
    setFiles(next);
    setActiveFileIndex(next.length - 1);
    setHasUnsaved(true);
  };

  const handleDeleteFileTab = (idx: number) => {
    if (files[idx]?.name.endsWith('.ino')) return;
    const next = files.filter((_, i) => i !== idx);
    setFiles(next);
    setActiveFileIndex(Math.max(0, idx - 1));
    setHasUnsaved(true);
  };

  const handleLoadExample = (ex: BuiltInExample) => {
    handleStopSim();
    setSketchId(`ex_${ex.id}`);
    setSketchName(ex.id);
    setSelectedBoardId(ex.boardId);
    setFiles(ex.files.map((f) => ({ ...f })));
    setActiveFileIndex(0);
    setComponents(ex.circuit.components.map((c) => ({ ...c, runtimeState: { ...c.runtimeState } })));
    setWires(ex.circuit.wires.map((w) => ({ ...w })));
    setCompileResult(null);
    setSerialLines([]);
    setHasUnsaved(false);
  };

  const handleLoadRecent = (sk: SavedSketch) => {
    handleStopSim();
    setSketchId(sk.id);
    setSketchName(sk.name);
    setSelectedBoardId(sk.boardId);
    setFiles(sk.files);
    setActiveFileIndex(0);
    setComponents(sk.circuit.components);
    setWires(sk.circuit.wires);
    setCompileResult(null);
    setSerialLines([]);
    setHasUnsaved(false);
  };

  const handleCreateNewSketch = (name: string) => {
    handleStopSim();
    setSketchId(`sketch_${Date.now()}`);
    setSketchName(name);
    setFiles([
      {
        name: `${name.replace(/\s+/g, '')}.ino`,
        content: `void setup() {\n  pinMode(LED_BUILTIN, OUTPUT);\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  digitalWrite(LED_BUILTIN, HIGH);\n  delay(500);\n  digitalWrite(LED_BUILTIN, LOW);\n  delay(500);\n}\n`,
      },
    ]);
    setActiveFileIndex(0);
    setComponents([]);
    setWires([]);
    setCompileResult(null);
    setSerialLines([]);
    setHasUnsaved(true);
  };

  // Component & Wire Circuit Handlers
  const handleAddComponent = (defId: string, x = 390, y = 210) => {
    const def = definitions.find((d) => d.id === defId);
    if (!def) return;
    const jitter = (components.length % 5) * 18;
    const nextComp: PlacedComponent = {
      instanceId: `comp_${Date.now().toString(36)}_${components.length + 1}`,
      defId,
      x: x + jitter,
      y: y + jitter,
      rotation: 0,
      params: { ...def.params },
      runtimeState: {
        knobPct: Number(def.params.knobPct ?? 50),
        lightPct: Number(def.params.lightPct ?? 60),
        distanceCm: Number(def.params.distanceCm ?? 42),
        temperatureC: Number(def.params.temperatureC ?? 28),
        humidityPct: Number(def.params.humidityPct ?? 65),
        angleDeg: 90,
      },
    };
    setComponents((prev) => [...prev, nextComp]);
    setHasUnsaved(true);
  };

  const handleMoveComponent = (instanceId: string, x: number, y: number) => {
    setComponents((prev) => prev.map((c) => (c.instanceId === instanceId ? { ...c, x, y } : c)));
  };

  const handleRotateComponent = (instanceId: string) => {
    setComponents((prev) =>
      prev.map((c) =>
        c.instanceId === instanceId ? { ...c, rotation: (c.rotation + 90) % 360 } : c
      )
    );
  };

  const handleRemoveComponent = (instanceId: string) => {
    setComponents((prev) => prev.filter((c) => c.instanceId !== instanceId));
    setWires((prev) =>
      prev.filter(
        (w) => !w.fromRef.startsWith(`${instanceId}:`) && !w.toRef.startsWith(`${instanceId}:`)
      )
    );
  };

  const handleUpdateComponentParams = (
    instanceId: string,
    params: Record<string, string | number | boolean>
  ) => {
    setComponents((prev) =>
      prev.map((c) =>
        c.instanceId === instanceId ? { ...c, params: { ...c.params, ...params } } : c
      )
    );
  };

  const handleUpdateComponentRuntime = (
    instanceId: string,
    patch: Partial<PlacedComponent['runtimeState']>
  ) => {
    setComponents((prev) =>
      prev.map((c) =>
        c.instanceId === instanceId
          ? { ...c, runtimeState: { ...c.runtimeState, ...patch } }
          : c
      )
    );
  };

  const handleAddWire = (fromRef: string, toRef: string, color: string) => {
    setWires((prev) => [
      ...prev,
      { id: `wire_${Date.now().toString(36)}_${prev.length}`, fromRef, toRef, color },
    ]);
    setHasUnsaved(true);
  };

  const handleInstallLibByHeader = (header: string) => {
    setLibraries((prev) =>
      prev.map((l) =>
        l.headers.some((h) => h.toLowerCase() === header.toLowerCase())
          ? { ...l, installed: true }
          : l
      )
    );
  };

  const handleEnterLandscape = async () => {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen();
      }
      const orient = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
      await orient?.lock?.('landscape');
    } catch {
      // Browser may restrict orientation lock outside PWA/fullscreen; keep split active
    }
  };

  const handleSplitterPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = workspaceRef.current;
    if (!container) return;

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      // Keep simulator strictly larger (55% - 75%) than coding (25% - 45%)
      setSplitPct(Math.max(25, Math.min(44, Math.round(pct))));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Unified Compact Single-Row Top Bar (Fits short landscape Android & phone screens) */}
      <header className="h-10 sm:h-11 shrink-0 flex items-center justify-between gap-2 px-2 sm:px-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
        {/* Left: Brand + Active Sketch + Active Board */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {t.appName}
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => setActiveModal('sketches')}
            className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-slate-100 dark:bg-slate-800/80 hover:text-teal-600 text-[11px] font-medium max-w-[100px] sm:max-w-[150px]"
            title={t.nav.sketches}
          >
            <FolderOpen className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">{sketchName}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('boards')}
            className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-slate-100 dark:bg-slate-800/80 hover:text-teal-600 text-[11px] font-mono max-w-[110px] sm:max-w-[170px]"
            title={t.nav.boards}
          >
            <Cpu className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="truncate">{selectedBoard.name}</span>
          </button>
          <span className="hidden xl:inline text-[11px] text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
            {lastSavedAt && !hasUnsaved ? t.editor.autoSaved : hasUnsaved ? t.editor.unsaved : ''}
          </span>
        </div>

        {/* Right: Compile, Real Board Upload, Run Simulator, Landscape & Managers */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const res = handleVerify();
              if (res.success) {
                setSerialTab('compile');
                setSerialCollapsed(false);
              }
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[11px] font-medium whitespace-nowrap"
            title={t.actions.verify}
          >
            <Check className="w-3 h-3 text-emerald-500" />
            <span>{t.actions.verify}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHardwareUpload(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-medium whitespace-nowrap transition-colors"
            title="Kompil & Muat Naik ke Board Arduino Asli (USB OTG)"
          >
            <Usb className="w-3 h-3" />
            <span>{t.actions.uploadBoard}</span>
          </button>

          <button
            type="button"
            onClick={handleRunSimulator}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold whitespace-nowrap transition-colors"
          >
            <Play className="w-3 h-3" />
            <span>{t.actions.runSim}</span>
          </button>

          <button
            type="button"
            onClick={handleEnterLandscape}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[11px] font-medium whitespace-nowrap"
            title="Skrin Penuh & Kunci Landskap"
          >
            <Maximize2 className="w-3 h-3 text-teal-600 dark:text-teal-400" />
            <span className="hidden md:inline">{t.actions.fullscreenLandscape}</span>
          </button>

          <button
            type="button"
            onClick={() => saveCurrentSketch()}
            className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
            title={t.actions.save}
          >
            <Save className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('libraries')}
            className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
            title={t.nav.libraries}
          >
            <PackagePlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('plugins')}
            className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
            title={t.nav.plugins}
          >
            <Puzzle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('settings')}
            className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
            title={t.nav.settings}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Non-blocking Portrait Orientation Helper Strip (keeps side-by-side coding-left + simulator-right active) */}
      {isPortraitPhone && !landscapeHintDismissed && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1 bg-teal-600/15 border-b border-teal-500/30 text-[11px] text-teal-800 dark:text-teal-200">
          <span className="truncate">
            {lang === 'ms'
              ? 'Putar telefon ke mod landskap untuk paparan lebih luas.'
              : 'Rotate phone to landscape for wider workspace.'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleEnterLandscape}
              className="px-2 py-0.5 rounded bg-teal-600 text-white font-medium whitespace-nowrap"
            >
              {t.actions.fullscreenLandscape}
            </button>
            <button
              type="button"
              onClick={() => setLandscapeHintDismissed(true)}
              className="p-0.5 hover:opacity-70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Landscape Split Workspace: Coding Left (36% default) | Simulator Right (64% default — always larger) */}
      <main
        ref={workspaceRef}
        className="flex-1 min-h-0 flex flex-row overflow-hidden p-1 sm:p-2 gap-0"
      >
        {/* Left Column: Coding Editor + Collapsible Serial / Compiler Console */}
        <div
          style={{ width: `${splitPct}%` }}
          className="shrink-0 min-w-[140px] sm:min-w-[210px] flex flex-col gap-1 sm:gap-1.5 min-h-0 pr-0.5"
        >
          <div className={serialCollapsed ? 'flex-1 min-h-0' : 'flex-[3] min-h-0'}>
            <CodeEditor
              files={files}
              activeFileIndex={activeFileIndex}
              onSelectFile={setActiveFileIndex}
              onChangeCode={handleCodeChange}
              onAddFile={handleAddFileTab}
              onDeleteFile={handleDeleteFileTab}
              errors={compileResult?.errors || []}
              jumpToLine={jumpToLine}
              activeSimLine={simRunning ? activeSimLine : null}
              fontSize={fontSize}
              t={t}
            />
          </div>

          <div className={serialCollapsed ? 'shrink-0' : 'flex-[2] min-h-0'}>
            <SerialPanel
              serialLines={serialLines}
              compileResult={compileResult}
              baudRate={baudRate}
              onChangeBaudRate={setBaudRate}
              onSendSerial={(txt) => {
                for (let i = 0; i < txt.length; i++) {
                  serialRxQueueRef.current.push(txt.charCodeAt(i));
                }
              }}
              onHardwareSerialLine={(line) => {
                const id = serialCounterRef.current++;
                setSerialLines((prev) => [
                  ...prev.slice(-200),
                  { id, text: line, timestampMs: Date.now() },
                ]);
              }}
              onClearSerial={() => {
                setSerialLines([]);
                partialLineIdRef.current = null;
              }}
              onJumpToLine={(line) => {
                setJumpToLine({ line, token: Date.now() });
              }}
              onInstallMissingLib={handleInstallLibByHeader}
              onOpenHardwareUpload={() => setShowHardwareUpload(true)}
              collapsed={serialCollapsed}
              onToggleCollapse={() => setSerialCollapsed((c) => !c)}
              activeTab={serialTab}
              onChangeTab={setSerialTab}
              t={t}
            />
          </div>
        </div>

        {/* Draggable Horizontal Splitter (Simulator always stays larger than Coding) */}
        <div
          onPointerDown={handleSplitterPointerDown}
          className="w-2 sm:w-2.5 shrink-0 cursor-col-resize touch-none flex items-center justify-center group select-none"
          title="Seret untuk laras saiz Coding / Simulator"
        >
          <div className="w-0.5 h-10 rounded-full bg-slate-300 dark:bg-slate-700 group-hover:bg-teal-500 transition-colors" />
        </div>

        {/* Right Column: Larger 3D / 2D Circuit Simulator (64% default) */}
        <div className="flex-1 min-w-0 min-h-0 pl-0.5 flex flex-col">
          {simViewMode === '3d' ? (
            <Simulator3DViewport
              board={selectedBoard}
              definitions={definitions}
              components={components}
              wires={wires}
              pinStates={pinStates}
              netlist={netlist}
              simRunning={simRunning}
              simPaused={simPaused}
              simSpeed={simSpeed}
              simTimeMs={simTimeMs}
              onRunSim={handleRunSimulator}
              onPauseSim={handlePauseSim}
              onStopSim={handleStopSim}
              onStepSim={handleStepSim}
              onResetSim={handleResetSim}
              onChangeSpeed={setSimSpeed}
              onUpdateComponentRuntime={handleUpdateComponentRuntime}
              onSwitchTo2D={() => setSimViewMode('2d')}
              lang={lang}
              t={t}
            />
          ) : (
            <BreadboardCanvas
              board={selectedBoard}
              definitions={definitions}
              components={components}
              wires={wires}
              pinStates={pinStates}
              netlist={netlist}
              simRunning={simRunning}
              simPaused={simPaused}
              simSpeed={simSpeed}
              simTimeMs={simTimeMs}
              onRunSim={handleRunSimulator}
              onPauseSim={handlePauseSim}
              onStopSim={handleStopSim}
              onStepSim={handleStepSim}
              onResetSim={handleResetSim}
              onChangeSpeed={setSimSpeed}
              onAddComponent={handleAddComponent}
              onMoveComponent={handleMoveComponent}
              onRotateComponent={handleRotateComponent}
              onRemoveComponent={handleRemoveComponent}
              onUpdateComponentParams={handleUpdateComponentParams}
              onUpdateComponentRuntime={handleUpdateComponentRuntime}
              onAddWire={handleAddWire}
              onRemoveWire={(id) => setWires((prev) => prev.filter((w) => w.id !== id))}
              onClearWires={() => setWires([])}
              onSwitchTo3D={() => setSimViewMode('3d')}
              lang={lang}
              t={t}
            />
          )}
        </div>
      </main>

      {/* Real Hardware Compile & Upload Modal (USB OTG STK500v1 / ESP / UF2 / arduino-cli) */}
      <HardwareUploadModal
        open={showHardwareUpload}
        onClose={() => setShowHardwareUpload(false)}
        board={selectedBoard}
        files={files}
        sketchName={sketchName}
        onVerifyLocal={handleVerify}
        lang={lang}
      />

      {/* Modals for Boards, Libraries, Sketches, Plugins & Settings */}
      <ManagersModal
        modal={activeModal}
        onClose={() => setActiveModal(null)}
        boards={BOARDS}
        selectedBoard={selectedBoard}
        onSelectBoard={(id) => {
          handleStopSim();
          setSelectedBoardId(id);
        }}
        libraries={libraries}
        onToggleInstallLib={(id) =>
          setLibraries((prev) =>
            prev.map((l) => (l.id === id && !l.builtIn ? { ...l, installed: !l.installed } : l))
          )
        }
        onUpdateLib={(id) =>
          setLibraries((prev) =>
            prev.map((l) => (l.id === id ? { ...l, version: l.latestVersion } : l))
          )
        }
        onAddZipLib={(lib) => setLibraries((prev) => [lib, ...prev])}
        activeSketchCode={files.map((f) => f.content).join('\n')}
        examples={BUILTIN_EXAMPLES}
        recentSketches={recentSketches}
        sketchName={sketchName}
        onLoadExample={handleLoadExample}
        onLoadRecent={handleLoadRecent}
        onCreateNewSketch={handleCreateNewSketch}
        onSaveAsSketch={(name) => saveCurrentSketch(name)}
        onExportZip={() => exportSketchAsZip(sketchName, selectedBoardId, files, { components, wires })}
        onRegisterPlugin={(def) =>
          setDefinitions((prev) => {
            const filtered = prev.filter((d) => d.id !== def.id);
            return [def, ...filtered];
          })
        }
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onChangeTheme={setTheme}
        fontSize={fontSize}
        onChangeFontSize={setFontSize}
        layoutMode={layoutMode}
        onChangeLayoutMode={setLayoutMode}
        buzzerAudio={buzzerAudio}
        onChangeBuzzerAudio={setBuzzerAudio}
        t={t}
      />
    </div>
  );
}
