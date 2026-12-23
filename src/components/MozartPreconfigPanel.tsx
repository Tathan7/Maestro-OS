import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import type {
  AiProviderId,
  MozartPreconfig,
  MozartPreconfigMode,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  AI_PROVIDER_CATALOG,
  getActiveAiEngineSummary,
  loadAiConfig,
  saveAiConfig,
  subscribeAiConfig,
  testActiveAiEngine,
  testAiConnection,
} from '../utils/aiProviderConfig';
import {
  loadMozartPreconfig,
  saveMozartPreconfig,
  subscribeMozartPreconfig,
} from '../utils/mozartPreconfig';
import {
  getWebLlmState,
  initWebLlmEngine,
  subscribeWebLlmState,
  type WebLlmStateSnapshot,
} from '../utils/webLlmEngine';
import { MozartAvatar } from './MozartAvatar';

const CLOUD_KEY_PROVIDERS: AiProviderId[] = [
  'gemini',
  'openai',
  'anthropic',
  'groq',
  'deepseek',
  'mistral',
  'openrouter',
];

interface MozartPreconfigPanelProps {
  compact?: boolean;
  onOpenConnectorsModal?: () => void;
  onClose?: () => void;
}

export function MozartPreconfigPanel({
  compact = false,
  onOpenConnectorsModal,
  onClose,
}: MozartPreconfigPanelProps) {
  const { lang, t } = useI18n();
  const [preconfig, setPreconfig] = useState<MozartPreconfig>(() =>
    loadMozartPreconfig()
  );
  const [aiCfg, setAiCfg] = useState(() => loadAiConfig());
  const [draftProvider, setDraftProvider] = useState<AiProviderId>(() => {
    const current = loadAiConfig();
    return CLOUD_KEY_PROVIDERS.includes(current.provider)
      ? current.provider
      : 'gemini';
  });
  const [draftModel, setDraftModel] = useState<string>(() => {
    const current = loadAiConfig();
    if (CLOUD_KEY_PROVIDERS.includes(current.provider)) return current.model;
    return AI_PROVIDER_CATALOG.gemini.defaultModel;
  });
  const [draftKey, setDraftKey] = useState<string>(() => loadAiConfig().apiKey || '');
  const [testing, setTesting] = useState(false);
  const [webState, setWebState] = useState<WebLlmStateSnapshot>(() =>
    getWebLlmState()
  );
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  useEffect(() => {
    const unsubPre = subscribeMozartPreconfig(setPreconfig);
    const unsubAi = subscribeAiConfig((next) => {
      setAiCfg(next);
    });
    const unsubWeb = subscribeWebLlmState(setWebState);
    return () => {
      unsubPre();
      unsubAi();
      unsubWeb();
    };
  }, []);

  async function handleEnableWebGpuNow() {
    setTestResult(null);
    try {
      await initWebLlmEngine(webState.modelId);
      setTestResult({
        ok: true,
        message: t('mozartSetup.webgpuReady'),
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : t('mozartSetup.webgpuUnsupported'),
      });
    }
  }

  const summary = getActiveAiEngineSummary(lang);

  function handleSelectMode(mode: MozartPreconfigMode) {
    const next = saveMozartPreconfig({ mode });
    setPreconfig(next);
    setTestResult(null);
  }

  function handleToggleAutoGenerate(checked: boolean) {
    const next = saveMozartPreconfig({ autoGenerateOnOpen: checked });
    setPreconfig(next);
  }

  function handleProviderChange(provider: AiProviderId) {
    setDraftProvider(provider);
    setDraftModel(AI_PROVIDER_CATALOG[provider].defaultModel);
    setTestResult(null);
  }

  function handleSavePersonalKey() {
    const saved = saveAiConfig({
      ...aiCfg,
      provider: draftProvider,
      model: draftModel,
      apiKey: draftKey.trim(),
    });
    setAiCfg(saved);
    const nextPre = saveMozartPreconfig({ mode: 'personal_key' });
    setPreconfig(nextPre);
    setTestResult({
      ok: true,
      message: t('mozartPre.keySaved'),
    });
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    const started = performance.now();
    try {
      if (preconfig.mode === 'local_deterministic') {
        setTestResult({
          ok: true,
          latencyMs: Math.max(1, Math.round(performance.now() - started)),
          message: t('mozartPre.localReadyMsg'),
        });
        return;
      }

      if (preconfig.mode === 'personal_key') {
        const res = await testAiConnection({
          ...aiCfg,
          provider: draftProvider,
          model: draftModel,
          apiKey: draftKey.trim(),
        });
        setTestResult({
          ok: res.ok,
          latencyMs: res.latencyMs,
          message: res.detail || (res.ok ? t('mozartPre.testOk') : t('mozartPre.testFail')),
        });
        return;
      }

      const res = await testActiveAiEngine(lang);
      setTestResult({
        ok: res.ok,
        latencyMs: res.latencyMs,
        message: res.reply,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : t('mozartPre.testFail'),
      });
    } finally {
      setTesting(false);
    }
  }

  const modeCards: Array<{
    id: MozartPreconfigMode;
    title: string;
    desc: string;
    icon: typeof Cpu;
  }> = [
    {
      id: 'local_deterministic',
      title: t('mozartPre.modeLocalTitle'),
      desc: t('mozartPre.modeLocalDesc'),
      icon: Cpu,
    },
    {
      id: 'personal_key',
      title: t('mozartPre.modeKeyTitle'),
      desc: t('mozartPre.modeKeyDesc'),
      icon: KeyRound,
    },
    {
      id: 'configured_profile',
      title: t('mozartPre.modeProfileTitle'),
      desc: t('mozartPre.modeProfileDesc'),
      icon: SlidersHorizontal,
    },
  ];

  const catalogEntry = AI_PROVIDER_CATALOG[draftProvider];

  return (
    <div
      className={`rounded-xl border p-3.5 space-y-3 ${compact ? '' : 'p-5 space-y-4'}`}
      style={{
        backgroundColor: 'var(--surface-canvas)',
        borderColor: 'var(--surface-border)',
        color: 'var(--text-primary)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <MozartAvatar size={compact ? 'xs' : 'sm'} />
          <div className="min-w-0">
            <div
              className="text-xs font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {t('mozartPre.title')}
            </div>
            <div
              className="text-[11px] truncate"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('mozartPre.subtitle')}
            </div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="maestro-surface-pill px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
          >
            {t('crud.close')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {modeCards.map((card) => {
          const active = preconfig.mode === card.id;
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleSelectMode(card.id)}
              className={`text-left rounded-xl border p-2.5 transition cursor-pointer ${
                active ? 'theme-pill-active' : ''
              }`}
              style={
                active
                  ? undefined
                  : {
                      backgroundColor: 'var(--surface-card)',
                      borderColor: 'var(--surface-border)',
                      color: 'var(--text-primary)',
                    }
              }
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{card.title}</span>
              </div>
              <p
                className="text-[10px] mt-1 leading-snug line-clamp-2"
                style={{
                  color: active ? 'inherit' : 'var(--text-secondary)',
                  opacity: active ? 0.9 : 1,
                }}
              >
                {card.desc}
              </p>
            </button>
          );
        })}
      </div>

      {preconfig.mode === 'personal_key' && (
        <div
          className="rounded-xl border p-3 space-y-2.5"
          style={{
            backgroundColor: 'var(--surface-card)',
            borderColor: 'var(--surface-border)',
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                className="block font-mono-tabular text-[10px] uppercase tracking-wider mb-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('mozartPre.providerLabel')}
              </label>
              <select
                value={draftProvider}
                onChange={(e) =>
                  handleProviderChange(e.target.value as AiProviderId)
                }
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--surface-canvas)',
                  borderColor: 'var(--surface-border)',
                  color: 'var(--text-primary)',
                }}
              >
                {CLOUD_KEY_PROVIDERS.map((pid) => (
                  <option key={pid} value={pid}>
                    {AI_PROVIDER_CATALOG[pid].shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                className="block font-mono-tabular text-[10px] uppercase tracking-wider mb-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('mozartPre.modelLabel')}
              </label>
              <select
                value={draftModel}
                onChange={(e) => setDraftModel(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--surface-canvas)',
                  borderColor: 'var(--surface-border)',
                  color: 'var(--text-primary)',
                }}
              >
                {catalogEntry.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder={t('mozartPre.apiKeyPlaceholder')}
              className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs outline-none font-mono-tabular"
              style={{
                backgroundColor: 'var(--surface-canvas)',
                borderColor: 'var(--surface-border)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={handleSavePersonalKey}
              className="maestro-primary-cta px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              {t('mozartPre.saveKeyBtn')}
            </button>
          </div>
          <p
            className="text-[10px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('mozartPre.keyPrivacyNote')}
          </p>
        </div>
      )}

      {preconfig.mode === 'configured_profile' && (
        <div
          className="rounded-xl border px-3 py-2.5 space-y-2"
          style={{
            backgroundColor: 'var(--surface-card)',
            borderColor: 'var(--surface-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div
                className="font-mono-tabular text-[10px] uppercase tracking-wider"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('mozartPre.activeProfileLabel')}
              </div>
              <div
                className="text-xs font-semibold truncate mt-0.5"
                style={{ color: 'var(--text-primary)' }}
              >
                {summary.engineName} · {summary.modelName}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {aiCfg.provider === 'webllm' && webState.status !== 'ready' && (
                <button
                  type="button"
                  disabled={webState.status === 'loading' || !webState.supported}
                  onClick={() => void handleEnableWebGpuNow()}
                  className="maestro-primary-cta inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {webState.status === 'loading' ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>
                        {t('mozartSetup.webgpuLoading', { pct: webState.progress })}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3 h-3" />
                      <span>{t('mozartSetup.webgpuLoadBtn')}</span>
                    </>
                  )}
                </button>
              )}
              {onOpenConnectorsModal && (
                <button
                  type="button"
                  onClick={onOpenConnectorsModal}
                  className="maestro-surface-pill px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  {t('mozartPre.openConnectorsBtn')}
                </button>
              )}
            </div>
          </div>

          {aiCfg.provider === 'webllm' && webState.status === 'loading' && (
            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-200"
                  style={{ width: `${Math.max(4, webState.progress)}%` }}
                />
              </div>
              <div className="font-mono-tabular text-[10px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {webState.progressText}
              </div>
            </div>
          )}

          {aiCfg.provider === 'webllm' && webState.status === 'ready' && (
            <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('mozartSetup.webgpuReady')}</span>
            </div>
          )}

          {aiCfg.provider === 'webllm' && !webState.supported && (
            <div className="text-[11px] text-amber-400">
              {t('mozartSetup.webgpuUnsupported')}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <label className="maestro-checkbox-label inline-flex items-center gap-2 text-xs cursor-pointer select-none">
          <input
            type="checkbox"
            checked={preconfig.autoGenerateOnOpen}
            onChange={(e) => handleToggleAutoGenerate(e.target.checked)}
            className="accent-[var(--theme-main)] w-3.5 h-3.5 cursor-pointer"
          />
          <span style={{ color: 'var(--text-primary)' }}>
            {t('mozartPre.autoGenerateLabel')}
          </span>
        </label>

        <button
          type="button"
          disabled={testing}
          onClick={() => void handleTestConnection()}
          className="maestro-surface-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-50"
        >
          {testing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>{t('mozartPre.testBtn')}</span>
        </button>
      </div>

      {testResult && (
        <div
          className={`rounded-lg border px-3 py-2 flex items-start gap-2 text-[11px] ${
            testResult.ok
              ? 'border-emerald-500/40 bg-emerald-500/10'
              : 'border-amber-500/45 bg-amber-500/10'
          }`}
          style={{ color: 'var(--text-primary)' }}
        >
          {testResult.ok ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 flex-1">
            <span>{testResult.message}</span>
            {typeof testResult.latencyMs === 'number' && (
              <span
                className="font-mono-tabular ml-2 text-[10px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {testResult.latencyMs} ms
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
