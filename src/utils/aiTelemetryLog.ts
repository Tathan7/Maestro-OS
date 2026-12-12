import type { AiProviderId } from '../types/maestro';

export type AiLogSource =
  | 'copilot'
  | 'planet-gen'
  | 'parser'
  | 'study'
  | 'tutor';

export type AiLogStatus = 'pending' | 'success' | 'fallback' | 'error';

export interface AiTelemetryEntry {
  id: string;
  timestamp: string;
  source: AiLogSource;
  provider: AiProviderId;
  model: string;
  temperature: number;
  executionPath: 'server-proxy' | 'browser-direct' | 'autonomous-local';
  durationMs?: number;
  systemPrompt: string;
  userPrompt: string;
  rawOutput: string;
  status: AiLogStatus;
  errorMessage?: string;
  containsCode?: boolean;
}

const MAX_LOGS = 60;
const logs: AiTelemetryEntry[] = [];
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

// Redact any accidental credential tokens before storing in log buffer
function sanitizeLogText(text: string): string {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/\b(sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gsk_[A-Za-z0-9_-]{12,})\b/g, '[REDACTED_KEY]');
}

export function startAiLog(entry: Omit<AiTelemetryEntry, 'id' | 'timestamp' | 'rawOutput' | 'status'>): string {
  const id = `ailog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: AiTelemetryEntry = {
    id,
    timestamp: new Date().toISOString(),
    source: entry.source,
    provider: entry.provider,
    model: entry.model,
    temperature: entry.temperature,
    executionPath: entry.executionPath,
    systemPrompt: sanitizeLogText(entry.systemPrompt).slice(0, 4000),
    userPrompt: sanitizeLogText(entry.userPrompt).slice(0, 8000),
    rawOutput: '',
    status: 'pending',
  };
  logs.unshift(item);
  if (logs.length > MAX_LOGS) {
    logs.length = MAX_LOGS;
  }
  notify();
  return id;
}

export function finishAiLog(
  id: string,
  patch: {
    status: AiLogStatus;
    rawOutput?: string;
    durationMs?: number;
    errorMessage?: string;
    executionPath?: AiTelemetryEntry['executionPath'];
    containsCode?: boolean;
  }
) {
  const target = logs.find((l) => l.id === id);
  if (!target) return;
  target.status = patch.status;
  if (typeof patch.rawOutput === 'string') {
    target.rawOutput = sanitizeLogText(patch.rawOutput).slice(0, 20000);
    target.containsCode =
      patch.containsCode ??
      (/<(div|canvas|svg|script|style)/i.test(target.rawOutput) ||
        /function\s+App\s*\(|mount\s*\(/i.test(target.rawOutput));
  }
  if (typeof patch.durationMs === 'number') target.durationMs = patch.durationMs;
  if (patch.errorMessage) target.errorMessage = sanitizeLogText(patch.errorMessage);
  if (patch.executionPath) target.executionPath = patch.executionPath;
  notify();
}

export function getAiTelemetryLogs(): AiTelemetryEntry[] {
  return [...logs];
}

export function clearAiTelemetryLogs() {
  logs.length = 0;
  notify();
}

export function subscribeAiTelemetryLogs(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
