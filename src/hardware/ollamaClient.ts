import type {
  BoardDefinition,
  CompileResult,
  PlacedComponent,
  SerialLogLine,
  SketchFileTab,
  WireConnection,
} from '../types/models';

export const PREBUNDLED_OLLAMA_MODELS = ['qwen2.5-coder:1.5b', 'qwen2.5-coder:0.5b'] as const;

export const DEFAULT_OLLAMA_7B_MODEL = 'qwen2.5-coder:7b';
export const AUTO_INSTALL_OLLAMA_MODELS = [
  DEFAULT_OLLAMA_7B_MODEL,
  'qwen3:4b',
  'qwen3:8b',
] as const;

export const DEFAULT_OLLAMA_MODEL = PREBUNDLED_OLLAMA_MODELS[0];
export const FAST_OLLAMA_MODEL = 'qwen2.5-coder:0.5b';
export const STORAGE_OLLAMA_MODEL_PINNED_KEY = 'arduinosim_ollama_model_pinned_v1';

export function isPrebundledOllamaModel(modelName: string): boolean {
  return (PREBUNDLED_OLLAMA_MODELS as readonly string[]).includes(modelName);
}

export function isManualOllamaModelPinned(): boolean {
  try {
    return localStorage.getItem(STORAGE_OLLAMA_MODEL_PINNED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setManualOllamaModelPinned(pinned: boolean): void {
  try {
    if (pinned) {
      localStorage.setItem(STORAGE_OLLAMA_MODEL_PINNED_KEY, 'true');
    } else {
      localStorage.removeItem(STORAGE_OLLAMA_MODEL_PINNED_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export interface OllamaModelInfo {
  name: string;
  size: number;
  modifiedAt: string;
}

export interface OllamaStatus {
  isElectron: boolean;
  enabled?: boolean;
  installed: boolean;
  running: boolean;
  binPath: string | null;
  bundledModelsDir?: string | null;
  bundledModelReady?: boolean;
  bundledModels?: string[];
  version: string | null;
  host: string;
  defaultModel?: string;
  priorityModel?: string;
  has7bModel?: boolean;
  autoInstallingModel?: string | null;
  autoInstallPct?: number | null;
  models: OllamaModelInfo[];
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OllamaRamGpuConfig {
  numCtx: number;
  numGpu: number; // -1 = Auto GPU/CPU, 0 = CPU Only, >0 = GPU layers
  numThread: number; // 0 = Auto CPU threads
  lowVram: boolean;
  numBatch: number;
  maxLoadedModels: number;
}

export const DEFAULT_OLLAMA_RAM_GPU_CONFIG: OllamaRamGpuConfig = {
  numCtx: 4096,
  numGpu: -1,
  numThread: 0,
  lowVram: false,
  numBatch: 256,
  maxLoadedModels: 1,
};

export const OLLAMA_RAM_GPU_PRESETS: Array<{
  id: 'low_ram' | 'balanced' | 'high_gpu';
  labelMs: string;
  labelEn: string;
  descMs: string;
  descEn: string;
  config: OllamaRamGpuConfig;
}> = [
  {
    id: 'low_ram',
    labelMs: 'Jimat RAM (4 GB / CPU)',
    labelEn: 'Low RAM (4 GB / CPU)',
    descMs: 'Konteks 2048, CPU sahaja (num_gpu=0), Low VRAM aktif.',
    descEn: '2048 context, CPU-only (num_gpu=0), Low VRAM enabled.',
    config: {
      numCtx: 2048,
      numGpu: 0,
      numThread: 4,
      lowVram: true,
      numBatch: 128,
      maxLoadedModels: 1,
    },
  },
  {
    id: 'balanced',
    labelMs: 'Seimbang (8 GB RAM)',
    labelEn: 'Balanced (8 GB RAM)',
    descMs: 'Konteks 4096, GPU/CPU automatik, batch 256.',
    descEn: '4096 context, automatic GPU/CPU split, batch 256.',
    config: { ...DEFAULT_OLLAMA_RAM_GPU_CONFIG },
  },
  {
    id: 'high_gpu',
    labelMs: 'Prestasi Tinggi (GPU / 12+ GB)',
    labelEn: 'High Performance (GPU / 12+ GB)',
    descMs: 'Konteks 8192, muat penuh lapisan ke GPU (num_gpu=99).',
    descEn: '8192 context, full GPU offload (num_gpu=99).',
    config: {
      numCtx: 8192,
      numGpu: 99,
      numThread: 0,
      lowVram: false,
      numBatch: 512,
      maxLoadedModels: 1,
    },
  },
];

const STORAGE_OLLAMA_RAM_GPU_KEY = 'arduinosim_ollama_ram_gpu_v1';

export function loadSavedOllamaRamGpuConfig(): OllamaRamGpuConfig {
  try {
    const raw = localStorage.getItem(STORAGE_OLLAMA_RAM_GPU_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        numCtx: Number(parsed?.numCtx) || DEFAULT_OLLAMA_RAM_GPU_CONFIG.numCtx,
        numGpu: typeof parsed?.numGpu === 'number' ? parsed.numGpu : DEFAULT_OLLAMA_RAM_GPU_CONFIG.numGpu,
        numThread: typeof parsed?.numThread === 'number' ? parsed.numThread : DEFAULT_OLLAMA_RAM_GPU_CONFIG.numThread,
        lowVram: Boolean(parsed?.lowVram),
        numBatch: Number(parsed?.numBatch) || DEFAULT_OLLAMA_RAM_GPU_CONFIG.numBatch,
        maxLoadedModels: Number(parsed?.maxLoadedModels) || DEFAULT_OLLAMA_RAM_GPU_CONFIG.maxLoadedModels,
      };
    }
  } catch {
    // ignore invalid localStorage entry
  }
  return { ...DEFAULT_OLLAMA_RAM_GPU_CONFIG };
}

export function saveOllamaRamGpuConfigLocal(cfg: OllamaRamGpuConfig): void {
  try {
    localStorage.setItem(STORAGE_OLLAMA_RAM_GPU_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export interface ElectronOllamaBridge {
  isElectron?: boolean;
  getStatus: () => Promise<OllamaStatus>;
  getSettings?: () => Promise<{ ok: boolean; enabled?: boolean; ramGpu?: OllamaRamGpuConfig }>;
  saveSettings?: (payload: {
    ramGpu: OllamaRamGpuConfig;
    restartIfRunning?: boolean;
  }) => Promise<{ ok: boolean; enabled?: boolean; ramGpu?: OllamaRamGpuConfig; status?: OllamaStatus }>;
  startServer: () => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
  stopServer: () => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
  setEnabled: (enabled: boolean) => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
  install: () => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
  pullModel: (payload: {
    model: string;
  }) => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
  ensureReady: (payload?: {
    model?: string;
  }) => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
  deleteModel: (payload: {
    model: string;
  }) => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
  chat: (payload: {
    requestId: string;
    model: string;
    messages: OllamaChatMessage[];
    options?: Partial<OllamaRamGpuConfig>;
  }) => Promise<{ ok: boolean; content?: string; error?: string }>;
  stopChat: (requestId: string) => Promise<{ ok: boolean }>;
  onInstallProgress: (cb: (data: { message: string; pct?: number }) => void) => () => void;
  onPullProgress: (
    cb: (data: {
      model: string;
      status: string;
      completed?: number;
      total?: number;
      pct?: number | null;
      autoInstall?: boolean;
      error?: string | null;
    }) => void
  ) => () => void;
  onChatChunk: (
    cb: (data: { requestId: string; delta: string; done: boolean }) => void
  ) => () => void;
}

export interface RecommendedOllamaModel {
  id: string;
  label: string;
  sizeLabel: string;
  ramLabel: string;
  bundledInExe?: boolean;
  noteMs: string;
  noteEn: string;
}

export const RECOMMENDED_OLLAMA_MODELS: RecommendedOllamaModel[] = [
  {
    id: 'qwen2.5-coder:7b',
    label: 'Qwen 2.5 Coder 7B (#1 Utama · Auto-Pasang)',
    sizeLabel: '~4.5 GB',
    ramLabel: '~7.0 GB RAM',
    bundledInExe: false,
    noteMs: 'Model utama disyorkan — dipasang automatik paling awal ke AppData (atau guna cache ~/.ollama) & aktif serta-merta bila siap',
    noteEn: 'Primary recommended model — auto-installed first to AppData (or reused from ~/.ollama) & auto-selected when ready',
  },
  {
    id: 'qwen2.5-coder:1.5b',
    label: 'Qwen 2.5 Coder 1.5B (Terpasang .exe)',
    sizeLabel: '~940 MB',
    ramLabel: '~2.2 GB RAM',
    bundledInExe: true,
    noteMs: 'Model pemula terpasang kekal dlm .exe (muat had 2 GB NSIS) — terus jalan 100% offline sementara 7B siap',
    noteEn: 'Pre-installed .exe starter model (fits 2 GB NSIS limit) — works 100% offline immediately while 7B prepares',
  },
  {
    id: 'qwen3:4b',
    label: 'Qwen 3 4B (Auto-Pasang)',
    sizeLabel: '~2.4 GB',
    ramLabel: '~4.2 GB RAM',
    bundledInExe: false,
    noteMs: 'Dipasang automatik selepas qwen2.5-coder:7b — serba boleh generasi baharu bawah 8–12 GB RAM',
    noteEn: 'Auto-installed after qwen2.5-coder:7b — hybrid reasoning & coding model under 8–12 GB RAM',
  },
  {
    id: 'qwen3:8b',
    label: 'Qwen 3 8B (Auto-Pasang)',
    sizeLabel: '~5.0 GB',
    ramLabel: '~7.5 GB RAM',
    bundledInExe: false,
    noteMs: 'Dipasang automatik ke AppData — kualiti tertinggi bawah 12 GB RAM',
    noteEn: 'Auto-installed to AppData — top-tier quality that still fits 12 GB RAM PCs',
  },
  {
    id: 'qwen2.5-coder:0.5b',
    label: 'Qwen 2.5 Coder 0.5B',
    sizeLabel: '~380 MB',
    ramLabel: '~1.0 GB RAM',
    noteMs: 'Paling ringan & laju — sesuai untuk Copilot masa nyata atau PC RAM 4 GB',
    noteEn: 'Ultra-fast lightweight model — ideal for real-time Copilot or 4 GB RAM PCs',
  },
  {
    id: 'gemma3:270m',
    label: 'Gemma 3 270M',
    sizeLabel: '~278 MB',
    ramLabel: '~0.8 GB RAM',
    noteMs: 'Model chat Google Gemma ultra-ringan — respons segera untuk penerangan ringkas',
    noteEn: 'Ultra-light Google Gemma 3 chat model — instant responses for quick explanations',
  },
  {
    id: 'qwen2.5-coder:3b',
    label: 'Qwen 2.5 Coder 3B',
    sizeLabel: '~1.8 GB',
    ramLabel: '~3.5 GB RAM',
    noteMs: 'Kualiti coding & refactoring lebih kukuh — lancar pada PC RAM 6–8 GB',
    noteEn: 'Stronger C++ coding & refactoring accuracy — runs smoothly on 6–8 GB RAM',
  },
  {
    id: 'deepseek-r1:1.5b',
    label: 'DeepSeek R1 1.5B (Reasoning)',
    sizeLabel: '~1.1 GB',
    ramLabel: '~2.4 GB RAM',
    noteMs: 'Penaakulan langkah demi langkah untuk debug logik if/else & litar kompleks',
    noteEn: 'Step-by-step reasoning for debugging complex if/else & circuit logic',
  },
  {
    id: 'llama3.2:3b',
    label: 'Llama 3.2 3B',
    sizeLabel: '~1.9 GB',
    ramLabel: '~3.4 GB RAM',
    noteMs: 'Penerangan dwibahasa (Melayu/Inggeris) & dokumentasi projek yang kemas',
    noteEn: 'Clean bilingual (Malay/English) explanations & project documentation',
  },
  {
    id: 'gemma3:4b',
    label: 'Gemma 3 4B',
    sizeLabel: '~3.2 GB',
    ramLabel: '~5.0 GB RAM',
    noteMs: 'Analisis & ringkasan skematik/data Serial dengan ketepatan tinggi bawah 8–12 GB RAM',
    noteEn: 'High-clarity serial data & architecture analysis under 8–12 GB RAM',
  },
  {
    id: 'deepseek-coder:6.7b',
    label: 'DeepSeek Coder 6.7B',
    sizeLabel: '~3.8 GB',
    ramLabel: '~6.0 GB RAM',
    noteMs: 'Pakar C/C++ terbenam untuk projek multi-fail besar (disyorkan RAM 8–12 GB)',
    noteEn: 'Embedded C/C++ specialist for larger multi-file sketches (8–12 GB RAM)',
  },
];

export function pickPreferredOllamaModel(
  status: OllamaStatus | null,
  savedModel?: string,
  manualPinned = isManualOllamaModelPinned()
): string {
  const models = status?.models ?? [];
  if (models.length === 0) {
    return savedModel || DEFAULT_OLLAMA_MODEL;
  }
  const hasPriority7b = models.some((m) => m.name === DEFAULT_OLLAMA_7B_MODEL);
  if (!manualPinned && hasPriority7b) {
    return DEFAULT_OLLAMA_7B_MODEL;
  }
  if (manualPinned && savedModel && models.some((m) => m.name === savedModel)) {
    return savedModel;
  }
  if (
    savedModel &&
    savedModel !== DEFAULT_OLLAMA_MODEL &&
    models.some((m) => m.name === savedModel)
  ) {
    return savedModel;
  }
  for (const preferred of [
    ...AUTO_INSTALL_OLLAMA_MODELS,
    ...PREBUNDLED_OLLAMA_MODELS,
  ]) {
    const match = models.find((m) => m.name === preferred);
    if (match) return match.name;
  }
  return models[0].name;
}

export function getElectronOllama(): ElectronOllamaBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { electronOllama?: ElectronOllamaBridge };
  return w.electronOllama?.isElectron ? w.electronOllama : null;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function extractCppCodeBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  const regex = /```(?:cpp|c\+\+|c|ino|arduino|python|py)?\s*\r?\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const code = match[1].trim();
    if (code) blocks.push(code);
  }
  return blocks;
}

export interface FileStructureSummary {
  name: string;
  lineCount: number;
  nonEmptyLines: number;
  includes: string[];
  functions: string[];
  ifCount: number;
  elseIfCount: number;
  elseCount: number;
  serialCalls: number;
  pinsUsed: string[];
}

export interface PinPartitionEntry {
  boardPin: string;
  targets: string[];
}

export interface ProjectStructureAnalysis {
  totalLines: number;
  files: FileStructureSummary[];
  pinPartitions: PinPartitionEntry[];
  unwiredComponents: string[];
  partitionSuggestionsMs: string[];
  partitionSuggestionsEn: string[];
}

export function analyzeLocalProjectStructure(params: {
  files: SketchFileTab[];
  components: PlacedComponent[];
  wires: WireConnection[];
  board: BoardDefinition;
  compileResult: CompileResult | null;
}): ProjectStructureAnalysis {
  const { files, components, wires, board, compileResult } = params;

  let totalLines = 0;
  const fileSummaries: FileStructureSummary[] = files.map((file) => {
    const lines = file.content.split('\n');
    totalLines += lines.length;
    const isPy = /\.py$/i.test(file.name);
    const includes: string[] = [];
    const functions: string[] = [];
    const pinsSet = new Set<string>();
    let nonEmptyLines = 0;
    let ifCount = 0;
    let elseIfCount = 0;
    let elseCount = 0;
    let serialCalls = 0;

    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      nonEmptyLines += 1;

      const incMatch = trimmed.match(/^#\s*include\s*[<"]([^>"]+)[>"]/);
      if (incMatch) includes.push(incMatch[1]);
      if (isPy && /^(?:from\s+\S+\s+)?import\s+/.test(trimmed)) includes.push(trimmed);

      if (isPy) {
        const pyFn = trimmed.match(/^def\s+([A-Za-z_]\w*)\s*\(/);
        if (pyFn) functions.push(pyFn[1]);
        if (/^if\b/.test(trimmed)) ifCount += 1;
        else if (/^elif\b/.test(trimmed)) elseIfCount += 1;
        else if (/^else\s*:/.test(trimmed)) elseCount += 1;
      } else {
        const fnMatch = trimmed.match(
          /^(?:inline\s+|static\s+|virtual\s+)?(?:void|bool|boolean|int|long|unsigned|float|double|char|byte|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t)\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*\{?/
        );
        if (fnMatch && !/^(?:if|for|while|switch|else)$/.test(fnMatch[1])) {
          functions.push(fnMatch[1]);
        }
        if (/^\}?\s*else\s+if\b/.test(trimmed)) elseIfCount += 1;
        else if (/^\}?\s*else\b/.test(trimmed)) elseCount += 1;
        else if (/^if\s*\(/.test(trimmed)) ifCount += 1;
      }

      if (/\bSerial\d*\./.test(trimmed)) serialCalls += 1;

      const pinMatches = trimmed.match(/\b(?:A\d{1,2}|D\d{1,2}|GPIO\d{1,2}|LED_BUILTIN|\d{1,2})\b/g);
      if (pinMatches && /(?:pinMode|digitalWrite|digitalRead|analogRead|analogWrite|Pin|LED_BUILTIN)/.test(trimmed)) {
        for (const p of pinMatches) {
          if (p === 'LED_BUILTIN' || /^A\d+$/.test(p) || /^D\d+$/.test(p) || /^GPIO\d+$/.test(p) || Number(p) <= 48) {
            pinsSet.add(p);
          }
        }
      }
    }

    return {
      name: file.name,
      lineCount: lines.length,
      nonEmptyLines,
      includes: Array.from(new Set(includes)),
      functions: Array.from(new Set(functions)),
      ifCount,
      elseIfCount,
      elseCount,
      serialCalls,
      pinsUsed: Array.from(pinsSet),
    };
  });

  // Analyze physical/simulator wiring partitions (Board pin -> Connected components)
  const compById = new Map(components.map((c) => [c.instanceId, c]));
  const wiredCompIds = new Set<string>();
  const pinMap = new Map<string, Set<string>>();

  const parseRef = (ref: string) => {
    const idx = ref.indexOf(':');
    if (idx === -1) return { node: ref, pin: '' };
    return { node: ref.slice(0, idx), pin: ref.slice(idx + 1) };
  };

  for (const w of wires) {
    const a = parseRef(w.fromRef);
    const b = parseRef(w.toRef);
    if (a.node !== 'BOARD' && !a.node.startsWith('BB_')) wiredCompIds.add(a.node);
    if (b.node !== 'BOARD' && !b.node.startsWith('BB_')) wiredCompIds.add(b.node);

    if (a.node === 'BOARD' && b.node !== 'BOARD') {
      const targetComp = compById.get(b.node);
      const targetLabel = targetComp
        ? `${targetComp.label || targetComp.defId}.${b.pin}`
        : `${b.node}.${b.pin}`;
      if (!pinMap.has(a.pin)) pinMap.set(a.pin, new Set());
      pinMap.get(a.pin)!.add(targetLabel);
    } else if (b.node === 'BOARD' && a.node !== 'BOARD') {
      const targetComp = compById.get(a.node);
      const targetLabel = targetComp
        ? `${targetComp.label || targetComp.defId}.${a.pin}`
        : `${a.node}.${a.pin}`;
      if (!pinMap.has(b.pin)) pinMap.set(b.pin, new Set());
      pinMap.get(b.pin)!.add(targetLabel);
    }
  }

  const pinPartitions: PinPartitionEntry[] = Array.from(pinMap.entries()).map(
    ([boardPin, targets]) => ({
      boardPin,
      targets: Array.from(targets),
    })
  );

  const unwiredComponents = components
    .filter((c) => !wiredCompIds.has(c.instanceId))
    .map((c) => c.label || c.defId);

  const partitionSuggestionsMs: string[] = [];
  const partitionSuggestionsEn: string[] = [];

  if (files.length === 1 && totalLines > 75) {
    partitionSuggestionsMs.push(
      `Fail ${files[0].name} mempunyai ${totalLines} baris — disyorkan bahagi kepada config.h (pin & pemalar) + modul fungsi .cpp/.h berasingan.`
    );
    partitionSuggestionsEn.push(
      `File ${files[0].name} has ${totalLines} lines — consider splitting into config.h (pins & constants) + dedicated .cpp/.h modules.`
    );
  }
  const largeFns = fileSummaries.flatMap((f) => f.functions);
  if (files[0]?.content.length > 900 && largeFns.length <= 2) {
    partitionSuggestionsMs.push(
      'Logik masih tertumpu dalam setup() & loop(). Pecahkan kepada fungsi bacaSensor(), kawalOutput(), dan logSerial() supaya mudah diuji.'
    );
    partitionSuggestionsEn.push(
      'Logic is concentrated in setup() & loop(). Split into readSensors(), updateOutputs(), and logSerial() helpers for maintainability.'
    );
  }
  if (unwiredComponents.length > 0) {
    partitionSuggestionsMs.push(
      `${unwiredComponents.length} komponen (${unwiredComponents.join(', ')}) belum bersambung wayar ke pin ${board.name}.`
    );
    partitionSuggestionsEn.push(
      `${unwiredComponents.length} components (${unwiredComponents.join(', ')}) have no wires connected to ${board.name} pins yet.`
    );
  }
  if (compileResult && compileResult.errors.length > 0) {
    partitionSuggestionsMs.push(
      `Terdapat ${compileResult.errors.length} ralat kompil aktif yang perlu dibaiki sebelum muat naik ke board.`
    );
    partitionSuggestionsEn.push(
      `There are ${compileResult.errors.length} active compile errors to resolve before uploading to hardware.`
    );
  }
  if (partitionSuggestionsMs.length === 0) {
    partitionSuggestionsMs.push(
      'Struktur projek & pembahagian pin tersusun baik — sedia untuk simulasi atau pembahagian modul lanjutan.'
    );
    partitionSuggestionsEn.push(
      'Project structure & pin partitioning look clean — ready for simulation or further modularization.'
    );
  }

  return {
    totalLines,
    files: fileSummaries,
    pinPartitions,
    unwiredComponents,
    partitionSuggestionsMs,
    partitionSuggestionsEn,
  };
}

export function buildChatbotProjectContextBlock(params: {
  sketchName: string;
  board: BoardDefinition;
  files: SketchFileTab[];
  components: PlacedComponent[];
  wires: WireConnection[];
  compileResult: CompileResult | null;
  serialLines: SerialLogLine[];
  includeCode: boolean;
  includeCircuit: boolean;
  includeSerial: boolean;
}): string {
  const analysis = analyzeLocalProjectStructure({
    files: params.files,
    components: params.components,
    wires: params.wires,
    board: params.board,
    compileResult: params.compileResult,
  });

  const sections: string[] = [];
  sections.push(
    `Project: ${params.sketchName} | Board: ${params.board.name} (${params.board.mcu}, ${params.board.voltage}V, Flash ${params.board.flashKB}KB, SRAM ${params.board.sramKB}KB, FQBN: ${params.board.fqbn})`
  );

  sections.push(
    `Files (${analysis.files.length}, ${analysis.totalLines} lines total):\n` +
      analysis.files
        .map(
          (f) =>
            `- ${f.name}: ${f.lineCount} lines, funcs=[${f.functions.join(', ') || 'none'}], includes=[${
              f.includes.join(', ') || 'none'
            }], if/else=${f.ifCount}/${f.elseIfCount}/${f.elseCount}, serial=${f.serialCalls}, codePins=[${
              f.pinsUsed.join(', ') || '-'
            }]`
        )
        .join('\n')
  );

  if (params.includeCircuit) {
    const wiringText =
      analysis.pinPartitions.length > 0
        ? analysis.pinPartitions.map((p) => `${p.boardPin} -> ${p.targets.join(', ')}`).join('; ')
        : 'No direct board-to-component wires yet';
    sections.push(
      `Circuit: ${params.components.length} components, ${params.wires.length} wires.\nPin Map: ${wiringText}\nUnwired Components: ${
        analysis.unwiredComponents.join(', ') || 'None'
      }`
    );
  }

  const errList = params.compileResult?.errors ?? [];
  if (errList.length > 0) {
    sections.push(
      `Compile Errors (${errList.length}):\n` +
        errList.slice(0, 10).map((e) => `- ${e.file}:${e.line}: ${e.message}`).join('\n')
    );
  } else {
    sections.push('Compile Status: Clean / 0 errors');
  }

  if (params.includeSerial && params.serialLines.length > 0) {
    const recent = params.serialLines
      .slice(-15)
      .map((l) => `[${l.source}] ${l.text}`)
      .join('\n');
    sections.push(`Recent Serial Monitor Data (${params.serialLines.length} lines):\n${recent}`);
  }

  if (params.includeCode) {
    const fileDump = params.files
      .map((f) => `--- ${f.name} ---\n${f.content.slice(0, 2600)}`)
      .join('\n\n');
    sections.push(`Source Files:\n${fileDump.slice(0, 6200)}`);
  }

  return sections.join('\n\n');
}

export function buildCircuitAdvisorPrompt(params: {
  board: BoardDefinition;
  components: PlacedComponent[];
  wires: WireConnection[];
  isMs: boolean;
}): string {
  const { board, components, wires, isMs } = params;
  const partList =
    components.length > 0
      ? components.map((c) => `${c.label || c.defId} (${c.defId})`).join(', ')
      : isMs
      ? 'Tiada komponen diletakkan lagi'
      : 'No components placed yet';

  if (isMs) {
    return `Bantu saya membina litar lengkap untuk board ${board.name} (${board.mcu}, ${board.voltage}V).\nKomponen semasa di kanvas (${components.length}): ${partList}. Jumlah wayar: ${wires.length}.\n\nSila berikan:\n1. Senarai komponen & nilai perintang yang disyorkan (cth. 220 ohm untuk LED).\n2. Jadual sambungan pin dari board ${board.name} ke setiap pin komponen (elakkan pin strapping/boot ESP32 jika guna ESP32).\n3. Kod C++ lengkap dalam blok \`\`\`cpp\`\`\` dengan definisi pin \`#define\` atau \`const int\` yang jelas supaya Auto Circuit Builder boleh mengesan dan membina sambungan secara automatik.`;
  }
  return `Help me build a complete circuit for ${board.name} (${board.mcu}, ${board.voltage}V).\nCurrent placed components (${components.length}): ${partList}. Current wire count: ${wires.length}.\n\nPlease provide:\n1. Recommended component list & resistor values (e.g. 220 ohm for LEDs).\n2. Exact pin-to-pin wiring table for ${board.name} (avoiding boot/strapping conflicts on ESP32).\n3. Complete \`\`\`cpp\`\`\` code with clear \`#define\` or \`const int\` pin declarations so the Auto Circuit Builder can automatically wire the circuit.`;
}

