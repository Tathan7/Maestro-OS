import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { CheckCircle2, Loader2, RotateCcw, Send, Sparkles, X, Zap } from 'lucide-react';
import type {
  ComptaState,
  CopilotAction,
  CopilotMessage,
  CopilotPersonaId,
  ProjectData,
  SelectionState,
} from '../types/maestro';
import { fmtMoney } from '../data/presets';
import { useI18n } from '../i18n/translations';
import {
  parseCopilotActionsFromText,
  runAutonomousCopilot,
} from '../utils/autonomousCopilot';
import { classifyAiError, formatAiErrorMessage } from '../utils/safeJson';
import {
  buildAiRequestHeaders,
  getActiveAiEngineSummary,
  getLmStudioDetectionState,
  getOllamaDetectionState,
  hasUserCloudKey,
  isOllamaActive,
  loadAiConfig,
  runSmartAI,
  subscribeAiConfig,
  subscribeLmStudioDetection,
  subscribeOllamaDetection,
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
              <span className="text-sky-400 shrink-0">•</span>
              <span>{renderInlineFormatting(content, `${segPrefix}_li_${idx}`)}</span>
            </div>
          );
        }
        if (/^\d+[.)]\s+/.test(line)) {
          const match = line.match(/^(\d+[.)])\s+(.*)$/);
          if (match) {
            return (
              <div key={`${segPrefix}_ol_${idx}`} className="flex items-start gap-2 pl-1">
                <span className="font-mono-tabular text-sky-400 shrink-0">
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
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prevPersonaRef = useRef<CopilotPersonaId>(activePersona);

  useEffect(() => {
    const bump = () => setAiStatusVersion((v) => v + 1);
    const u1 = subscribeAiConfig(bump);
    const u2 = subscribeWebLlmState(bump);
    const u3 = subscribeOllamaDetection(bump);
    const u4 = subscribeLmStudioDetection(bump);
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
      // 1. Cas spécial : demande de résumé complet du cours en mode Révision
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

      const useDirectLocalCascade =
        !hasUserCloudKey() || isOllamaActive() || !navigator.onLine;

      // 2. Cascade directe (Ollama -> WebGPU WebLLM -> Copilote Autonome) quand pas de clé Cloud ou Ollama prioritaire
      if (useDirectLocalCascade) {
        const hasLocalLlm =
          !isExplicitUniverseCommand &&
          (getOllamaDetectionState().detected ||
            getLmStudioDetectionState().detected ||
            isOllamaActive() ||
            isWebLlmReady());

        if (hasLocalLlm) {
          let accumulated = '';
          const smartSystem = [
            `You are MAESTRO OS AI Copilot (${activePersona}). Respond in ${lang}.`,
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

      // 3. Niveau 1 : Streaming SSE via clé API Cloud utilisateur (/api/copilot)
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
          // Bascule transparente vers Niveau 2 (Ollama) ou Niveau 3 (WebGPU) avant Niveau 4
          if (getOllamaDetectionState().detected || isWebLlmReady()) {
            let accFallback = '';
            const localRes = await runSmartAI(
              q,
              `You are MAESTRO OS AI Copilot (${activePersona}). Respond in ${lang}.\nContext:\n${contextStr.slice(0, 14000)}`,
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
            status: isFallbackWarning ? 'fallback' : 'fallback',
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
          // Also check local intent even if Gemini responded conversationally without emitting an action block
          const localCheck = await runAutonomousCopilot(
            q,
            projectData,
            comptaState,
            selection,
            copilotHistory,
            lang,
            activePersona
          );
          if (localCheck.actions && localCheck.actions.length > 0 && /cré|ajoute|renom|supprim|compta|classi|3d|create|add|rename|delete|switch/i.test(q)) {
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

  return (
    <aside
      id="ai-copilot-drawer"
      aria-label={roleLabel}
      style={{
        borderColor: 'var(--theme-border)',
        boxShadow: '0 0 24px -6px var(--theme-glow), 0 20px 54px rgba(0,0,0,0.55)',
      }}
      className="maestro-surface-card fixed left-5 top-[76px] bottom-[74px] z-35 w-[min(410px,calc(100vw-32px))] lg:w-[370px] xl:w-[400px] rounded-2xl bg-[#131822]/96 border border-white/[0.08] flex flex-col overflow-hidden select-text transition-colors"
    >
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0B0E14]/65">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            style={{
              backgroundColor: 'var(--theme-main)',
              boxShadow: '0 0 10px var(--theme-main)',
            }}
            className="w-2 h-2 rounded-full animate-pulse shrink-0"
          />
          <Sparkles className="w-3.5 h-3.5 theme-accent-text shrink-0" />
          <span
            style={{
              backgroundColor: 'var(--theme-soft)',
              borderColor: 'var(--theme-border)',
              color: 'var(--theme-bright)',
            }}
            className="px-2 py-0.5 rounded-md border font-mono-tabular text-[10px] font-semibold tracking-[0.11em] truncate transition-colors"
          >
            {roleLabel}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleResetChat}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-300 hover:text-white bg-white/[0.04] border border-white/12 hover:border-[var(--theme-border)] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t('copilot.newChat')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('copilot.close')}
            className="text-zinc-400 hover:text-white p-1.5 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live AI engine bar + 1-click switcher */}
      <div className="px-4 py-1.5 border-b border-white/10 bg-white/[0.02] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              activeAiSummary.statusColor === 'green'
                ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                : activeAiSummary.statusColor === 'blue'
                  ? 'bg-sky-400 shadow-[0_0_6px_#38bdf8]'
                  : 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
            }`}
          />
          <span className="text-zinc-400 truncate">
            {t('aiHub.poweredBy', { engine: activeAiSummary.poweredByText })}
          </span>
        </div>
        {onOpenAiConnectors && (
          <button
            type="button"
            onClick={onOpenAiConnectors}
            className="shrink-0 font-mono-tabular text-[10px] font-semibold px-2 py-0.5 rounded border border-white/15 bg-white/[0.05] hover:bg-white/12 hover:border-[var(--theme-border)] text-zinc-200 cursor-pointer transition-colors"
          >
            {t('aiHub.changeAiBtn')}
          </button>
        )}
      </div>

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
                <div className="inline-flex items-center gap-2 text-zinc-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin theme-accent-text" />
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
                                className="h-full bg-sky-400 transition-all duration-300"
                                style={{ width: `${webLlmState.progress}%` }}
                              />
                            </div>
                          </div>
                        ) : webLlmState.supported ? (
                          <button
                            type="button"
                            onClick={() => void initWebLlmEngine()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-sky-500/15 border border-sky-400/45 text-sky-200 hover:bg-sky-500/25 cursor-pointer transition-colors"
                          >
                            <Zap className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                            <span>{t('copilot.activateWebGpuBtn')}</span>
                          </button>
                        ) : (
                          <p className="text-[11px] text-zinc-400">
                            {t('copilot.webgpuUnsupportedHint')}
                          </p>
                        )}
                      </div>
                    )}
                  {m.isAutonomous && (
                    <div className="mt-2.5 pt-2 border-t border-white/[0.08] text-[10px] font-mono-tabular text-zinc-400">
                      {t('copilot.autonomousHint')}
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

      <div className="px-4 py-2 border-t border-white/10 flex gap-1.5 overflow-x-auto">
        {suggestions.map((sug) => (
          <button
            key={sug}
            type="button"
            disabled={loading}
            onClick={() => void sendQuestion(sug)}
            className="copilot-sug-chip px-2.5 py-1 rounded-md text-[11px] bg-white/[0.04] border border-white/12 text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-all"
          >
            {sug}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/10 flex gap-2 bg-black/40"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('copilot.placeholder')}
          className="flex-1 bg-white/[0.04] border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-white/45"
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
