import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Columns2,
  Copy,
  Eye,
  EyeOff,
  Flame,
  GitBranch,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  Lightbulb,
  Loader2,
  MessageSquare,
  Moon,
  Pause,
  Play,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  TrendingUp,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  CopilotMessage,
  LangCode,
  MaestroLearningMemory,
  StudyColorCategory,
  StudyDataset,
  StudyFeynmanResult,
  StudyModuleId,
  StudyOpenGrade,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  buildPedagogicalCourseStructure,
  evaluateFeynman,
  generateStudyModuleBatch,
  gradeOpenAnswer,
  localizeAcademicText,
  rebuildStudyDatasetWithMode,
  summarizeCourseWithSmartAI,
  type CoursePedagogicalFormat,
  type PedagogicalSemanticTone,
} from '../utils/studyEngine';
import type { AppearanceMode } from '../utils/themes';
import { evalMathExpression } from '../utils/autonomousCopilot';
import {
  buildAiRequestHeaders,
  detectLocalLmStudio,
  detectLocalOllama,
  getActiveAiBadgeLabel,
  getActiveAiEngineSummary,
  getLmStudioDetectionState,
  getOllamaDetectionState,
  hasUserCloudKey,
  isOllamaActive,
  runSmartAI,
  subscribeAiConfig,
  subscribeLmStudioDetection,
  subscribeOllamaDetection,
  type LmStudioDetectionState,
  type OllamaDetectionState,
} from '../utils/aiProviderConfig';
import {
  checkWebGpuSupport,
  disableWebLlmEngine,
  getWebLlmState,
  initWebLlmEngine,
  subscribeWebLlmState,
  type WebLlmStateSnapshot,
} from '../utils/webLlmEngine';
import {
  buildLearningMemoryPromptContext,
  getScopedLearningMemory,
  recordAssessmentOutcome,
  resetLearningMemory,
  translateAdaptiveDifficulty,
} from '../utils/learningMemory';

interface StudyModulesViewProps {
  activeModule: StudyModuleId;
  studyData: StudyDataset;
  isTranslating?: boolean;
  appearanceMode?: AppearanceMode;
  onToggleAppearance?: () => void;
  onUpdateStudyData: (next: StudyDataset) => void;
  onOpenAiConnectors?: () => void;
}

export function StudyModulesView({
  activeModule,
  studyData,
  isTranslating = false,
  appearanceMode = 'night',
  onToggleAppearance,
  onUpdateStudyData,
  onOpenAiConnectors,
}: StudyModulesViewProps) {
  const { lang, t } = useI18n();
  const [switchingMode, setSwitchingMode] = useState(false);
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [activeCourseChapterId, setActiveCourseChapterId] = useState<'all' | string>('all');
  const [copiedCourse, setCopiedCourse] = useState(false);
  const [showDashboard, setShowDashboard] = useState(true);
  const [memory, setMemory] = useState<MaestroLearningMemory>(() =>
    getScopedLearningMemory(studyData.subject, studyData.chapters)
  );
  const [aiStatusVersion, setAiStatusVersion] = useState(0);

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

  useEffect(() => {
    setMemory(getScopedLearningMemory(studyData.subject, studyData.chapters));
  }, [studyData.subject, studyData.chapters]);

  useEffect(() => {
    if (!isCourseModalOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsCourseModalOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [isCourseModalOpen]);

  const effectiveDocType = studyData.docType || 'SYLLABUS_OR_SLIDES';
  const isProgramKnowledgeMode = effectiveDocType === 'SYLLABUS_OR_SLIDES';
  const chapters = useMemo(
    () => studyData.chapters || [],
    [studyData.chapters]
  );
  const themesList =
    chapters.length > 0
      ? chapters.map((c) => c.title)
      : studyData.detectedThemes?.length > 0
        ? studyData.detectedThemes
        : studyData.detectedChapters || [];
  const generatedCourse =
    studyData.generatedCourseContent || studyData.courseText || '';

  const activeChapterInModal = useMemo(
    () =>
      activeCourseChapterId === 'all'
        ? null
        : chapters.find((c) => c.id === activeCourseChapterId) || null,
    [activeCourseChapterId, chapters]
  );

  const modalMarkdown = activeChapterInModal
    ? `# ${activeChapterInModal.title}\n\n${activeChapterInModal.fullLesson || activeChapterInModal.sourceExcerpt}`
    : generatedCourse;

  const diagnosticSummary = isProgramKnowledgeMode
    ? t('study.diag.syllabus')
    : t('study.diag.fullCourse');

  function refreshMemory() {
    setMemory(getScopedLearningMemory(studyData.subject, studyData.chapters));
  }

  function handleResetMemory() {
    resetLearningMemory(studyData.subject);
    setMemory(getScopedLearningMemory(studyData.subject, studyData.chapters));
  }

  async function handleSwitchMode(
    targetMode: 'SYLLABUS_OR_SLIDES' | 'FULL_COURSE'
  ) {
    if (switchingMode || targetMode === effectiveDocType) return;
    setSwitchingMode(true);
    try {
      const rebuilt = await rebuildStudyDatasetWithMode(
        studyData,
        targetMode,
        lang
      );
      onUpdateStudyData(rebuilt);
    } finally {
      setSwitchingMode(false);
    }
  }

  async function handleCopyCourse() {
    if (!modalMarkdown) return;
    try {
      await navigator.clipboard.writeText(modalMarkdown);
      setCopiedCourse(true);
      window.setTimeout(() => setCopiedCourse(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 select-text">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Bandeau de diagnostic adaptatif + bouton Cours complet généré + sélecteur manuel */}
        <div
          id="study-diagnostic-banner"
          className="maestro-surface-card rounded-2xl border theme-border-active bg-[#131822] p-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5 shadow-lg leading-relaxed"
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="theme-pill-active font-mono-tabular text-[10px] font-semibold px-2 py-0.5 rounded border">
                {t('study.diag.label')}
              </span>
              <span className="text-xs font-medium text-white">
                {diagnosticSummary}
              </span>
              {isTranslating && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300 font-mono-tabular text-[10px]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{t('study.translating')}</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
              {studyData.generatedMode === 'ai' ? (
                <span className="theme-pill-active inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono-tabular text-[10px]">
                  <Sparkles className="w-3 h-3" />
                  {t('study.diag.aiBadge')}
                </span>
              ) : (
                (studyData.wikiKnowledge?.length ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-200 font-mono-tabular text-[10px]">
                    <BookOpen className="w-3 h-3" />
                    {t('study.diag.wikiBadge', {
                      count: studyData.wikiKnowledge?.length ?? 0,
                    })}
                  </span>
                )
              )}

              {themesList.length > 0 && (
                <span className="font-mono-tabular text-[10px] text-zinc-400">
                  {t('study.diag.chaptersCount', {
                    count: themesList.length,
                  })}
                  {' · '}
                  {themesList.slice(0, 4).join(' • ')}
                  {themesList.length > 4 ? '…' : ''}
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] text-zinc-300">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    activeAiSummary.statusColor === 'green'
                      ? 'bg-emerald-400'
                      : activeAiSummary.statusColor === 'blue'
                        ? 'bg-sky-400'
                        : 'bg-amber-400'
                  }`}
                />
                <span>{t('aiHub.poweredBy', { engine: activeAiSummary.poweredByText })}</span>
                {onOpenAiConnectors && (
                  <button
                    type="button"
                    onClick={onOpenAiConnectors}
                    className="underline decoration-white/30 hover:text-white cursor-pointer"
                  >
                    {t('aiHub.changeAiBtn')}
                  </button>
                )}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start xl:self-center">
            {onToggleAppearance && (
              <button
                type="button"
                onClick={onToggleAppearance}
                title={
                  appearanceMode === 'paper'
                    ? t('appearance.switchToNight')
                    : t('appearance.switchToPaper')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-medium border border-white/12 bg-white/[0.04] hover:bg-white/10 text-zinc-200 cursor-pointer whitespace-nowrap transition-colors"
              >
                {appearanceMode === 'paper' ? (
                  <Moon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                )}
                <span>
                  {appearanceMode === 'paper'
                    ? t('appearance.nightBadge')
                    : t('appearance.paperBadge')}
                </span>
              </button>
            )}
            {generatedCourse && (
              <button
                type="button"
                id="btn-read-generated-course"
                onClick={() => {
                  setActiveCourseChapterId('all');
                  setIsCourseModalOpen(true);
                }}
                className="theme-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer whitespace-nowrap hover:opacity-90 transition-opacity"
              >
                <span>{t('study.diag.readCourseBtn')}</span>
              </button>
            )}

            <div className="flex items-center gap-1 bg-black/60 border border-white/12 rounded-lg p-1">
              {switchingMode && (
                <span className="inline-flex items-center gap-1.5 px-2 text-[11px] theme-accent-text">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span className="hidden sm:inline">{t('study.diag.switching')}</span>
                </span>
              )}
              <button
                type="button"
                disabled={switchingMode}
                onClick={() => void handleSwitchMode('SYLLABUS_OR_SLIDES')}
                className={`font-mono-tabular px-2.5 py-1.5 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50 ${
                  isProgramKnowledgeMode
                    ? 'theme-btn-primary'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('study.diag.modeSyllabus')}
              </button>
              <button
                type="button"
                disabled={switchingMode || !studyData.courseText.trim()}
                onClick={() => void handleSwitchMode('FULL_COURSE')}
                className={`font-mono-tabular px-2.5 py-1.5 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-colors disabled:opacity-40 ${
                  !isProgramKnowledgeMode
                    ? 'theme-btn-primary'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('study.diag.modeFull')}
              </button>
            </div>
          </div>
        </div>

        {/* Barre discrète Mémoire Adaptative IA */}
        <div
          id="study-memory-panel"
          className="maestro-surface-card rounded-2xl border border-white/[0.08] bg-[#131822] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[11px]"
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider theme-accent-text font-semibold shrink-0">
              <Brain className="w-3.5 h-3.5" />
              {t('study.memory.title')}
            </span>

            <span className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/15 font-mono-tabular text-[10px] text-white">
              {t('study.memory.level')} : {t(`study.memory.diff.${memory.difficulty}`)}
            </span>

            {memory.totalAssessments > 0 && (
              <span className="font-mono-tabular text-[10px] text-zinc-400">
                {t('study.memory.avgScore')} : <strong className="text-zinc-200">{memory.avgGlobalScorePct}%</strong>
              </span>
            )}

            <span className="font-mono-tabular text-[10px] text-emerald-300/90">
              {t('study.memory.masteredCount', { count: memory.masteredConcepts.length })}
            </span>

            {memory.weakConcepts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] text-zinc-400 mr-0.5">
                  {t('study.memory.weakLabel')} :
                </span>
                {memory.weakConcepts.slice(0, 4).map((wc, i) => (
                  <span
                    key={`${wc}_${i}`}
                    className="px-2 py-0.5 rounded bg-amber-400/10 border border-amber-400/35 text-amber-200 text-[10px] truncate max-w-[160px]"
                  >
                    {wc}
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-[10px] text-zinc-500">
                {t('study.memory.weakEmpty')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDashboard((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-mono-tabular border cursor-pointer transition-colors ${
                showDashboard
                  ? 'theme-pill-active'
                  : 'text-zinc-300 border-white/15 hover:border-white/30'
              }`}
            >
              <BarChart3 className="w-3 h-3" />
              <span>{t('study.dashboard.title')}</span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${showDashboard ? 'rotate-180' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={handleResetMemory}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono-tabular text-zinc-400 hover:text-white border border-white/10 hover:border-white/25 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              <span>{t('study.memory.resetBtn')}</span>
            </button>
          </div>
        </div>

        {/* Tableau de bord visuel de progression étudiant */}
        {showDashboard && (
          <StudyProgressDashboard
            studyData={studyData}
            memory={memory}
          />
        )}

        {/* Modale de lecture chapitre par chapitre du cours complet généré */}
        {isCourseModalOpen && (
          <div
            id="generated-course-reader-modal"
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          >
            <div className="w-full max-w-5xl max-h-[88vh] bg-[#0B0E14] border theme-border-active rounded-2xl shadow-2xl flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#131822]">
                <div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 theme-accent-text shrink-0" />
                    <h3 className="text-base font-semibold text-white">
                      {t('study.courseReader.title')} — {studyData.subject}
                    </h3>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {t('study.courseReader.subtitle')}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCourse()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/10 text-zinc-200 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      {copiedCourse
                        ? t('study.courseReader.copied')
                        : t('study.courseReader.copy')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/10 text-zinc-200 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{t('study.courseReader.print')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCourseModalOpen(false)}
                    className="p-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/15 text-zinc-300 hover:text-white cursor-pointer"
                    aria-label={t('portal.close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {chapters.length > 0 && (
                <div className="px-6 py-2.5 border-b border-white/10 bg-black/50 flex items-center gap-2 overflow-x-auto">
                  <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-zinc-400 shrink-0 mr-1">
                    {t('study.courseReader.chapterNav')} :
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveCourseChapterId('all')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono-tabular whitespace-nowrap cursor-pointer border transition-colors ${
                      activeCourseChapterId === 'all'
                        ? 'theme-btn-primary border-transparent font-semibold'
                        : 'border-white/12 bg-white/[0.03] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {t('study.courseReader.allView')}
                  </button>
                  {chapters.map((ch, idx) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setActiveCourseChapterId(ch.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] whitespace-nowrap cursor-pointer border transition-colors ${
                        activeCourseChapterId === ch.id
                          ? 'theme-btn-primary border-transparent font-semibold'
                          : 'border-white/12 bg-white/[0.03] text-zinc-300 hover:text-white'
                      }`}
                    >
                      {idx + 1}. {ch.title}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-3 text-sm leading-relaxed text-zinc-200">
                {activeChapterInModal && activeChapterInModal.concepts.length > 0 && (
                  <div className="pb-3 mb-2 border-b border-white/10 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-zinc-400 mr-1">
                      {t('study.courseReader.keyConcepts')} :
                    </span>
                    {activeChapterInModal.concepts.map((c, ci) => (
                      <span
                        key={ci}
                        className="px-2 py-0.5 rounded border border-amber-400/35 bg-amber-400/10 text-amber-200 text-[11px]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
                <FormattedCourseContent markdown={modalMarkdown} />
              </div>
            </div>
          </div>
        )}

        {activeModule === 'study_summary' && (
          <SummaryModule
            studyData={studyData}
            lang={lang}
            onUpdateStudyData={onUpdateStudyData}
          />
        )}
        {activeModule === 'study_qcm' && (
          <QcmModule
            studyData={studyData}
            lang={lang}
            onUpdateStudyData={onUpdateStudyData}
            onMemoryUpdated={refreshMemory}
          />
        )}
        {activeModule === 'study_open' && (
          <OpenQuestionsModule
            studyData={studyData}
            lang={lang}
            onUpdateStudyData={onUpdateStudyData}
            onMemoryUpdated={refreshMemory}
          />
        )}
        {activeModule === 'study_flashcards' && (
          <FlashcardsModule
            studyData={studyData}
            lang={lang}
            onUpdateStudyData={onUpdateStudyData}
            onMemoryUpdated={refreshMemory}
          />
        )}
        {activeModule === 'study_exam' && (
          <MockExamModule
            studyData={studyData}
            lang={lang}
            onUpdateStudyData={onUpdateStudyData}
            onMemoryUpdated={refreshMemory}
          />
        )}
        {activeModule === 'study_feynman' && (
          <FeynmanModule
            studyData={studyData}
            lang={lang}
            onUpdateStudyData={onUpdateStudyData}
            onMemoryUpdated={refreshMemory}
          />
        )}
        {activeModule === 'study_tutor' && (
          <CourseTutorModule
            studyData={studyData}
            lang={lang}
            onOpenAiConnectors={onOpenAiConnectors}
          />
        )}
        <span className="sr-only">{t('workspace.studyBadge')}</span>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* BARRE COMMUNE : CHAPITRE CIBLÉ + VOLUME (10/20/30) + RENOUVELLEMENT INFINI */
/* ========================================================================== */
function ModuleBatchToolbar({
  studyData,
  chapterId,
  onChangeChapter,
  volume,
  onChangeVolume,
  generating,
  onRenew,
}: {
  studyData: StudyDataset;
  chapterId: string | 'all';
  onChangeChapter: (id: string | 'all') => void;
  volume: 10 | 20 | 30;
  onChangeVolume: (v: 10 | 20 | 30) => void;
  generating: boolean;
  onRenew: () => void;
}) {
  const { t } = useI18n();
  const chapters = studyData.chapters || [];
  const totalHistory = chapters.reduce(
    (acc, ch) => acc + (ch.questionHistory?.length || 0),
    0
  );

  return (
    <div className="rounded-xl border border-white/12 bg-black/45 p-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-zinc-400">
            {t('study.controls.chapterLabel')} :
          </span>
          <select
            value={chapterId}
            disabled={generating}
            onChange={(e) => onChangeChapter(e.target.value as string | 'all')}
            className="bg-[#090a10] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-white/40 max-w-[260px]"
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
              onClick={() => onChangeVolume(v)}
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

      <button
        type="button"
        disabled={generating}
        onClick={onRenew}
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
  );
}

/* ========================================================================== */
/* 01. ARCHITECTURE PÉDAGOGIQUE (3 FORMATS : FICHE / CORNELL / SCHÉMA)        */
/* ========================================================================== */
const COURSE_FORMAT_STORAGE_KEY = 'maestro_course_format_v1';

function readInitialCourseFormat(): CoursePedagogicalFormat {
  try {
    const raw = localStorage.getItem(COURSE_FORMAT_STORAGE_KEY);
    if (raw === 'fiche' || raw === 'cornell' || raw === 'hierarchy') return raw;
  } catch {
    // Ignore storage issues
  }
  return 'fiche';
}

function SummaryModule({
  studyData,
  lang,
  onUpdateStudyData,
}: {
  studyData: StudyDataset;
  lang: LangCode;
  onUpdateStudyData: (next: StudyDataset) => void;
}) {
  const { t } = useI18n();
  const [courseFormat, setCourseFormat] = useState<CoursePedagogicalFormat>(() =>
    readInitialCourseFormat()
  );
  const [filter, setFilter] = useState<'all' | StudyColorCategory>('all');
  const [chapterId, setChapterId] = useState<'all' | string>('all');
  const [volume, setVolume] = useState<10 | 20 | 30>(10);
  const [regenerating, setRegenerating] = useState(false);
  const [cornellHideNotes, setCornellHideNotes] = useState(false);
  const [revealedCornellIds, setRevealedCornellIds] = useState<Record<string, boolean>>({});

  function handleSelectFormat(next: CoursePedagogicalFormat) {
    setCourseFormat(next);
    try {
      localStorage.setItem(COURSE_FORMAT_STORAGE_KEY, next);
    } catch {
      // Ignore storage issues
    }
  }

  // Cognitive semantic palette for Format 1 (Blue = Definition, Green = Mechanism/Formula, Amber = Exam Trap)
  const semanticStyles: Record<
    PedagogicalSemanticTone,
    {
      labelKey: string;
      badgeCls: string;
      cardCls: string;
      dotCls: string;
      icon: typeof BookOpen;
    }
  > = {
    blue: {
      labelKey: 'study.format.toneBlue',
      badgeCls: 'bg-sky-500/15 border-sky-400/45 text-sky-300',
      cardCls: 'bg-sky-500/[0.065] border-sky-400/30',
      dotCls: 'bg-sky-400',
      icon: BookOpen,
    },
    green: {
      labelKey: 'study.format.toneGreen',
      badgeCls: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300',
      cardCls: 'bg-emerald-500/[0.065] border-emerald-400/30',
      dotCls: 'bg-emerald-400',
      icon: Sparkles,
    },
    amber: {
      labelKey: 'study.format.toneAmber',
      badgeCls: 'bg-amber-500/15 border-amber-400/45 text-amber-300',
      cardCls: 'bg-amber-500/[0.065] border-amber-400/30',
      dotCls: 'bg-amber-400',
      icon: AlertTriangle,
    },
  };

  const categoryMeta: Record<
    StudyColorCategory,
    {
      label: string;
      tone: PedagogicalSemanticTone;
      icon: typeof BookOpen;
    }
  > = {
    definition: {
      label: t('study.legend.definition'),
      tone: 'blue',
      icon: BookOpen,
    },
    formula: {
      label: t('study.legend.formula'),
      tone: 'green',
      icon: Sparkles,
    },
    example: {
      label: t('study.legend.example'),
      tone: 'green',
      icon: Lightbulb,
    },
    trap: {
      label: t('study.legend.trap'),
      tone: 'amber',
      icon: AlertTriangle,
    },
  };

  async function handleRenewBatch() {
    setRegenerating(true);
    try {
      const updated = await generateStudyModuleBatch({
        studyData,
        module: 'summary',
        chapterId,
        count: volume,
        lang,
      });
      onUpdateStudyData(updated);
    } finally {
      setRegenerating(false);
    }
  }

  const chapterSections = useMemo(
    () => buildPedagogicalCourseStructure(studyData, lang, filter, chapterId),
    [studyData, lang, filter, chapterId]
  );

  const visibleBlocks = useMemo(
    () => chapterSections.flatMap((sec) => sec.cards),
    [chapterSections]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">{t('study.01.name')}</h2>
          <p className="text-xs text-zinc-400 mt-1">{t('study.01.role')}</p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold theme-btn-primary hover:opacity-90 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{t('study.summary.printPdf')}</span>
        </button>
      </div>

      {/* Sélecteur de Format Pédagogique en 3 méthodes (Sciences Cognitives) */}
      <div
        role="tablist"
        aria-label={t('study.format.selectorAria')}
        className="maestro-surface-card rounded-2xl border border-white/[0.08] bg-[#131822] p-2 grid grid-cols-1 md:grid-cols-3 gap-2"
      >
        {(
          [
            {
              id: 'fiche' as const,
              title: t('study.format.ficheTitle'),
              desc: t('study.format.ficheDesc'),
              icon: LayoutGrid,
            },
            {
              id: 'cornell' as const,
              title: t('study.format.cornellTitle'),
              desc: t('study.format.cornellDesc'),
              icon: Columns2,
            },
            {
              id: 'hierarchy' as const,
              title: t('study.format.hierarchyTitle'),
              desc: t('study.format.hierarchyDesc'),
              icon: GitBranch,
            },
          ] as const
        ).map((fmt) => {
          const Icon = fmt.icon;
          const active = courseFormat === fmt.id;
          return (
            <button
              key={fmt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectFormat(fmt.id)}
              className={`text-left px-3.5 py-3 rounded-xl border cursor-pointer transition-all ${
                active
                  ? 'theme-pill-active font-semibold'
                  : 'border-white/[0.06] bg-white/[0.02] text-zinc-300 hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Icon className="w-4 h-4 theme-accent-text shrink-0" />
                <span className="truncate">{fmt.title}</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1 line-clamp-1 font-normal">
                {fmt.desc}
              </p>
            </button>
          );
        })}
      </div>

      <ModuleBatchToolbar
        studyData={studyData}
        chapterId={chapterId}
        onChangeChapter={setChapterId}
        volume={volume}
        onChangeVolume={setVolume}
        generating={regenerating}
        onRenew={() => void handleRenewBatch()}
      />

      {/* Semantic Filter Pills (Blue = Definition, Green = Mechanism/Formula, Amber = Exam Trap) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {(['definition', 'formula', 'example', 'trap'] as StudyColorCategory[]).map(
          (cat) => {
            const meta = categoryMeta[cat];
            const sem = semanticStyles[meta.tone];
            const Icon = meta.icon;
            const active = filter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(active ? 'all' : cat)}
                className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                  active
                    ? `${sem.cardCls} ring-1 ring-white/35`
                    : `${sem.cardCls} opacity-85 hover:opacity-100`
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${sem.dotCls}`} />
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{meta.label}</span>
                </div>
              </button>
            );
          }
        )}
      </div>

      <div id="study-print-sheet" className="space-y-6">
        <div className="pb-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-zinc-400">
              {t('workspace.studyBadge')}
            </p>
            <h3 className="text-lg font-semibold text-white mt-0.5">
              {studyData.subject}
            </h3>
          </div>
          {studyData.sourceFiles.length > 0 && (
            <span className="font-mono-tabular text-[11px] text-zinc-400">
              {studyData.sourceFiles.join(' · ')}
            </span>
          )}
        </div>

        {/* FORMAT 1 : Fiche Visuelle & Mémoire Rapide (Bleu / Vert / Ambre + 10s + Analogie) */}
        {courseFormat === 'fiche' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleBlocks.map((block) => {
              const sem = semanticStyles[block.semanticTone];
              const Icon = sem.icon;
              return (
                <article
                  key={block.id}
                  className={`rounded-2xl border p-5 space-y-3.5 leading-relaxed ${sem.cardCls}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border font-mono-tabular text-[10px] font-semibold ${sem.badgeCls}`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{t(sem.labelKey)}</span>
                    </span>
                    {block.chapterTitle && (
                      <span className="font-mono-tabular text-[10px] text-zinc-400 truncate max-w-[170px]">
                        {block.chapterTitle}
                      </span>
                    )}
                  </div>

                  <h4 className="text-sm font-semibold text-white leading-snug">
                    {block.title}
                  </h4>

                  <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {block.content}
                  </p>

                  {/* Encadré À retenir en 10 secondes */}
                  <div className="rounded-xl border border-white/[0.09] bg-black/30 px-3.5 py-2.5 space-y-1">
                    <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider font-semibold theme-accent-text">
                      <Zap className="w-3 h-3 shrink-0" />
                      <span>{t('study.format.tenSecLabel')}</span>
                    </div>
                    <p className="text-xs font-medium text-white leading-relaxed">
                      {block.tenSecondTakeaway}
                    </p>
                  </div>

                  {/* Analogie concrète */}
                  <div className="flex items-start gap-2 text-[11px] text-zinc-300 leading-relaxed pt-0.5">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-white">{t('study.format.analogyLabel')} :</strong>{' '}
                      {block.analogy}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* FORMAT 2 : Méthode Cornell (2 colonnes : Questions / Notes + Synthèse chapitre) */}
        {courseFormat === 'cornell' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#131822] px-4 py-2.5">
              <span className="text-xs text-zinc-300">
                {t('study.format.cornellTip')}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCornellHideNotes((prev) => !prev);
                  setRevealedCornellIds({});
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer transition-colors ${
                  cornellHideNotes
                    ? 'theme-pill-active'
                    : 'border-white/12 bg-white/[0.04] text-zinc-200 hover:bg-white/10'
                }`}
              >
                {cornellHideNotes ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>{t('study.format.cornellShowBtn')}</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>{t('study.format.cornellHideBtn')}</span>
                  </>
                )}
              </button>
            </div>

            {chapterSections.map((sec, sIdx) => (
              <section
                key={sec.chapterId}
                className="maestro-surface-card rounded-2xl border border-white/[0.08] bg-[#131822] overflow-hidden shadow-lg"
              >
                <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#0B0E14]/65 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-white/[0.06] text-zinc-300">
                      0{sIdx + 1}
                    </span>
                    <h4 className="text-sm font-semibold text-white truncate">
                      {sec.chapterTitle}
                    </h4>
                  </div>
                  <span className="font-mono-tabular text-[10px] text-zinc-400 shrink-0">
                    {sec.cards.length} {t('study.format.conceptsCount')}
                  </span>
                </div>

                {/* Cornell Header Row */}
                <div className="hidden lg:grid lg:grid-cols-[270px_1fr] border-b border-white/[0.08] bg-white/[0.02] text-[10px] font-mono-tabular uppercase tracking-wider text-zinc-400">
                  <div className="px-5 py-2 border-r border-white/[0.08]">
                    {t('study.format.cornellCueCol')}
                  </div>
                  <div className="px-5 py-2">
                    {t('study.format.cornellNotesCol')}
                  </div>
                </div>

                {/* Cornell Rows */}
                <div className="divide-y divide-white/[0.07]">
                  {sec.cards.map((card) => {
                    const sem = semanticStyles[card.semanticTone];
                    const isConcealed =
                      cornellHideNotes && !revealedCornellIds[card.id];
                    return (
                      <div
                        key={card.id}
                        className="grid grid-cols-1 lg:grid-cols-[270px_1fr]"
                      >
                        {/* Left Column: Key Questions & Cue Words */}
                        <div className="p-4 lg:p-5 lg:border-r border-white/[0.08] bg-white/[0.015] space-y-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono-tabular text-[10px] font-medium ${sem.badgeCls}`}
                          >
                            {t(sem.labelKey)}
                          </span>
                          <p className="text-xs font-semibold text-white leading-relaxed">
                            {card.cornellCue}
                          </p>
                          {card.cueKeywords.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {card.cueKeywords.map((kw, ki) => (
                                <span
                                  key={ki}
                                  className="px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] font-mono-tabular text-[10px] text-zinc-300"
                                >
                                  #{kw}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Right Column: Synthetic Notes & Formulas */}
                        <div className="p-4 lg:p-5 space-y-2.5 relative leading-relaxed">
                          {isConcealed ? (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedCornellIds((prev) => ({
                                  ...prev,
                                  [card.id]: true,
                                }))
                              }
                              className="w-full py-6 rounded-xl border border-dashed border-white/15 bg-black/30 hover:bg-black/45 text-xs text-zinc-300 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                            >
                              <Eye className="w-4 h-4 theme-accent-text" />
                              <span>{t('study.format.cornellRevealCard')}</span>
                            </button>
                          ) : (
                            <>
                              <div className="text-xs font-semibold text-white">
                                {card.title}
                              </div>
                              <p className="text-xs text-zinc-200 leading-relaxed">
                                {card.content}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-zinc-200">
                                  <Zap className="w-3 h-3 theme-accent-text shrink-0" />
                                  <span>{card.tenSecondTakeaway}</span>
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Bottom Strip: Global Chapter Summary */}
                <div className="px-5 py-4 border-t border-white/[0.08] bg-[var(--theme-soft)] space-y-1">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-wider font-semibold theme-accent-text">
                    {t('study.format.cornellSummaryLabel')}
                  </div>
                  <p className="text-xs text-white leading-relaxed">
                    {sec.chapterSummary}
                  </p>
                </div>
              </section>
            ))}
          </div>
        )}

        {/* FORMAT 3 : Plan Hiérarchique & Schéma Logique (Arborescence + Cause -> Mécanisme -> Conséquence + Tableau) */}
        {courseFormat === 'hierarchy' && (
          <div className="space-y-6">
            {chapterSections.map((sec, sIdx) => (
              <section
                key={sec.chapterId}
                className="maestro-surface-card rounded-2xl border border-white/[0.08] bg-[#131822] p-5 space-y-5 shadow-lg"
              >
                {/* Chapter Roman/Numbered Heading */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl theme-btn-primary inline-flex items-center justify-center font-mono-tabular text-xs font-bold shrink-0">
                      {sIdx + 1}
                    </span>
                    <div>
                      <h4 className="text-base font-semibold text-white">
                        {sec.chapterTitle}
                      </h4>
                      <p className="text-[11px] text-zinc-400">
                        {sec.chapterSummary}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Numbered Tree + Causal Flow Arrows */}
                <div className="space-y-4 pl-2 sm:pl-4 border-l-2 border-white/[0.09]">
                  {sec.cards.map((card, cIdx) => {
                    const sem = semanticStyles[card.semanticTone];
                    return (
                      <div key={card.id} className="space-y-2.5 pl-3 relative">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-xs font-semibold theme-accent-text">
                            {sIdx + 1}.{cIdx + 1}
                          </span>
                          <span className={`w-2 h-2 rounded-full ${sem.dotCls}`} />
                          <h5 className="text-sm font-semibold text-white">
                            {card.title}
                          </h5>
                        </div>

                        {/* Causal Chain: Cause -> Mechanism -> Consequence */}
                        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] items-stretch gap-2">
                          <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.05] p-3">
                            <div className="font-mono-tabular text-[9px] uppercase tracking-wider text-sky-300 font-semibold">
                              {t('study.format.chainCause')}
                            </div>
                            <p className="text-xs text-zinc-200 mt-1 leading-relaxed">
                              {card.causalChain.cause}
                            </p>
                          </div>

                          <div className="hidden md:flex items-center justify-center text-zinc-500">
                            <ArrowRight className="w-4 h-4" />
                          </div>

                          <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.05] p-3">
                            <div className="font-mono-tabular text-[9px] uppercase tracking-wider text-emerald-300 font-semibold">
                              {t('study.format.chainMechanism')}
                            </div>
                            <p className="text-xs text-zinc-200 mt-1 leading-relaxed">
                              {card.causalChain.mechanism}
                            </p>
                          </div>

                          <div className="hidden md:flex items-center justify-center text-zinc-500">
                            <ArrowRight className="w-4 h-4" />
                          </div>

                          <div className="rounded-xl border border-amber-400/25 bg-amber-500/[0.05] p-3">
                            <div className="font-mono-tabular text-[9px] uppercase tracking-wider text-amber-300 font-semibold">
                              {t('study.format.chainConsequence')}
                            </div>
                            <p className="text-xs text-zinc-200 mt-1 leading-relaxed">
                              {card.causalChain.consequence}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Comparison Table */}
                {sec.comparisonRows.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                      {t('study.format.comparisonTitle')}
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-white/[0.09] bg-[#0B0E14]/70">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-white/[0.08] bg-white/[0.04]">
                            <th className="px-3.5 py-2.5 font-semibold text-white">
                              {t('study.format.colConcept')}
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-white">
                              {t('study.format.colRule')}
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-white">
                              {t('study.format.colAnalogy')}
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-white">
                              {t('study.format.colTrap')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.07]">
                          {sec.comparisonRows.map((row, ri) => {
                            const sem = semanticStyles[row.tone];
                            return (
                              <tr key={ri} className="align-top">
                                <td className="px-3.5 py-2.5 font-medium text-white">
                                  <span className="inline-flex items-center gap-1.5">
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${sem.dotCls}`} />
                                    <span>{row.concept}</span>
                                  </span>
                                </td>
                                <td className="px-3.5 py-2.5 text-zinc-200 leading-relaxed">
                                  {row.mechanism}
                                </td>
                                <td className="px-3.5 py-2.5 text-zinc-300 leading-relaxed">
                                  {row.analogy}
                                </td>
                                <td className="px-3.5 py-2.5 text-amber-200 leading-relaxed">
                                  {row.trapHint}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 02. QCM INTERACTIF MASSIF & ADAPTATIF                                      */
/* ========================================================================== */
function QcmModule({
  studyData,
  lang,
  onUpdateStudyData,
  onMemoryUpdated,
}: {
  studyData: StudyDataset;
  lang: LangCode;
  onUpdateStudyData: (next: StudyDataset) => void;
  onMemoryUpdated: () => void;
}) {
  const { t } = useI18n();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [chapterId, setChapterId] = useState<'all' | string>('all');
  const [volume, setVolume] = useState<10 | 20 | 30>(10);

  const total = studyData.qcmQuestions.length;
  const score = studyData.qcmQuestions.filter(
    (q) => answers[q.id] === q.correctIndex
  ).length;
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;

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
      setAnswers({});
      setSubmitted(false);
      onUpdateStudyData(next);
    } finally {
      setGenerating(false);
    }
  }

  function handleValidateQcm() {
    setSubmitted(true);
    const weakItems: string[] = [];
    const masteredItems: string[] = [];
    for (const q of studyData.qcmQuestions) {
      const label = q.chapterTitle || q.question.slice(0, 48);
      if (answers[q.id] === q.correctIndex) {
        masteredItems.push(label);
      } else {
        weakItems.push(label);
      }
    }
    const targetChap =
      chapterId === 'all'
        ? undefined
        : studyData.chapters?.find((c) => c.id === chapterId);
    recordAssessmentOutcome({
      subject: studyData.subject,
      chapterId: targetChap?.id,
      chapterTitle: targetChap?.title,
      mode: 'qcm',
      scorePct: pct,
      weakItems,
      masteredItems,
    });
    onMemoryUpdated();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">{t('study.02.name')}</h2>
          <p className="text-xs text-zinc-400 mt-1">{t('study.02.role')}</p>
        </div>

        {!submitted && (
          <button
            type="button"
            onClick={handleValidateQcm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{t('study.qcm.validate')}</span>
          </button>
        )}
      </div>

      <ModuleBatchToolbar
        studyData={studyData}
        chapterId={chapterId}
        onChangeChapter={setChapterId}
        volume={volume}
        onChangeVolume={setVolume}
        generating={generating}
        onRenew={() => void handleRenewQuestions()}
      />

      {submitted && (
        <div className="rounded-xl border border-sky-400/35 bg-sky-400/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-white font-mono-tabular">
            <GraduationCap className="w-5 h-5 text-sky-400" />
            <span>{t('study.qcm.score', { score, total, pct })}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAnswers({});
              setSubmitted(false);
            }}
            className="text-xs px-3 py-1.5 rounded-lg border border-white/20 text-zinc-200 hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 inline mr-1" />
            {t('study.flash.reset')}
          </button>
        </div>
      )}

      <div className="space-y-4">
        {studyData.qcmQuestions.map((q, qIdx) => {
          const picked = answers[q.id];
          const isCorrect = picked === q.correctIndex;
          return (
            <div
              key={q.id}
              className={`rounded-xl border p-5 space-y-3 ${
                !submitted
                  ? 'border-white/12 bg-white/[0.02]'
                  : isCorrect
                    ? 'border-emerald-400/45 bg-emerald-400/[0.04]'
                    : 'border-rose-400/45 bg-rose-400/[0.04]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm font-semibold text-white">
                  <span className="font-mono-tabular text-sky-400 mr-2">
                    {String(qIdx + 1).padStart(2, '0')}.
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {q.options.map((opt, optIdx) => {
                  const isPicked = picked === optIdx;
                  const isRightOpt = q.correctIndex === optIdx;
                  let cls =
                    'border-white/12 bg-black/40 text-zinc-200 hover:border-white/35';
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
                      disabled={submitted}
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                      }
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

              {submitted && q.explanation && (
                <div className="p-3 rounded-lg bg-black/45 border border-white/10 text-xs text-zinc-300 leading-relaxed">
                  {q.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 03. QUESTIONS OUVERTES & CORRECTION IA PERSONNALISÉE                       */
/* ========================================================================== */
function OpenQuestionsModule({
  studyData,
  lang,
  onUpdateStudyData,
  onMemoryUpdated,
}: {
  studyData: StudyDataset;
  lang: LangCode;
  onUpdateStudyData: (next: StudyDataset) => void;
  onMemoryUpdated: () => void;
}) {
  const { t } = useI18n();
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [gradingId, setGradingId] = useState<string | null>(null);
  const [chapterId, setChapterId] = useState<'all' | string>('all');
  const [volume, setVolume] = useState<10 | 20 | 30>(10);
  const [generating, setGenerating] = useState(false);

  const grades: Record<string, StudyOpenGrade> = studyData.savedOpenGrades ?? {};
  const activeQ = studyData.openQuestions[selectedIdx] || studyData.openQuestions[0];

  async function handleRenewBatch() {
    setGenerating(true);
    try {
      const next = await generateStudyModuleBatch({
        studyData,
        module: 'open',
        chapterId,
        count: volume,
        lang,
      });
      setSelectedIdx(0);
      setDrafts({});
      onUpdateStudyData({ ...next, savedOpenGrades: {} });
    } finally {
      setGenerating(false);
    }
  }

  if (!activeQ) return null;

  const answer = drafts[activeQ.id] || '';
  const grade = grades[activeQ.id];

  async function handleGrade() {
    if (!answer.trim() || gradingId) return;
    setGradingId(activeQ.id);
    try {
      const res = await gradeOpenAnswer(activeQ, answer, studyData, lang);
      onUpdateStudyData({
        ...studyData,
        savedOpenGrades: {
          ...(studyData.savedOpenGrades ?? {}),
          [activeQ.id]: res,
        },
      });
      recordAssessmentOutcome({
        subject: studyData.subject,
        chapterId: activeQ.chapterId,
        chapterTitle: activeQ.chapterTitle,
        mode: 'open',
        scorePct: Math.round((res.scoreOutOf20 / 20) * 100),
        weakItems:
          res.scoreOutOf20 < 12
            ? [...activeQ.expectedConcepts.slice(0, 2), ...res.gaps.slice(0, 2)]
            : [],
        masteredItems:
          res.scoreOutOf20 >= 14 ? activeQ.expectedConcepts.slice(0, 3) : [],
      });
      onMemoryUpdated();
    } finally {
      setGradingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-white">{t('study.03.name')}</h2>
        <p className="text-xs text-zinc-400 mt-1">{t('study.03.role')}</p>
      </div>

      <ModuleBatchToolbar
        studyData={studyData}
        chapterId={chapterId}
        onChangeChapter={setChapterId}
        volume={volume}
        onChangeVolume={setVolume}
        generating={generating}
        onRenew={() => void handleRenewBatch()}
      />

      <div className="flex flex-wrap gap-2">
        {studyData.openQuestions.map((q, idx) => (
          <button
            key={q.id}
            type="button"
            onClick={() => setSelectedIdx(idx)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-mono-tabular cursor-pointer ${
              idx === selectedIdx
                ? 'bg-white text-zinc-950 border-white font-semibold'
                : 'bg-white/[0.03] border-white/12 text-zinc-300 hover:border-white/35'
            }`}
          >
            Q{idx + 1}
            {grades[q.id] ? ` · ${grades[q.id].scoreOutOf20}/20` : ''}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-white/12 bg-white/[0.02] p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <HelpCircle className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
          <h3 className="text-sm font-semibold text-white leading-relaxed">
            {activeQ.question}
          </h3>
        </div>

        <textarea
          rows={6}
          value={answer}
          onChange={(e) =>
            setDrafts((prev) => ({ ...prev, [activeQ.id]: e.target.value }))
          }
          placeholder={t('study.open.placeholder')}
          className="w-full bg-black/50 border border-white/15 focus:border-sky-400 rounded-xl p-3.5 text-xs text-white placeholder:text-zinc-500 outline-none leading-relaxed"
        />

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!answer.trim() || Boolean(gradingId)}
            onClick={() => void handleGrade()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-sky-400/20 border border-sky-400/50 text-sky-200 hover:bg-sky-400/30 disabled:opacity-45 cursor-pointer"
          >
            {gradingId === activeQ.id ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{t('study.open.grading')}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('study.open.gradeBtn')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {grade && (
        <div className="rounded-xl border border-white/15 bg-white/[0.025] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="text-xs uppercase tracking-wider text-zinc-400 font-mono-tabular">
              {t('study.open.estimatedGrade')}
            </span>
            <span className="text-2xl font-bold font-mono-tabular text-sky-300">
              {grade.scoreOutOf20} / 20
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-400/[0.06] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{t('study.open.strengths')}</span>
              </div>
              <ul className="space-y-1.5 text-xs text-emerald-100/90">
                {grade.strengths.map((s, idx) => (
                  <li key={idx}>• {s}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-amber-400/35 bg-amber-400/[0.06] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t('study.open.gaps')}</span>
              </div>
              <ul className="space-y-1.5 text-xs text-amber-100/90">
                {grade.gaps.map((g, idx) => (
                  <li key={idx}>• {g}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-xl border border-white/12 bg-black/45 p-4 space-y-1.5">
            <div className="text-xs font-semibold text-white">
              {t('study.open.ideal')}
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
              {grade.idealAnswer}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================================================================== */
/* 04. FLASHCARDS MÉMOIRE (FLIP 3D + JAUGE DE MAÎTRISE + RENOUVELLEMENT)      */
/* ========================================================================== */
function FlashcardsModule({
  studyData,
  lang,
  onUpdateStudyData,
  onMemoryUpdated,
}: {
  studyData: StudyDataset;
  lang: LangCode;
  onUpdateStudyData: (next: StudyDataset) => void;
  onMemoryUpdated: () => void;
}) {
  const { t } = useI18n();
  const [onlyUnmastered, setOnlyUnmastered] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [chapterId, setChapterId] = useState<'all' | string>('all');
  const [volume, setVolume] = useState<10 | 20 | 30>(20);
  const [generating, setGenerating] = useState(false);

  const deck = useMemo(
    () =>
      onlyUnmastered
        ? studyData.flashcards.filter((c) => !c.mastered)
        : studyData.flashcards,
    [onlyUnmastered, studyData.flashcards]
  );

  const totalCount = studyData.flashcards.length;
  const masteredCount = studyData.flashcards.filter((c) => c.mastered).length;
  const pct = totalCount > 0 ? Math.round((masteredCount / totalCount) * 100) : 0;

  const currentCard = deck[cardIndex % Math.max(1, deck.length)];

  async function handleRenewBatch() {
    setGenerating(true);
    try {
      const next = await generateStudyModuleBatch({
        studyData,
        module: 'flashcards',
        chapterId,
        count: volume,
        lang,
      });
      setCardIndex(0);
      setFlipped(false);
      setOnlyUnmastered(false);
      onUpdateStudyData(next);
    } finally {
      setGenerating(false);
    }
  }

  function handleMark(mastered: boolean) {
    if (!currentCard) return;
    const updatedCards = studyData.flashcards.map((c) =>
      c.id === currentCard.id ? { ...c, mastered } : c
    );
    onUpdateStudyData({ ...studyData, flashcards: updatedCards });
    const conceptTag = currentCard.front.replace(/^\[[^\]]+\]\s*/, '').slice(0, 60);
    recordAssessmentOutcome({
      subject: studyData.subject,
      chapterId: currentCard.chapterId,
      chapterTitle: currentCard.chapterTitle,
      mode: 'flashcards',
      scorePct: mastered ? 95 : 35,
      weakItems: mastered ? [] : [conceptTag],
      masteredItems: mastered ? [conceptTag] : [],
    });
    onMemoryUpdated();
    setFlipped(false);
    setCardIndex((prev) =>
      deck.length <= 1 ? 0 : (prev + 1) % deck.length
    );
  }

  function handleResetDeck() {
    onUpdateStudyData({
      ...studyData,
      flashcards: studyData.flashcards.map((c) => ({ ...c, mastered: false })),
    });
    setCardIndex(0);
    setFlipped(false);
    setOnlyUnmastered(false);
  }

  function handleShuffleDeck() {
    const copy = [...studyData.flashcards];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    onUpdateStudyData({ ...studyData, flashcards: copy });
    setCardIndex(0);
    setFlipped(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">{t('study.04.name')}</h2>
          <p className="text-xs text-zinc-400 mt-1">{t('study.04.role')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOnlyUnmastered((v) => !v);
              setCardIndex(0);
              setFlipped(false);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
              onlyUnmastered
                ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                : 'border-white/15 bg-white/[0.04] text-zinc-300'
            }`}
          >
            {t('study.flash.review')} ({totalCount - masteredCount})
          </button>
          <button
            type="button"
            onClick={handleShuffleDeck}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetDeck}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('study.flash.reset')}</span>
          </button>
        </div>
      </div>

      <ModuleBatchToolbar
        studyData={studyData}
        chapterId={chapterId}
        onChangeChapter={setChapterId}
        volume={volume}
        onChangeVolume={setVolume}
        generating={generating}
        onRenew={() => void handleRenewBatch()}
      />

      {/* Deck mastery gauge */}
      <div className="rounded-xl border border-white/12 bg-white/[0.02] p-4 space-y-2">
        <div className="flex items-center justify-between text-xs font-mono-tabular">
          <span className="text-zinc-300">
            {t('study.flash.gauge', { done: masteredCount, total: totalCount })}
          </span>
          <span className="text-emerald-400 font-semibold">{pct}%</span>
        </div>
        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-emerald-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {!currentCard ? (
        <div className="rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-10 text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
          <p className="text-sm font-medium text-white">
            {t('study.flash.completed')}
          </p>
          <button
            type="button"
            onClick={handleResetDeck}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 cursor-pointer"
          >
            {t('study.flash.reset')}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="perspective-1000">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="w-full h-[270px] relative preserve-3d transition-transform duration-500 cursor-pointer text-left"
              style={{ transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
            >
              {/* Front */}
              <div className="absolute inset-0 backface-hidden rounded-2xl border theme-border-active bg-gradient-to-br from-[var(--theme-soft)] to-white/[0.02] p-7 flex flex-col justify-between shadow-2xl">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular theme-accent-text">
                  <span>{t('study.flash.front')}</span>
                  <span className="text-zinc-400">
                    {(cardIndex % deck.length) + 1} / {deck.length}
                  </span>
                </div>
                <div className="text-lg sm:text-xl font-semibold text-white text-center px-4">
                  {currentCard.front}
                </div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t('study.flash.flipHint')}</span>
                </div>
              </div>

              {/* Back */}
              <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl border border-emerald-400/40 bg-gradient-to-br from-emerald-400/10 to-black/70 p-7 flex flex-col justify-between shadow-2xl">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-emerald-400">
                  <span>{t('study.flash.back')}</span>
                  <span className="text-zinc-400">
                    {currentCard.mastered ? t('study.flash.mastered') : t('study.flash.review')}
                  </span>
                </div>
                <div className="text-sm sm:text-base text-zinc-100 text-center leading-relaxed px-4">
                  {currentCard.back}
                </div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t('study.flash.flipHint')}</span>
                </div>
              </div>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleMark(false)}
              className="py-3 rounded-xl border border-amber-400/45 bg-amber-400/10 hover:bg-amber-400/20 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              {t('study.flash.review')}
            </button>
            <button
              type="button"
              onClick={() => handleMark(true)}
              className="py-3 rounded-xl border border-emerald-400/45 bg-emerald-400/15 hover:bg-emerald-400/25 text-xs font-semibold text-emerald-200 cursor-pointer"
            >
              {t('study.flash.mastered')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================================================================== */
/* 05. EXAMEN BLANC CHRONOMÉTRÉ                                               */
/* ========================================================================== */
function MockExamModule({
  studyData,
  lang,
  onUpdateStudyData,
  onMemoryUpdated,
}: {
  studyData: StudyDataset;
  lang: LangCode;
  onUpdateStudyData: (next: StudyDataset) => void;
  onMemoryUpdated: () => void;
}) {
  const { t } = useI18n();
  const [durationMin, setDurationMin] = useState<number>(20);
  const [phase, setPhase] = useState<'setup' | 'running' | 'paused' | 'finished'>(
    'setup'
  );
  const [secondsLeft, setSecondsLeft] = useState(20 * 60);
  const [qcmAnswers, setQcmAnswers] = useState<Record<string, number>>({});
  const [shortAnswers, setShortAnswers] = useState<Record<string, string>>({});
  const [chapterId, setChapterId] = useState<'all' | string>('all');
  const [volume, setVolume] = useState<10 | 20 | 30>(10);
  const [generating, setGenerating] = useState(false);
  const recordedExamRef = useRef(false);

  useEffect(() => {
    if (phase !== 'running') return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setPhase('finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  function startExam() {
    recordedExamRef.current = false;
    setQcmAnswers({});
    setShortAnswers({});
    setSecondsLeft(durationMin * 60);
    setPhase('running');
  }

  async function handleRenewBatch() {
    setGenerating(true);
    try {
      const next = await generateStudyModuleBatch({
        studyData,
        module: 'exam',
        chapterId,
        count: volume,
        lang,
      });
      recordedExamRef.current = false;
      setQcmAnswers({});
      setShortAnswers({});
      setPhase('setup');
      onUpdateStudyData(next);
    } finally {
      setGenerating(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const qcmScore = studyData.examQcm.filter(
    (q) => qcmAnswers[q.id] === q.correctIndex
  ).length;

  const shortEvaluations = useMemo(() => {
    return studyData.examShort.map((sq) => {
      const text = (shortAnswers[sq.id] || '').toLowerCase();
      const hitCount = sq.expectedConcepts.filter((c) =>
        text.includes(c.toLowerCase())
      ).length;
      const maxConcepts = Math.max(1, sq.expectedConcepts.length);
      const pts = Math.min(5, Math.round((hitCount / maxConcepts) * 4 + (text.length > 40 ? 1 : 0)));
      const missing = sq.expectedConcepts.filter(
        (c) => !text.includes(c.toLowerCase())
      );
      return { sq, pts, missing };
    });
  }, [shortAnswers, studyData.examShort]);

  const totalQcmPoints = studyData.examQcm.length * 2;
  const totalShortPoints = studyData.examShort.length * 5;
  const earnedPoints =
    qcmScore * 2 + shortEvaluations.reduce((acc, e) => acc + e.pts, 0);
  const maxPoints = Math.max(1, totalQcmPoints + totalShortPoints);
  const noteOutOf20 = ((earnedPoints / maxPoints) * 20).toFixed(1);

  const weakPoints = useMemo(
    () => [
      ...studyData.examQcm
        .filter((q) => qcmAnswers[q.id] !== q.correctIndex)
        .map((q) => q.chapterTitle || q.question.slice(0, 50)),
      ...shortEvaluations.flatMap((e) => e.missing),
    ],
    [qcmAnswers, shortEvaluations, studyData.examQcm]
  );

  useEffect(() => {
    if (phase === 'finished' && !recordedExamRef.current) {
      recordedExamRef.current = true;
      const scorePct = Math.round((earnedPoints / maxPoints) * 100);
      const mastered = studyData.examQcm
        .filter((q) => qcmAnswers[q.id] === q.correctIndex)
        .map((q) => q.chapterTitle || q.question.slice(0, 48));
      const targetChap =
        chapterId === 'all'
          ? undefined
          : studyData.chapters?.find((c) => c.id === chapterId);
      recordAssessmentOutcome({
        subject: studyData.subject,
        chapterId: targetChap?.id,
        chapterTitle: targetChap?.title,
        mode: 'exam',
        scorePct,
        weakItems: weakPoints,
        masteredItems: mastered,
      });
      onMemoryUpdated();
    }
  }, [
    chapterId,
    earnedPoints,
    maxPoints,
    onMemoryUpdated,
    phase,
    qcmAnswers,
    studyData.chapters,
    studyData.examQcm,
    studyData.subject,
    weakPoints,
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">{t('study.05.name')}</h2>
          <p className="text-xs text-zinc-400 mt-1">{t('study.05.role')}</p>
        </div>

        {(phase === 'running' || phase === 'paused') && (
          <div className="flex items-center gap-2">
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border font-mono-tabular text-sm font-semibold tabular-nums ${
                secondsLeft < 120
                  ? 'border-rose-400/50 bg-rose-400/15 text-rose-300'
                  : 'border-sky-400/45 bg-sky-400/10 text-sky-200'
              }`}
            >
              <Timer className="w-4 h-4" />
              <span>
                {mm}:{ss}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                setPhase(phase === 'running' ? 'paused' : 'running')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-white cursor-pointer"
            >
              {phase === 'running' ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>{t('study.exam.pause')}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>{t('study.exam.resume')}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setPhase('finished')}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
            >
              {t('study.exam.submit')}
            </button>
          </div>
        )}
      </div>

      <ModuleBatchToolbar
        studyData={studyData}
        chapterId={chapterId}
        onChangeChapter={setChapterId}
        volume={volume}
        onChangeVolume={setVolume}
        generating={generating}
        onRenew={() => void handleRenewBatch()}
      />

      {phase === 'setup' && (
        <div className="rounded-xl border border-white/15 bg-white/[0.025] p-6 space-y-5">
          <div>
            <p className="font-mono-tabular text-xs text-zinc-400 uppercase tracking-wider mb-2.5">
              {t('study.exam.duration')}
            </p>
            <div className="flex flex-wrap gap-2">
              {[10, 20, 45].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDurationMin(mins)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-mono-tabular border cursor-pointer ${
                    durationMin === mins
                      ? 'bg-white text-zinc-950 border-white font-semibold'
                      : 'bg-black/40 border-white/15 text-zinc-300 hover:border-white/40'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{mins} min</span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={startExam}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{t('study.exam.start')}</span>
          </button>
        </div>
      )}

      {(phase === 'running' || phase === 'paused') && (
        <div className="space-y-5">
          {studyData.examQcm.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-xl border border-white/12 bg-white/[0.02] p-5 space-y-3"
            >
              <p className="text-sm font-semibold text-white">
                <span className="font-mono-tabular text-sky-400 mr-2">
                  Q{idx + 1}.
                </span>
                {q.question}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {q.options.map((opt, optIdx) => {
                  const picked = qcmAnswers[q.id] === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={phase === 'paused'}
                      onClick={() =>
                        setQcmAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                      }
                      className={`text-left px-3.5 py-2.5 rounded-lg border text-xs cursor-pointer ${
                        picked
                          ? 'border-sky-400 bg-sky-400/15 text-white'
                          : 'border-white/12 bg-black/40 text-zinc-200 hover:border-white/35'
                      }`}
                    >
                      <span className="font-mono-tabular mr-2 opacity-75">
                        {String.fromCharCode(65 + optIdx)}.
                      </span>
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {studyData.examShort.map((sq, idx) => (
            <div
              key={sq.id}
              className="rounded-xl border border-white/12 bg-white/[0.02] p-5 space-y-2.5"
            >
              <p className="text-sm font-semibold text-white">
                <span className="font-mono-tabular text-sky-400 mr-2">
                  R{idx + 1}.
                </span>
                {sq.question}
              </p>
              <textarea
                rows={4}
                disabled={phase === 'paused'}
                value={shortAnswers[sq.id] || ''}
                onChange={(e) =>
                  setShortAnswers((prev) => ({ ...prev, [sq.id]: e.target.value }))
                }
                placeholder={t('study.open.placeholder')}
                className="w-full bg-black/50 border border-white/15 focus:border-sky-400 rounded-lg p-3 text-xs text-white placeholder:text-zinc-500 outline-none"
              />
            </div>
          ))}
        </div>
      )}

      {phase === 'finished' && (
        <div className="rounded-xl border border-white/15 bg-white/[0.025] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <div className="font-mono-tabular text-xs text-zinc-400 uppercase tracking-wider">
                {t('study.open.estimatedGrade')}
              </div>
              <div className="text-3xl font-bold font-mono-tabular text-sky-300 mt-1">
                {noteOutOf20} / 20
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPhase('setup')}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
            >
              {t('study.exam.restart')}
            </button>
          </div>

          <div className="space-y-3">
            {studyData.examQcm.map((q, idx) => {
              const ok = qcmAnswers[q.id] === q.correctIndex;
              return (
                <div
                  key={q.id}
                  className={`rounded-lg border p-3.5 text-xs ${
                    ok
                      ? 'border-emerald-400/35 bg-emerald-400/[0.05]'
                      : 'border-rose-400/35 bg-rose-400/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-white">
                    <span>
                      Q{idx + 1}. {q.question}
                    </span>
                    <span className={ok ? 'text-emerald-300' : 'text-rose-300'}>
                      {ok ? t('study.qcm.correct') : t('study.qcm.incorrect')}
                    </span>
                  </div>
                  <p className="text-zinc-300 mt-1">{q.explanation}</p>
                </div>
              );
            })}
          </div>

          {weakPoints.length > 0 && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-400/[0.06] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                <span>{t('study.exam.weaknesses')}</span>
              </div>
              <ul className="space-y-1 text-xs text-amber-100/90">
                {weakPoints.slice(0, 6).map((wp, idx) => (
                  <li key={idx}>• {wp}</li>
                ))}
              </ul>
            </div>
          )}
          <span className="sr-only">{lang}</span>
        </div>
      )}
    </div>
  );
}

/* ========================================================================== */
/* 06. MÉTHODE FEYNMAN                                                        */
/* ========================================================================== */
function FeynmanModule({
  studyData,
  lang,
  onUpdateStudyData,
  onMemoryUpdated,
}: {
  studyData: StudyDataset;
  lang: LangCode;
  onUpdateStudyData: (next: StudyDataset) => void;
  onMemoryUpdated: () => void;
}) {
  const { t } = useI18n();
  const [conceptIdx, setConceptIdx] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [chapterId, setChapterId] = useState<'all' | string>('all');
  const [volume, setVolume] = useState<10 | 20 | 30>(10);
  const [generating, setGenerating] = useState(false);

  const concept =
    studyData.feynmanConcepts[conceptIdx] || studyData.feynmanConcepts[0];
  const savedFeynman = studyData.savedFeynmanResults ?? {};
  const result: StudyFeynmanResult | null = concept ? savedFeynman[concept.id] ?? null : null;

  async function handleRenewBatch() {
    setGenerating(true);
    try {
      const next = await generateStudyModuleBatch({
        studyData,
        module: 'feynman',
        chapterId,
        count: volume,
        lang,
      });
      setConceptIdx(0);
      setExplanation('');
      onUpdateStudyData({ ...next, savedFeynmanResults: {} });
    } finally {
      setGenerating(false);
    }
  }

  if (!concept) return null;

  async function handleAnalyze() {
    if (!explanation.trim() || analyzing) return;
    setAnalyzing(true);
    try {
      const res = await evaluateFeynman(
        concept.title,
        concept.context,
        explanation,
        studyData,
        lang
      );
      onUpdateStudyData({
        ...studyData,
        savedFeynmanResults: {
          ...(studyData.savedFeynmanResults ?? {}),
          [concept.id]: res,
        },
      });
      recordAssessmentOutcome({
        subject: studyData.subject,
        chapterId: concept.chapterId,
        chapterTitle: concept.chapterTitle,
        mode: 'feynman',
        scorePct: res.clarityScore,
        weakItems: res.clarityScore < 65 ? [concept.title, ...res.jargonDetected.slice(0, 2)] : [],
        masteredItems: res.clarityScore >= 80 ? [concept.title] : [],
      });
      onMemoryUpdated();
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-white">{t('study.06.name')}</h2>
        <p className="text-xs text-zinc-400 mt-1">{t('study.06.role')}</p>
      </div>

      <ModuleBatchToolbar
        studyData={studyData}
        chapterId={chapterId}
        onChangeChapter={setChapterId}
        volume={volume}
        onChangeVolume={setVolume}
        generating={generating}
        onRenew={() => void handleRenewBatch()}
      />

      <div className="flex flex-wrap gap-2">
        {studyData.feynmanConcepts.map((c, idx) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setConceptIdx(idx);
            }}
            className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
              idx === conceptIdx
                ? 'bg-white text-zinc-950 border-white font-semibold'
                : 'bg-white/[0.03] border-white/12 text-zinc-300 hover:border-white/35'
            }`}
          >
            {c.title}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-white/12 bg-white/[0.02] p-5 space-y-3">
        <div className="font-mono-tabular text-[11px] uppercase tracking-wider text-sky-400">
          {t('study.feynman.concept')} : {concept.title}
        </div>
        <p className="text-xs text-zinc-300">{t('study.feynman.prompt')}</p>

        <textarea
          rows={5}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder={t('study.feynman.placeholder')}
          className="w-full bg-black/50 border border-white/15 focus:border-sky-400 rounded-xl p-3.5 text-xs text-white placeholder:text-zinc-500 outline-none leading-relaxed"
        />

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!explanation.trim() || analyzing}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-sky-400/20 border border-sky-400/50 text-sky-200 hover:bg-sky-400/30 disabled:opacity-45 cursor-pointer"
          >
            {analyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Flame className="w-3.5 h-3.5" />
            )}
            <span>{t('study.feynman.analyze')}</span>
          </button>
        </div>
      </div>

      {result && (
        <div className="rounded-xl border border-white/15 bg-white/[0.025] p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono-tabular">
              <span className="text-zinc-300">{t('study.feynman.clarity')}</span>
              <span className="text-sky-300 font-semibold">
                {result.clarityScore} / 100
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all"
                style={{ width: `${Math.min(100, Math.max(0, result.clarityScore))}%` }}
              />
            </div>
            <p className="text-xs text-zinc-300 pt-1">{result.feedback}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-rose-400/35 bg-rose-400/[0.05] p-4 space-y-2">
              <div className="text-xs font-semibold text-rose-300">
                {t('study.feynman.jargon')}
              </div>
              {result.jargonDetected.length === 0 ? (
                <p className="text-xs text-zinc-400">—</p>
              ) : (
                <ul className="text-xs text-rose-100/90 space-y-1">
                  {result.jargonDetected.map((j, i) => (
                    <li key={i}>• {j}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-amber-400/35 bg-amber-400/[0.05] p-4 space-y-2">
              <div className="text-xs font-semibold text-amber-300">
                {t('study.feynman.missing')}
              </div>
              {result.missingLinks.length === 0 ? (
                <p className="text-xs text-zinc-400">—</p>
              ) : (
                <ul className="text-xs text-amber-100/90 space-y-1">
                  {result.missingLinks.map((m, i) => (
                    <li key={i}>• {m}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-400/35 bg-emerald-400/[0.06] p-4 space-y-1.5">
            <div className="text-xs font-semibold text-emerald-300">
              {t('study.feynman.limpid')}
            </div>
            <p className="text-xs text-zinc-100 leading-relaxed whitespace-pre-wrap">
              {result.limpidVersion}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================================================================== */
/* 07. TUTEUR IA DU COURS (STREAMING SSE + MÉMOIRE ADAPTATIVE)                */
/* ========================================================================== */
function CourseTutorModule({
  studyData,
  lang,
  onOpenAiConnectors,
}: {
  studyData: StudyDataset;
  lang: LangCode;
  onOpenAiConnectors?: () => void;
}) {
  const { t } = useI18n();
  const [messages, setMessages] = useState<CopilotMessage[]>(() => [
    {
      id: 'tutor_welcome',
      sender: 'ai',
      text: t('study.tutor.welcome', { subject: studyData.subject }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [webState, setWebState] = useState<WebLlmStateSnapshot>(() => getWebLlmState());
  const [ollamaState, setOllamaState] = useState<OllamaDetectionState>(() =>
    getOllamaDetectionState()
  );
  const [lmStudioState, setLmStudioState] = useState<LmStudioDetectionState>(() =>
    getLmStudioDetectionState()
  );
  const [aiBadgeVersion, setAiBadgeVersion] = useState(0);
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const bump = () => setAiBadgeVersion((v) => v + 1);
    const unsubWeb = subscribeWebLlmState((snap) => {
      setWebState(snap);
      bump();
    });
    const unsubOllama = subscribeOllamaDetection((snap) => {
      setOllamaState(snap);
      bump();
    });
    const unsubLm = subscribeLmStudioDetection((snap) => {
      setLmStudioState(snap);
      bump();
    });
    const unsubCfg = subscribeAiConfig(bump);
    void checkWebGpuSupport();
    void detectLocalOllama();
    void detectLocalLmStudio();
    return () => {
      unsubWeb();
      unsubOllama();
      unsubLm();
      unsubCfg();
    };
  }, []);

  useEffect(() => {
    setMessages([
      {
        id: 'tutor_welcome',
        sender: 'ai',
        text: t('study.tutor.welcome', { subject: studyData.subject }),
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, studyData.subject]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  async function buildLocalTutorReply(question: string): Promise<string> {
    const mathRes = evalMathExpression(question);
    if (mathRes) {
      return `${mathRes.expression} = **${mathRes.result}** (${mathRes.explanation})`;
    }

    const mem = getScopedLearningMemory(studyData.subject, studyData.chapters);
    const localizedDiff = translateAdaptiveDifficulty(mem.difficulty, lang);
    const adaptiveHint =
      mem.weakConcepts.length > 0
        ? lang === 'en'
          ? `\n\n_Adaptation (${localizedDiff}) — Focus areas: ${mem.weakConcepts.slice(0, 3).join(', ')}_`
          : lang === 'zh'
            ? `\n\n_自适应难度 (${localizedDiff}) — 建议重点复习：${mem.weakConcepts.slice(0, 3).join('、')}_`
            : `\n\n_Adaptation (${localizedDiff}) — Points à renforcer : ${mem.weakConcepts.slice(0, 3).join(', ')}_`
        : '';

    const qTokens = question
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);

    const authoritativeText = studyData.generatedCourseContent?.trim()
      ? studyData.generatedCourseContent
      : studyData.courseText || '';
    if (authoritativeText.trim().length > 0) {
      const paragraphs = authoritativeText
        .replace(/^#{1,6}\s+.*$/gm, '')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(
          (p) =>
            p.length > 35 &&
            !p.includes('|') &&
            !/^---/.test(p) &&
            !/^===/.test(p)
        );

      const matches = paragraphs.filter((p) =>
        qTokens.some((tok) => p.toLowerCase().includes(tok))
      );
      if (matches.length > 0) {
        const cleaned = matches
          .slice(0, 2)
          .map((m) => localizeAcademicText(m, lang))
          .join('\n\n');
        return `${cleaned}${adaptiveHint}`;
      }
    }

    if (studyData.wikiKnowledge && studyData.wikiKnowledge.length > 0) {
      const wikiHit = studyData.wikiKnowledge.find((wk) =>
        qTokens.some(
          (tok) =>
            wk.title.toLowerCase().includes(tok) ||
            wk.topic.toLowerCase().includes(tok) ||
            wk.summary.toLowerCase().includes(tok)
        )
      );
      if (wikiHit) {
        return `**${wikiHit.title}**\n\n${wikiHit.summary}${adaptiveHint}`;
      }
    }

    const wikiLang = lang === 'zh' ? 'zh' : lang === 'en' ? 'en' : 'fr';
    try {
      const searchUrl = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        `${studyData.subject} ${question}`.slice(0, 80)
      )}&srlimit=1&format=json&origin=*`;
      const sr = await fetch(searchUrl);
      if (sr.ok) {
        const sj = (await sr.json()) as {
          query?: { search?: Array<{ title?: string }> };
        };
        const title = sj.query?.search?.[0]?.title;
        if (title) {
          const sum = await fetch(
            `https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
              title.replace(/ /g, '_')
            )}`
          );
          if (sum.ok) {
            const sj2 = (await sum.json()) as { title?: string; extract?: string };
            if (sj2.extract) {
              return `**${sj2.title || title}**\n\n${sj2.extract}${adaptiveHint}`;
            }
          }
        }
      }
    } catch {
      // Ignore network issues
    }

    if (studyData.wikiKnowledge && studyData.wikiKnowledge.length > 0) {
      const top = studyData.wikiKnowledge[0];
      return `**${top.title}**\n\n${top.summary}${adaptiveHint}`;
    }

    return `${studyData.summaryBlocks
      .slice(0, 2)
      .map((b) => `**${b.title}** — ${b.content}`)
      .join('\n\n')}${adaptiveHint}`;
  }

  async function sendTutorMessage(rawQuestion: string) {
    const q = rawQuestion.trim();
    if (!q || loading) return;

    const history = messages
      .filter((m) => m.id !== 'tutor_welcome' && (m.sender === 'user' || m.sender === 'ai'))
      .slice(-12);

    const streamId = `tutor_ai_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: `tu_${Date.now()}`, sender: 'user', text: q },
      { id: streamId, sender: 'ai', text: '' },
    ]);
    setInput('');
    setLoading(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const isSummaryAsk =
      /\b(r[ée]sum|synth[èe]se|summari|overview|fil\s*conducteur|grandes?\s*lignes?)\b/i.test(
        q
      ) || /(?:总结|概括|主线|大纲)/.test(q);

    try {
      if (isSummaryAsk) {
        let acc = '';
        const sumRes = await summarizeCourseWithSmartAI(
          studyData,
          lang,
          (chunk) => {
            acc += chunk;
            setMessages((prev) =>
              prev.map((m) => (m.id === streamId ? { ...m, text: acc } : m))
            );
          }
        );
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamId ? { ...m, text: sumRes.summary } : m
          )
        );
        return;
      }

      const useDirectCascade =
        !hasUserCloudKey() || isOllamaActive() || !navigator.onLine;

      if (useDirectCascade) {
        const hasLocalBrain =
          ollamaState.detected ||
          lmStudioState.detected ||
          isOllamaActive() ||
          webState.status === 'ready';

        if (hasLocalBrain) {
          let acc = '';
          const sysPrompt = `You are an expert university tutor for "${studyData.subject}". Answer strictly in ${lang}. Explain clearly with intuition, formulas, and exam traps. Course reference:\n${(
            studyData.generatedCourseContent || studyData.courseText
          ).slice(0, 14000)}`;

          const res = await runSmartAI(q, sysPrompt, {
            history: history.map((m) => ({
              role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
              content: m.text,
            })),
            lang,
            source: 'study',
            signal: ctrl.signal,
            onChunk: (chunk) => {
              acc += chunk;
              setMessages((prev) =>
                prev.map((m) => (m.id === streamId ? { ...m, text: acc } : m))
              );
            },
          });

          if (res.tier !== 'algorithmic' && res.text.trim()) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamId ? { ...m, text: res.text } : m
              )
            );
            return;
          }
        }

        const fallbackReply = await buildLocalTutorReply(q);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamId ? { ...m, text: fallbackReply } : m
          )
        );
        return;
      }

      const resp = await fetch('/api/study/tutor', {
        method: 'POST',
        headers: buildAiRequestHeaders(),
        signal: ctrl.signal,
        body: JSON.stringify({
          question: q,
          subject: studyData.subject,
          generatedCourseContent: (
            studyData.generatedCourseContent || studyData.courseText
          ).slice(0, 42000),
          detectedThemes:
            studyData.detectedThemes || studyData.detectedChapters,
          learningMemoryContext: buildLearningMemoryPromptContext(
            getScopedLearningMemory(studyData.subject, studyData.chapters),
            lang
          ),
          history: history.map((m) => ({ sender: m.sender, text: m.text })),
          lang,
        }),
      });

      const ct = resp.headers.get('content-type') || '';
      if (!resp.ok || ct.includes('application/json')) {
        const json = (await resp.json().catch(() => ({}))) as {
          available?: boolean;
          reason?: string;
          error?: string;
        };
        if (resp.ok && json.available === false) {
          let accCascade = '';
          const localRes = await runSmartAI(
            q,
            `You are an expert university tutor for "${studyData.subject}". Respond in ${lang}.\n${(
              studyData.generatedCourseContent || studyData.courseText
            ).slice(0, 14000)}`,
            {
              history: history.map((m) => ({
                role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
                content: m.text,
              })),
              lang,
              source: 'study',
              signal: ctrl.signal,
              onChunk: (chunk) => {
                accCascade += chunk;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === streamId ? { ...m, text: accCascade } : m
                  )
                );
              },
            }
          );
          if (localRes.tier !== 'algorithmic' && localRes.text.trim()) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamId ? { ...m, text: localRes.text } : m
              )
            );
            return;
          }
          const fallbackReply = await buildLocalTutorReply(q);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamId ? { ...m, text: fallbackReply } : m
            )
          );
          return;
        }
        throw new Error(json.error || `HTTP ${resp.status}`);
      }

      if (!resp.body) throw new Error('Stream unavailable');
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let acc = '';
      let streamErr: string | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          const lines = frame
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          for (const raw of lines) {
            if (!raw) continue;
            let p: { chunk?: string; error?: string } | null = null;
            try {
              p = JSON.parse(raw) as { chunk?: string; error?: string };
            } catch {
              // ignore partial line
            }
            if (p?.error) {
              streamErr = p.error;
              break;
            }
            if (p?.chunk) {
              acc += p.chunk;
              setMessages((prev) =>
                prev.map((m) => (m.id === streamId ? { ...m, text: acc } : m))
              );
            }
          }
          if (streamErr) break;
        }
        if (streamErr) break;
      }

      if (streamErr || !acc.trim()) {
        const fallbackReply = await buildLocalTutorReply(q);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamId ? { ...m, text: acc || fallbackReply } : m
          )
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const fallbackReply = await buildLocalTutorReply(q);
      setMessages((prev) =>
        prev.map((m) => (m.id === streamId ? { ...m, text: fallbackReply } : m))
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    await sendTutorMessage(input);
  }

  const webStatusBadge =
    webState.status === 'ready'
      ? t('webllm.readyStatus')
      : webState.status === 'loading'
        ? t('webllm.loadingStatus', { pct: webState.progress })
        : webState.status === 'unsupported'
          ? t('webllm.unsupportedStatus')
          : webState.status === 'error'
            ? t('webllm.errorStatus')
            : t('webllm.idleStatus');

  void aiBadgeVersion;
  const activeAiBadge = getActiveAiBadgeLabel(lang);
  const activeAiSummary = getActiveAiEngineSummary(lang);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">{t('study.07.name')}</h2>
          <p className="text-xs text-zinc-400 mt-1">{t('study.07.role')}</p>
          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-zinc-300">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  activeAiSummary.statusColor === 'green'
                    ? 'bg-emerald-400'
                    : activeAiSummary.statusColor === 'blue'
                      ? 'bg-sky-400'
                      : 'bg-amber-400'
                }`}
              />
              <span>{t('aiHub.poweredBy', { engine: activeAiSummary.poweredByText })}</span>
            </span>
            {onOpenAiConnectors && (
              <button
                type="button"
                onClick={onOpenAiConnectors}
                className="font-mono-tabular text-[10px] font-semibold px-2 py-0.5 rounded border border-white/15 bg-white/[0.05] hover:bg-white/12 hover:border-[var(--theme-border)] text-zinc-200 cursor-pointer transition-colors"
              >
                {t('aiHub.changeAiBtn')}
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAiConnectors?.()}
            title={`${activeAiBadge.titleDetail} — ${t('header.aiBadgeTooltip')}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono-tabular font-medium border border-white/15 bg-white/[0.05] hover:bg-white/12 hover:border-[var(--theme-border)] text-zinc-100 cursor-pointer transition-colors"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                activeAiBadge.statusColor === 'green'
                  ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                  : activeAiBadge.statusColor === 'blue'
                    ? 'bg-sky-400 shadow-[0_0_6px_#38bdf8]'
                    : 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
              }`}
            />
            <span>{activeAiBadge.badgeText}</span>
          </button>

          {ollamaState.detected && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-emerald-500/35 bg-emerald-500/10 text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('ollama.detectedBadge')}</span>
              {ollamaState.selectedModel && (
                <span className="font-mono-tabular text-[10px] text-emerald-200/80">
                  · {ollamaState.selectedModel}
                </span>
              )}
            </span>
          )}

          <button
            type="button"
            disabled={!webState.supported || webState.status === 'loading'}
            onClick={() => {
              if (webState.status === 'ready') {
                void disableWebLlmEngine();
              } else {
                void initWebLlmEngine();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              webState.status === 'ready'
                ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                : 'border-white/15 bg-white/[0.04] hover:bg-white/10 text-zinc-200'
            }`}
          >
            {webState.status === 'loading' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Zap className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>{t('webllm.button')}</span>
            <span
              className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular ${
                webState.status === 'ready'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : webState.status === 'unsupported'
                    ? 'bg-red-500/20 text-red-300'
                    : 'bg-white/10 text-zinc-300'
              }`}
            >
              {webStatusBadge}
            </span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void sendTutorMessage(t('study.tutor.summarizePrompt'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border theme-border-active bg-[var(--theme-soft)] hover:opacity-90 text-white cursor-pointer disabled:opacity-45"
          >
            <Sparkles className="w-3.5 h-3.5 theme-accent-text" />
            <span>{t('study.tutor.summarizeBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: 'tutor_welcome',
                  sender: 'ai',
                  text: t('study.tutor.welcome', { subject: studyData.subject }),
                },
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('copilot.newChat')}</span>
          </button>
        </div>
      </div>

      {webState.status === 'loading' && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-sky-200">
            <span className="truncate">{webState.progressText || webState.modelId}</span>
            <span className="font-mono-tabular font-semibold">{webState.progress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-300"
              style={{ width: `${Math.max(4, webState.progress)}%` }}
            />
          </div>
        </div>
      )}

      {webState.status === 'error' && webState.errorMessage && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-[11px] text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span className="truncate">{webState.errorMessage}</span>
        </div>
      )}

      <div className="rounded-2xl border theme-border-active bg-black/40 flex flex-col h-[500px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-3 flex flex-col">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`px-4 py-3 rounded-xl text-xs leading-relaxed max-w-[85%] whitespace-pre-wrap ${
                m.sender === 'user'
                  ? 'theme-btn-primary font-medium self-end'
                  : 'bg-[var(--theme-soft)] border border-[var(--theme-border)] text-zinc-100 self-start'
              }`}
            >
              {loading && m.sender === 'ai' && !m.text ? (
                <span className="inline-flex items-center gap-2 text-zinc-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin theme-accent-text" />
                  {t('copilot.thinking')}
                </span>
              ) : (
                m.text
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => void handleSend(e)}
          className="p-3 border-t border-white/10 bg-[#08090f] flex gap-2"
        >
          <MessageSquare className="w-4 h-4 theme-accent-text self-center ml-1 shrink-0" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('study.tutor.placeholder')}
            className="flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none px-2"
          />
          <button
            type="button"
            onClick={(e) => void handleSend(e as unknown as FormEvent)}
            disabled={loading || !input.trim()}
            className="theme-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer transition-opacity"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{t('copilot.send')}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* RENDU RICHE DU COURS : TABLEAUX MARKDOWN + MISE EN ÉVIDENCE COLORÉE        */
/* ========================================================================== */
function renderHighlightedInline(line: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2);
      const low = inner.toLowerCase();
      const cls = /pi[èe]ge|vigilance|erreur|trap|陷阱/.test(low)
        ? 'text-rose-300 bg-rose-400/10 px-1 rounded'
        : /formule|loi|th[ée]or[èe]me|donn[ée]e|formula|theorem/.test(low)
          ? 'text-cyan-300 bg-cyan-400/10 px-1 rounded'
          : /exemple|cas|example|案例/.test(low)
            ? 'text-emerald-300 bg-emerald-400/10 px-1 rounded'
            : 'text-amber-200 font-semibold';
      return (
        <strong key={idx} className={cls}>
          {inner}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-cyan-400/10 border border-cyan-400/25 font-mono-tabular text-[11px] text-cyan-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedCourseContent({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const nodes: Array<{ type: 'line'; text: string } | { type: 'table'; rows: string[][] }> = [];

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        const rowStr = lines[i].trim();
        if (!/^\|[\s\-:|]+\|$/.test(rowStr)) {
          const cells = rowStr
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim());
          tableRows.push(cells);
        }
        i++;
      }
      if (tableRows.length > 0) {
        nodes.push({ type: 'table', rows: tableRows });
      }
      continue;
    }
    nodes.push({ type: 'line', text: trimmed });
    i++;
  }

  return (
    <div className="space-y-2.5">
      {nodes.map((node, idx) => {
        if (node.type === 'table') {
          const [header, ...body] = node.rows;
          return (
            <div
              key={idx}
              className="my-3 overflow-x-auto rounded-xl border border-white/15 bg-black/50"
            >
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-white/[0.06] border-b border-white/12">
                    {header.map((cell, ci) => (
                      <th
                        key={ci}
                        className="px-3.5 py-2.5 font-semibold text-white whitespace-nowrap"
                      >
                        {renderHighlightedInline(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {body.map((row, ri) => (
                    <tr key={ri} className="border-b border-white/8 last:border-b-0">
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-3.5 py-2 text-zinc-200 align-top">
                          {renderHighlightedInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        const line = node.text;
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('# ')) {
          return (
            <h1
              key={idx}
              className="text-xl font-bold text-white border-b border-white/10 pb-2 pt-1"
            >
              {line.slice(2)}
            </h1>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h2
              key={idx}
              className="text-base font-semibold theme-accent-text pt-4 pb-1 border-b border-white/10"
            >
              {line.slice(3)}
            </h2>
          );
        }
        if (line.startsWith('### ')) {
          return (
            <h3
              key={idx}
              className="text-xs font-mono-tabular uppercase tracking-wider text-cyan-300 pt-2"
            >
              {line.slice(4)}
            </h3>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2 text-xs sm:text-sm text-zinc-200">
              <span className="theme-accent-text shrink-0">•</span>
              <span>{renderHighlightedInline(line.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
            {renderHighlightedInline(line)}
          </p>
        );
      })}
    </div>
  );
}

/* ========================================================================== */
/* DASHBOARD VISUEL DE PROGRESSION ÉTUDIANT (SVG NATIF)                       */
/* ========================================================================== */
function StudyProgressDashboard({
  studyData,
  memory,
}: {
  studyData: StudyDataset;
  memory: MaestroLearningMemory;
}) {
  const { t } = useI18n();

  const chapterRows = useMemo(() => {
    const baseChapters = studyData.chapters || [];
    if (baseChapters.length > 0) {
      return baseChapters.slice(0, 6).map((ch) => {
        const st =
          memory.chapterStats[ch.id] ||
          Object.values(memory.chapterStats).find(
            (x) => x.chapterTitle.toLowerCase() === ch.title.toLowerCase()
          );
        const attempts = st?.attempts ?? 0;
        const pct = attempts > 0 ? st!.avgScorePct : 0;
        return {
          id: ch.id,
          title: ch.title,
          attempts,
          pct,
        };
      });
    }
    return Object.entries(memory.chapterStats)
      .slice(0, 6)
      .map(([id, st]) => ({
        id,
        title: st.chapterTitle,
        attempts: st.attempts,
        pct: st.avgScorePct,
      }));
  }, [memory.chapterStats, studyData.chapters]);

  const history = useMemo(
    () => (memory.assessmentHistory || []).slice(-14),
    [memory.assessmentHistory]
  );

  // Compute SVG polyline coordinates for score trend
  const svgW = 300;
  const svgH = 92;
  const padX = 16;
  const padY = 12;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const points = useMemo(() => {
    if (history.length === 0) return [];
    return history.map((item, idx) => {
      const x =
        history.length === 1
          ? padX + plotW / 2
          : padX + (idx / (history.length - 1)) * plotW;
      const clamped = Math.max(0, Math.min(100, item.scorePct));
      const y = padY + (1 - clamped / 100) * plotH;
      return { x, y, item };
    });
  }, [history, plotH, plotW]);

  const polylineStr = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr =
    points.length >= 2
      ? `${points[0].x.toFixed(1)},${padY + plotH} ${polylineStr} ${points[points.length - 1].x.toFixed(1)},${padY + plotH}`
      : '';

  return (
    <section
      id="study-progress-dashboard"
      className="rounded-xl border border-white/12 bg-[#07080e] p-4 grid grid-cols-1 lg:grid-cols-3 gap-4"
    >
      {/* 1. Mastery by Chapter */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-zinc-400">
          <BarChart3 className="w-3.5 h-3.5 theme-accent-text shrink-0" />
          <span>{t('study.dashboard.chapterMastery')}</span>
        </div>

        {chapterRows.length === 0 ? (
          <p className="text-[11px] text-zinc-500 py-3">
            {t('study.dashboard.noChapters')}
          </p>
        ) : (
          <div className="space-y-2">
            {chapterRows.map((ch) => {
              const barCls =
                ch.attempts === 0
                  ? 'bg-zinc-600'
                  : ch.pct >= 75
                    ? 'bg-emerald-400'
                    : ch.pct >= 50
                      ? 'bg-sky-400'
                      : 'bg-amber-400';
              return (
                <div key={ch.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-zinc-200 truncate">{ch.title}</span>
                    <span className="font-mono-tabular text-[10px] text-zinc-400 shrink-0">
                      {ch.attempts > 0
                        ? `${ch.pct}% (${t('study.dashboard.attempts', { count: ch.attempts })})`
                        : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barCls}`}
                      style={{ width: `${ch.attempts > 0 ? Math.max(4, ch.pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. SVG Score Trend Line */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>{t('study.dashboard.scoreTrend')}</span>
          </span>
          {history.length > 0 && (
            <span className="text-sky-300 font-semibold">
              {history[history.length - 1].scorePct}%
            </span>
          )}
        </div>

        {history.length === 0 ? (
          <div className="h-[104px] rounded-lg border border-dashed border-white/10 bg-black/35 flex items-center justify-center p-3 text-center text-[11px] text-zinc-500">
            {t('study.dashboard.noHistory')}
          </div>
        ) : (
          <div className="rounded-lg border border-white/10 bg-black/45 p-2">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-[88px] overflow-visible"
              role="img"
              aria-label={t('study.dashboard.scoreTrend')}
            >
              {/* Grid lines at 80%, 50%, 0% */}
              {[80, 50, 0].map((val) => {
                const gy = padY + (1 - val / 100) * plotH;
                return (
                  <g key={val}>
                    <line
                      x1={padX}
                      y1={gy}
                      x2={padX + plotW}
                      y2={gy}
                      stroke="rgba(255,255,255,0.1)"
                      strokeDasharray={val > 0 ? '3 3' : undefined}
                      strokeWidth="1"
                    />
                    <text
                      x={2}
                      y={gy + 3}
                      fill="rgba(161,161,170,0.75)"
                      fontSize="8"
                      fontFamily="monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {areaStr && (
                <polygon
                  points={areaStr}
                  fill="rgba(56,189,248,0.14)"
                />
              )}

              {points.length >= 2 && (
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={polylineStr}
                />
              )}

              {points.map((p, idx) => (
                <g key={idx}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={idx === points.length - 1 ? 4 : 3}
                    fill={
                      p.item.scorePct >= 75
                        ? '#34d399'
                        : p.item.scorePct >= 50
                          ? '#38bdf8'
                          : '#fbbf24'
                    }
                    stroke="#090a10"
                    strokeWidth="1.5"
                  />
                  <title>
                    {`${p.item.mode.toUpperCase()} — ${p.item.scorePct}%${p.item.chapterTitle ? ` (${p.item.chapterTitle})` : ''}`}
                  </title>
                </g>
              ))}
            </svg>
          </div>
        )}
      </div>

      {/* 3. Priority Weak Concepts */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-zinc-400">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{t('study.dashboard.priorityWeak')}</span>
        </div>

        {memory.weakConcepts.length === 0 ? (
          <div className="rounded-lg border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2.5 text-[11px] text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{t('study.dashboard.allMastered')}</span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {memory.weakConcepts.slice(0, 8).map((concept, idx) => (
              <span
                key={`${concept}_${idx}`}
                className="px-2.5 py-1 rounded-md border border-amber-400/35 bg-amber-400/10 text-amber-200 text-[11px] max-w-full truncate"
              >
                {concept}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

