import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  X,
  Zap,
} from 'lucide-react';
import {
  MaestroCodeIcon,
  MaestroKeyIcon,
  MaestroMozartIcon,
} from './MaestroIcons';
import type {
  AiProviderId,
  ComptaState,
  CopilotAction,
  CopilotMessage,
  CopilotPersonaId,
  LangCode,
  ProjectData,
  SelectionState,
} from '../types/maestro';
import { SimpleVocabBanner, VocabularyToggle } from './VocabularyToggle';
import { getCopilotVocabHint, useVocabularyMode } from '../utils/vocabularyMode';
import { fmtMoney } from '../data/presets';
import { useI18n } from '../i18n/translations';
import {
  parseCopilotActionsFromText,
  runAutonomousCopilot,
} from '../utils/autonomousCopilot';
import { classifyAiError, formatAiErrorMessage } from '../utils/safeJson';
import {
  AI_PROVIDER_CATALOG,
  buildAiRequestHeaders,
  fetchGroqModels,
  getActiveAiEngineSummary,
  getExpectedKeyFormat,
  getLmStudioDetectionState,
  getOllamaDetectionState,
  GROQ_CHAT_COMPLETIONS_URL,
  hasUserCloudKey,
  loadAiConfig,
  runSmartAI,
  sanitizeApiKey,
  saveAiConfig,
  subscribeAiConfig,
  subscribeLmStudioDetection,
  subscribeOllamaDetection,
  validateCloudApiKey,
  type ApiKeyValidationResult,
} from '../utils/aiProviderConfig';
import {
  getWebLlmState,
  initWebLlmEngine,
  isWebLlmReady,
  subscribeWebLlmState,
} from '../utils/webLlmEngine';
import { summarizeCourseWithSmartAI } from '../utils/studyEngine';
import { finishAiLog, startAiLog } from '../utils/aiTelemetryLog';
import {
  buildLearningMemoryPromptContext,
  getScopedLearningMemory,
} from '../utils/learningMemory';
import type { AppThemeKey } from '../utils/themes';
import { MozartAvatar } from './MozartAvatar';

export type MozartTierMode = 'local' | 'free' | 'byok';

const MOZART_TIER_KEY = 'maestro_mozart_tier_v1';

const BYOK_PROVIDERS: AiProviderId[] = [
  'groq',
  'gemini',
  'openai',
  'anthropic',
  'deepseek',
  'mistral',
  'openrouter',
];

interface CopilotDrawerProps {
  isOpen: boolean;
  themeKey: AppThemeKey;
  projectData: ProjectData;
  comptaState: ComptaState;
  selection: SelectionState;
  onExecuteActions: (actions: CopilotAction[]) => number;
  onOpenAiConnectors?: () => void;
  onClose: () => void;
}

export function syncCopilotPersona(themeKey: AppThemeKey): CopilotPersonaId {
  if (themeKey === 'purple') return 'study';
  if (themeKey === 'green') return 'compta';
  if (themeKey === 'red') return 'project';
  return 'nu';
}

function renderInlineFormatting(line: string, keyPrefix: string): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={`${keyPrefix}_b_${i}`} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={`${keyPrefix}_c_${i}`}
          className="px-1 py-0.5 rounded bg-white/10 font-mono-tabular text-[11px] text-sky-300"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${keyPrefix}_t_${i}`}>{tok}</span>;
  });
}

function renderFormattedTextSegment(text: string, segPrefix: string): ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={`${segPrefix}_sp_${idx}`} className="h-1" />;
        }
        if (/^#{1,3}\s+/.test(line)) {
          const heading = line.replace(/^#{1,3}\s+/, '');
          return (
            <div
              key={`${segPrefix}_h_${idx}`}
              className="text-xs font-semibold text-white pt-1"
            >
              {renderInlineFormatting(heading, `${segPrefix}_h_${idx}`)}
            </div>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          const content = line.replace(/^[-*•]\s+/, '');
          return (
            <div key={`${segPrefix}_li_${idx}`} className="flex items-start gap-2 pl-1">
              <span className="text-[#C7D2E6] shrink-0">•</span>
              <span>{renderInlineFormatting(content, `${segPrefix}_li_${idx}`)}</span>
            </div>
          );
        }
        if (/^\d+[.)]\s+/.test(line)) {
          const match = line.match(/^(\d+[.)])\s+(.*)$/);
          if (match) {
            return (
              <div key={`${segPrefix}_ol_${idx}`} className="flex items-start gap-2 pl-1">
                <span className="font-mono-tabular text-[#C7D2E6] shrink-0">
                  {match[1]}
                </span>
                <span>{renderInlineFormatting(match[2], `${segPrefix}_ol_${idx}`)}</span>
              </div>
            );
          }
        }
        return (
          <p key={`${segPrefix}_p_${idx}`}>
            {renderInlineFormatting(line, `${segPrefix}_p_${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

function renderFormattedMessage(text: string): ReactNode {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-2">
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```') && part.length >= 6) {
          const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre
              key={`code_${idx}`}
              className="p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono-tabular text-[11px] text-emerald-300 overflow-x-auto whitespace-pre"
            >
              <code>{inner.trimEnd()}</code>
            </pre>
          );
        }
        if (!part.trim()) return null;
        return (
          <div key={`txt_${idx}`}>
            {renderFormattedTextSegment(part, `seg_${idx}`)}
          </div>
        );
      })}
    </div>
  );
}

export function CopilotDrawer({
  isOpen,
  themeKey,
  projectData,
  comptaState,
  selection,
  onExecuteActions,
  onOpenAiConnectors,
  onClose,
}: CopilotDrawerProps) {
  const { lang, t } = useI18n();
  const { vocabMode } = useVocabularyMode();
  const copilotVocabHint = getCopilotVocabHint(lang as LangCode, vocabMode);
  const activePersona = syncCopilotPersona(themeKey);
  const welcomeKey = `copilot.welcome.${activePersona}`;
  const roleLabel = t(`copilot.role.${activePersona}`);

  const [messages, setMessages] = useState<CopilotMessage[]>(() => [
    {
      id: 'welcome',
      sender: 'ai',
      text: t(`copilot.welcome.${syncCopilotPersona(themeKey)}`),
    },
  ]);
  const [appliedActionsMap, setAppliedActionsMap] = useState<Record<string, number>>({});
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiStatusVersion, setAiStatusVersion] = useState(0);

  // 3-Tier Harmonized Architecture state
  const [tierMode, setTierMode] = useState<MozartTierMode>(() => {
    try {
      const saved = localStorage.getItem(MOZART_TIER_KEY);
      if (saved === 'local' || saved === 'free' || saved === 'byok') return saved;
    } catch {
      // Ignore storage read error
    }
    return hasUserCloudKey() ? 'byok' : 'free';
  });
  const [isByokPanelOpen, setIsByokPanelOpen] = useState(false);

  const initialCfg = loadAiConfig();
  const [byokProvider, setByokProvider] = useState<AiProviderId>(() =>
    AI_PROVIDER_CATALOG[initialCfg.provider]?.group === 'cloud'
      ? initialCfg.provider
      : 'groq'
  );
  const [byokModel, setByokModel] = useState<string>(() =>
    AI_PROVIDER_CATALOG[initialCfg.provider]?.group === 'cloud'
      ? initialCfg.model
      : AI_PROVIDER_CATALOG.groq.defaultModel
  );
  const [byokKey, setByokKey] = useState<string>(() =>
    AI_PROVIDER_CATALOG[initialCfg.provider]?.group === 'cloud'
      ? initialCfg.apiKey || ''
      : ''
  );
  const [showByokKey, setShowByokKey] = useState(false);
  const [validatingKey, setValidatingKey] = useState(false);
  const [validationResult, setValidationResult] =
    useState<ApiKeyValidationResult | null>(null);
  const [loadingGroqModels, setLoadingGroqModels] = useState(false);
  const [groqModels, setGroqModels] = useState<Array<{ id: string; label: string }>>(
    () => AI_PROVIDER_CATALOG.groq.models
  );

  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prevPersonaRef = useRef<CopilotPersonaId>(activePersona);

  useEffect(() => {
    const syncFromStore = () => {
      setAiStatusVersion((v) => v + 1);
      const latest = loadAiConfig();
      if (AI_PROVIDER_CATALOG[latest.provider]?.group === 'cloud') {
        setByokProvider(latest.provider);
        setByokModel(latest.model);
        setByokKey(latest.apiKey || '');
      }
    };
    const u1 = subscribeAiConfig(syncFromStore);
    const u2 = subscribeWebLlmState(() => setAiStatusVersion((v) => v + 1));
    const u3 = subscribeOllamaDetection(() => setAiStatusVersion((v) => v + 1));
    const u4 = subscribeLmStudioDetection(() => setAiStatusVersion((v) => v + 1));
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, []);

  void aiStatusVersion;
  const activeAiSummary = getActiveAiEngineSummary(lang);
  const webLlmState = getWebLlmState();
  const currentCfg = loadAiConfig();

  useEffect(() => {
    const switchedPersona = prevPersonaRef.current !== activePersona;
    prevPersonaRef.current = activePersona;
    const nextWelcome = t(welcomeKey);
    setMessages((prev) => {
      const updated = prev.map((m) =>
        m.id === 'welcome' ? { ...m, text: nextWelcome } : m
      );
      if (switchedPersona && prev.length > 1) {
        return [
          ...updated,
          {
            id: `persona_${Date.now()}`,
            sender: 'ai',
            text: `_${t('copilot.personaSwitched', { role: roleLabel })}_`,
          },
        ];
      }
      return updated;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, activePersona]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!isOpen) return null;

  function selectTier(next: MozartTierMode) {
    setTierMode(next);
    try {
      localStorage.setItem(MOZART_TIER_KEY, next);
    } catch {
      // Ignore storage error
    }
    if (next === 'byok') {
      setIsByokPanelOpen(true);
    } else {
      setIsByokPanelOpen(false);
    }
  }

  function handleSelectByokProvider(provider: AiProviderId) {
    const cat = AI_PROVIDER_CATALOG[provider];
    setByokProvider(provider);
    setByokModel(
      currentCfg.provider === provider && currentCfg.model
        ? currentCfg.model
        : cat.defaultModel
    );
    if (currentCfg.provider === provider) {
      setByokKey(currentCfg.apiKey || '');
    }
    setValidationResult(null);
  }

  async function handleLoadGroqModels() {
    const clean = byokKey.trim();
    setByokKey(clean);
    setLoadingGroqModels(true);
    setValidationResult(null);
    try {
      const res = await fetchGroqModels(clean, lang);
      setGroqModels(res.models);
      if (res.ok && res.models.length > 0 && !res.models.some((m) => m.id === byokModel)) {
        setByokModel(res.models[0].id);
      }
      if (!res.ok && res.error) {
        setValidationResult({
          ok: false,
          statusCode: res.statusCode,
          latencyMs: 1,
          provider: 'groq',
          model: byokModel,
          headline: t('byok.failBadge'),
          detail: res.error,
        });
      }
    } finally {
      setLoadingGroqModels(false);
    }
  }

  async function handleTestAndValidateKey() {
    const clean = byokKey.trim();
    setByokKey(clean);
    setValidatingKey(true);
    setValidationResult(null);
    try {
      const res = await validateCloudApiKey({
        provider: byokProvider,
        apiKey: clean,
        model: byokModel,
        lang,
      });
      setValidationResult(res);
      if (res.ok) {
        saveAiConfig({
          ...loadAiConfig(),
          provider: byokProvider,
          model: res.model,
          apiKey: clean,
        });
        selectTier('byok');
      }
    } finally {
      setValidatingKey(false);
    }
  }

  function handleSaveByokOnly() {
    const clean = byokKey.trim();
    setByokKey(clean);
    if (!clean) return;
    saveAiConfig({
      ...loadAiConfig(),
      provider: byokProvider,
      model: byokModel.trim() || AI_PROVIDER_CATALOG[byokProvider].defaultModel,
      apiKey: clean,
    });
    selectTier('byok');
    setIsByokPanelOpen(false);
  }

  const suggestions =
    activePersona === 'study'
      ? [
          t('copilot.sug.studyConcept'),
          t('copilot.sug.studyExam'),
          t('copilot.sug.studyGaps'),
          t('copilot.sug.studyExample'),
        ]
      : activePersona === 'compta'
        ? [
            t('copilot.sug.comptaProfit'),
            t('copilot.sug.comptaCash'),
            t('copilot.sug.comptaPayroll'),
            t('copilot.sug.comptaTax'),
          ]
        : activePersona === 'project'
          ? [
              t('copilot.sug.projAudit'),
              t('copilot.sug.projPlan'),
              t('copilot.sug.projSynth'),
              t('copilot.sug.projRisks'),
            ]
          : [
              t('copilot.sug.nuMath'),
              t('copilot.sug.nuIdea'),
              t('copilot.sug.nuEq'),
              t('copilot.sug.nuStart'),
            ];

  function buildContext(): string {
    const lines: string[] = [
      `Active project: ${projectData.title}`,
      ...(projectData.domain ? [`Domain: ${projectData.domain}`] : []),
    ];

    if (projectData.isStudyMode && projectData.studyData) {
      lines.push(`Study Subject: ${projectData.studyData.subject}`);
      const themes =
        projectData.studyData.detectedThemes ||
        projectData.studyData.detectedChapters;
      if (themes?.length) {
        lines.push(`Course themes: ${themes.join(' | ')}`);
      }
      const courseBody =
        projectData.studyData.generatedCourseContent ||
        projectData.studyData.courseText;
      if (courseBody) {
        lines.push(`Generated Course:\n${courseBody.slice(0, 36000)}`);
      }
      return lines.join('\n');
    }

    if (projectData.isComptaMode) {
      const ca = comptaState.salesGoods + comptaState.salesServices;
      const va = ca - comptaState.costGoods - comptaState.externalCharges;
      const ebe = va - comptaState.taxesDuties - comptaState.payrollTotal;
      const rcai = ebe - comptaState.depreciation + comptaState.financialNet;
      const netResult =
        rcai > 0 ? rcai * (1 - comptaState.corpTaxRate / 100) : rcai;
      const capitauxPropres =
        comptaState.shareCapital + comptaState.reservesRetained + netResult;
      const frng =
        capitauxPropres + comptaState.financialDebt - comptaState.fixedAssetsNet;
      const bfr =
        comptaState.inventoryVal +
        comptaState.receivablesClients -
        (comptaState.payablesSuppliers + comptaState.taxSocialDebt);

      lines.push(
        `Accounting: ${comptaState.companyName} (${comptaState.fiscalYear}, ${comptaState.currency})`
      );
      lines.push(
        `SIG: CA=${fmtMoney(ca, comptaState.currency)}, VA=${fmtMoney(va, comptaState.currency)}, EBE=${fmtMoney(ebe, comptaState.currency)}, Net=${fmtMoney(netResult, comptaState.currency)}, FRNG=${fmtMoney(frng, comptaState.currency)}, BFR=${fmtMoney(bfr, comptaState.currency)}`
      );
    }

    if (projectData.importedPlanText) {
      lines.push(
        `Imported plan text:\n${projectData.importedPlanText.slice(0, 2500)}`
      );
    }

    if (projectData.poles.length === 0) {
      lines.push('Architecture: Blank Maestro Nu (0 planets).');
    } else {
      lines.push('Poles & documents:');
      let contentBudget = 16000;
      projectData.poles.forEach((p) => {
        lines.push(
          `- ${p.name} : ${
            p.subSpheres.length > 0
              ? p.subSpheres
                  .map(
                    (s) =>
                      `${s.name} [${s.status}${s.file ? `: ${s.file}` : ''}]`
                  )
                  .join(', ')
              : 'none'
          }`
        );
        p.subSpheres.forEach((s) => {
          if (s.rawContent && contentBudget > 0) {
            const snippet = s.rawContent.slice(0, Math.min(3500, contentBudget));
            contentBudget -= snippet.length;
            lines.push(`  [${s.file || s.name}] :\n${snippet}`);
          }
        });
      });
    }

    return lines.join('\n');
  }

  function handleResetChat() {
    abortRef.current?.abort();
    setLoading(false);
    setMessages([{ id: 'welcome', sender: 'ai', text: t(welcomeKey) }]);
  }

  async function tryDirectGroqStream(
    q: string,
    contextStr: string,
    copilotHistory: CopilotMessage[],
    signal: AbortSignal,
    onToken: (acc: string) => void
  ): Promise<string | null> {
    const cfg = loadAiConfig();
    const cleanKey = sanitizeApiKey(cfg.apiKey);
    if (cfg.provider !== 'groq' || !cleanKey) return null;

    const resp = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanKey}`,
      },
      body: JSON.stringify({
        model: cfg.model || AI_PROVIDER_CATALOG.groq.defaultModel,
        stream: true,
        temperature: cfg.temperature ?? 0.35,
        messages: [
          {
            role: 'system',
            content: `You are Mozart, the MAESTRO OS AI companion (${activePersona}). Respond in ${lang}.\nContext:\n${contextStr.slice(0, 18000)}`,
          },
          ...copilotHistory.map((m) => ({
            role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
            content: m.text,
          })),
          { role: 'user', content: q },
        ],
      }),
    });

    if (!resp.ok || !resp.body) return null;
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let acc = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const piece = parsed.choices?.[0]?.delta?.content;
          if (piece) {
            acc += piece;
            onToken(acc);
          }
        } catch {
          // Ignore partial SSE chunk
        }
      }
    }
    return acc.trim() ? acc : null;
  }

  async function sendQuestion(questionText: string) {
    const q = questionText.trim();
    if (!q || loading) return;

    const copilotHistory = messages
      .filter(
        (m) =>
          m.id !== 'welcome' &&
          (m.sender === 'user' || m.sender === 'ai') &&
          m.text.trim().length > 0
      )
      .slice(-12);

    const userMsg: CopilotMessage = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text: q,
    };
    const streamMsgId = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: streamMsgId, sender: 'ai', text: '' },
    ]);
    setInput('');
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const isSummaryQuery =
      activePersona === 'study' &&
      Boolean(projectData.studyData) &&
      (/\b(r[ée]sum|synth[èe]se|summari|overview|fil\s*conducteur|grandes?\s*lignes?)\b/i.test(
        q
      ) ||
        /(?:总结|概括|主线|大纲)/.test(q));

    const isExplicitUniverseCommand =
      /^(?:cr[ée]e|ajoute|renomme|supprime|relie|efface|passe en|bascule|create|add|rename|delete|remove|link|switch)\b/i.test(
        q
      );

    try {
      // Tier 1: Code Local (instant spatial commands, calculator & local rules — zero external AI call)
      if (tierMode === 'local') {
        const autonomous = await runAutonomousCopilot(
          q,
          projectData,
          comptaState,
          selection,
          copilotHistory,
          lang,
          activePersona
        );
        let applied = 0;
        if (autonomous.actions && autonomous.actions.length > 0) {
          applied = onExecuteActions(autonomous.actions);
        }
        if (applied > 0) {
          setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: applied }));
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamMsgId
              ? {
                  ...m,
                  text: autonomous.text,
                  isAutonomous: true,
                  suggestWebGpu: false,
                }
              : m
          )
        );
        return;
      }

      // Study summary special flow
      if (isSummaryQuery && projectData.studyData) {
        let acc = '';
        const sumRes = await summarizeCourseWithSmartAI(
          projectData.studyData,
          lang,
          (chunk) => {
            acc += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamMsgId ? { ...m, text: acc } : m
              )
            );
          }
        );
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamMsgId
              ? {
                  ...m,
                  text: sumRes.summary,
                  isAutonomous: sumRes.tier === 'algorithmic',
                }
              : m
          )
        );
        return;
      }

      const useFreeCascade =
        tierMode === 'free' || !hasUserCloudKey() || !navigator.onLine;

      // Tier 2: IA Gratuite (Ollama / LM Studio / WebGPU -> Autonomous local)
      if (useFreeCascade) {
        const hasLocalLlm =
          !isExplicitUniverseCommand &&
          (getOllamaDetectionState().detected ||
            getLmStudioDetectionState().detected ||
            isWebLlmReady());

        if (hasLocalLlm) {
          let accumulated = '';
          const smartSystem = [
            `You are Mozart, the MAESTRO OS AI companion (${activePersona}). Respond in ${lang}.`,
            'When modifying the workspace, you may emit ```maestro-action``` JSON blocks if requested.',
            `Context:\n${buildContext().slice(0, 14000)}`,
          ].join('\n');

          const smartRes = await runSmartAI(q, smartSystem, {
            history: copilotHistory.map((m) => ({
              role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
              content: m.text,
            })),
            lang,
            source: 'copilot',
            signal: controller.signal,
            onChunk: (chunk) => {
              accumulated += chunk;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamMsgId ? { ...m, text: accumulated } : m
                )
              );
            },
          });

          if (smartRes.tier !== 'algorithmic' && smartRes.text.trim()) {
            const { cleanText, actions } = parseCopilotActionsFromText(
              smartRes.text
            );
            if (actions.length > 0) {
              const count = onExecuteActions(actions);
              if (count > 0) {
                setAppliedActionsMap((prev) => ({
                  ...prev,
                  [streamMsgId]: count,
                }));
              }
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamMsgId ? { ...m, text: cleanText } : m
              )
            );
            return;
          }
        }

        const autonomous = await runAutonomousCopilot(
          q,
          projectData,
          comptaState,
          selection,
          copilotHistory,
          lang,
          activePersona
        );
        let applied = 0;
        if (autonomous.actions && autonomous.actions.length > 0) {
          applied = onExecuteActions(autonomous.actions);
        }
        if (applied > 0) {
          setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: applied }));
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamMsgId
              ? {
                  ...m,
                  text: autonomous.text,
                  isAutonomous: true,
                  suggestWebGpu: autonomous.suggestWebGpu,
                }
              : m
          )
        );
        return;
      }

      // Tier 3: Clés API (BYOK) streaming SSE (/api/copilot + direct Groq browser fallback)
      const cfg = loadAiConfig();
      const startedAt = performance.now();
      const contextStr = buildContext();
      const copilotLogId = startAiLog({
        source: 'copilot',
        provider: cfg.provider,
        model: cfg.model,
        temperature: cfg.temperature ?? 0.35,
        executionPath: 'server-proxy',
        systemPrompt: `Persona=${activePersona} · Lang=${lang}\n${contextStr.slice(0, 1800)}`,
        userPrompt: q,
      });

      const resp = await fetch('/api/copilot', {
        method: 'POST',
        headers: buildAiRequestHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          question: q,
          persona: activePersona,
          projectContext: contextStr,
          learningMemoryContext: buildLearningMemoryPromptContext(
            getScopedLearningMemory(
              projectData.isStudyMode ? projectData.studyData?.subject : undefined,
              projectData.isStudyMode ? projectData.studyData?.chapters : undefined
            ),
            lang
          ),
          history: copilotHistory.map((m) => ({
            sender: m.sender,
            text: m.text,
          })),
          lang,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || contentType.includes('application/json')) {
        // Direct Groq fallback if backend proxy is unreachable or disabled
        if (cfg.provider === 'groq') {
          const directText = await tryDirectGroqStream(
            q,
            contextStr,
            copilotHistory,
            controller.signal,
            (acc) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamMsgId ? { ...m, text: acc } : m
                )
              );
            }
          );
          if (directText) {
            const { cleanText, actions } = parseCopilotActionsFromText(directText);
            if (actions.length > 0) {
              const count = onExecuteActions(actions);
              if (count > 0) {
                setAppliedActionsMap((prev) => ({
                  ...prev,
                  [streamMsgId]: count,
                }));
              }
            }
            finishAiLog(copilotLogId, {
              status: 'success',
              rawOutput: cleanText,
              durationMs: Math.round(performance.now() - startedAt),
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamMsgId ? { ...m, text: cleanText } : m
              )
            );
            return;
          }
        }

        const data = (await resp.json().catch(() => ({}))) as {
          available?: boolean;
          reason?: string;
          errorCode?: string;
          reply?: string;
          error?: string;
        };

        if (
          (resp.ok && data.available === false && data.reason === 'MISSING_API_KEY') ||
          !resp.ok ||
          data.error
        ) {
          if (getOllamaDetectionState().detected || isWebLlmReady()) {
            let accFallback = '';
            const localRes = await runSmartAI(
              q,
              `You are Mozart, the MAESTRO OS AI companion (${activePersona}). Respond in ${lang}.\nContext:\n${contextStr.slice(0, 14000)}`,
              {
                history: copilotHistory.map((m) => ({
                  role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
                  content: m.text,
                })),
                lang,
                source: 'copilot',
                signal: controller.signal,
                onChunk: (chunk) => {
                  accFallback += chunk;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === streamMsgId ? { ...m, text: accFallback } : m
                    )
                  );
                },
              }
            );
            if (localRes.tier !== 'algorithmic' && localRes.text.trim()) {
              const { cleanText, actions } = parseCopilotActionsFromText(
                localRes.text
              );
              if (actions.length > 0) {
                const count = onExecuteActions(actions);
                if (count > 0) {
                  setAppliedActionsMap((prev) => ({
                    ...prev,
                    [streamMsgId]: count,
                  }));
                }
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamMsgId ? { ...m, text: cleanText } : m
                )
              );
              return;
            }
          }

          const autonomous = await runAutonomousCopilot(
            q,
            projectData,
            comptaState,
            selection,
            copilotHistory,
            lang,
            activePersona
          );
          let applied = 0;
          if (autonomous.actions && autonomous.actions.length > 0) {
            applied = onExecuteActions(autonomous.actions);
          }
          const isFallbackWarning = !resp.ok || Boolean(data.error);
          const warningHeader = isFallbackWarning
            ? `_${formatAiErrorMessage(classifyAiError(resp.status, data.errorCode || data.error), lang)}_\n\n`
            : '';

          if (applied > 0) {
            setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: applied }));
          }
          finishAiLog(copilotLogId, {
            status: 'fallback',
            rawOutput: autonomous.text,
            durationMs: Math.round(performance.now() - startedAt),
            errorMessage: data.error || data.reason,
            executionPath: 'autonomous-local',
          });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamMsgId
                ? {
                    ...m,
                    text: `${warningHeader}${autonomous.text}`,
                    isAutonomous: true,
                    suggestWebGpu: autonomous.suggestWebGpu,
                  }
                : m
            )
          );
          return;
        }

        const { cleanText, actions } = parseCopilotActionsFromText(data.reply || '');
        if (actions.length > 0) {
          const count = onExecuteActions(actions);
          if (count > 0) {
            setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: count }));
          }
        }
        finishAiLog(copilotLogId, {
          status: 'success',
          rawOutput: cleanText,
          durationMs: Math.round(performance.now() - startedAt),
        });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamMsgId ? { ...m, text: cleanText } : m
          )
        );
        return;
      }

      if (!resp.body) {
        throw new Error('Response stream unavailable.');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let streamError: { message: string; code?: string } | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const dataLines = frame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          for (const rawJson of dataLines) {
            if (!rawJson) continue;
            try {
              const payload = JSON.parse(rawJson) as {
                chunk?: string;
                done?: boolean;
                error?: string;
                errorCode?: string;
              };
              if (payload.error) {
                streamError = { message: payload.error, code: payload.errorCode };
              } else if (payload.chunk) {
                accumulated += payload.chunk;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === streamMsgId ? { ...m, text: accumulated } : m
                  )
                );
              }
            } catch {
              // Ignore incomplete JSON line
            }
          }
        }
      }

      if (streamError) {
        const autonomous = await runAutonomousCopilot(
          q,
          projectData,
          comptaState,
          selection,
          copilotHistory,
          lang,
          activePersona
        );
        let applied = 0;
        if (autonomous.actions && autonomous.actions.length > 0) {
          applied = onExecuteActions(autonomous.actions);
        }
        if (applied > 0) {
          setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: applied }));
        }
        const warnText = formatAiErrorMessage(
          classifyAiError(streamError.code || streamError.message),
          lang
        );
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamMsgId
              ? {
                  ...m,
                  text: accumulated
                    ? `${accumulated}\n\n_${warnText}_`
                    : `_${warnText}_\n\n${autonomous.text}`,
                  isAutonomous: !accumulated,
                  suggestWebGpu: !accumulated && autonomous.suggestWebGpu,
                }
              : m
          )
        );
        finishAiLog(copilotLogId, {
          status: 'fallback',
          rawOutput: accumulated || autonomous.text,
          durationMs: Math.round(performance.now() - startedAt),
          errorMessage: streamError.message,
          executionPath: 'autonomous-local',
        });
      } else {
        finishAiLog(copilotLogId, {
          status: 'success',
          rawOutput: accumulated,
          durationMs: Math.round(performance.now() - startedAt),
        });
        const { cleanText, actions } = parseCopilotActionsFromText(accumulated);
        if (actions.length > 0) {
          const applied = onExecuteActions(actions);
          if (applied > 0) {
            setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: applied }));
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamMsgId ? { ...m, text: cleanText } : m
            )
          );
        } else {
          const localCheck = await runAutonomousCopilot(
            q,
            projectData,
            comptaState,
            selection,
            copilotHistory,
            lang,
            activePersona
          );
          if (
            localCheck.actions &&
            localCheck.actions.length > 0 &&
            /cré|ajoute|renom|supprim|compta|classi|3d|create|add|rename|delete|switch/i.test(
              q
            )
          ) {
            const applied = onExecuteActions(localCheck.actions);
            if (applied > 0) {
              setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: applied }));
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const errCode = classifyAiError(err);
      const warnText = formatAiErrorMessage(errCode, lang);
      const autonomous = await runAutonomousCopilot(
        q,
        projectData,
        comptaState,
        selection,
        copilotHistory,
        lang,
        activePersona
      );
      if (autonomous.actions && autonomous.actions.length > 0) {
        const applied = onExecuteActions(autonomous.actions);
        if (applied > 0) {
          setAppliedActionsMap((prev) => ({ ...prev, [streamMsgId]: applied }));
        }
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamMsgId
            ? {
                ...m,
                text: `_${warnText}_\n\n${autonomous.text}`,
                isAutonomous: true,
                suggestWebGpu: autonomous.suggestWebGpu,
              }
            : m
        )
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  // Crisp Engine Status Indicator (Local / Gratuit / Groq / Gemini / etc.)
  const engineStatusLabel =
    tierMode === 'local'
      ? t('mozart.statusLocal')
      : tierMode === 'byok' && hasUserCloudKey(currentCfg)
        ? AI_PROVIDER_CATALOG[currentCfg.provider]?.shortLabel || 'BYOK'
        : activeAiSummary.tier === 'ollama'
          ? 'Ollama'
          : activeAiSummary.tier === 'lmstudio'
            ? 'LM Studio'
            : activeAiSummary.tier === 'webllm'
              ? 'WebGPU'
              : t('mozart.statusFree');

  const engineDotClass =
    tierMode === 'byok' && hasUserCloudKey(currentCfg)
      ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
      : tierMode === 'free' &&
          (isWebLlmReady() ||
            getOllamaDetectionState().detected ||
            getLmStudioDetectionState().detected)
        ? 'bg-[#FFFFFF] shadow-[0_0_8px_rgba(245,247,255,0.85)]'
        : 'bg-[#C7D2E6]/85 shadow-[0_0_6px_rgba(199,210,230,0.55)]';

  const activeByokCatalog = AI_PROVIDER_CATALOG[byokProvider];
  const byokModelOptions =
    byokProvider === 'groq' ? groqModels : activeByokCatalog.models;

  return (
    <aside
      id="ai-copilot-drawer"
      aria-label="Mozart — Maestro OS"
      style={{
        borderColor: 'var(--theme-border)',
        boxShadow: '0 24px 60px rgba(4, 6, 12, 0.58)',
      }}
      className="maestro-surface-card fixed left-4 top-[76px] bottom-[80px] z-40 w-[min(420px,calc(100vw-32px))] lg:w-[385px] xl:w-[415px] rounded-2xl bg-[#121621]/72 backdrop-blur-xl border border-white/[0.08] flex flex-col overflow-hidden select-text transition-colors"
    >
      {/* Header with sculptural Mozart Avatar + crisp engine indicator */}
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0A0C12]/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <MozartAvatar isThinking={loading} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-semibold tracking-tight text-[#F1F5F9]">
                Mozart
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] font-mono-tabular text-[10px] font-semibold text-[#E2E8F0]">
                <span className={`w-1.5 h-1.5 rounded-full ${engineDotClass}`} />
                <span>{engineStatusLabel}</span>
              </span>
            </div>
            <div className="font-mono-tabular text-[10px] tracking-[0.08em] text-[#94A3B8] truncate mt-0.5">
              {roleLabel}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleResetChat}
            title={t('copilot.newChat')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-[#E2E8F0] hover:text-[#F1F5F9] bg-white/[0.04] border border-white/[0.08] hover:border-[var(--theme-border)] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">{t('copilot.newChat')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('copilot.close')}
            className="text-[#94A3B8] hover:text-[#F1F5F9] p-1.5 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3-Tier Switcher: 1. Code Local | 2. IA Gratuite | 3. Clés API (BYOK) */}
      <div className="px-3 py-2 border-b border-white/[0.08] bg-[#0A0C12]/50 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-tabular text-[10px] text-[#94A3B8]">
            {copilotVocabHint.badge}
          </span>
          <VocabularyToggle variant="compact" />
        </div>
        <SimpleVocabBanner hint={copilotVocabHint} className="!py-2 !px-2.5" />
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0A0C12]/65 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => selectTier('local')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-mono-tabular font-semibold cursor-pointer transition-all whitespace-nowrap ${
              tierMode === 'local'
                ? 'bg-white/[0.14] text-[#F1F5F9] border border-white/25 shadow-sm'
                : 'text-[#94A3B8] hover:text-[#E2E8F0] border border-transparent'
            }`}
          >
            <MaestroCodeIcon size={12} className="shrink-0" />
            <span>{t('mozart.tier1')}</span>
          </button>

          <button
            type="button"
            onClick={() => selectTier('free')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-mono-tabular font-semibold cursor-pointer transition-all whitespace-nowrap ${
              tierMode === 'free'
                ? 'bg-[#C7D2E6]/18 text-[#F5F7FF] border border-[#C7D2E6]/40 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <MaestroMozartIcon size={12} className="shrink-0 text-[#F5F7FF]" />
            <span>{t('mozart.tier2')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (tierMode === 'byok') {
                setIsByokPanelOpen((v) => !v);
              } else {
                selectTier('byok');
              }
            }}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-mono-tabular font-semibold cursor-pointer transition-all whitespace-nowrap ${
              tierMode === 'byok'
                ? 'bg-sky-500/20 text-sky-100 border border-sky-400/45 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <MaestroKeyIcon size={12} className="shrink-0 text-sky-300" />
            <span>{t('mozart.tier3')}</span>
          </button>
        </div>

        {/* Tier 2 inline status bar (WebGPU / Ollama quick check) */}
        {tierMode === 'free' && !isByokPanelOpen && (
          <div className="flex items-center justify-between gap-2 px-1 text-[10px]">
            <span className="text-zinc-400 truncate">
              {isWebLlmReady()
                ? `WebGPU · ${webLlmState.modelId}`
                : getOllamaDetectionState().detected
                  ? `Ollama · ${getOllamaDetectionState().selectedModel}`
                  : t('mozart.freeReadyHint')}
            </span>
            {webLlmState.supported && !isWebLlmReady() && webLlmState.status !== 'loading' && (
              <button
                type="button"
                onClick={() => void initWebLlmEngine()}
                className="shrink-0 font-mono-tabular text-[10px] text-[#C7D2E6] hover:text-[#F5F7FF] cursor-pointer"
              >
                + WebGPU
              </button>
            )}
          </div>
        )}

        {/* Tier 3 active summary line when collapsed */}
        {tierMode === 'byok' && !isByokPanelOpen && (
          <div className="flex items-center justify-between gap-2 px-1 text-[10px]">
            <span className="text-zinc-400 truncate">
              {hasUserCloudKey(currentCfg)
                ? `${AI_PROVIDER_CATALOG[currentCfg.provider]?.shortLabel} · ${currentCfg.model}`
                : t('mozart.byokMissingHint')}
            </span>
            <button
              type="button"
              onClick={() => setIsByokPanelOpen(true)}
              className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-mono-tabular cursor-pointer shrink-0"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{t('mozart.configureKeyBtn')}</span>
            </button>
          </div>
        )}

        {/* Inline BYOK Configuration Panel (Tier 3: Groq, Gemini, OpenAI, etc.) */}
        {isByokPanelOpen && (
          <div className="rounded-xl border border-white/[0.08] bg-[#121621]/72 p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#E2E8F0] font-semibold">
                {t('mozart.byokPanelTitle')}
              </span>
              <div className="flex items-center gap-2">
                {onOpenAiConnectors && (
                  <button
                    type="button"
                    onClick={onOpenAiConnectors}
                    className="text-[10px] text-zinc-400 hover:text-white underline cursor-pointer"
                  >
                    {t('mozart.allEnginesLink')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsByokPanelOpen(false)}
                  aria-label={t('workspace.close')}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Provider selector pills */}
            <div className="flex flex-wrap gap-1">
              {BYOK_PROVIDERS.map((pid) => {
                const cat = AI_PROVIDER_CATALOG[pid];
                const selected = byokProvider === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => handleSelectByokProvider(pid)}
                    className={`px-2 py-1 rounded-md text-[10px] font-medium border cursor-pointer transition-colors ${
                      selected
                        ? 'bg-sky-500/20 border-sky-400/60 text-white'
                        : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {cat.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* API Key input with auto-trim & show/hide eye toggle */}
            <div className="relative">
              <input
                type={showByokKey ? 'text' : 'password'}
                value={byokKey}
                onChange={(e) => {
                  setByokKey(e.target.value.trim());
                  setValidationResult(null);
                }}
                placeholder={`${t('connectors.apiKeyPh')} (${getExpectedKeyFormat(byokProvider)})`}
                autoComplete="off"
                className="w-full bg-[#0A0C12] border border-white/[0.12] rounded-lg pl-2.5 pr-8 py-1.5 font-mono-tabular text-[11px] text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-sky-400"
              />
              <button
                type="button"
                aria-label={showByokKey ? t('byok.hideKey') : t('byok.showKey')}
                onClick={() => setShowByokKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
              >
                {showByokKey ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Model picker + dynamic Groq model reload */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#94A3B8]">
                  {t('connectors.modelLabel')}
                </span>
                {byokProvider === 'groq' && (
                  <button
                    type="button"
                    disabled={loadingGroqModels || !byokKey.trim()}
                    onClick={() => void handleLoadGroqModels()}
                    className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-sky-300 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-2.5 h-2.5 ${loadingGroqModels ? 'animate-spin' : ''}`}
                    />
                    <span>{t('byok.loadGroqModels')}</span>
                  </button>
                )}
              </div>
              <select
                value={
                  byokModelOptions.some((m) => m.id === byokModel)
                    ? byokModel
                    : activeByokCatalog.defaultModel
                }
                onChange={(e) => {
                  setByokModel(e.target.value);
                  setValidationResult(null);
                }}
                className="w-full bg-[#0A0C12] border border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[11px] text-[#E2E8F0] outline-none focus:border-sky-400"
              >
                {byokModelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Validation result banner */}
            {validationResult && (
              <div
                className={`rounded-lg border px-2.5 py-2 text-[11px] space-y-0.5 ${
                  validationResult.ok
                    ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-100'
                    : 'border-rose-500/40 bg-rose-500/12 text-rose-100'
                }`}
              >
                <div className="font-semibold">{validationResult.headline}</div>
                <div className="text-[10px] opacity-90">{validationResult.detail}</div>
              </div>
            )}

            {/* Action buttons: Tester & Valider + Enregistrer */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                disabled={!byokKey.trim() || validatingKey}
                onClick={() => void handleTestAndValidateKey()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/[0.08] border border-white/20 text-white hover:bg-white/14 disabled:opacity-40 cursor-pointer"
              >
                {validatingKey ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Zap className="w-3 h-3 text-[#F5F7FF]" />
                )}
                <span>{t('byok.testValidateBtn')}</span>
              </button>
              <button
                type="button"
                disabled={!byokKey.trim()}
                onClick={handleSaveByokOnly}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-500 text-zinc-950 hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>{t('byok.useKeyBtn')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Chat Messages */}
      <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-3">
        {messages.map((m) => {
          const isStreamingEmpty =
            loading && m.sender === 'ai' && m.text.length === 0;
          return (
            <div
              key={m.id}
              className={`px-3.5 py-2.5 rounded-xl text-xs leading-relaxed max-w-[94%] ${
                m.sender === 'user'
                  ? 'theme-btn-primary font-medium self-end whitespace-pre-wrap'
                  : m.sender === 'error'
                    ? 'bg-amber-500/10 border border-amber-400/35 text-amber-200 self-start whitespace-pre-wrap'
                    : 'bg-[var(--theme-soft)] border border-[var(--theme-border)] text-zinc-100 self-start'
              }`}
            >
              {isStreamingEmpty ? (
                <div className="inline-flex items-center gap-2 text-zinc-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5F7FF]" />
                  <span>{t('copilot.thinking')}</span>
                </div>
              ) : m.sender === 'ai' ? (
                <>
                  {renderFormattedMessage(m.text)}
                  {appliedActionsMap[m.id] ? (
                    <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-400/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-mono-tabular">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        {t('copilot.actionApplied')} ({appliedActionsMap[m.id]})
                      </span>
                    </div>
                  ) : null}
                  {(m.suggestWebGpu || m.isAutonomous) &&
                    tierMode === 'free' &&
                    !isWebLlmReady() &&
                    activeAiSummary.statusColor === 'amber' && (
                      <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-2">
                        {webLlmState.status === 'loading' ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-sky-300 font-medium">
                              <span className="inline-flex items-center gap-1.5">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>{t('copilot.webgpuLoading')}</span>
                              </span>
                              <span className="font-mono-tabular">{webLlmState.progress}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-[#C7D2E6] transition-all duration-300"
                                style={{ width: `${webLlmState.progress}%` }}
                              />
                            </div>
                          </div>
                        ) : webLlmState.supported ? (
                          <button
                            type="button"
                            onClick={() => void initWebLlmEngine()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-white/[0.08] border border-white/25 text-[#F5F7FF] hover:bg-white/[0.14] cursor-pointer transition-colors"
                          >
                            <Zap className="w-3.5 h-3.5 text-[#F5F7FF] shrink-0" />
                            <span>{t('copilot.activateWebGpuBtn')}</span>
                          </button>
                        ) : (
                          <p className="text-[11px] text-zinc-400">
                            {t('copilot.webgpuUnsupportedHint')}
                          </p>
                        )}
                      </div>
                    )}
                </>
              ) : (
                m.text
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Prompt suggestion chips */}
      <div className="px-4 py-2 border-t border-white/[0.08] flex gap-1.5 overflow-x-auto">
        {suggestions.map((sug) => (
          <button
            key={sug}
            type="button"
            disabled={loading}
            onClick={() => void sendQuestion(sug)}
            className="copilot-sug-chip px-2.5 py-1 rounded-md text-[11px] bg-white/[0.04] border border-white/[0.08] text-[#E2E8F0] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-all"
          >
            {sug}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/[0.08] flex gap-2 bg-[#0A0C12]/65"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('copilot.placeholder')}
          className="flex-1 bg-[#121621]/72 border border-white/[0.10] rounded-lg px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-white/35"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="theme-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition-opacity"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{t('copilot.send')}</span>
        </button>
      </form>
    </aside>
  );
}
