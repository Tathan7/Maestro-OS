import type { AiProviderConfig, AiProviderId, LangCode } from '../types/maestro';
import { finishAiLog, startAiLog } from './aiTelemetryLog';
import {
  getWebLlmState,
  isWebLlmReady,
  runWebLlmChat,
  WEBLLM_MODELS,
} from './webLlmEngine';

export const AI_CONFIG_STORAGE_KEY = 'maestro_ai_config_v1';

export type SmartAiTier = 'cloud' | 'ollama' | 'lmstudio' | 'webllm' | 'algorithmic';

export interface OllamaDetectionState {
  detected: boolean;
  checking: boolean;
  url: string;
  selectedModel: string | null;
  availableModels: string[];
  checkedAt: number | null;
}

export interface LmStudioDetectionState {
  detected: boolean;
  checking: boolean;
  url: string;
  selectedModel: string | null;
  availableModels: string[];
  checkedAt: number | null;
}

export interface SmartAiResult {
  text: string;
  tier: SmartAiTier;
  providerLabel: string;
  model: string;
}

export interface SmartAiOptions {
  temperature?: number;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  onChunk?: (chunk: string) => void;
  jsonMode?: boolean;
  lang?: LangCode;
  source?: 'copilot' | 'study' | 'parser' | 'planet-gen' | 'tutor';
  signal?: AbortSignal;
  maxTokens?: number;
}

export interface AiConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  provider: AiProviderId;
  providerLabel: string;
  model: string;
  detail: string;
}

export interface AiProviderCatalogEntry {
  id: AiProviderId;
  group: 'free' | 'cloud' | 'local';
  label: string;
  shortLabel: string;
  badge: string;
  defaultModel: string;
  models: Array<{ id: string; label: string }>;
  requiresKey: boolean;
  isWebLlm?: boolean;
  isLocalBrowser?: boolean;
  isLmStudio?: boolean;
  isCustomEndpoint?: boolean;
  defaultBaseUrl?: string;
}

export const AI_PROVIDER_CATALOG: Record<AiProviderId, AiProviderCatalogEntry> = {
  webllm: {
    id: 'webllm',
    group: 'free',
    label: 'Cerveau IA Navigateur (WebGPU)',
    shortLabel: 'WebGPU Gratuit',
    badge: '0 TOKEN · GPU',
    defaultModel: WEBLLM_MODELS[0].id,
    models: WEBLLM_MODELS.map((m) => ({
      id: m.id,
      label: `${m.label} (${m.vramHint})`,
    })),
    requiresKey: false,
    isWebLlm: true,
  },
  gemini: {
    id: 'gemini',
    group: 'cloud',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    badge: 'GEMINI',
    defaultModel: 'gemini-4-hydrogen',
    models: [
      { id: 'gemini-4-hydrogen', label: 'Gemini Flash (gemini-4-hydrogen)' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-4-neon', label: 'Gemini Pro (gemini-4-neon)' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini Flash Lite (gemini-3.5-flash-lite)' },
    ],
    requiresKey: false,
  },
  groq: {
    id: 'groq',
    group: 'cloud',
    label: 'Groq LPU',
    shortLabel: 'Groq',
    badge: 'GROQ',
    defaultModel: 'openai/gpt-oss-120b',
    models: [
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Recommandé)' },
      { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Ultra-rapide)' },
      { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B' },
    ],
    requiresKey: true,
  },
  openai: {
    id: 'openai',
    group: 'cloud',
    label: 'OpenAI (GPT)',
    shortLabel: 'OpenAI',
    badge: 'OPENAI',
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o Mini' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'o3-mini', label: 'o3-mini' },
    ],
    requiresKey: true,
  },
  anthropic: {
    id: 'anthropic',
    group: 'cloud',
    label: 'Anthropic Claude',
    shortLabel: 'Claude',
    badge: 'CLAUDE',
    defaultModel: 'claude-3-7-sonnet-latest',
    models: [
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet' },
      { id: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet' },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku' },
    ],
    requiresKey: true,
  },
  deepseek: {
    id: 'deepseek',
    group: 'cloud',
    label: 'DeepSeek',
    shortLabel: 'DeepSeek',
    badge: 'DEEPSEEK',
    defaultModel: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek V3 (deepseek-chat)' },
      { id: 'deepseek-reasoner', label: 'DeepSeek R1 (deepseek-reasoner)' },
    ],
    requiresKey: true,
  },
  mistral: {
    id: 'mistral',
    group: 'cloud',
    label: 'Mistral AI',
    shortLabel: 'Mistral AI',
    badge: 'MISTRAL',
    defaultModel: 'mistral-large-latest',
    models: [
      { id: 'mistral-large-latest', label: 'Mistral Large' },
      { id: 'mistral-small-latest', label: 'Mistral Small' },
      { id: 'codestral-latest', label: 'Codestral' },
    ],
    requiresKey: true,
  },
  openrouter: {
    id: 'openrouter',
    group: 'cloud',
    label: 'OpenRouter (Multi-modèles)',
    shortLabel: 'OpenRouter',
    badge: 'OPENROUTER',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    models: [
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (Free)' },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (OpenRouter)' },
      { id: 'mistralai/mistral-large', label: 'Mistral Large (OpenRouter)' },
      { id: 'qwen/qwen-2.5-72b-instruct:free', label: 'Qwen 2.5 72B (Free)' },
    ],
    requiresKey: true,
  },
  ollama: {
    id: 'ollama',
    group: 'local',
    label: 'Ollama (Localhost:11434)',
    shortLabel: 'Ollama Local',
    badge: 'OLLAMA',
    defaultModel: 'qwen2.5:latest',
    models: [
      { id: 'qwen2.5:latest', label: 'Qwen 2.5 (Local)' },
      { id: 'llama3.2', label: 'Llama 3.2 (Local)' },
      { id: 'mistral', label: 'Mistral 7B (Local)' },
      { id: 'deepseek-r1:8b', label: 'DeepSeek R1 8B (Local)' },
    ],
    requiresKey: false,
    isLocalBrowser: true,
    defaultBaseUrl: 'http://localhost:11434',
  },
  lmstudio: {
    id: 'lmstudio',
    group: 'local',
    label: 'LM Studio (Localhost:1234)',
    shortLabel: 'LM Studio',
    badge: 'LM STUDIO',
    defaultModel: 'local-model',
    models: [
      { id: 'local-model', label: 'Active LM Studio Model' },
      { id: 'qwen2.5-7b-instruct', label: 'Qwen 2.5 7B Instruct' },
      { id: 'llama-3.2-3b-instruct', label: 'Llama 3.2 3B Instruct' },
    ],
    requiresKey: false,
    isLmStudio: true,
    defaultBaseUrl: 'http://localhost:1234/v1',
  },
  custom: {
    id: 'custom',
    group: 'local',
    label: 'Endpoint Personnalisé (OpenAI-Compatible)',
    shortLabel: 'Endpoint Libre',
    badge: 'ENDPOINT LIBRE',
    defaultModel: 'local-model',
    models: [
      { id: 'local-model', label: 'vLLM / LocalAI / Custom Model' },
      { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B Instruct' },
      { id: 'mistralai/mistral-large', label: 'Mistral Large' },
    ],
    requiresKey: false,
    isCustomEndpoint: true,
    defaultBaseUrl: 'http://localhost:8080/v1',
  },
};

export function getDefaultAiConfig(): AiProviderConfig {
  return {
    provider: 'webllm',
    model: AI_PROVIDER_CATALOG.webllm.defaultModel,
    apiKey: '',
    ollamaUrl: 'http://localhost:11434',
    lmstudioUrl: 'http://localhost:1234/v1',
    customBaseUrl: 'http://localhost:8080/v1',
    temperature: 0.35,
  };
}

function clampTemperature(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0.35;
  return Math.max(0, Math.min(1.5, Math.round(num * 100) / 100));
}

export function sanitizeApiKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

const configListeners = new Set<(cfg: AiProviderConfig) => void>();

function emitAiConfig(cfg: AiProviderConfig) {
  for (const cb of configListeners) {
    try {
      cb(cfg);
    } catch {
      // Ignore listener failure
    }
  }
}

export function subscribeAiConfig(
  cb: (cfg: AiProviderConfig) => void
): () => void {
  configListeners.add(cb);
  cb(loadAiConfig());
  return () => {
    configListeners.delete(cb);
  };
}

export function loadAiConfig(): AiProviderConfig {
  const fallback = getDefaultAiConfig();
  try {
    const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AiProviderConfig>;
    const provider: AiProviderId =
      parsed.provider && parsed.provider in AI_PROVIDER_CATALOG
        ? parsed.provider
        : 'webllm';
    const catalog = AI_PROVIDER_CATALOG[provider];
    return {
      provider,
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : catalog.defaultModel,
      apiKey: sanitizeApiKey(parsed.apiKey),
      ollamaUrl:
        typeof parsed.ollamaUrl === 'string' && /^https?:\/\//i.test(parsed.ollamaUrl.trim())
          ? parsed.ollamaUrl.trim().replace(/\/+$/, '')
          : 'http://localhost:11434',
      lmstudioUrl:
        typeof parsed.lmstudioUrl === 'string' && /^https?:\/\//i.test(parsed.lmstudioUrl.trim())
          ? parsed.lmstudioUrl.trim().replace(/\/+$/, '')
          : 'http://localhost:1234/v1',
      customBaseUrl:
        typeof parsed.customBaseUrl === 'string' &&
        /^https?:\/\//i.test(parsed.customBaseUrl.trim())
          ? parsed.customBaseUrl.trim().replace(/\/+$/, '')
          : 'http://localhost:8080/v1',
      temperature: clampTemperature(parsed.temperature),
    };
  } catch {
    return fallback;
  }
}

export function saveAiConfig(config: AiProviderConfig): AiProviderConfig {
  const provider: AiProviderId =
    config.provider in AI_PROVIDER_CATALOG ? config.provider : 'webllm';
  const catalog = AI_PROVIDER_CATALOG[provider];
  const normalized: AiProviderConfig = {
    provider,
    model: config.model?.trim() || catalog.defaultModel,
    apiKey: sanitizeApiKey(config.apiKey),
    ollamaUrl:
      config.ollamaUrl?.trim() && /^https?:\/\//i.test(config.ollamaUrl.trim())
        ? config.ollamaUrl.trim().replace(/\/+$/, '')
        : 'http://localhost:11434',
    lmstudioUrl:
      config.lmstudioUrl?.trim() && /^https?:\/\//i.test(config.lmstudioUrl.trim())
        ? config.lmstudioUrl.trim().replace(/\/+$/, '')
        : 'http://localhost:1234/v1',
    customBaseUrl:
      config.customBaseUrl?.trim() && /^https?:\/\//i.test(config.customBaseUrl.trim())
        ? config.customBaseUrl.trim().replace(/\/+$/, '')
        : 'http://localhost:8080/v1',
    temperature: clampTemperature(config.temperature),
  };
  try {
    localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota issues
  }
  emitAiConfig(normalized);
  return normalized;
}

export function resetAiConfig(): AiProviderConfig {
  const def = getDefaultAiConfig();
  try {
    localStorage.removeItem(AI_CONFIG_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  emitAiConfig(def);
  return def;
}

/* ========================================================================== */
/* DÉTECTION SILENCIEUSE OLLAMA (:11434) & LM STUDIO (:1234)                   */
/* ========================================================================== */
const OLLAMA_PRIORITY_PATTERNS = ['qwen2.5', 'llama3', 'mistral', 'gemma2'];

let ollamaDetection: OllamaDetectionState = {
  detected: false,
  checking: false,
  url: 'http://localhost:11434',
  selectedModel: null,
  availableModels: [],
  checkedAt: null,
};

const ollamaListeners = new Set<(snap: OllamaDetectionState) => void>();

function emitOllamaState(patch: Partial<OllamaDetectionState>) {
  ollamaDetection = { ...ollamaDetection, ...patch };
  for (const cb of ollamaListeners) {
    try {
      cb(ollamaDetection);
    } catch {
      // Ignore listener failure
    }
  }
}

export function getOllamaDetectionState(): OllamaDetectionState {
  return ollamaDetection;
}

export function subscribeOllamaDetection(
  cb: (snap: OllamaDetectionState) => void
): () => void {
  ollamaListeners.add(cb);
  cb(ollamaDetection);
  return () => {
    ollamaListeners.delete(cb);
  };
}

export function chooseBestOllamaModel(models: string[]): string | null {
  if (models.length === 0) return null;
  for (const prefix of OLLAMA_PRIORITY_PATTERNS) {
    const match = models.find((m) => m.toLowerCase().includes(prefix));
    if (match) return match;
  }
  return models[0];
}

function shouldSkipAutoLoopbackProbe(baseUrl: string, force?: boolean): boolean {
  if (force || typeof window === 'undefined') return false;
  try {
    const parsed = new URL(baseUrl);
    const isLoopbackTarget =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1';
    const isPageHttps = window.location.protocol === 'https:';
    const isPageLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '::1';
    return isLoopbackTarget && isPageHttps && !isPageLocal;
  } catch {
    return true;
  }
}

export async function detectLocalOllama(
  customUrl?: string,
  options?: { force?: boolean }
): Promise<OllamaDetectionState> {
  const cfg = loadAiConfig();
  const baseUrl = (customUrl || cfg.ollamaUrl || 'http://localhost:11434')
    .trim()
    .replace(/\/+$/, '');

  if (
    !/^https?:\/\//i.test(baseUrl) ||
    (cfg.provider !== 'ollama' && shouldSkipAutoLoopbackProbe(baseUrl, options?.force))
  ) {
    emitOllamaState({
      detected: false,
      checking: false,
      url: baseUrl,
      selectedModel: null,
      availableModels: [],
      checkedAt: Date.now(),
    });
    return ollamaDetection;
  }

  emitOllamaState({ checking: true, url: baseUrl });

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 800);

  try {
    const resp = await fetch(`${baseUrl}/api/tags`, {
      method: 'GET',
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      emitOllamaState({
        detected: false,
        checking: false,
        url: baseUrl,
        selectedModel: null,
        availableModels: [],
        checkedAt: Date.now(),
      });
      return ollamaDetection;
    }

    const body = (await resp.json().catch(() => null)) as {
      models?: Array<{ name?: string; model?: string }>;
    } | null;
    const availableModels = (body?.models || [])
      .map((m) => (m.name || m.model || '').trim())
      .filter(Boolean);

    const selectedModel = chooseBestOllamaModel(availableModels);
    emitOllamaState({
      detected: availableModels.length > 0,
      checking: false,
      url: baseUrl,
      selectedModel,
      availableModels,
      checkedAt: Date.now(),
    });
    return ollamaDetection;
  } catch {
    emitOllamaState({
      detected: false,
      checking: false,
      url: baseUrl,
      selectedModel: null,
      availableModels: [],
      checkedAt: Date.now(),
    });
    return ollamaDetection;
  } finally {
    window.clearTimeout(timer);
  }
}

let lmStudioDetection: LmStudioDetectionState = {
  detected: false,
  checking: false,
  url: 'http://localhost:1234/v1',
  selectedModel: null,
  availableModels: [],
  checkedAt: null,
};

const lmStudioListeners = new Set<(snap: LmStudioDetectionState) => void>();

function emitLmStudioState(patch: Partial<LmStudioDetectionState>) {
  lmStudioDetection = { ...lmStudioDetection, ...patch };
  for (const cb of lmStudioListeners) {
    try {
      cb(lmStudioDetection);
    } catch {
      // Ignore listener failure
    }
  }
}

export function getLmStudioDetectionState(): LmStudioDetectionState {
  return lmStudioDetection;
}

export function subscribeLmStudioDetection(
  cb: (snap: LmStudioDetectionState) => void
): () => void {
  lmStudioListeners.add(cb);
  cb(lmStudioDetection);
  return () => {
    lmStudioListeners.delete(cb);
  };
}

export async function detectLocalLmStudio(
  customUrl?: string,
  options?: { force?: boolean }
): Promise<LmStudioDetectionState> {
  const cfg = loadAiConfig();
  const rawBase = (customUrl || cfg.lmstudioUrl || 'http://localhost:1234/v1')
    .trim()
    .replace(/\/+$/, '');
  const baseUrl = rawBase.endsWith('/v1') ? rawBase : `${rawBase}/v1`;

  if (
    !/^https?:\/\//i.test(baseUrl) ||
    (cfg.provider !== 'lmstudio' && shouldSkipAutoLoopbackProbe(baseUrl, options?.force))
  ) {
    emitLmStudioState({
      detected: false,
      checking: false,
      url: baseUrl,
      selectedModel: null,
      availableModels: [],
      checkedAt: Date.now(),
    });
    return lmStudioDetection;
  }

  emitLmStudioState({ checking: true, url: baseUrl });

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 800);

  try {
    const resp = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      emitLmStudioState({
        detected: false,
        checking: false,
        url: baseUrl,
        selectedModel: null,
        availableModels: [],
        checkedAt: Date.now(),
      });
      return lmStudioDetection;
    }

    const body = (await resp.json().catch(() => null)) as {
      data?: Array<{ id?: string }>;
    } | null;
    const availableModels = (body?.data || [])
      .map((m) => (m.id || '').trim())
      .filter(Boolean);

    emitLmStudioState({
      detected: availableModels.length > 0,
      checking: false,
      url: baseUrl,
      selectedModel: availableModels[0] || 'local-model',
      availableModels,
      checkedAt: Date.now(),
    });
    return lmStudioDetection;
  } catch {
    emitLmStudioState({
      detected: false,
      checking: false,
      url: baseUrl,
      selectedModel: null,
      availableModels: [],
      checkedAt: Date.now(),
    });
    return lmStudioDetection;
  } finally {
    window.clearTimeout(timer);
  }
}

export function hasUserCloudKey(cfgOverride?: AiProviderConfig): boolean {
  const cfg = cfgOverride || loadAiConfig();
  const cat = AI_PROVIDER_CATALOG[cfg.provider];
  if (!cat || cat.group !== 'cloud') return false;
  return sanitizeApiKey(cfg.apiKey).length > 0;
}

export type AiStatusColor = 'green' | 'blue' | 'amber';

export interface ActiveAiEngineSummary {
  tier: SmartAiTier;
  statusColor: AiStatusColor;
  badgeText: string;
  engineName: string;
  modelName: string;
  costLabel: string;
  poweredByText: string;
  titleDetail: string;
  isFree: boolean;
}

export function getActiveAiEngineSummary(lang: LangCode): ActiveAiEngineSummary {
  const cfg = loadAiConfig();
  const ws = getWebLlmState();
  const freeLabel =
    lang === 'en'
      ? 'Free / 0 Tokens'
      : lang === 'zh'
        ? '免费 / 0 Token'
        : 'Gratuit / 0 Token';

  // 1. Custom private OpenAI-compatible server
  if (cfg.provider === 'custom' && Boolean(cfg.customBaseUrl?.trim())) {
    const endpointLabel =
      lang === 'en'
        ? 'Private Server / Custom Endpoint'
        : lang === 'zh'
          ? '私有服务器 / 自定义接口'
          : 'Serveur Privé / Endpoint Libre';
    return {
      tier: 'cloud',
      statusColor: 'blue',
      badgeText:
        lang === 'en'
          ? 'AI : Custom Endpoint'
          : lang === 'zh'
            ? 'AI : 自定义接口'
            : 'IA : Endpoint Libre',
      engineName: endpointLabel,
      modelName: cfg.model || 'local-model',
      costLabel:
        lang === 'en'
          ? 'Private server'
          : lang === 'zh'
            ? '私有服务'
            : 'Serveur privé',
      poweredByText: `${endpointLabel} (${cfg.model})`,
      titleDetail: `${cfg.customBaseUrl} · ${cfg.model}`,
      isFree: true,
    };
  }

  // 2. Cloud provider with an explicit user API key
  if (hasUserCloudKey(cfg)) {
    const cat = AI_PROVIDER_CATALOG[cfg.provider];
    const prefix = lang === 'fr' ? 'IA' : 'AI';
    return {
      tier: 'cloud',
      statusColor: 'blue',
      badgeText: `${prefix} : ${cat.shortLabel}`,
      engineName: cat.label,
      modelName: cfg.model,
      costLabel:
        lang === 'en'
          ? 'Personal key'
          : lang === 'zh'
            ? '个人密钥'
            : 'Clé personnelle',
      poweredByText: `${cat.shortLabel} · ${cfg.model}`,
      titleDetail: `${cat.label} (${cfg.model})`,
      isFree: false,
    };
  }

  // 3. Explicit WebGPU ready
  if (cfg.provider === 'webllm' && isWebLlmReady()) {
    const engineName =
      lang === 'en'
        ? 'Free Base AI (WebGPU)'
        : lang === 'zh'
          ? '免费基础 AI (WebGPU)'
          : 'IA de Base Gratuite (WebGPU)';
    return {
      tier: 'webllm',
      statusColor: 'green',
      badgeText:
        lang === 'en'
          ? 'Base AI : WebGPU Ready'
          : lang === 'zh'
            ? '基础 AI : WebGPU 就绪'
            : 'IA de Base : WebGPU Prête',
      engineName,
      modelName: ws.modelId,
      costLabel: freeLabel,
      poweredByText:
        lang === 'en'
          ? 'Free Base AI (WebGPU)'
          : lang === 'zh'
            ? '免费基础 AI (WebGPU)'
            : 'IA de Base Gratuite',
      titleDetail: `WebGPU · ${ws.modelId}`,
      isFree: true,
    };
  }

  // 4. Local LM Studio detected on computer
  if (lmStudioDetection.detected && (cfg.provider === 'lmstudio' || cfg.provider === 'webllm' || !hasUserCloudKey(cfg))) {
    const modelName = lmStudioDetection.selectedModel || cfg.model || 'local-model';
    const prefix = lang === 'fr' ? 'IA' : 'AI';
    return {
      tier: 'lmstudio',
      statusColor: 'green',
      badgeText: `${prefix} : LM Studio`,
      engineName: 'LM Studio Local',
      modelName,
      costLabel: freeLabel,
      poweredByText: `LM Studio (${modelName})`,
      titleDetail: `LM Studio · ${modelName}`,
      isFree: true,
    };
  }

  // 5. Local Ollama detected on computer
  if (ollamaDetection.detected && (cfg.provider === 'ollama' || cfg.provider === 'webllm' || !hasUserCloudKey(cfg))) {
    const modelName = ollamaDetection.selectedModel || cfg.model || 'qwen2.5:latest';
    return {
      tier: 'ollama',
      statusColor: 'green',
      badgeText:
        lang === 'en'
          ? 'AI : Local Ollama'
          : lang === 'zh'
            ? 'AI : 本地 Ollama'
            : 'IA : Ollama Local',
      engineName: 'Ollama Local',
      modelName,
      costLabel: freeLabel,
      poweredByText: `Ollama Local (${modelName})`,
      titleDetail: `Ollama · ${modelName}`,
      isFree: true,
    };
  }

  // 6. WebGPU already loaded in cache (even if another keyless provider was picked)
  if (isWebLlmReady()) {
    return {
      tier: 'webllm',
      statusColor: 'green',
      badgeText:
        lang === 'en'
          ? 'Base AI : WebGPU Ready'
          : lang === 'zh'
            ? '基础 AI : WebGPU 就绪'
            : 'IA de Base : WebGPU Prête',
      engineName:
        lang === 'en'
          ? 'Free Base AI (WebGPU)'
          : lang === 'zh'
            ? '免费基础 AI (WebGPU)'
            : 'IA de Base Gratuite (WebGPU)',
      modelName: ws.modelId,
      costLabel: freeLabel,
      poweredByText:
        lang === 'en'
          ? 'Free Base AI (WebGPU)'
          : lang === 'zh'
            ? '免费基础 AI (WebGPU)'
            : 'IA de Base Gratuite',
      titleDetail: `WebGPU · ${ws.modelId}`,
      isFree: true,
    };
  }

  // 7. Honest Light Mode fallback (no key saved, Ollama not detected, WebGPU not yet downloaded)
  const lightBadge =
    ws.status === 'loading'
      ? lang === 'en'
        ? `Base AI : Downloading (${ws.progress}%)`
        : lang === 'zh'
          ? `基础 AI : 下载中 (${ws.progress}%)`
          : `IA de Base : Téléchargement (${ws.progress}%)`
      : lang === 'en'
        ? 'Base AI : Light Mode (Enable WebGPU)'
        : lang === 'zh'
          ? '基础 AI : 轻量模式 (启用 WebGPU)'
          : 'IA de Base : Mode Léger (Activer WebGPU)';

  return {
    tier: 'algorithmic',
    statusColor: 'amber',
    badgeText: lightBadge,
    engineName:
      lang === 'en'
        ? 'Free Base AI (Light Mode)'
        : lang === 'zh'
          ? '免费基础 AI (轻量模式)'
          : 'IA de Base Gratuite (Mode Léger)',
    modelName:
      lang === 'en'
        ? 'Instant Autonomous Engine + Wikipedia'
        : lang === 'zh'
          ? '即时本地引擎 + 维基百科'
          : 'Moteur Autonome Instantané + Wikipédia',
    costLabel: freeLabel,
    poweredByText:
      lang === 'en'
        ? 'Free Base AI (Light Mode)'
        : lang === 'zh'
          ? '免费基础 AI (轻量模式)'
          : 'IA de Base Gratuite (Mode Léger)',
    titleDetail:
      lang === 'en'
        ? 'Light Mode active — click to enable WebGPU or connect an API key'
        : lang === 'zh'
          ? '轻量模式运行中 — 点击启用 WebGPU 或连接 API 密钥'
          : 'Mode Léger actif — cliquez pour activer WebGPU ou connecter une clé',
    isFree: true,
  };
}

export function getActiveIntelligenceTier(): {
  tier: SmartAiTier;
  label: string;
} {
  const summary = getActiveAiEngineSummary('fr');
  return {
    tier: summary.tier,
    label:
      summary.tier === 'algorithmic'
        ? summary.engineName
        : `${summary.engineName} (${summary.modelName})`,
  };
}

export function getActiveAiBadgeLabel(lang: LangCode): {
  tier: SmartAiTier;
  statusColor: AiStatusColor;
  badgeText: string;
  titleDetail: string;
} {
  const summary = getActiveAiEngineSummary(lang);
  return {
    tier: summary.tier,
    statusColor: summary.statusColor,
    badgeText: summary.badgeText,
    titleDetail: summary.titleDetail,
  };
}

/**
 * Returns true when the active AI provider runs directly from the browser
 * (Ollama, LM Studio, WebLLM, or custom OpenAI-compatible endpoints) so arbitrary local URLs are never proxied by Express.
 */
export function isDirectBrowserProvider(): boolean {
  const p = loadAiConfig().provider;
  return p === 'ollama' || p === 'lmstudio' || p === 'custom' || p === 'webllm';
}

export function isOllamaActive(): boolean {
  return isDirectBrowserProvider();
}

export function buildAiRequestHeaders(cfgOverride?: AiProviderConfig): Record<string, string> {
  const cfg = cfgOverride || loadAiConfig();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-maestro-ai-temperature': String(clampTemperature(cfg.temperature)),
  };
  const cat = AI_PROVIDER_CATALOG[cfg.provider];
  if (cat?.group === 'cloud') {
    headers['x-maestro-ai-provider'] = cfg.provider;
    headers['x-maestro-ai-model'] = cfg.model;
    const cleanKey = sanitizeApiKey(cfg.apiKey);
    if (cleanKey) {
      headers['x-maestro-ai-key'] = cleanKey;
    }
  }
  return headers;
}

function getSafeOllamaEndpoint(path: string, urlOverride?: string): string {
  const cfg = loadAiConfig();
  const base =
    urlOverride ||
    (ollamaDetection.detected ? ollamaDetection.url : cfg.ollamaUrl) ||
    'http://localhost:11434';
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('Ollama URL must start with http:// or https://');
  }
  return `${base.replace(/\/+$/, '')}${path}`;
}

function getSafeOpenAiCompatibleEndpoint(rawBaseUrl: string, fallback: string): string {
  const base = (rawBaseUrl || fallback).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('Endpoint URL must start with http:// or https://');
  }
  return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
}

function getSafeCustomEndpoint(cfgOverride?: AiProviderConfig): string {
  const cfg = cfgOverride || loadAiConfig();
  return getSafeOpenAiCompatibleEndpoint(
    cfg.customBaseUrl || 'http://localhost:8080/v1',
    'http://localhost:8080/v1'
  );
}

function getSafeLmStudioEndpoint(cfgOverride?: AiProviderConfig): string {
  const cfg = cfgOverride || loadAiConfig();
  const base =
    (lmStudioDetection.detected ? lmStudioDetection.url : cfg.lmstudioUrl) ||
    'http://localhost:1234/v1';
  const normalized = base.replace(/\/+$/, '');
  const withV1 =
    normalized.endsWith('/v1') || normalized.endsWith('/chat/completions')
      ? normalized
      : `${normalized}/v1`;
  return getSafeOpenAiCompatibleEndpoint(withV1, 'http://localhost:1234/v1');
}

export function extractJsonFromText<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch?.[1]?.trim() || cleaned;

  const firstBrace = candidate.indexOf('{');
  const firstBracket = candidate.indexOf('[');
  let start = -1;
  if (firstBrace >= 0 && firstBracket >= 0) {
    start = Math.min(firstBrace, firstBracket);
  } else {
    start = Math.max(firstBrace, firstBracket);
  }
  if (start < 0) {
    return JSON.parse(candidate) as T;
  }

  const openChar = candidate[start];
  const closeChar = openChar === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const slice = end >= start ? candidate.slice(start, end + 1) : candidate.slice(start);
  try {
    return JSON.parse(slice) as T;
  } catch {
    return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')) as T;
  }
}

async function callOpenAiCompatibleChat(
  endpoint: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  opts: {
    model: string;
    apiKey?: string;
    temperature: number;
    onChunk?: (chunk: string) => void;
    signal?: AbortSignal;
  }
): Promise<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const cleanKey = sanitizeApiKey(opts.apiKey);
  if (cleanKey) headers.Authorization = `Bearer ${cleanKey}`;

  const useStream = Boolean(opts.onChunk);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal: opts.signal,
    body: JSON.stringify({
      model: opts.model,
      stream: useStream,
      temperature: opts.temperature,
      messages,
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`HTTP ${response.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`);
  }

  if (useStream && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
          };
          const piece =
            parsed.choices?.[0]?.delta?.content ??
            parsed.choices?.[0]?.message?.content ??
            '';
          if (piece) {
            fullText += piece;
            opts.onChunk?.(piece);
          }
        } catch {
          // Ignore partial SSE chunk
        }
      }
    }
    if (fullText.trim()) return fullText;
  }

  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = (body.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('Empty OpenAI-compatible response');
  opts.onChunk?.(text);
  return text;
}

async function callOllamaDirectChat(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  opts?: {
    model?: string;
    temperature?: number;
    jsonMode?: boolean;
    onChunk?: (chunk: string) => void;
    signal?: AbortSignal;
    urlOverride?: string;
  }
): Promise<{ text: string; model: string }> {
  const cfg = loadAiConfig();
  const model =
    opts?.model ||
    ollamaDetection.selectedModel ||
    (cfg.provider === 'ollama' ? cfg.model : 'qwen2.5:latest') ||
    'llama3.2';
  const temp = clampTemperature(opts?.temperature ?? cfg.temperature);
  const url = getSafeOllamaEndpoint('/api/chat', opts?.urlOverride);

  if (opts?.onChunk && !opts.jsonMode) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts.signal,
      body: JSON.stringify({
        model,
        stream: true,
        options: { temperature: temp },
        messages,
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Ollama HTTP ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as {
            message?: { content?: string };
            response?: string;
          };
          const piece = parsed?.message?.content ?? parsed?.response ?? '';
          if (piece) {
            fullText += piece;
            opts.onChunk(piece);
          }
        } catch {
          // Ignore partial NDJSON line
        }
      }
    }
    if (!fullText.trim()) throw new Error('Empty response from local Ollama');
    return { text: fullText, model };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: opts?.signal,
    body: JSON.stringify({
      model,
      stream: false,
      ...(opts?.jsonMode ? { format: 'json' } : {}),
      options: { temperature: temp },
      messages,
    }),
  });
  if (!response.ok) {
    throw new Error(`Ollama HTTP ${response.status}`);
  }
  const data = (await response.json()) as {
    message?: { content?: string };
    response?: string;
  };
  const content = (data?.message?.content || data?.response || '').trim();
  if (!content) throw new Error('Empty response from local Ollama model');
  return { text: content, model };
}

export interface ActiveAiLiveTestResult {
  ok: boolean;
  latencyMs: number;
  engineName: string;
  model: string;
  reply: string;
}

export async function testActiveAiEngine(
  lang: LangCode
): Promise<ActiveAiLiveTestResult> {
  const summary = getActiveAiEngineSummary(lang);
  const startedAt = performance.now();

  if (summary.tier === 'algorithmic') {
    const msg =
      lang === 'en'
        ? 'Light Mode active (0 ms, instant offline rules). Enable WebGPU below for a full local LLM.'
        : lang === 'zh'
          ? '轻量模式运行中（0 ms 离线即时响应）。可在下方启用 WebGPU 获取完整本地大模型能力。'
          : 'Mode Léger actif (0 ms, instantané). Activez WebGPU ci-dessous pour un vrai LLM complet dans le navigateur.';
    return {
      ok: true,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      engineName: summary.engineName,
      model: summary.modelName,
      reply: msg,
    };
  }

  const prompt =
    lang === 'en'
      ? 'Say "Ready!" and name your model in one short sentence.'
      : lang === 'zh'
        ? '用简短的一句话回答：我已就绪。'
        : 'Réponds en une très courte phrase pour confirmer que tu es prêt.';

  try {
    const res = await runSmartAI(prompt, 'Reply concisely in one sentence.', {
      lang,
      temperature: 0.2,
      maxTokens: 60,
      source: 'copilot',
    });
    const elapsed = Math.max(1, Math.round(performance.now() - startedAt));
    if (res.tier !== 'algorithmic' && res.text.trim()) {
      return {
        ok: true,
        latencyMs: elapsed,
        engineName: summary.engineName,
        model: res.model || summary.modelName,
        reply: res.text.trim().slice(0, 220),
      };
    }
    return {
      ok: false,
      latencyMs: elapsed,
      engineName: summary.engineName,
      model: summary.modelName,
      reply:
        lang === 'en'
          ? 'Selected provider did not respond — fallback to Light Mode.'
          : lang === 'zh'
            ? '所选引擎未响应 — 已回退至轻量模式。'
            : 'Le moteur sélectionné n’a pas répondu (vérifiez votre clé ou serveur).',
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      engineName: summary.engineName,
      model: summary.modelName,
      reply: err instanceof Error ? err.message : 'Connection error',
    };
  }
}

/* ========================================================================== */
/* TEST DE CONNEXION EN DIRECT (LATENCE EN MS + MODÈLE ACTIF)                 */
/* ========================================================================== */
export async function testAiConnection(
  draftConfig?: AiProviderConfig
): Promise<AiConnectionTestResult> {
  const cfg = draftConfig || loadAiConfig();
  const cat = AI_PROVIDER_CATALOG[cfg.provider];
  const startedAt = performance.now();

  if (cfg.provider === 'webllm') {
    const ws = getWebLlmState();
    if (!ws.supported) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        provider: 'webllm',
        providerLabel: cat.shortLabel,
        model: ws.modelId,
        detail: 'WebGPU non supporté par ce navigateur.',
      };
    }
    if (!isWebLlmReady()) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        provider: 'webllm',
        providerLabel: cat.shortLabel,
        model: ws.modelId,
        detail: 'WebGPU compatible — cliquez sur le bouton WebGPU pour charger le modèle en cache.',
      };
    }
    try {
      const reply = await runWebLlmChat(
        [{ role: 'user', content: 'Reply with OK.' }],
        { temperature: 0.1, maxTokens: 12 }
      );
      return {
        ok: true,
        latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        provider: 'webllm',
        providerLabel: cat.shortLabel,
        model: ws.modelId,
        detail: reply.trim().slice(0, 60) || 'OK',
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        provider: 'webllm',
        providerLabel: cat.shortLabel,
        model: ws.modelId,
        detail: err instanceof Error ? err.message : 'Erreur WebGPU',
      };
    }
  }

  if (cfg.provider === 'ollama') {
    const snap = await detectLocalOllama(cfg.ollamaUrl, { force: true });
    if (!snap.detected) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        provider: 'ollama',
        providerLabel: cat.shortLabel,
        model: cfg.model,
        detail: `Ollama injoignable sur ${snap.url}.`,
      };
    }
    const chosenModel = snap.availableModels.includes(cfg.model)
      ? cfg.model
      : snap.selectedModel || cfg.model;
    try {
      const res = await callOllamaDirectChat(
        [{ role: 'user', content: 'Reply with OK.' }],
        { model: chosenModel, temperature: 0.1, urlOverride: snap.url }
      );
      return {
        ok: true,
        latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        provider: 'ollama',
        providerLabel: cat.shortLabel,
        model: res.model,
        detail: res.text.slice(0, 60) || 'OK',
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        provider: 'ollama',
        providerLabel: cat.shortLabel,
        model: chosenModel,
        detail: err instanceof Error ? err.message : 'Ollama ping failed',
      };
    }
  }

  if (cfg.provider === 'lmstudio') {
    const snap = await detectLocalLmStudio(cfg.lmstudioUrl, { force: true });
    const chosenModel = snap.selectedModel || cfg.model || 'local-model';
    try {
      const text = await callOpenAiCompatibleChat(
        getSafeLmStudioEndpoint(cfg),
        [{ role: 'user', content: 'Reply with OK.' }],
        { model: chosenModel, temperature: 0.1 }
      );
      return {
        ok: true,
        latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        provider: 'lmstudio',
        providerLabel: cat.shortLabel,
        model: chosenModel,
        detail: text.slice(0, 60) || 'OK',
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        provider: 'lmstudio',
        providerLabel: cat.shortLabel,
        model: chosenModel,
        detail: err instanceof Error ? err.message : 'LM Studio injoignable (port 1234)',
      };
    }
  }

  if (cfg.provider === 'custom') {
    try {
      const text = await callOpenAiCompatibleChat(
        getSafeCustomEndpoint(cfg),
        [{ role: 'user', content: 'Reply with OK.' }],
        {
          model: cfg.model,
          apiKey: cfg.apiKey,
          temperature: clampTemperature(cfg.temperature),
        }
      );
      return {
        ok: true,
        latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        provider: 'custom',
        providerLabel: cat.shortLabel,
        model: cfg.model,
        detail: text.slice(0, 60) || 'OK',
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        provider: 'custom',
        providerLabel: cat.shortLabel,
        model: cfg.model,
        detail: err instanceof Error ? err.message : 'Endpoint inaccessible',
      };
    }
  }

  // Cloud providers via Express proxy (/api/ai/test-connection)
  try {
    const resp = await fetch('/api/ai/test-connection', {
      method: 'POST',
      headers: buildAiRequestHeaders(cfg),
    });
    const body = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      latencyMs?: number;
      model?: string;
      reply?: string;
      error?: string;
    } | null;
    const elapsed = body?.latencyMs ?? Math.max(1, Math.round(performance.now() - startedAt));
    if (body?.ok) {
      return {
        ok: true,
        latencyMs: elapsed,
        provider: cfg.provider,
        providerLabel: cat.shortLabel,
        model: body.model || cfg.model,
        detail: body.reply || 'OK',
      };
    }
    return {
      ok: false,
      latencyMs: elapsed,
      provider: cfg.provider,
      providerLabel: cat.shortLabel,
      model: body?.model || cfg.model,
      detail: body?.error || `HTTP ${resp.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      provider: cfg.provider,
      providerLabel: cat.shortLabel,
      model: cfg.model,
      detail: err instanceof Error ? err.message : 'Erreur réseau',
    };
  }
}

/* ========================================================================== */
/* ORCHESTRATEUR EN CASCADE AUTOMATIQUE (CLOUD / CUSTOM -> OLLAMA -> LMSTUDIO -> WEBGPU -> ALGO) */
/* ========================================================================== */
export async function runSmartAI(
  prompt: string,
  systemPrompt: string,
  options?: SmartAiOptions
): Promise<SmartAiResult> {
  const cfg = loadAiConfig();
  const temp = clampTemperature(options?.temperature ?? cfg.temperature);
  const startedAt = performance.now();
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    ...(systemPrompt.trim() ? [{ role: 'system' as const, content: systemPrompt }] : []),
    ...(options?.history || []),
    { role: 'user' as const, content: prompt },
  ];

  // NIVEAU 1A : Endpoint Libre Custom (vLLM / LocalAI / OpenAI-Compatible) si sélectionné
  if (cfg.provider === 'custom' && Boolean(cfg.customBaseUrl)) {
    const logId = startAiLog({
      source: options?.source || 'study',
      provider: 'custom',
      model: cfg.model,
      temperature: temp,
      executionPath: 'browser-direct',
      systemPrompt: systemPrompt.slice(0, 1200),
      userPrompt: prompt.slice(0, 1200),
    });
    try {
      const text = await callOpenAiCompatibleChat(getSafeCustomEndpoint(cfg), messages, {
        model: cfg.model,
        apiKey: cfg.apiKey,
        temperature: temp,
        onChunk: options?.onChunk,
        signal: options?.signal,
      });
      finishAiLog(logId, {
        status: 'success',
        rawOutput: text,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return {
        text,
        tier: 'cloud',
        providerLabel: `Endpoint Libre (${cfg.model})`,
        model: cfg.model,
      };
    } catch (err) {
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'Custom endpoint error',
        executionPath: 'autonomous-local',
      });
    }
  }

  // NIVEAU 1B : Fournisseur Cloud avec clé personnelle (ou Gemini)
  if (hasUserCloudKey(cfg)) {
    const logId = startAiLog({
      source: options?.source || 'study',
      provider: cfg.provider,
      model: cfg.model,
      temperature: temp,
      executionPath: 'server-proxy',
      systemPrompt: systemPrompt.slice(0, 1200),
      userPrompt: prompt.slice(0, 1200),
    });
    try {
      const resp = await fetch('/api/ai/smart-chat', {
        method: 'POST',
        headers: buildAiRequestHeaders(cfg),
        signal: options?.signal,
        body: JSON.stringify({
          prompt,
          systemPrompt,
          history: options?.history || [],
          jsonMode: Boolean(options?.jsonMode),
        }),
      });
      const json = (await resp.json().catch(() => null)) as {
        available?: boolean;
        text?: string;
        provider?: string;
        model?: string;
        error?: string;
        reason?: string;
      } | null;

      if (resp.ok && json?.available && json.text?.trim()) {
        options?.onChunk?.(json.text);
        finishAiLog(logId, {
          status: 'success',
          rawOutput: json.text,
          durationMs: Math.round(performance.now() - startedAt),
        });
        return {
          text: json.text.trim(),
          tier: 'cloud',
          providerLabel: `${(json.provider || cfg.provider).toUpperCase()} (${json.model || cfg.model})`,
          model: json.model || cfg.model,
        };
      }
      // Direct Groq browser fallback if backend proxy is unavailable or bypassed in standalone builds
      if (cfg.provider === 'groq') {
        const cleanKey = sanitizeApiKey(cfg.apiKey);
        if (cleanKey) {
          const text = await callOpenAiCompatibleChat(
            GROQ_CHAT_COMPLETIONS_URL,
            messages,
            {
              model: cfg.model || AI_PROVIDER_CATALOG.groq.defaultModel,
              apiKey: cleanKey,
              temperature: temp,
              onChunk: options?.onChunk,
              signal: options?.signal,
            }
          );
          finishAiLog(logId, {
            status: 'success',
            rawOutput: text,
            durationMs: Math.round(performance.now() - startedAt),
          });
          return {
            text,
            tier: 'cloud',
            providerLabel: `GROQ (${cfg.model})`,
            model: cfg.model,
          };
        }
      }
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: json?.error || json?.reason || 'Cloud unavailable',
        executionPath: 'autonomous-local',
      });
    } catch (err) {
      if (cfg.provider === 'groq') {
        try {
          const cleanKey = sanitizeApiKey(cfg.apiKey);
          if (cleanKey) {
            const text = await callOpenAiCompatibleChat(
              GROQ_CHAT_COMPLETIONS_URL,
              messages,
              {
                model: cfg.model || AI_PROVIDER_CATALOG.groq.defaultModel,
                apiKey: cleanKey,
                temperature: temp,
                onChunk: options?.onChunk,
                signal: options?.signal,
              }
            );
            finishAiLog(logId, {
              status: 'success',
              rawOutput: text,
              durationMs: Math.round(performance.now() - startedAt),
            });
            return {
              text,
              tier: 'cloud',
              providerLabel: `GROQ (${cfg.model})`,
              model: cfg.model,
            };
          }
        } catch {
          // Fall through to local cascade
        }
      }
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'Cloud error',
        executionPath: 'autonomous-local',
      });
    }
  }

  // Si l'utilisateur a explicitement choisi WebGPU, tenter WebGPU en priorité avant Ollama/LM Studio
  if (cfg.provider === 'webllm' && isWebLlmReady()) {
    const webState = getWebLlmState();
    const logId = startAiLog({
      source: options?.source || 'study',
      provider: 'webllm',
      model: webState.modelId,
      temperature: temp,
      executionPath: 'browser-direct',
      systemPrompt: systemPrompt.slice(0, 1200),
      userPrompt: prompt.slice(0, 1200),
    });
    try {
      const text = await runWebLlmChat(messages, {
        temperature: temp,
        onChunk: options?.onChunk,
        maxTokens: options?.maxTokens ?? 1800,
      });
      finishAiLog(logId, {
        status: 'success',
        rawOutput: text,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return {
        text,
        tier: 'webllm',
        providerLabel: `WebGPU (${webState.modelId})`,
        model: webState.modelId,
      };
    } catch (err) {
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'WebLLM error',
        executionPath: 'autonomous-local',
      });
    }
  }

  // Si l'utilisateur a explicitement choisi LM Studio, le tenter avant Ollama
  if (cfg.provider === 'lmstudio') {
    const activeLmModel = lmStudioDetection.selectedModel || cfg.model || 'local-model';
    const logId = startAiLog({
      source: options?.source || 'study',
      provider: 'lmstudio',
      model: activeLmModel,
      temperature: temp,
      executionPath: 'browser-direct',
      systemPrompt: systemPrompt.slice(0, 1200),
      userPrompt: prompt.slice(0, 1200),
    });
    try {
      const text = await callOpenAiCompatibleChat(getSafeLmStudioEndpoint(cfg), messages, {
        model: activeLmModel,
        temperature: temp,
        onChunk: options?.onChunk,
        signal: options?.signal,
      });
      finishAiLog(logId, {
        status: 'success',
        rawOutput: text,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return {
        text,
        tier: 'lmstudio',
        providerLabel: `LM Studio (${activeLmModel})`,
        model: activeLmModel,
      };
    } catch (err) {
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'LM Studio error',
        executionPath: 'autonomous-local',
      });
    }
  }

  // NIVEAU 2A : Ollama Local (détecté automatiquement sur localhost:11434 ou sélectionné)
  if (!ollamaDetection.checkedAt) {
    await detectLocalOllama();
  }
  const canTryOllama =
    ollamaDetection.detected || (cfg.provider === 'ollama' && Boolean(cfg.ollamaUrl));
  if (canTryOllama) {
    const activeOllamaModel =
      (cfg.provider === 'ollama' && ollamaDetection.availableModels.includes(cfg.model)
        ? cfg.model
        : ollamaDetection.selectedModel) ||
      (cfg.provider === 'ollama' ? cfg.model : 'qwen2.5:latest');
    const logId = startAiLog({
      source: options?.source || 'study',
      provider: 'ollama',
      model: activeOllamaModel,
      temperature: temp,
      executionPath: 'browser-direct',
      systemPrompt: systemPrompt.slice(0, 1200),
      userPrompt: prompt.slice(0, 1200),
    });
    try {
      const res = await callOllamaDirectChat(messages, {
        model: activeOllamaModel,
        temperature: temp,
        jsonMode: options?.jsonMode,
        onChunk: options?.onChunk,
        signal: options?.signal,
      });
      finishAiLog(logId, {
        status: 'success',
        rawOutput: res.text,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return {
        text: res.text,
        tier: 'ollama',
        providerLabel: `Ollama Local (${res.model})`,
        model: res.model,
      };
    } catch (err) {
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'Ollama unavailable',
        executionPath: 'autonomous-local',
      });
    }
  }

  // NIVEAU 2B : LM Studio auto-détecté sur localhost:1234
  if (!lmStudioDetection.checkedAt) {
    await detectLocalLmStudio();
  }
  if (cfg.provider !== 'lmstudio' && lmStudioDetection.detected) {
    const activeLmModel = lmStudioDetection.selectedModel || 'local-model';
    const logId = startAiLog({
      source: options?.source || 'study',
      provider: 'lmstudio',
      model: activeLmModel,
      temperature: temp,
      executionPath: 'browser-direct',
      systemPrompt: systemPrompt.slice(0, 1200),
      userPrompt: prompt.slice(0, 1200),
    });
    try {
      const text = await callOpenAiCompatibleChat(getSafeLmStudioEndpoint(cfg), messages, {
        model: activeLmModel,
        temperature: temp,
        onChunk: options?.onChunk,
        signal: options?.signal,
      });
      finishAiLog(logId, {
        status: 'success',
        rawOutput: text,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return {
        text,
        tier: 'lmstudio',
        providerLabel: `LM Studio (${activeLmModel})`,
        model: activeLmModel,
      };
    } catch (err) {
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'LM Studio error',
        executionPath: 'autonomous-local',
      });
    }
  }

  // NIVEAU 3 : Cerveau IA Navigateur (WebLLM / WebGPU) s'il est activé et prêt en cache
  if (cfg.provider !== 'webllm' && isWebLlmReady()) {
    const webState = getWebLlmState();
    const logId = startAiLog({
      source: options?.source || 'study',
      provider: 'webllm',
      model: webState.modelId,
      temperature: temp,
      executionPath: 'browser-direct',
      systemPrompt: systemPrompt.slice(0, 1200),
      userPrompt: prompt.slice(0, 1200),
    });
    try {
      const text = await runWebLlmChat(messages, {
        temperature: temp,
        onChunk: options?.onChunk,
        maxTokens: options?.maxTokens ?? 1800,
      });
      finishAiLog(logId, {
        status: 'success',
        rawOutput: text,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return {
        text,
        tier: 'webllm',
        providerLabel: `WebGPU (${webState.modelId})`,
        model: webState.modelId,
      };
    } catch (err) {
      finishAiLog(logId, {
        status: 'fallback',
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'WebLLM error',
        executionPath: 'autonomous-local',
      });
    }
  }

  // NIVEAU 4 : Moteur Algorithmique + Wikipédia Multilingue (0 ms, sans latence)
  return {
    text: '',
    tier: 'algorithmic',
    providerLabel: 'Algorithmic + Wikipedia',
    model: 'local-nlp',
  };
}

export async function runSmartAiJson<T>(
  prompt: string,
  systemPrompt: string,
  options?: Omit<SmartAiOptions, 'jsonMode' | 'onChunk'>
): Promise<{ data: T; tier: Exclude<SmartAiTier, 'algorithmic'>; providerLabel: string } | null> {
  const jsonSystem = `${systemPrompt}\n\nCRITICAL: Return ONLY valid RFC-8259 JSON matching the requested schema. No commentary outside JSON.`;
  const res = await runSmartAI(prompt, jsonSystem, {
    ...options,
    jsonMode: true,
  });
  if (res.tier === 'algorithmic' || !res.text.trim()) {
    return null;
  }
  try {
    const parsed = extractJsonFromText<T>(res.text);
    return {
      data: parsed,
      tier: res.tier,
      providerLabel: res.providerLabel,
    };
  } catch {
    return null;
  }
}

export async function callBrowserOllamaJson<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const cfg = loadAiConfig();
  const startedAt = performance.now();
  const activeModel =
    cfg.provider === 'ollama'
      ? ollamaDetection.selectedModel || cfg.model
      : cfg.provider === 'lmstudio'
        ? lmStudioDetection.selectedModel || cfg.model
        : cfg.provider === 'webllm'
          ? getWebLlmState().modelId
          : cfg.model;

  const logId = startAiLog({
    source: 'study',
    provider: cfg.provider,
    model: activeModel,
    temperature: clampTemperature(cfg.temperature),
    executionPath: 'browser-direct',
    systemPrompt,
    userPrompt,
  });

  try {
    if (cfg.provider === 'webllm') {
      if (!isWebLlmReady()) {
        throw new Error('WebGPU model not loaded yet');
      }
      const content = await runWebLlmChat(
        [
          { role: 'system', content: `${systemPrompt}\n\nReturn valid JSON only.` },
          { role: 'user', content: userPrompt },
        ],
        { temperature: clampTemperature(cfg.temperature), maxTokens: 1800 }
      );
      finishAiLog(logId, {
        status: 'success',
        rawOutput: content,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return extractJsonFromText<T>(content);
    }

    if (cfg.provider === 'lmstudio') {
      const content = await callOpenAiCompatibleChat(
        getSafeLmStudioEndpoint(cfg),
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { model: activeModel, temperature: clampTemperature(cfg.temperature) }
      );
      finishAiLog(logId, {
        status: 'success',
        rawOutput: content,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return extractJsonFromText<T>(content);
    }

    if (cfg.provider === 'custom') {
      const content = await callOpenAiCompatibleChat(
        getSafeCustomEndpoint(cfg),
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        {
          model: cfg.model,
          apiKey: cfg.apiKey,
          temperature: clampTemperature(cfg.temperature),
        }
      );
      finishAiLog(logId, {
        status: 'success',
        rawOutput: content,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return extractJsonFromText<T>(content);
    }

    const res = await callOllamaDirectChat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { model: activeModel, jsonMode: true }
    );
    finishAiLog(logId, {
      status: 'success',
      rawOutput: res.text,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return extractJsonFromText<T>(res.text);
  } catch (err) {
    finishAiLog(logId, {
      status: 'error',
      durationMs: Math.round(performance.now() - startedAt),
      errorMessage: err instanceof Error ? err.message : 'Browser AI call failed',
    });
    throw err;
  }
}

export async function streamBrowserOllamaChat(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  onToken: (chunk: string) => void
): Promise<string> {
  const cfg = loadAiConfig();
  const startedAt = performance.now();
  const sysMsg = messages.find((m) => m.role === 'system')?.content || '';
  const userMsg = messages[messages.length - 1]?.content || '';
  const activeModel =
    cfg.provider === 'ollama'
      ? ollamaDetection.selectedModel || cfg.model
      : cfg.provider === 'lmstudio'
        ? lmStudioDetection.selectedModel || cfg.model
        : cfg.provider === 'webllm'
          ? getWebLlmState().modelId
          : cfg.model;

  const logId = startAiLog({
    source: 'copilot',
    provider: cfg.provider,
    model: activeModel,
    temperature: clampTemperature(cfg.temperature),
    executionPath: 'browser-direct',
    systemPrompt: sysMsg,
    userPrompt: userMsg,
  });

  try {
    if (cfg.provider === 'webllm') {
      if (!isWebLlmReady()) throw new Error('WebGPU model not loaded yet');
      const fullText = await runWebLlmChat(messages, {
        temperature: clampTemperature(cfg.temperature),
        onChunk: onToken,
      });
      finishAiLog(logId, {
        status: 'success',
        rawOutput: fullText,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return fullText;
    }

    if (cfg.provider === 'lmstudio') {
      const fullText = await callOpenAiCompatibleChat(
        getSafeLmStudioEndpoint(cfg),
        messages,
        {
          model: activeModel,
          temperature: clampTemperature(cfg.temperature),
          onChunk: onToken,
        }
      );
      finishAiLog(logId, {
        status: 'success',
        rawOutput: fullText,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return fullText;
    }

    if (cfg.provider === 'custom') {
      const fullText = await callOpenAiCompatibleChat(
        getSafeCustomEndpoint(cfg),
        messages,
        {
          model: cfg.model,
          apiKey: cfg.apiKey,
          temperature: clampTemperature(cfg.temperature),
          onChunk: onToken,
        }
      );
      finishAiLog(logId, {
        status: 'success',
        rawOutput: fullText,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return fullText;
    }

    const res = await callOllamaDirectChat(messages, {
      model: activeModel,
      onChunk: onToken,
    });
    finishAiLog(logId, {
      status: 'success',
      rawOutput: res.text,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return res.text;
  } catch (err) {
    finishAiLog(logId, {
      status: 'error',
      durationMs: Math.round(performance.now() - startedAt),
      errorMessage: err instanceof Error ? err.message : 'Stream failed',
    });
    throw err;
  }
}

/* ========================================================================== */
/* VALIDATION RÉELLE DES CLÉS API (max_tokens: 5) & MODÈLES GROQ DYNAMIQUES    */
/* ========================================================================== */
export const GROQ_CHAT_COMPLETIONS_URL =
  'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';

export interface ApiKeyValidationResult {
  ok: boolean;
  statusCode: number;
  latencyMs: number;
  provider: AiProviderId;
  model: string;
  headline: string;
  detail: string;
}

export interface GroqModelsFetchResult {
  ok: boolean;
  statusCode: number;
  models: Array<{ id: string; label: string }>;
  error?: string;
}

export function getExpectedKeyFormat(provider: AiProviderId): string {
  switch (provider) {
    case 'groq':
      return 'gsk_...';
    case 'gemini':
      return 'AIza...';
    case 'openai':
      return 'sk-...';
    case 'anthropic':
      return 'sk-ant-...';
    case 'deepseek':
      return 'sk-...';
    case 'openrouter':
      return 'sk-or-...';
    case 'custom':
      return 'nvapi-... / sk-...';
    default:
      return 'gsk_... / AIza... / nvapi-... / sk-...';
  }
}

export function formatFriendlyApiError(
  statusCode: number,
  provider: AiProviderId,
  lang: LangCode,
  rawMsg?: string
): string {
  const expectedFmt = getExpectedKeyFormat(provider);
  const lower = (rawMsg || '').toLowerCase();

  if (statusCode === 401 || statusCode === 403 || lower.includes('401') || lower.includes('403') || lower.includes('invalid') || lower.includes('unauthorized')) {
    if (lang === 'en') {
      return `HTTP ${statusCode || 401} — Rejected API key. Check the expected format (${expectedFmt}).`;
    }
    if (lang === 'zh') {
      return `HTTP ${statusCode || 401} — API 密钥无效或被拒绝。请检查格式 (${expectedFmt})。`;
    }
    return `HTTP ${statusCode || 401} — Clé refusée ou invalide. Format attendu : ${expectedFmt}.`;
  }
  if (statusCode === 404 || lower.includes('404') || lower.includes('model_not_found') || lower.includes('decommissioned')) {
    if (lang === 'en') {
      return `HTTP ${statusCode || 404} — Model unavailable or retired. Select an active model and retry.`;
    }
    if (lang === 'zh') {
      return `HTTP ${statusCode || 404} — 所选模型不可用或已下线，请切换其他可用模型。`;
    }
    return `HTTP ${statusCode || 404} — Modèle indisponible ou expiré sur ce compte. Chargez ou changez de modèle.`;
  }
  if (statusCode === 429 || lower.includes('429') || lower.includes('rate') || lower.includes('quota')) {
    if (lang === 'en') {
      return `HTTP 429 — Quota or rate limit reached. Wait a moment or verify billing.`;
    }
    if (lang === 'zh') {
      return `HTTP 429 — 已达到速率限制或配额上限，请稍后再试。`;
    }
    return `HTTP 429 — Limite de requêtes ou quota atteint sur ce compte.`;
  }
  if (statusCode === 0 || lower.includes('network') || lower.includes('failed to fetch')) {
    if (lang === 'en') {
      return `Network unreachable — verify your internet connection (expected key: ${expectedFmt}).`;
    }
    if (lang === 'zh') {
      return `网络连接失败 — 请检查网络状态（密钥格式：${expectedFmt}）。`;
    }
    return `Réseau inaccessible — vérifiez votre connexion (format attendu : ${expectedFmt}).`;
  }
  if (lang === 'en') {
    return `HTTP ${statusCode || 400} — Connection check failed (expected format: ${expectedFmt}).`;
  }
  if (lang === 'zh') {
    return `HTTP ${statusCode || 400} — 连接校验失败（期望格式：${expectedFmt}）。`;
  }
  return `HTTP ${statusCode || 400} — Échec de validation (format attendu : ${expectedFmt}).`;
}

export async function fetchGroqModels(
  rawApiKey: string,
  lang: LangCode = 'fr'
): Promise<GroqModelsFetchResult> {
  const cleanKey = sanitizeApiKey(rawApiKey);
  if (!cleanKey) {
    return {
      ok: false,
      statusCode: 401,
      models: AI_PROVIDER_CATALOG.groq.models,
      error: formatFriendlyApiError(401, 'groq', lang),
    };
  }
  try {
    const resp = await fetch(GROQ_MODELS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cleanKey}`,
      },
    });
    if (!resp.ok) {
      return {
        ok: false,
        statusCode: resp.status,
        models: AI_PROVIDER_CATALOG.groq.models,
        error: formatFriendlyApiError(resp.status, 'groq', lang),
      };
    }
    const payload = (await resp.json().catch(() => null)) as {
      data?: Array<{ id?: string; active?: boolean }>;
    } | null;

    const rawIds = (payload?.data || [])
      .filter((m) => m && typeof m.id === 'string' && m.active !== false)
      .map((m) => m.id!.trim())
      .filter((id) => !/whisper|tts|playai|guard/i.test(id));

    const priorityIds = [
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'qwen/qwen3.8-27b',
    ];
    const uniqueIds = Array.from(new Set([...priorityIds.filter((id) => rawIds.includes(id) || id === 'openai/gpt-oss-120b'), ...rawIds]));
    const formatted = uniqueIds.map((id) => {
      const preset = AI_PROVIDER_CATALOG.groq.models.find((p) => p.id === id);
      return {
        id,
        label: preset ? preset.label : id,
      };
    });
    return {
      ok: true,
      statusCode: resp.status,
      models: formatted.length > 0 ? formatted : AI_PROVIDER_CATALOG.groq.models,
    };
  } catch {
    return {
      ok: false,
      statusCode: 0,
      models: AI_PROVIDER_CATALOG.groq.models,
      error: formatFriendlyApiError(0, 'groq', lang),
    };
  }
}

export async function validateCloudApiKey(params: {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  lang?: LangCode;
}): Promise<ApiKeyValidationResult> {
  const lang = params.lang || 'fr';
  const cleanKey = sanitizeApiKey(params.apiKey);
  const cat = AI_PROVIDER_CATALOG[params.provider] || AI_PROVIDER_CATALOG.groq;
  const model = (params.model || cat.defaultModel).trim();
  const startedAt = performance.now();

  if (!cleanKey) {
    return {
      ok: false,
      statusCode: 401,
      latencyMs: 1,
      provider: params.provider,
      model,
      headline:
        lang === 'en'
          ? 'Connection failed'
          : lang === 'zh'
            ? '连接失败'
            : 'Échec de connexion',
      detail: formatFriendlyApiError(401, params.provider, lang),
    };
  }

  // Direct Groq endpoint test (max_tokens: 5)
  if (params.provider === 'groq') {
    try {
      const resp = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cleanKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Ping' }],
          max_tokens: 5,
          temperature: 0,
        }),
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (resp.ok) {
        return {
          ok: true,
          statusCode: resp.status,
          latencyMs,
          provider: 'groq',
          model,
          headline:
            lang === 'en'
              ? 'Valid & connected key'
              : lang === 'zh'
                ? '密钥有效并已连接'
                : 'Clé valide et connectée',
          detail: `Groq · ${model} (${latencyMs} ms)`,
        };
      }
      return {
        ok: false,
        statusCode: resp.status,
        latencyMs,
        provider: 'groq',
        model,
        headline:
          lang === 'en'
            ? 'Connection failed'
            : lang === 'zh'
              ? '连接失败'
              : 'Échec de connexion',
        detail: formatFriendlyApiError(resp.status, 'groq', lang),
      };
    } catch {
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      return {
        ok: false,
        statusCode: 0,
        latencyMs,
        provider: 'groq',
        model,
        headline:
          lang === 'en'
            ? 'Connection failed'
            : lang === 'zh'
              ? '连接失败'
              : 'Échec de connexion',
        detail: formatFriendlyApiError(0, 'groq', lang),
      };
    }
  }

  // Server proxy /api/ai/test-connection (with maxTokens: 5) for other cloud providers
  try {
    const resp = await fetch('/api/ai/test-connection', {
      method: 'POST',
      headers: buildAiRequestHeaders({
        provider: params.provider,
        model,
        apiKey: cleanKey,
        temperature: 0.2,
      }),
    });
    const body = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      statusCode?: number;
      latencyMs?: number;
      model?: string;
      reason?: string;
      error?: string;
    } | null;
    const latencyMs =
      body?.latencyMs ?? Math.max(1, Math.round(performance.now() - startedAt));

    if (resp.ok && body?.ok) {
      return {
        ok: true,
        statusCode: 200,
        latencyMs,
        provider: params.provider,
        model: body.model || model,
        headline:
          lang === 'en'
            ? 'Valid & connected key'
            : lang === 'zh'
              ? '密钥有效并已连接'
              : 'Clé valide et connectée',
        detail: `${cat.shortLabel} · ${body.model || model} (${latencyMs} ms)`,
      };
    }

    const inferredStatus =
      body?.statusCode ||
      (body?.reason === 'AUTH_INVALID'
        ? 401
        : body?.reason === 'QUOTA_EXCEEDED'
          ? 429
          : resp.ok
            ? 401
            : resp.status);

    return {
      ok: false,
      statusCode: inferredStatus,
      latencyMs,
      provider: params.provider,
      model,
      headline:
        lang === 'en'
          ? 'Connection failed'
          : lang === 'zh'
            ? '连接失败'
            : 'Échec de connexion',
      detail: formatFriendlyApiError(
        inferredStatus,
        params.provider,
        lang,
        body?.error
      ),
    };
  } catch {
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    return {
      ok: false,
      statusCode: 0,
      latencyMs,
      provider: params.provider,
      model,
      headline:
        lang === 'en'
          ? 'Connection failed'
          : lang === 'zh'
            ? '连接失败'
            : 'Échec de connexion',
      detail: formatFriendlyApiError(0, params.provider, lang),
    };
  }
}

