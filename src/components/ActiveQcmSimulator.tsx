import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Brain,
  Calculator,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Filter,
  GraduationCap,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Timer,
  XCircle,
} from 'lucide-react';
import type { LangCode, StudyDataset, StudyQcmQuestion } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { evalMathExpression } from '../utils/autonomousCopilot';
import { recordAssessmentOutcome } from '../utils/learningMemory';
import {
  generateMozartQcmExamFromRawCourse,
  generateStudyModuleBatch,
} from '../utils/studyEngine';
import { MaestroSparkIcon } from './MaestroIcons';

type QcmTrainingMode = 'active' | 'timed' | 'pure_calc';

interface ActiveQcmSimulatorProps {
  studyData: StudyDataset;
  lang: LangCode;
  onUpdateStudyData: (next: StudyDataset) => void;
  onMemoryUpdated: () => void;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ActiveQcmSimulator({
  studyData,
  lang,
  onUpdateStudyData,
  onMemoryUpdated,
}: ActiveQcmSimulatorProps) {
  const { t } = useI18n();

  // Training mode & question pool controls
  const [mode, setMode] = useState<QcmTrainingMode>('active');
  const [chapterId, setChapterId] = useState<'all' | string>('all');
  const [volume, setVolume] = useState<10 | 20 | 30>(10);
  const [generating, setGenerating] = useState(false);

  // Answers & submission
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [mistakesOnlyView, setMistakesOnlyView] = useState(false);
  const [retryIds, setRetryIds] = useState<string[] | null>(null);

  // Active Recall (anti-cheat blur) state
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [mentalDrafts, setMentalDrafts] = useState<Record<string, string>>({});

  // Timed Exam state
  const [paceSec, setPaceSec] = useState<45 | 60 | 90>(60);
  const [examPhase, setExamPhase] = useState<'idle' | 'running' | 'finished'>('idle');
  const [globalRemainingSec, setGlobalRemainingSec] = useState(0);
  const [questionElapsedSec, setQuestionElapsedSec] = useState(0);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);

  // Pure Calc & Scratchpad state
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [calcExpression, setCalcExpression] = useState('');
  const [calcHistory, setCalcHistory] = useState<Array<{ expr: string; res: string }>>([]);
  const [scratchNotes, setScratchNotes] = useState('');

  // Mozart raw course exam generator drawer
  const [showMozartPanel, setShowMozartPanel] = useState(false);
  const [mozartRawCourse, setMozartRawCourse] = useState('');
  const [mozartCount, setMozartCount] = useState<10 | 20 | 30>(10);
  const [mozartLaunchTimed, setMozartLaunchTimed] = useState(true);
  const [mozartGenerating, setMozartGenerating] = useState(false);
  const [mozartBanner, setMozartBanner] = useState<string | null>(null);

  const chapters = useMemo(() => studyData.chapters || [], [studyData.chapters]);
  const totalHistory = useMemo(
    () => chapters.reduce((acc, ch) => acc + (ch.questionHistory?.length || 0), 0),
    [chapters]
  );

  // Base pool (optionally scoped to retryIds if user launched a targeted retry of errors)
  const sessionQuestions: StudyQcmQuestion[] = useMemo(() => {
    const all = studyData.qcmQuestions || [];
    if (retryIds && retryIds.length > 0) {
      const idSet = new Set(retryIds);
      const filtered = all.filter((q) => idSet.has(q.id));
      if (filtered.length > 0) return filtered;
    }
    return all;
  }, [studyData.qcmQuestions, retryIds]);

  const total = sessionQuestions.length;
  const answeredCount = useMemo(
    () => sessionQuestions.filter((q) => answers[q.id] !== undefined).length,
    [sessionQuestions, answers]
  );
  const score = useMemo(
    () => sessionQuestions.filter((q) => answers[q.id] === q.correctIndex).length,
    [sessionQuestions, answers]
  );
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;

  const wrongQuestions = useMemo(
    () => sessionQuestions.filter((q) => answers[q.id] !== q.correctIndex),
    [sessionQuestions, answers]
  );

  const displayedQuestions = useMemo(() => {
    if (submitted && mistakesOnlyView && wrongQuestions.length > 0) {
      return wrongQuestions;
    }
    return sessionQuestions;
  }, [submitted, mistakesOnlyView, wrongQuestions, sessionQuestions]);

  // Chapter breakdown post-submission
  const chapterBreakdown = useMemo(() => {
    if (!submitted) return [];
    const map = new Map<string, { title: string; correct: number; total: number }>();
    for (const q of sessionQuestions) {
      const title = q.chapterTitle || studyData.subject || 'General';
      const entry = map.get(title) || { title, correct: 0, total: 0 };
      entry.total += 1;
      if (answers[q.id] === q.correctIndex) entry.correct += 1;
      map.set(title, entry);
    }
    return Array.from(map.values());
  }, [submitted, sessionQuestions, answers, studyData.subject]);

  // Timed Exam countdown tick
  useEffect(() => {
    if (mode !== 'timed' || examPhase !== 'running' || submitted) return;
    const timer = window.setInterval(() => {
      setQuestionElapsedSec((prev) => prev + 1);
      setGlobalRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, examPhase, submitted]);

  // Auto-submit when global timer hits 0
  useEffect(() => {
    if (mode === 'timed' && examPhase === 'running' && globalRemainingSec === 0 && !submitted && total > 0) {
      finalizeValidation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalRemainingSec, mode, examPhase, submitted, total]);

  // Reset per-question elapsed counter on question switch in timed mode
  useEffect(() => {
    setQuestionElapsedSec(0);
  }, [activeQuestionIdx]);

  // Automatically surface scratchpad when entering Pure Calc mode
  useEffect(() => {
    if (mode === 'pure_calc') {
      setShowScratchpad(true);
    }
  }, [mode]);

  function resetSessionState(keepRetry = false) {
    setAnswers({});
    setSubmitted(false);
    setMistakesOnlyView(false);
    setRevealedIds({});
    setMentalDrafts({});
    setActiveQuestionIdx(0);
    setQuestionElapsedSec(0);
    setExamPhase('idle');
    if (!keepRetry) {
      setRetryIds(null);
    }
  }

  function handleSelectMode(nextMode: QcmTrainingMode) {
    setMode(nextMode);
    if (nextMode !== 'timed') {
      setExamPhase('idle');
    }
  }

  function startTimedExam(customTotal?: number) {
    const count = customTotal ?? total;
    if (count === 0) return;
    setAnswers({});
    setSubmitted(false);
    setMistakesOnlyView(false);
    setActiveQuestionIdx(0);
    setQuestionElapsedSec(0);
    setGlobalRemainingSec(count * paceSec);
    setMode('timed');
    setExamPhase('running');
  }

  function finalizeValidation() {
    setSubmitted(true);
    setExamPhase('finished');

    const weakItems: string[] = [];
    const masteredItems: string[] = [];
    for (const q of sessionQuestions) {
      const label = q.chapterTitle || q.conceptTag || q.question.slice(0, 48);
      if (answers[q.id] === q.correctIndex) {
        masteredItems.push(label);
      } else {
        weakItems.push(label);
      }
    }

    const finalScore = sessionQuestions.filter((q) => answers[q.id] === q.correctIndex).length;
    const finalPct = total > 0 ? Math.round((finalScore / total) * 100) : 0;

    const targetChap =
      chapterId === 'all' ? undefined : chapters.find((c) => c.id === chapterId);

    recordAssessmentOutcome({
      subject: studyData.subject,
      chapterId: targetChap?.id,
      chapterTitle: targetChap?.title,
      mode: 'qcm',
      scorePct: finalPct,
      weakItems,
      masteredItems,
    });
    onMemoryUpdated();
  }

  async function handleRenewQuestions() {
    setGenerating(true);
    try {
      const next = await generateStudyModuleBatch({
        studyData,
        module: 'qcm',
        chapterId,
        count: volume,
        lang,
      });
      resetSessionState(false);
      onUpdateStudyData(next);
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerateWithMozart() {
    setMozartGenerating(true);
    setMozartBanner(null);
    try {
      const res = await generateMozartQcmExamFromRawCourse({
        rawCourse: mozartRawCourse,
        subject: studyData.subject,
        count: mozartCount,
        lang,
        existingStudyData: studyData,
      });
      onUpdateStudyData(res.studyData);
      resetSessionState(false);
      setShowMozartPanel(false);
      setMozartBanner(
        t('qcmSim.mozartDone', {
          count: res.questionCount,
          engine: res.usedAi ? 'Mozart AI' : 'Mozart',
        })
      );
      if (mozartLaunchTimed) {
        setGlobalRemainingSec(res.questionCount * paceSec);
        setMode('timed');
        setExamPhase('running');
      }
    } finally {
      setMozartGenerating(false);
    }
  }

  function handleEvalCalculator() {
    const clean = calcExpression.trim();
    if (!clean) return;
    const evaluated = evalMathExpression(clean);
    const displayRes = evaluated
      ? evaluated.result
      : lang === 'en'
        ? 'Invalid expression'
        : lang === 'zh'
          ? '表达式无效'
          : 'Expression invalide';
    setCalcHistory((prev) => [{ expr: clean, res: displayRes }, ...prev].slice(0, 8));
    if (evaluated) {
      setCalcExpression(evaluated.result);
    }
  }

  function handleRetryWrongOnly() {
    if (wrongQuestions.length === 0) return;
    const ids = wrongQuestions.map((q) => q.id);
    setRetryIds(ids);
    setAnswers({});
    setSubmitted(false);
    setMistakesOnlyView(false);
    setRevealedIds({});
    setMentalDrafts({});
    setActiveQuestionIdx(0);
    setExamPhase('idle');
  }

  function revealAllQuestions() {
    const map: Record<string, boolean> = {};
    for (const q of sessionQuestions) {
      map[q.id] = true;
    }
    setRevealedIds(map);
  }

  const allRevealed =
    sessionQuestions.length > 0 &&
    sessionQuestions.every((q) => Boolean(revealedIds[q.id]));

  const isTimedRunning = mode === 'timed' && examPhase === 'running' && !submitted;
  const activeTimedQuestion =
    sessionQuestions[Math.min(activeQuestionIdx, Math.max(0, sessionQuestions.length - 1))];

  const timedProgressPct =
    total > 0 ? Math.round((answeredCount / total) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Header & Top Action Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">{t('study.02.name')}</h2>
          <p className="text-xs text-zinc-400 mt-1">{t('study.02.role')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowScratchpad((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
              showScratchpad
                ? 'theme-pill-active font-semibold'
                : 'border-white/[0.10] bg-white/[0.03] text-[#E2E8F0] hover:bg-white/[0.08]'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>{t('qcmSim.scratchpadBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMozartPanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
              showMozartPanel
                ? 'border-sky-400/50 bg-sky-400/15 text-sky-200'
                : 'border-white/[0.12] bg-white/[0.05] text-[#F1F5F9] hover:border-sky-400/40'
            }`}
          >
            <MaestroSparkIcon size={14} className="text-sky-300 shrink-0" />
            <span>{t('qcmSim.mozartGenBtn')}</span>
          </button>

          {!submitted && (mode !== 'timed' || examPhase === 'running') && (
            <button
              type="button"
              onClick={finalizeValidation}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white cursor-pointer shadow-lg"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {mode === 'timed' ? t('qcmSim.submitExamBtn') : t('study.qcm.validate')}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Selector Segmented Bar */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#121621]/72 backdrop-blur-xl p-2 grid grid-cols-1 md:grid-cols-3 gap-2">
        {(
          [
            {
              id: 'active' as const,
              title: t('qcmSim.modeActive'),
              desc: t('qcmSim.modeActiveDesc'),
              icon: EyeOff,
            },
            {
              id: 'timed' as const,
              title: t('qcmSim.modeTimed'),
              desc: t('qcmSim.modeTimedDesc'),
              icon: Timer,
            },
            {
              id: 'pure_calc' as const,
              title: t('qcmSim.modePureCalc'),
              desc: t('qcmSim.modePureCalcDesc'),
              icon: Calculator,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectMode(item.id)}
              className={`text-left px-3.5 py-3 rounded-xl border cursor-pointer transition-all ${
                active
                  ? 'theme-pill-active font-semibold'
                  : 'border-white/[0.06] bg-white/[0.02] text-[#E2E8F0] hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Icon className="w-4 h-4 theme-accent-text shrink-0" />
                <span>{item.title}</span>
              </div>
              <p className="text-[11px] text-[#94A3B8] mt-1 font-normal leading-snug">
                {item.desc}
              </p>
            </button>
          );
        })}
      </div>

      {mozartBanner && (
        <div className="rounded-xl border border-sky-400/35 bg-sky-400/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-sky-200">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
            <span>{mozartBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setMozartBanner(null)}
            className="text-sky-300 hover:text-white text-[11px] cursor-pointer"
          >
            {t('portal.close')}
          </button>
        </div>
      )}

      {/* Mozart Raw Course Exam Generator Panel */}
      {showMozartPanel && (
        <div className="rounded-2xl border border-sky-400/30 bg-[#121621]/90 p-5 space-y-3.5 shadow-xl">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <MaestroSparkIcon size={15} className="text-sky-300 shrink-0" />
              <span>{t('qcmSim.mozartPanelTitle')}</span>
            </div>
            <p className="text-xs text-[#94A3B8] mt-1">
              {t('qcmSim.mozartPanelDesc')}
            </p>
          </div>

          <textarea
            rows={4}
            value={mozartRawCourse}
            onChange={(e) => setMozartRawCourse(e.target.value)}
            placeholder={t('qcmSim.mozartRawPh')}
            className="w-full rounded-xl bg-[#0A0C12]/80 border border-white/[0.10] p-3 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none focus:border-sky-400/50 resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  {t('study.controls.volumeLabel')} :
                </span>
                {([10, 20, 30] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setMozartCount(cnt)}
                    className={`px-2.5 py-1 rounded-md font-mono-tabular text-[11px] border cursor-pointer ${
                      mozartCount === cnt
                        ? 'theme-btn-primary border-transparent font-semibold'
                        : 'border-white/15 bg-white/[0.03] text-zinc-300'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={mozartLaunchTimed}
                  onChange={(e) => setMozartLaunchTimed(e.target.checked)}
                  className="rounded border-white/25 bg-[#0A0C12]"
                />
                <span>{t('qcmSim.mozartLaunchTimed')}</span>
              </label>
            </div>

            <button
              type="button"
              disabled={mozartGenerating}
              onClick={() => void handleGenerateWithMozart()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white disabled:opacity-50 cursor-pointer"
            >
              {mozartGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('qcmSim.mozartGenerating')}</span>
                </>
              ) : (
                <>
                  <MaestroSparkIcon size={14} className="text-[#05070E]" />
                  <span>{t('qcmSim.mozartGenBtn')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Batch Toolbar (Hidden during active timed exam or in pure calc to preserve focus, visible otherwise) */}
      {!isTimedRunning && mode !== 'pure_calc' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#121621]/65 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
                {t('study.controls.chapterLabel')} :
              </span>
              <select
                value={chapterId}
                disabled={generating}
                onChange={(e) => setChapterId(e.target.value as string | 'all')}
                className="bg-[#0A0C12] border border-white/[0.12] rounded-lg px-2.5 py-1.5 text-xs text-[#E2E8F0] outline-none focus:border-white/35 max-w-[240px]"
              >
                <option value="all">{t('study.controls.allChapters')}</option>
                {chapters.map((ch, idx) => (
                  <option key={ch.id} value={ch.id}>
                    {idx + 1}. {ch.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-zinc-400">
                {t('study.controls.volumeLabel')} :
              </span>
              {([10, 20, 30] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  disabled={generating}
                  onClick={() => setVolume(v)}
                  className={`px-2.5 py-1 rounded-md font-mono-tabular text-[11px] border cursor-pointer transition-colors ${
                    volume === v
                      ? 'theme-btn-primary border-transparent font-semibold'
                      : 'border-white/15 bg-white/[0.03] text-zinc-300 hover:border-white/35'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>

            {totalHistory > 0 && (
              <span className="font-mono-tabular text-[10px] text-zinc-500">
                {t('study.controls.historyCount', { count: totalHistory })}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'active' && !submitted && !allRevealed && (
              <button
                type="button"
                onClick={revealAllQuestions}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{t('qcmSim.revealAllBtn')}</span>
              </button>
            )}

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleRenewQuestions()}
              className="theme-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {generating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('study.controls.generatingBatch')}</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('study.controls.renewBtn')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Timed Exam Setup Banner (when mode === 'timed' && idle && !submitted) */}
      {mode === 'timed' && examPhase === 'idle' && !submitted && (
        <div className="rounded-2xl border border-white/[0.10] bg-[#121621]/85 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <Clock className="w-4 h-4 theme-accent-text shrink-0" />
              <span>{t('qcmSim.modeTimed')}</span>
              <span className="font-mono-tabular text-xs text-[#94A3B8]">
                · {total} Q · {formatCountdown(total * paceSec)}
              </span>
            </div>
            <p className="text-xs text-[#94A3B8]">{t('qcmSim.examLockedHint')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
                {t('qcmSim.pacePerQuestion')} :
              </span>
              {([45, 60, 90] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setPaceSec(sec)}
                  className={`px-2.5 py-1 rounded-md font-mono-tabular text-[11px] border cursor-pointer ${
                    paceSec === sec
                      ? 'theme-btn-primary border-transparent font-semibold'
                      : 'border-white/15 bg-white/[0.03] text-zinc-300'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={total === 0}
              onClick={() => startTimedExam()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white disabled:opacity-45 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t('qcmSim.startExamBtn')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Timed Exam HUD + Free Navigator */}
      {isTimedRunning && activeTimedQuestion && (
        <div className="rounded-2xl border border-white/[0.10] bg-[#121621]/90 p-4 space-y-3.5 sticky top-16 z-20 backdrop-blur-xl shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <div
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-mono-tabular text-sm font-semibold tabular-nums ${
                  globalRemainingSec <= 30
                    ? 'border-rose-400/50 bg-rose-400/15 text-rose-300'
                    : 'border-white/[0.12] bg-[#0A0C12]/80 text-[#F5F7FF]'
                }`}
              >
                <Timer className="w-4 h-4 shrink-0" />
                <span>
                  {t('qcmSim.timerGlobal')} : {formatCountdown(globalRemainingSec)}
                </span>
              </div>

              <div className="font-mono-tabular text-xs text-[#94A3B8] tabular-nums">
                {t('qcmSim.timerQuestion')} {activeQuestionIdx + 1}/{total} ·{' '}
                {formatCountdown(questionElapsedSec)}
              </div>
            </div>

            <div className="font-mono-tabular text-xs text-[#E2E8F0] tabular-nums">
              {t('qcmSim.answeredCount', { done: answeredCount, total })}
            </div>
          </div>

          {/* Smooth Progress Bar */}
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              style={{ width: `${timedProgressPct}%` }}
              className="h-full bg-[#C7D2E6] transition-all duration-300"
            />
          </div>

          {/* Free Numbered Navigation Grid */}
          <div className="flex flex-wrap items-center gap-1.5">
            {sessionQuestions.map((q, idx) => {
              const isCurrent = idx === activeQuestionIdx;
              const isAnswered = answers[q.id] !== undefined;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setActiveQuestionIdx(idx)}
                  className={`w-8 h-8 rounded-lg font-mono-tabular text-xs border transition-colors cursor-pointer tabular-nums ${
                    isCurrent
                      ? 'bg-[#F5F7FF] text-[#05070E] border-white font-semibold'
                      : isAnswered
                        ? 'border-sky-400/45 bg-sky-400/15 text-sky-200'
                        : 'border-white/[0.10] bg-[#0A0C12]/60 text-[#94A3B8] hover:border-white/30'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Scratchpad & Quick Calculator */}
      {showScratchpad && (
        <div className="rounded-2xl border border-white/[0.10] bg-[#121621]/85 p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
                <Calculator className="w-3.5 h-3.5 theme-accent-text" />
                <span>{t('qcmSim.scratchpadBtn')}</span>
              </div>
              <button
                type="button"
                onClick={() => setCalcExpression('')}
                className="text-[11px] text-[#94A3B8] hover:text-white cursor-pointer"
              >
                C
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={calcExpression}
                onChange={(e) => setCalcExpression(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleEvalCalculator();
                  }
                }}
                placeholder={t('qcmSim.calcInputPh')}
                className="flex-1 font-mono-tabular text-xs rounded-lg bg-[#0A0C12] border border-white/[0.12] px-3 py-2 text-[#F1F5F9] placeholder:text-[#64748B] outline-none focus:border-white/35"
              />
              <button
                type="button"
                onClick={handleEvalCalculator}
                className="px-3 py-2 rounded-lg text-xs font-semibold theme-btn-primary cursor-pointer"
              >
                {t('qcmSim.calcEvalBtn')}
              </button>
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {['7', '8', '9', '/', '(', ')', '4', '5', '6', '*', '^', 'sqrt(', '1', '2', '3', '-', '0', '.'].map(
                (sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setCalcExpression((prev) => `${prev}${sym}`)}
                    className="py-1.5 rounded-md font-mono-tabular text-xs border border-white/[0.08] bg-[#0A0C12]/70 text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {sym}
                  </button>
                )
              )}
            </div>

            {calcHistory.length > 0 && (
              <div className="space-y-1 max-h-24 overflow-y-auto pt-1">
                {calcHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-[11px] font-mono-tabular text-[#94A3B8] bg-[#0A0C12]/50 px-2.5 py-1 rounded"
                  >
                    <span className="truncate">{item.expr}</span>
                    <span className="text-[#F5F7FF] font-semibold shrink-0 ml-2">
                      = {item.res}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col space-y-2">
            <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
              Notes
            </span>
            <textarea
              rows={6}
              value={scratchNotes}
              onChange={(e) => setScratchNotes(e.target.value)}
              placeholder={t('qcmSim.scratchNotesPh')}
              className="flex-1 w-full rounded-xl bg-[#0A0C12]/80 border border-white/[0.10] p-3 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none focus:border-white/30 resize-none font-mono-tabular leading-relaxed"
            />
          </div>
        </div>
      )}

      {/* Post-Submission Score Summary + Mistakes Filter + Chapter Breakdown */}
      {submitted && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-sky-400/35 bg-sky-400/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm font-semibold text-white font-mono-tabular">
              <GraduationCap className="w-5 h-5 text-sky-300 shrink-0" />
              <span>{t('study.qcm.score', { score, total, pct })}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {wrongQuestions.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setMistakesOnlyView((v) => !v)}
                    className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                      mistakesOnlyView
                        ? 'bg-rose-400/20 border-rose-400/50 text-rose-200 font-semibold'
                        : 'border-white/20 text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span>
                      {mistakesOnlyView
                        ? t('qcmSim.showAllBtn', { count: total })
                        : t('qcmSim.reviewMistakesBtn', {
                            count: wrongQuestions.length,
                          })}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRetryWrongOnly}
                    className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-amber-400/40 bg-amber-400/12 text-amber-200 hover:bg-amber-400/20 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {t('qcmSim.reviewMistakesBtn', { count: wrongQuestions.length })}
                    </span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => resetSessionState(false)}
                className="text-xs px-3 py-1.5 rounded-lg border border-white/20 text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 inline mr-1" />
                {t('study.flash.reset')}
              </button>
            </div>
          </div>

          {chapterBreakdown.length > 0 && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#121621]/70 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
                <Layers className="w-3.5 h-3.5 theme-accent-text" />
                <span>{t('qcmSim.chapterBreakdown')}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {chapterBreakdown.map((ch) => {
                  const chPct = Math.round((ch.correct / Math.max(1, ch.total)) * 100);
                  return (
                    <div
                      key={ch.title}
                      className="rounded-xl border border-white/[0.08] bg-[#0A0C12]/65 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#E2E8F0] font-medium truncate">
                          {ch.title}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-[#C7D2E6] shrink-0">
                          {ch.correct}/{ch.total} ({chPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                        <div
                          style={{ width: `${chPct}%` }}
                          className={`h-full transition-all ${
                            chPct >= 75
                              ? 'bg-emerald-400'
                              : chPct >= 50
                                ? 'bg-amber-400'
                                : 'bg-rose-400'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Question Stream OR Single Active Timed Question */}
      {isTimedRunning && activeTimedQuestion ? (
        <div className="space-y-4">
          <QuestionCard
            question={activeTimedQuestion}
            index={activeQuestionIdx}
            mode={mode}
            picked={answers[activeTimedQuestion.id]}
            submitted={false}
            isRevealed={true}
            mentalDraft=""
            onChangeMentalDraft={() => {}}
            onReveal={() => {}}
            onPick={(optIdx) =>
              setAnswers((prev) => ({ ...prev, [activeTimedQuestion.id]: optIdx }))
            }
          />

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={activeQuestionIdx <= 0}
              onClick={() => setActiveQuestionIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-white/[0.12] bg-[#121621]/75 text-[#E2E8F0] hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>#{Math.max(1, activeQuestionIdx)}</span>
            </button>

            {activeQuestionIdx < total - 1 ? (
              <button
                type="button"
                onClick={() => setActiveQuestionIdx((i) => Math.min(total - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold theme-btn-primary cursor-pointer"
              >
                <span>#{activeQuestionIdx + 2}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finalizeValidation}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t('qcmSim.submitExamBtn')}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedQuestions.map((q, idx) => {
            const realIndex = sessionQuestions.findIndex((item) => item.id === q.id);
            const displayIdx = realIndex >= 0 ? realIndex : idx;
            const isRevealed =
              submitted || mode !== 'active' || Boolean(revealedIds[q.id]);

            return (
              <QuestionCard
                key={q.id}
                question={q}
                index={displayIdx}
                mode={mode}
                picked={answers[q.id]}
                submitted={submitted}
                isRevealed={isRevealed}
                mentalDraft={mentalDrafts[q.id] || ''}
                onChangeMentalDraft={(val) =>
                  setMentalDrafts((prev) => ({ ...prev, [q.id]: val }))
                }
                onReveal={() =>
                  setRevealedIds((prev) => ({ ...prev, [q.id]: true }))
                }
                onPick={(optIdx) =>
                  setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function QuestionCard({
  question: q,
  index,
  mode,
  picked,
  submitted,
  isRevealed,
  mentalDraft,
  onChangeMentalDraft,
  onReveal,
  onPick,
}: {
  question: StudyQcmQuestion;
  index: number;
  mode: QcmTrainingMode;
  picked: number | undefined;
  submitted: boolean;
  isRevealed: boolean;
  mentalDraft: string;
  onChangeMentalDraft: (val: string) => void;
  onReveal: () => void;
  onPick: (optIdx: number) => void;
}) {
  const { t } = useI18n();
  const isCorrect = picked === q.correctIndex;
  const showMetaTags = mode !== 'pure_calc';

  return (
    <div
      className={`rounded-2xl border p-5 space-y-3.5 transition-colors ${
        !submitted
          ? 'border-white/[0.10] bg-[#121621]/65'
          : isCorrect
            ? 'border-emerald-400/45 bg-emerald-400/[0.04]'
            : 'border-rose-400/45 bg-rose-400/[0.04]'
      }`}
    >
      {/* Meta header (hidden in Pure Calc mode) */}
      {showMetaTags && (q.chapterTitle || q.conceptTag || q.difficultyTag) && (
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-tabular text-[#94A3B8]">
          {q.chapterTitle && (
            <span className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#0A0C12]/60 truncate max-w-[260px]">
              {q.chapterTitle}
            </span>
          )}
          {q.conceptTag && (
            <span className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#0A0C12]/60 text-[#C7D2E6]">
              {q.conceptTag}
            </span>
          )}
          {q.difficultyTag && (
            <span className="uppercase tracking-wider opacity-80">
              {q.difficultyTag}
            </span>
          )}
        </div>
      )}

      {/* Question Prompt */}
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-semibold text-white leading-relaxed">
          <span className="font-mono-tabular text-sky-400 mr-2">
            {String(index + 1).padStart(2, '0')}.
          </span>
          {q.question}
        </h3>
        {submitted && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono-tabular text-[11px] font-semibold shrink-0 ${
              isCorrect
                ? 'bg-emerald-400/15 border-emerald-400/45 text-emerald-300'
                : 'bg-rose-400/15 border-rose-400/45 text-rose-300'
            }`}
          >
            {isCorrect ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5" />
            )}
            <span>
              {isCorrect ? t('study.qcm.correct') : t('study.qcm.incorrect')}
            </span>
          </span>
        )}
      </div>

      {/* Active Recall Mental Draft Area (before revealing options) */}
      {mode === 'active' && !isRevealed && !submitted && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0A0C12]/65 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs text-[#C7D2E6]">
              <Brain className="w-3.5 h-3.5 theme-accent-text shrink-0" />
              <span>{t('qcmSim.blurHint')}</span>
            </div>
            <button
              type="button"
              onClick={onReveal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white cursor-pointer shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{t('qcmSim.revealBtn')}</span>
            </button>
          </div>
          <textarea
            rows={2}
            value={mentalDraft}
            onChange={(e) => onChangeMentalDraft(e.target.value)}
            placeholder={t('qcmSim.mentalDraftPh')}
            className="w-full rounded-lg bg-[#121621]/80 border border-white/[0.08] px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none focus:border-white/25 resize-none"
          />
        </div>
      )}

      {/* Options Grid (Blurred in Active Recall until revealed) */}
      <div className="relative">
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 gap-2 transition-all duration-200 ${
            !isRevealed ? 'blur-sm opacity-45 pointer-events-none select-none' : ''
          }`}
        >
          {q.options.map((opt, optIdx) => {
            const isPicked = picked === optIdx;
            const isRightOpt = q.correctIndex === optIdx;
            let cls =
              'border-white/[0.08] bg-[#0A0C12]/55 text-[#E2E8F0] hover:border-white/25';
            if (!submitted && isPicked) {
              cls = 'border-sky-400 bg-sky-400/15 text-white';
            } else if (submitted && isRightOpt) {
              cls = 'border-emerald-400 bg-emerald-400/15 text-emerald-200';
            } else if (submitted && isPicked && !isRightOpt) {
              cls = 'border-rose-400 bg-rose-400/15 text-rose-200';
            }
            return (
              <button
                key={optIdx}
                type="button"
                disabled={submitted || !isRevealed}
                onClick={() => onPick(optIdx)}
                className={`text-left px-3.5 py-2.5 rounded-lg border text-xs transition-colors flex items-start gap-2.5 cursor-pointer disabled:cursor-default ${cls}`}
              >
                <span className="font-mono-tabular text-[11px] font-semibold opacity-80 shrink-0">
                  {String.fromCharCode(65 + optIdx)}.
                </span>
                <span>{opt}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Post-Submission Rich Pedagogical Breakdown */}
      {submitted && (
        <div className="rounded-xl bg-[#0A0C12]/75 border border-white/[0.10] p-4 space-y-3 text-xs leading-relaxed">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('qcmSim.whyLogical')}</span>
            </div>
            <p className="text-[#E2E8F0]">
              {q.intuitiveExplanation || q.explanation}
            </p>
          </div>

          {q.keyFormulaOrMechanism && (
            <div className="rounded-lg border border-sky-400/25 bg-sky-400/[0.06] px-3 py-2 space-y-0.5">
              <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-sky-300 font-semibold">
                {t('qcmSim.keyFormula')}
              </div>
              <div className="text-[#F1F5F9] font-medium">
                {q.keyFormulaOrMechanism}
              </div>
            </div>
          )}

          {q.distractorReasons && q.distractorReasons.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-white/[0.08]">
              <div className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
                <AlertTriangle className="w-3 h-3 text-amber-300 shrink-0" />
                <span>{t('qcmSim.distractorsTitle')}</span>
              </div>
              <div className="space-y-1">
                {q.options.map((opt, optIdx) => {
                  if (optIdx === q.correctIndex) return null;
                  const reason = q.distractorReasons?.[optIdx];
                  if (!reason) return null;
                  return (
                    <div
                      key={optIdx}
                      className="flex items-start gap-2 text-[11px] text-[#94A3B8]"
                    >
                      <ChevronRight className="w-3 h-3 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-[#E2E8F0] font-mono-tabular">
                          {String.fromCharCode(65 + optIdx)}.
                        </strong>{' '}
                        {opt} — {reason}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
