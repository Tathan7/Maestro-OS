import { useEffect, useState } from 'react';
import {
  Code2,
  Cpu,
  Sliders,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { AiProviderConfig } from '../types/maestro';
import {
  AI_PROVIDER_CATALOG,
  loadAiConfig,
  saveAiConfig,
} from '../utils/aiProviderConfig';
import {
  clearAiTelemetryLogs,
  getAiTelemetryLogs,
  subscribeAiTelemetryLogs,
  type AiLogSource,
  type AiTelemetryEntry,
} from '../utils/aiTelemetryLog';
import { useI18n } from '../i18n/translations';

interface AiAdminConsoleDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenConnectors: () => void;
  onDebugCodeInStudio: (code: string, title: string) => void;
  onAiConfigUpdated?: (cfg: AiProviderConfig) => void;
}

export function AiAdminConsoleDrawer({
  isOpen,
  onClose,
  onOpenConnectors,
  onDebugCodeInStudio,
  onAiConfigUpdated,
}: AiAdminConsoleDrawerProps) {
  const { t } = useI18n();
  const [logs, setLogs] = useState<AiTelemetryEntry[]>(() => getAiTelemetryLogs());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<'all' | AiLogSource>('all');
  const [aiConfig, setAiConfig] = useState<AiProviderConfig>(() => loadAiConfig());

  useEffect(() => {
    const unsub = subscribeAiTelemetryLogs(() => {
      setLogs(getAiTelemetryLogs());
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (isOpen) {
      setAiConfig(loadAiConfig());
      setLogs(getAiTelemetryLogs());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredLogs =
    sourceFilter === 'all'
      ? logs
      : logs.filter((entry) => entry.source === sourceFilter);

  const selectedEntry =
    filteredLogs.find((e) => e.id === selectedId) || filteredLogs[0] || null;

  const activeCatalog = AI_PROVIDER_CATALOG[aiConfig.provider];

  function handleLiveConfigPatch(patch: Partial<AiProviderConfig>) {
    const updated = saveAiConfig({ ...aiConfig, ...patch });
    setAiConfig(updated);
    onAiConfigUpdated?.(updated);
  }

  return (
    <aside
      role="dialog"
      aria-modal="true"
      aria-label={t('console.title')}
      className="fixed inset-y-4 right-4 z-55 w-[min(780px,calc(100vw-32px))] rounded-2xl bg-[#0F131C]/96 border border-white/[0.08] shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#121621] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center">
            <Terminal className="w-4 h-4 text-emerald-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              {t('console.title')}
            </h2>
            <p className="text-[11px] text-[#94A3B8]">{t('console.subtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenConnectors();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5 text-sky-400" />
            <span>{t('connectors.headerBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => clearAiTelemetryLogs()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-300 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>{t('console.clearLogs')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('workspace.close')}
            className="p-1.5 rounded-lg border border-white/15 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Engine & Temperature Tuning Bar */}
      <div className="px-5 py-3 border-b border-white/10 bg-white/[0.02] grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
            {t('console.activeEngine')}
          </div>
          <div className="flex items-center gap-2 text-xs text-white font-semibold">
            <span className="font-mono-tabular px-1.5 py-0.5 rounded bg-emerald-400/15 border border-emerald-400/35 text-emerald-300 text-[10px]">
              {activeCatalog.badge}
            </span>
            <span className="truncate">{activeCatalog.label}</span>
          </div>
        </div>

        <div>
          <label className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
            {t('connectors.modelIdOverride')}
          </label>
          <input
            value={aiConfig.model}
            onChange={(e) => handleLiveConfigPatch({ model: e.target.value })}
            className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-1.5 font-mono-tabular text-[11px] text-white outline-none focus:border-sky-400"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
            <span className="inline-flex items-center gap-1">
              <Sliders className="w-3 h-3 text-sky-400" />
              {t('connectors.temperatureLabel')}
            </span>
            <span className="font-mono-tabular text-sky-300 font-semibold">
              {(aiConfig.temperature ?? 0.35).toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={aiConfig.temperature ?? 0.35}
            onChange={(e) =>
              handleLiveConfigPatch({ temperature: Number(e.target.value) })
            }
            className="w-full accent-sky-400 cursor-pointer"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="px-5 py-2 border-b border-white/10 bg-black/30 flex flex-wrap items-center gap-1.5">
        {(['all', 'planet-gen', 'copilot', 'study', 'parser'] as const).map((src) => (
          <button
            key={src}
            type="button"
            onClick={() => setSourceFilter(src)}
            className={`px-2.5 py-1 rounded-md text-[10px] font-mono-tabular uppercase tracking-wider cursor-pointer border ${
              sourceFilter === src
                ? 'bg-white text-zinc-950 border-white font-semibold'
                : 'bg-white/[0.03] text-zinc-400 border-white/10 hover:text-white'
            }`}
          >
            {src}
          </button>
        ))}
        <span className="ml-auto font-mono-tabular text-[10px] text-zinc-500">
          {t('console.logCount', { count: filteredLogs.length })}
        </span>
      </div>

      {/* Split Logs List + Payload Inspector */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
        <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-white/10 overflow-y-auto divide-y divide-white/[0.06]">
          {filteredLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              {t('console.emptyLogs')}
            </div>
          ) : (
            filteredLogs.map((entry) => {
              const isSelected = selectedEntry?.id === entry.id;
              const statusColor =
                entry.status === 'success'
                  ? 'text-emerald-300 border-emerald-400/40 bg-emerald-400/10'
                  : entry.status === 'fallback'
                    ? 'text-amber-300 border-amber-400/40 bg-amber-400/10'
                    : entry.status === 'error'
                      ? 'text-rose-300 border-rose-400/40 bg-rose-400/10'
                      : 'text-sky-300 border-sky-400/40 bg-sky-400/10';
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedId(entry.id)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-white/[0.07]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono-tabular text-[10px] uppercase text-sky-300">
                      {entry.source} · {entry.provider}
                    </span>
                    <span
                      className={`font-mono-tabular text-[9px] px-1.5 py-0.5 rounded border ${statusColor}`}
                    >
                      {entry.status}
                      {typeof entry.durationMs === 'number'
                        ? ` · ${entry.durationMs}ms`
                        : ''}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-200 line-clamp-2 break-words">
                    {entry.userPrompt || entry.systemPrompt}
                  </div>
                  <div className="mt-1 font-mono-tabular text-[10px] text-zinc-500">
                    {entry.model} · T={entry.temperature.toFixed(2)} ·{' '}
                    {entry.executionPath}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="md:col-span-7 overflow-y-auto p-4 space-y-3 bg-[#040509]">
          {!selectedEntry ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500">
              {t('console.selectPrompt')}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular text-[11px] text-zinc-400">
                  {new Date(selectedEntry.timestamp).toLocaleTimeString()} ·{' '}
                  {selectedEntry.executionPath}
                </span>
                {(selectedEntry.containsCode ||
                  selectedEntry.rawOutput.trim().length > 20) && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onDebugCodeInStudio(
                        selectedEntry.rawOutput,
                        selectedEntry.userPrompt.slice(0, 36) || 'Debug AI Output'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-400/20 border border-sky-400/45 text-sky-200 hover:bg-sky-400/30 cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>{t('console.debugInStudio')}</span>
                  </button>
                )}
              </div>

              {selectedEntry.errorMessage && (
                <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 p-2.5 text-xs text-rose-200 font-mono-tabular">
                  {selectedEntry.errorMessage}
                </div>
              )}

              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                  SYSTEM PROMPT
                </div>
                <pre className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10 font-mono-tabular text-[11px] text-zinc-300 whitespace-pre-wrap break-words max-h-32 overflow-y-auto">
                  {selectedEntry.systemPrompt || '—'}
                </pre>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                  USER PROMPT
                </div>
                <pre className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10 font-mono-tabular text-[11px] text-sky-200 whitespace-pre-wrap break-words max-h-36 overflow-y-auto">
                  {selectedEntry.userPrompt || '—'}
                </pre>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                  RAW AI OUTPUT
                </div>
                <pre className="p-3 rounded-lg bg-black/70 border border-white/12 font-mono-tabular text-[11px] text-emerald-300 whitespace-pre-wrap break-words max-h-72 overflow-y-auto">
                  {selectedEntry.rawOutput || '—'}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
