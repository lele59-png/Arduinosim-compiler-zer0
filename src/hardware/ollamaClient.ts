export const DEFAULT_OLLAMA_7B_MODEL = 'qwen2.5-coder:7b';

export interface OllamaModelInfo {
  name: string;
  size: number;
  modifiedAt: string;
}

export interface OllamaStatus {
  isElectron: boolean;
  installed: boolean;
  running: boolean;
  binPath: string | null;
  bundledModelsDir?: string | null;
  version: string | null;
  host: string;
  defaultModel?: string;
  has7bModel?: boolean;
  models: OllamaModelInfo[];
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ElectronOllamaBridge {
  isElectron?: boolean;
  getStatus: () => Promise<OllamaStatus>;
  startServer: () => Promise<{ ok: boolean; status?: OllamaStatus; error?: string }>;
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
  noteMs: string;
  noteEn: string;
}

export const RECOMMENDED_OLLAMA_MODELS: RecommendedOllamaModel[] = [
  {
    id: 'qwen2.5-coder:7b',
    label: 'Qwen 2.5 Coder 7B (Lalai .exe)',
    sizeLabel: '~4.7 GB',
    noteMs: 'Model coding 7B utama: cadang langkah seterusnya & baiki ralat Arduino/ESP32 secara automatik',
    noteEn: 'Primary 7B coding model: suggests next steps & fixes Arduino/ESP32 errors automatically',
  },
  {
    id: 'qwen2.5-coder:3b',
    label: 'Qwen 2.5 Coder 3B',
    sizeLabel: '~1.9 GB',
    noteMs: 'Alternatif lebih ringan untuk komputer RAM 8 GB',
    noteEn: 'Lighter alternative for 8 GB RAM PCs',
  },
  {
    id: 'qwen2.5-coder:1.5b',
    label: 'Qwen 2.5 Coder 1.5B',
    sizeLabel: '~1.0 GB',
    noteMs: 'Pantas & ringan untuk komputer RAM 4-8 GB',
    noteEn: 'Fast & lightweight for 4-8 GB RAM PCs',
  },
  {
    id: 'deepseek-coder:6.7b',
    label: 'DeepSeek Coder 6.7B (~7B)',
    sizeLabel: '~3.8 GB',
    noteMs: 'Model C/C++ kelas 7B berketepatan tinggi',
    noteEn: 'High-accuracy ~7B C/C++ model',
  },
  {
    id: 'llama3.2:3b',
    label: 'Llama 3.2 3B',
    sizeLabel: '~2.0 GB',
    noteMs: 'Penerangan dwibahasa (Melayu/Inggeris) yang baik',
    noteEn: 'Strong bilingual explanations & code help',
  },
];

export function pickPreferredOllamaModel(
  status: OllamaStatus | null,
  savedModel?: string
): string {
  const models = status?.models ?? [];
  if (models.length === 0) {
    return savedModel || DEFAULT_OLLAMA_7B_MODEL;
  }
  const exact7b = models.find((m) => m.name === DEFAULT_OLLAMA_7B_MODEL);
  if (exact7b) return exact7b.name;
  if (savedModel && models.some((m) => m.name === savedModel)) {
    return savedModel;
  }
  const any7b = models.find((m) => /7b|6\.7b/i.test(m.name));
  if (any7b) return any7b.name;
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
