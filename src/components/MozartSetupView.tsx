import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { AiProviderId } from '../types/maestro';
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
import { saveMozartPreconfig } from '../utils/mozartPreconfig';
import {
  WEBLLM_MODELS,
  checkWebGpuSupport,
  getWebLlmState,
  initWebLlmEngine,
  setWebLlmModel,
  subscribeWebLlmState,
  type WebLlmStateSnapshot,
} from '../utils/webLlmEngine';
import { InteractiveGalaxy } from './InteractiveGalaxy';
import { LanguageDropdown } from './LanguageDropdown';
import { MaestroLogo } from './MaestroLogo';
import { MozartAvatar } from './MozartAvatar';
import type { AppearanceMode, SurfaceMode } from '../utils/themes';

export const MAESTRO_SKIP_MOZART_SETUP_KEY = 'maestro_skip_mozart_setup_v1';

export function readSkipMozartSetupPreference(): boolean {
  try {
    return localStorage.getItem(MAESTRO_SKIP_MOZART_SETUP_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeSkipMozartSetupPreference(skip: boolean): void {
  try {
    localStorage.setItem(MAESTRO_SKIP_MOZART_SETUP_KEY, skip ? 'true' : 'false');
  } catch {
    // Ignore storage failures
  }
}

type SetupChoice = 'pure' | 'webgpu' | 'key' | 'local';

const CLOUD_KEY_PROVIDERS: AiProviderId[] = [
  'gemini',
  'openai',
  'anthropic',
  'groq',
  'deepseek',
  'mistral',
  'openrouter',
];

interface MozartSetupViewProps {
  isOpen: boolean;
  effectsEnabled: boolean;
  appearanceMode?: AppearanceMode;
  surfaceMode?: SurfaceMode;
  onBack: () => void;
  onContinue: () => void;
  onSkipPure: () => void;
  onOpenAiConnectors: () => void;
}

export function MozartSetupView({
  isOpen,
  effectsEnabled,
  appearanceMode = 'night',
  surfaceMode = 'galaxy',
  onBack,
  onContinue,
  onSkipPure,
  onOpenAiConnectors,
}: MozartSetupViewProps) {
  const { lang, t } = useI18n();
  const [choice, setChoice] = useState<SetupChoice>('pure');
  const [rememberChoice, setRememberChoice] = useState<boolean>(() =>
    readSkipMozartSetupPreference()
  );
  const [aiCfg, setAiCfg] = useState(() => loadAiConfig());
  const [webState, setWebState] = useState<WebLlmStateSnapshot>(() =>
    getWebLlmState()
  );
  const [webGpuChecked, setWebGpuChecked] = useState<boolean | null>(null);
  const [draftProvider, setDraftProvider] = useState<AiProviderId>(() => {
    const current = loadAiConfig();
    return CLOUD_KEY_PROVIDERS.includes(current.provider)
      ? current.provider
      : 'gemini';
  });
  const [draftModel, setDraftModel] = useState<string>(() => {
    const current = loadAiConfig();
    return CLOUD_KEY_PROVIDERS.includes(current.provider)
      ? current.model
      : AI_PROVIDER_CATALOG.gemini.defaultModel;
  });
  const [draftKey, setDraftKey] = useState<string>(() => loadAiConfig().apiKey || '');
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  useEffect(() => {
    const unsubAi = subscribeAiConfig(setAiCfg);
    const unsubWeb = subscribeWebLlmState(setWebState);
    return () => {
      unsubAi();
      unsubWeb();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setRememberChoice(readSkipMozartSetupPreference());
    setFeedback(null);
    const cfg = loadAiConfig();
    if (cfg.apiKey && CLOUD_KEY_PROVIDERS.includes(cfg.provider)) {
      setChoice('key');
    } else if (cfg.provider === 'ollama' || cfg.provider === 'lmstudio' || cfg.provider === 'custom') {
      setChoice('local');
    } else if (cfg.provider === 'webllm') {
      setChoice('webgpu');
    } else {
      setChoice('pure');
    }
    void checkWebGpuSupport().then(setWebGpuChecked);
  }, [isOpen]);

  if (!isOpen) return null;

  const activeSummary = getActiveAiEngineSummary(lang);
  const catalogEntry = AI_PROVIDER_CATALOG[draftProvider];
  const isWebGpuSupported = webGpuChecked ?? webState.supported;
  const isWebGpuReady = webState.status === 'ready';
  const isWebGpuLoading = webState.status === 'loading';

  function handleSelectChoice(next: SetupChoice) {
    setChoice(next);
    setFeedback(null);
    if (next === 'pure') {
      saveMozartPreconfig({ mode: 'local_deterministic' });
    } else if (next === 'webgpu') {
      const saved = saveAiConfig({ ...aiCfg, provider: 'webllm' });
      setAiCfg(saved);
      saveMozartPreconfig({ mode: 'configured_profile', autoGenerateOnOpen: true });
    } else if (next === 'key') {
      saveMozartPreconfig({ mode: 'personal_key', autoGenerateOnOpen: true });
    } else if (next === 'local') {
      const targetProvider: AiProviderId =
        aiCfg.provider === 'lmstudio' || aiCfg.provider === 'custom'
          ? aiCfg.provider
          : 'ollama';
      const saved = saveAiConfig({ ...aiCfg, provider: targetProvider });
      setAiCfg(saved);
      saveMozartPreconfig({ mode: 'configured_profile', autoGenerateOnOpen: true });
    }
  }

  function handleSaveKey() {
    const saved = saveAiConfig({
      ...aiCfg,
      provider: draftProvider,
      model: draftModel,
      apiKey: draftKey.trim(),
    });
    setAiCfg(saved);
    saveMozartPreconfig({ mode: 'personal_key', autoGenerateOnOpen: true });
    setFeedback({ ok: true, message: t('mozartPre.keySaved') });
  }

  async function handleStartWebGpu() {
    setFeedback(null);
    const saved = saveAiConfig({ ...aiCfg, provider: 'webllm' });
    setAiCfg(saved);
    saveMozartPreconfig({ mode: 'configured_profile', autoGenerateOnOpen: true });
    try {
      await initWebLlmEngine(webState.modelId);
      setFeedback({ ok: true, message: t('mozartSetup.webgpuReady') });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('mozartSetup.webgpuUnsupported'),
      });
    }
  }

  async function handleTestLocal() {
    setTesting(true);
    setFeedback(null);
    try {
      if (choice === 'key') {
        const res = await testAiConnection({
          ...aiCfg,
          provider: draftProvider,
          model: draftModel,
          apiKey: draftKey.trim(),
        });
        setFeedback({
          ok: res.ok,
          latencyMs: res.latencyMs,
          message: res.detail || (res.ok ? t('mozartPre.testOk') : t('mozartPre.testFail')),
        });
      } else {
        const res = await testActiveAiEngine(lang);
        setFeedback({
          ok: res.ok,
          latencyMs: res.latencyMs,
          message: res.reply,
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('mozartPre.testFail'),
      });
    } finally {
      setTesting(false);
    }
  }

  function handleSkipPure() {
    saveMozartPreconfig({ mode: 'local_deterministic' });
    writeSkipMozartSetupPreference(rememberChoice);
    onSkipPure();
  }

  function handleConfirm() {
    if (choice === 'pure') {
      saveMozartPreconfig({ mode: 'local_deterministic' });
    } else if (choice === 'key') {
      if (draftKey.trim()) {
        const saved = saveAiConfig({
          ...aiCfg,
          provider: draftProvider,
          model: draftModel,
          apiKey: draftKey.trim(),
        });
        setAiCfg(saved);
      }
      saveMozartPreconfig({ mode: 'personal_key', autoGenerateOnOpen: true });
    } else if (choice === 'webgpu') {
      const saved = saveAiConfig({ ...aiCfg, provider: 'webllm' });
      setAiCfg(saved);
      saveMozartPreconfig({ mode: 'configured_profile', autoGenerateOnOpen: true });
    } else {
      saveMozartPreconfig({ mode: 'configured_profile', autoGenerateOnOpen: true });
    }
    writeSkipMozartSetupPreference(rememberChoice);
    onContinue();
  }

  const cards: Array<{
    id: SetupChoice;
    badge: string;
    title: string;
    desc: string;
    points: string[];
    icon: typeof Cpu;
    accentClass: string;
  }> = [
    {
      id: 'pure',
      badge: t('mozartSetup.pureBadge'),
      title: t('mozartSetup.pureTitle'),
      desc: t('mozartSetup.pureDesc'),
      points: [
        t('mozartSetup.purePoint1'),
        t('mozartSetup.purePoint2'),
        t('mozartSetup.purePoint3'),
      ],
      icon: Cpu,
      accentClass: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10',
    },
    {
      id: 'webgpu',
      badge: t('mozartSetup.webgpuBadge'),
      title: t('mozartSetup.webgpuTitle'),
      desc: t('mozartSetup.webgpuDesc'),
      points: [
        t('mozartSetup.webgpuPoint1'),
        t('mozartSetup.webgpuPoint2'),
        t('mozartSetup.webgpuPoint3'),
      ],
      icon: Sparkles,
      accentClass: 'text-sky-300 border-sky-400/35 bg-sky-500/10',
    },
    {
      id: 'key',
      badge: t('mozartSetup.keyBadge'),
      title: t('mozartSetup.keyTitle'),
      desc: t('mozartSetup.keyDesc'),
      points: [
        t('mozartSetup.keyPoint1'),
        t('mozartSetup.keyPoint2'),
        t('mozartSetup.keyPoint3'),
      ],
      icon: KeyRound,
      accentClass: 'text-violet-300 border-violet-400/35 bg-violet-500/10',
    },
    {
      id: 'local',
      badge: t('mozartSetup.localBadge'),
      title: t('mozartSetup.localTitle'),
      desc: t('mozartSetup.localDesc'),
      points: [
        t('mozartSetup.localPoint1'),
        t('mozartSetup.localPoint2'),
        t('mozartSetup.localPoint3'),
      ],
      icon: Server,
      accentClass: 'text-amber-300 border-amber-400/35 bg-amber-500/10',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('mozartSetup.title')}
      className="maestro-surface-dialog fixed inset-0 z-[54] flex flex-col items-center justify-start px-4 py-8 sm:px-6 bg-gradient-to-b from-[#05070C] to-[#0A0D16] text-[#E2E8F0] overflow-y-auto select-none"
    >
      {/* Interactive Galaxy Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
        <InteractiveGalaxy
          effectsEnabled={effectsEnabled}
          hoverBoost={choice !== 'pure'}
          appearanceMode={appearanceMode}
          surfaceMode={surfaceMode}
        />
      </div>

      <div
        aria-hidden="true"
        className="maestro-briefing-vignette pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 34%, transparent 22%, rgba(5,7,12,0.74) 100%)',
        }}
      />

      {/* Top Bar */}
      <div className="fixed top-4 left-4 right-4 z-50 flex items-center justify-between gap-3 pointer-events-none">
        <div className="maestro-surface-pill pointer-events-auto flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[rgba(12,15,24,0.86)] border border-white/[0.08]">
          <MaestroLogo size="sm" variant="compact" effectsEnabled={effectsEnabled} />
          <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#94A3B8] hidden sm:inline">
            {t('mozartSetup.badge')}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <LanguageDropdown />
          <button
            type="button"
            onClick={handleSkipPure}
            className="maestro-surface-pill inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgba(12,15,24,0.86)] hover:bg-white/[0.08] border border-white/[0.12] text-xs font-medium text-[#E2E8F0] cursor-pointer transition-colors"
          >
            <span>{t('mozartSetup.skipPureBtn')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-40 pointer-events-auto w-full max-w-5xl my-auto pt-14 pb-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="inline-flex items-center justify-center p-2.5 rounded-full border border-white/[0.10] bg-[#121621]/85">
            <MozartAvatar size="lg" isThinking={isWebGpuLoading} className="!w-12 !h-12" />
          </div>
          <div className="space-y-1.5 max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5F9]">
              {t('mozartSetup.title')}
            </h1>
            <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
              {t('mozartSetup.subtitle')}
            </p>
          </div>
        </div>

        {/* 4 Configuration Option Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {cards.map((card) => {
            const Icon = card.icon;
            const active = choice === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleSelectChoice(card.id)}
                className={`text-left rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer ${
                  active
                    ? 'border-white/45 bg-[#161C2C]/95 shadow-2xl ring-1 ring-white/15'
                    : 'border-white/[0.09] bg-[#0F131E]/88 hover:border-white/25 hover:bg-[#141927]/92'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border font-mono-tabular text-[9px] uppercase tracking-wider font-semibold ${card.accentClass}`}
                    >
                      {card.badge}
                    </span>
                    {active && (
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white text-[#0A0C12]">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[#E2E8F0] shrink-0" />
                    <h2 className="text-sm font-semibold text-[#F1F5F9] leading-snug">
                      {card.title}
                    </h2>
                  </div>

                  <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                    {card.desc}
                  </p>
                </div>

                <ul className="space-y-1.5 pt-2.5 border-t border-white/[0.07]">
                  {card.points.map((pt) => (
                    <li
                      key={pt}
                      className="flex items-start gap-1.5 text-[10px] text-[#CBD5E1] leading-snug"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        {/* Inline Configuration Drawer for the Active Choice */}
        <div className="maestro-surface-card rounded-2xl border border-white/[0.10] bg-[#0F131E]/92 p-4 sm:p-5 space-y-3 shadow-2xl select-text">
          {choice === 'pure' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="text-xs text-[#E2E8F0]">
                  <span className="font-semibold text-[#F1F5F9]">
                    {t('mozartSetup.pureTitle')}
                  </span>
                  <span className="text-[#94A3B8] ml-2">
                    {t('mozartPre.localReadyMsg')}
                  </span>
                </div>
              </div>
              <span className="font-mono-tabular text-[10px] px-2.5 py-1 rounded-md border border-emerald-400/35 bg-emerald-500/10 text-emerald-300">
                0 ms · 0 API
              </span>
            </div>
          )}

          {choice === 'webgpu' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[220px]">
                  <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                    {t('mozartPre.modelLabel')}
                  </label>
                  <select
                    value={webState.modelId}
                    disabled={isWebGpuLoading}
                    onChange={(e) => setWebLlmModel(e.target.value)}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#0A0C12] px-3 py-2 text-xs text-[#F1F5F9] outline-none"
                  >
                    {WEBLLM_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.vramHint})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 pt-4">
                  {isWebGpuReady ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('mozartSetup.webgpuReady')}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isWebGpuLoading || !isWebGpuSupported}
                      onClick={() => void handleStartWebGpu()}
                      className="maestro-primary-cta inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isWebGpuLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {t('mozartSetup.webgpuLoading', { pct: webState.progress })}
                          </span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          <span>{t('mozartSetup.webgpuLoadBtn')}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {isWebGpuLoading && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-sky-400 transition-all duration-200"
                      style={{ width: `${Math.max(4, webState.progress)}%` }}
                    />
                  </div>
                  <p className="font-mono-tabular text-[10px] text-[#94A3B8] truncate">
                    {webState.progressText}
                  </p>
                </div>
              )}

              {!isWebGpuSupported && (
                <p className="text-[11px] text-amber-300">
                  {t('mozartSetup.webgpuUnsupported')}
                </p>
              )}
            </div>
          )}

          {choice === 'key' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                    {t('mozartPre.providerLabel')}
                  </label>
                  <select
                    value={draftProvider}
                    onChange={(e) => {
                      const pid = e.target.value as AiProviderId;
                      setDraftProvider(pid);
                      setDraftModel(AI_PROVIDER_CATALOG[pid].defaultModel);
                      setFeedback(null);
                    }}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#0A0C12] px-2.5 py-2 text-xs text-[#F1F5F9] outline-none"
                  >
                    {CLOUD_KEY_PROVIDERS.map((pid) => (
                      <option key={pid} value={pid}>
                        {AI_PROVIDER_CATALOG[pid].shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                    {t('mozartPre.modelLabel')}
                  </label>
                  <select
                    value={draftModel}
                    onChange={(e) => setDraftModel(e.target.value)}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#0A0C12] px-2.5 py-2 text-xs text-[#F1F5F9] outline-none"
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
                  className="flex-1 min-w-0 rounded-lg border border-white/[0.12] bg-[#0A0C12] px-3 py-2 text-xs text-[#F1F5F9] font-mono-tabular outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="maestro-primary-cta px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {t('mozartPre.saveKeyBtn')}
                </button>
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTestLocal()}
                  className="maestro-surface-pill inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.12] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {testing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{t('mozartPre.testBtn')}</span>
                </button>
              </div>
              <p className="text-[10px] text-[#94A3B8]">
                {t('mozartPre.keyPrivacyNote')}
              </p>
            </div>
          )}

          {choice === 'local' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  {t('mozartPre.activeProfileLabel')}
                </div>
                <div className="text-xs font-semibold text-[#F1F5F9] mt-0.5">
                  {activeSummary.engineName} · {activeSummary.modelName}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTestLocal()}
                  className="maestro-surface-pill inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.12] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {testing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{t('mozartPre.testBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAiConnectors}
                  className="maestro-surface-pill inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.14] text-xs font-semibold cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t('mozartPre.openConnectorsBtn')}</span>
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-lg border px-3 py-2 flex items-start gap-2 text-[11px] ${
                feedback.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                  : 'border-amber-500/45 bg-amber-500/10 text-amber-100'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
              {typeof feedback.latencyMs === 'number' && (
                <span className="font-mono-tabular ml-auto text-[10px] opacity-80">
                  {feedback.latencyMs} ms
                </span>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('mozartSetup.backBtn')}</span>
            </button>

            <label className="maestro-checkbox-label inline-flex items-center gap-2 text-xs text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberChoice}
                onChange={(e) => setRememberChoice(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-[#0F172A] cursor-pointer"
              />
              <span>{t('mozartSetup.dontShowAgain')}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSkipPure}
              className="maestro-surface-pill px-4 py-2.5 rounded-xl border border-white/[0.14] text-xs font-semibold text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer transition-colors"
            >
              {t('mozartSetup.skipPureBtn')}
            </button>

            <button
              type="button"
              onClick={handleConfirm}
              className="maestro-primary-cta group inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0A0C12] font-semibold text-xs sm:text-sm shadow-lg cursor-pointer transition-all active:scale-[0.98]"
            >
              <span>{t('mozartSetup.continueBtn')}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
