export type WebLlmStatus = 'idle' | 'unsupported' | 'loading' | 'ready' | 'error';

export interface WebLlmModelSpec {
  id: string;
  label: string;
  vramHint: string;
}

export const WEBLLM_MODELS: WebLlmModelSpec[] = [
  {
    id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    label: 'Qwen 2.5 · 1.5B Instruct (Multilingue FR/EN/中文)',
    vramHint: '~1.1 GB',
  },
  {
    id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 · 1B Instruct (Ultra-rapide)',
    vramHint: '~0.9 GB',
  },
];

export interface WebLlmStateSnapshot {
  status: WebLlmStatus;
  enabled: boolean;
  supported: boolean;
  modelId: string;
  progress: number;
  progressText: string;
  errorMessage: string | null;
}

const WEBLLM_ENABLED_KEY = 'maestro_webllm_enabled_v1';
const WEBLLM_MODEL_KEY = 'maestro_webllm_model_v1';
const WEBLLM_CDN_ESM_URLS = [
  'https://esm.run/@mlc-ai/web-llm',
  'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm/+esm',
];

interface MlcInitProgressReport {
  progress?: number;
  text?: string;
}

interface MlcChatChunk {
  choices?: Array<{ delta?: { content?: string } }>;
}

interface MlcChatCompletion {
  choices?: Array<{ message?: { content?: string } }>;
}

interface MlcEngineInstance {
  chat: {
    completions: {
      create: (req: {
        messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
        temperature?: number;
        stream?: boolean;
        max_tokens?: number;
      }) => Promise<MlcChatCompletion | AsyncIterable<MlcChatChunk>>;
    };
  };
  unload?: () => Promise<void>;
}

interface WebLlmModuleApi {
  CreateMLCEngine: (
    modelId: string,
    opts?: { initProgressCallback?: (report: MlcInitProgressReport) => void }
  ) => Promise<MlcEngineInstance>;
}

function readPersistedEnabled(): boolean {
  try {
    return localStorage.getItem(WEBLLM_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

function readPersistedModel(): string {
  try {
    const saved = localStorage.getItem(WEBLLM_MODEL_KEY);
    if (saved && WEBLLM_MODELS.some((m) => m.id === saved)) return saved;
  } catch {
    // Ignore storage issues
  }
  return WEBLLM_MODELS[0].id;
}

function hasNavigatorGpuApi(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'gpu' in navigator &&
    Boolean((navigator as { gpu?: { requestAdapter?: () => Promise<unknown> } }).gpu)
  );
}

let state: WebLlmStateSnapshot = {
  status: hasNavigatorGpuApi() ? 'idle' : 'unsupported',
  enabled: readPersistedEnabled(),
  supported: hasNavigatorGpuApi(),
  modelId: readPersistedModel(),
  progress: 0,
  progressText: '',
  errorMessage: null,
};

let activeEngine: MlcEngineInstance | null = null;
let loadingPromise: Promise<MlcEngineInstance> | null = null;
const listeners = new Set<(snap: WebLlmStateSnapshot) => void>();

function emitState(patch: Partial<WebLlmStateSnapshot>) {
  state = { ...state, ...patch };
  for (const cb of listeners) {
    try {
      cb(state);
    } catch {
      // Ignore listener errors
    }
  }
}

export function getWebLlmState(): WebLlmStateSnapshot {
  return state;
}

export function subscribeWebLlmState(
  cb: (snap: WebLlmStateSnapshot) => void
): () => void {
  listeners.add(cb);
  cb(state);
  return () => {
    listeners.delete(cb);
  };
}

export function isWebLlmReady(): boolean {
  return state.enabled && state.status === 'ready' && activeEngine !== null;
}

export async function checkWebGpuSupport(): Promise<boolean> {
  if (!hasNavigatorGpuApi()) {
    emitState({ supported: false, status: 'unsupported' });
    return false;
  }
  try {
    const navGpu = (
      navigator as unknown as {
        gpu?: { requestAdapter?: () => Promise<unknown | null> };
      }
    ).gpu;
    const adapter = navGpu?.requestAdapter ? await navGpu.requestAdapter() : null;
    const ok = Boolean(adapter);
    emitState({
      supported: ok,
      status: ok ? (activeEngine ? 'ready' : state.status === 'unsupported' ? 'idle' : state.status) : 'unsupported',
    });
    return ok;
  } catch {
    emitState({ supported: false, status: 'unsupported' });
    return false;
  }
}

async function importWebLlmModule(): Promise<WebLlmModuleApi> {
  let lastErr: unknown = null;
  for (const url of WEBLLM_CDN_ESM_URLS) {
    try {
      const mod = (await import(/* @vite-ignore */ url)) as Partial<WebLlmModuleApi>;
      if (mod && typeof mod.CreateMLCEngine === 'function') {
        return mod as WebLlmModuleApi;
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Unable to load @mlc-ai/web-llm runtime from CDN');
}

export function setWebLlmModel(modelId: string): void {
  const valid = WEBLLM_MODELS.some((m) => m.id === modelId)
    ? modelId
    : WEBLLM_MODELS[0].id;
  try {
    localStorage.setItem(WEBLLM_MODEL_KEY, valid);
  } catch {
    // Ignore storage issues
  }
  if (valid !== state.modelId && activeEngine) {
    void activeEngine.unload?.().catch(() => undefined);
    activeEngine = null;
    emitState({ modelId: valid, status: 'idle', progress: 0, progressText: '' });
  } else {
    emitState({ modelId: valid });
  }
}

export async function initWebLlmEngine(
  requestedModelId?: string
): Promise<boolean> {
  const targetModel = requestedModelId || state.modelId;
  if (requestedModelId) {
    setWebLlmModel(requestedModelId);
  }

  const gpuSupported = await checkWebGpuSupport();
  if (!gpuSupported) {
    emitState({
      enabled: false,
      supported: false,
      status: 'unsupported',
      errorMessage: 'WebGPU unavailable on this browser or device',
    });
    return false;
  }

  if (activeEngine && state.status === 'ready' && state.modelId === targetModel) {
    emitState({ enabled: true, status: 'ready', progress: 100 });
    return true;
  }

  if (loadingPromise) {
    try {
      await loadingPromise;
      return isWebLlmReady();
    } catch {
      return false;
    }
  }

  try {
    localStorage.setItem(WEBLLM_ENABLED_KEY, 'true');
  } catch {
    // Ignore storage error
  }

  emitState({
    enabled: true,
    status: 'loading',
    progress: 2,
    progressText: 'WebGPU...',
    errorMessage: null,
  });

  loadingPromise = (async () => {
    const webllm = await importWebLlmModule();
    const engine = await webllm.CreateMLCEngine(targetModel, {
      initProgressCallback: (report: MlcInitProgressReport) => {
        const rawPct = typeof report.progress === 'number' ? report.progress : 0;
        const pct = Math.max(2, Math.min(99, Math.round(rawPct * 100)));
        emitState({
          status: 'loading',
          progress: pct,
          progressText: (report.text || '').slice(0, 90),
        });
      },
    });
    return engine;
  })();

  try {
    activeEngine = await loadingPromise;
    emitState({
      enabled: true,
      supported: true,
      status: 'ready',
      progress: 100,
      progressText: '',
      errorMessage: null,
    });
    return true;
  } catch (err) {
    activeEngine = null;
    try {
      localStorage.setItem(WEBLLM_ENABLED_KEY, 'false');
    } catch {
      // Ignore storage error
    }
    emitState({
      enabled: false,
      status: 'error',
      progress: 0,
      progressText: '',
      errorMessage:
        err instanceof Error ? err.message : 'WebLLM initialization error',
    });
    return false;
  } finally {
    loadingPromise = null;
  }
}

export async function disableWebLlmEngine(): Promise<void> {
  try {
    localStorage.setItem(WEBLLM_ENABLED_KEY, 'false');
  } catch {
    // Ignore storage error
  }
  if (activeEngine) {
    try {
      await activeEngine.unload?.();
    } catch {
      // Ignore unload failure
    }
    activeEngine = null;
  }
  emitState({
    enabled: false,
    status: state.supported ? 'idle' : 'unsupported',
    progress: 0,
    progressText: '',
    errorMessage: null,
  });
}

export async function runWebLlmChat(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  opts?: {
    temperature?: number;
    onChunk?: (chunk: string) => void;
    maxTokens?: number;
  }
): Promise<string> {
  if (!activeEngine || state.status !== 'ready') {
    throw new Error('WEBLLM_NOT_READY');
  }

  const temp =
    typeof opts?.temperature === 'number' && Number.isFinite(opts.temperature)
      ? Math.max(0, Math.min(1.5, opts.temperature))
      : 0.35;

  if (opts?.onChunk) {
    const stream = (await activeEngine.chat.completions.create({
      messages,
      temperature: temp,
      stream: true,
      max_tokens: opts?.maxTokens ?? 1800,
    })) as AsyncIterable<MlcChatChunk>;

    let fullText = '';
    for await (const chunk of stream) {
      const piece = chunk.choices?.[0]?.delta?.content ?? '';
      if (piece) {
        fullText += piece;
        opts.onChunk(piece);
      }
    }
    if (!fullText.trim()) {
      throw new Error('WEBLLM_EMPTY_RESPONSE');
    }
    return fullText;
  }

  const res = (await activeEngine.chat.completions.create({
    messages,
    temperature: temp,
    stream: false,
    max_tokens: opts?.maxTokens ?? 1800,
  })) as MlcChatCompletion;
  const text = res.choices?.[0]?.message?.content?.trim() || '';
  if (!text) {
    throw new Error('WEBLLM_EMPTY_RESPONSE');
  }
  return text;
}
