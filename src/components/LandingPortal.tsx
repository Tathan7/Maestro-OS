import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ArrowRight,
  FileText,
  FolderUp,
  GraduationCap,
  Layers,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Pole, PresetKey, ProjectData, SubSphere } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { extractTextFromAnyFile, normalizeAllDocuments } from '../utils/fileExtractor';
import { analyzeProjectSemantically } from '../utils/semanticParser';
import { createStudyProject } from '../utils/studyEngine';
import { THEMES, type AppThemeKey } from '../utils/themes';
import {
  MaestroCodeIcon,
  MaestroComptaIcon,
  MaestroConnectorsIcon,
  MaestroModulesIcon,
  MaestroSparkIcon,
} from './MaestroIcons';
import { MaestroLogo } from './MaestroLogo';

interface DraftPlanet {
  id: string;
  name: string;
  tasks: string[];
}

interface UploadedStudyFile {
  name: string;
  text: string;
}

interface LandingPortalProps {
  isOpen: boolean;
  isComptaMode: boolean;
  themeKey: AppThemeKey;
  effectsEnabled: boolean;
  onSelectTheme: (theme: AppThemeKey, announce?: boolean) => void;
  onDismiss: () => void;
  onLogoClick?: () => void;
  onStartMaestroNu: () => void;
  onLoadPreset: (key: PresetKey) => void;
  onLaunchGenerated: (project: ProjectData, notice?: string) => void;
  onOpenComptaDirect: () => void;
  onToggleComptaMode: () => void;
  onImportJsonFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onOpenCodeStudio?: (options?: { focusAi?: boolean }) => void;
  onOpenCloudConnectors?: () => void;
}

export function LandingPortal({
  isOpen,
  isComptaMode,
  themeKey,
  effectsEnabled,
  onSelectTheme,
  onDismiss,
  onLogoClick,
  onStartMaestroNu,
  onLoadPreset,
  onLaunchGenerated,
  onOpenComptaDirect,
  onToggleComptaMode,
  onImportJsonFile,
  onOpenCodeStudio,
  onOpenCloudConnectors,
}: LandingPortalProps) {
  const { lang, t } = useI18n();

  // Student Study Space state
  const [studySubject, setStudySubject] = useState('');
  const [studyFiles, setStudyFiles] = useState<UploadedStudyFile[]>([]);
  const [studyDragOver, setStudyDragOver] = useState(false);
  const [isGeneratingStudy, setIsGeneratingStudy] = useState(false);

  // Option B: Manual Quick Planet Builder state
  const [builderTitle, setBuilderTitle] = useState('');
  const [planetInput, setPlanetInput] = useState('');
  const [tasksInput, setTasksInput] = useState('');
  const [draftPlanets, setDraftPlanets] = useState<DraftPlanet[]>([]);

  // Option C: File / AI Import state
  const [aiTitle, setAiTitle] = useState('');
  const [planText, setPlanText] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [badgeText, setBadgeText] = useState(() => t('portal.statusReady'));
  const [badgeStatus, setBadgeStatus] = useState<
    'idle' | 'loading' | 'ok' | 'error'
  >('idle');

  useEffect(() => {
    if (badgeStatus === 'idle') {
      setBadgeText(t('portal.statusReady'));
    }
  }, [badgeStatus, lang, t]);

  if (!isOpen) return null;

  const busy = isAnalyzing || isGeneratingStudy;

  function previewSectionTheme(next: AppThemeKey) {
    if (themeKey !== next) {
      onSelectTheme(next, false);
    }
  }

  async function processStudyFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    previewSectionTheme('purple');
    setBadgeStatus('loading');
    const files = Array.from(fileList);
    const loaded: UploadedStudyFile[] = [];

    for (const file of files) {
      setBadgeText(t('toast.extracting', { name: file.name }));
      try {
        const text = await extractTextFromAnyFile(file);
        loaded.push({ name: file.name, text });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Read error';
        setBadgeStatus('error');
        setBadgeText(`${file.name}: ${msg}`);
      }
    }

    if (loaded.length > 0) {
      setStudyFiles((prev) => [...prev, ...loaded]);
      if (!studySubject.trim()) {
        setStudySubject(
          loaded[0].name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ')
        );
      }
      setBadgeStatus('ok');
      setBadgeText(t('portal.study.filesLoaded', { count: loaded.length }));
    }
  }

  async function handleLaunchStudy() {
    if (busy || (!studySubject.trim() && studyFiles.length === 0)) return;
    setIsGeneratingStudy(true);
    setBadgeStatus('loading');
    setBadgeText(t('portal.study.generating'));
    try {
      const corpus = await normalizeAllDocuments(studyFiles);
      const project = await createStudyProject(
        studySubject,
        studyFiles.map((f) => f.name),
        corpus.mergedText,
        lang,
        corpus.documents.map((d) => ({
          name: d.name,
          format: d.format,
          charCount: d.charCount,
        }))
      );
      setBadgeStatus('ok');
      onLaunchGenerated(
        project,
        t('toast.studyLaunched', { subject: project.title })
      );
    } finally {
      setIsGeneratingStudy(false);
    }
  }

  function handleAddDraftPlanet() {
    const cleanName = planetInput.trim();
    if (!cleanName) return;
    const parsedTasks = tasksInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    setDraftPlanets((prev) => [
      ...prev,
      {
        id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: cleanName,
        tasks: parsedTasks,
      },
    ]);
    setPlanetInput('');
    setTasksInput('');
  }

  function handleRemoveDraftPlanet(id: string) {
    setDraftPlanets((prev) => prev.filter((p) => p.id !== id));
  }

  function handleLaunchManualPlanets() {
    if (draftPlanets.length === 0) {
      onStartMaestroNu();
      return;
    }

    const poles: Pole[] = draftPlanets.map((dp, pIdx) => {
      const subSpheres: SubSphere[] =
        dp.tasks.length > 0
          ? dp.tasks.map((taskName, sIdx) => ({
              id: `man_sub_${pIdx}_${sIdx}_${Date.now()}`,
              name: taskName.slice(0, 46),
              description: dp.name,
              keywords: taskName
                .toLowerCase()
                .replace(/[^\p{L}\p{N}\s]/gu, ' ')
                .split(/\s+/)
                .filter((w) => w.length > 2)
                .slice(0, 4),
              source: t('inspector.dropDoc'),
              url: '',
              status: 'empty',
              file: '',
              rawContent: '',
              audit: null,
            }))
          : [];

      return {
        id: `man_pole_${pIdx}_${Date.now()}`,
        name: `${String(pIdx + 1).padStart(2, '0')}. ${dp.name.slice(0, 34)}`,
        role: dp.name,
        subSpheres,
      };
    });

    const project: ProjectData = {
      title:
        builderTitle.trim() ||
        (lang === 'en'
          ? 'Custom Architecture'
          : lang === 'zh'
            ? '自定义架构'
            : 'Architecture Sur-Mesure'),
      domain: 'Manual',
      isComptaMode: false,
      isStudyMode: false,
      poles,
    };
    onLaunchGenerated(
      project,
      t('toast.universeGenerated', { count: poles.length })
    );
  }

  async function processFile(file: File) {
    previewSectionTheme('red');
    setBadgeText(t('toast.extracting', { name: file.name }));
    setBadgeStatus('loading');
    setAnalysisError(null);
    try {
      const text = await extractTextFromAnyFile(file);
      setPlanText(text);
      if (!aiTitle.trim()) {
        setAiTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' '));
      }
      setBadgeText(`${file.name} (${text.length})`);
      setBadgeStatus('ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      setBadgeText(`${file.name}: ${msg}`);
      setBadgeStatus('error');
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  }

  async function handleAnalyzeAndGenerate(forceOffline = false) {
    if (busy) return;
    if (!aiTitle.trim() && !planText.trim()) {
      onStartMaestroNu();
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    setBadgeStatus('loading');
    setBadgeText(t('portal.optC.analyzingBtn'));

    try {
      const result = await analyzeProjectSemantically(
        aiTitle,
        planText,
        forceOffline,
        lang
      );
      setBadgeStatus('ok');
      setBadgeText(
        t('toast.universeGenerated', { count: result.project.poles.length })
      );
      onLaunchGenerated(result.project, result.warning);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      setAnalysisError(msg);
      setBadgeStatus('error');
      setBadgeText(msg);
    } finally {
      setIsAnalyzing(false);
    }
  }

  const badgeColorClass =
    badgeStatus === 'ok'
      ? 'text-emerald-400'
      : badgeStatus === 'error'
        ? 'text-amber-400'
        : badgeStatus === 'loading'
          ? 'theme-accent-text'
          : 'text-zinc-400';

  return (
    <div
      id="landing-portal"
      role="dialog"
      aria-modal="true"
      aria-label={t('portal.brand')}
      className="portal-backdrop fixed inset-0 z-45 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      <div className="portal-card portal-reveal-anim w-full max-w-[1020px] rounded-2xl p-6 sm:p-8 select-text my-auto">
        {/* Top Bar: 4 Theme Selection Dots + Utility Controls + Official Hero Logo */}
        <div className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            {/* 4 Pastilles de thèmes dynamiques directement sur la page d'accueil */}
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-black/55 border border-white/12">
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-zinc-400">
                {t('portal.themesLabel')}
              </span>
              <div
                role="group"
                aria-label={t('portal.themesLabel')}
                className="flex items-center gap-2"
              >
                {(['white', 'red', 'green', 'purple'] as AppThemeKey[]).map((key) => {
                  const th = THEMES[key];
                  const isActive = themeKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      title={t(`theme.${key}`)}
                      aria-label={t(`theme.${key}`)}
                      onClick={() => onSelectTheme(key, true)}
                      style={{
                        backgroundColor: th.dotColor,
                        boxShadow: isActive
                          ? `0 0 11px ${th.dotColor}, 0 0 0 2px #08090e, 0 0 0 3.5px ${th.dotColor}`
                          : `0 0 5px ${th.glow}`,
                      }}
                      className={`w-3 h-3 rounded-full cursor-pointer transition-transform ${
                        isActive ? 'scale-115' : 'opacity-70 hover:opacity-100 hover:scale-110'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="hidden sm:inline font-mono-tabular text-[10px] theme-accent-text ml-1">
                {t(`theme.${themeKey}`)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {onOpenCloudConnectors && (
                <button
                  type="button"
                  onClick={onOpenCloudConnectors}
                  className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] px-2.5 py-1 rounded-md border border-sky-400/35 bg-sky-400/12 hover:bg-sky-400/22 text-sky-200 cursor-pointer transition-colors"
                >
                  <MaestroConnectorsIcon size={14} className="text-sky-300" />
                  <span>{t('connectors.portalBtn')}</span>
                </button>
              )}

              <label className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] px-2.5 py-1 rounded-md border border-white/15 bg-white/[0.04] hover:border-white/40 text-zinc-200 hover:text-white cursor-pointer transition-colors">
                <FolderUp className="w-3.5 h-3.5 theme-accent-text" />
                <span>{t('backup.importBtn')}</span>
                <input
                  type="file"
                  accept=".maestro,.json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    onImportJsonFile(e);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  if (!isComptaMode) {
                    onSelectTheme('green', false);
                  }
                  onToggleComptaMode();
                }}
                className={`font-mono-tabular text-[11px] px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
                  isComptaMode
                    ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                    : 'border-white/15 bg-white/[0.03] text-zinc-400 hover:text-white'
                }`}
              >
                {t('portal.comptaToggle', {
                  state: isComptaMode ? t('portal.enabled') : t('portal.disabled'),
                })}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onDismiss}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {t('portal.close')}
              </button>
            </div>
          </div>

          <div
            style={{ borderColor: 'var(--theme-border)' }}
            className="flex justify-center py-2 px-4 rounded-2xl bg-[#000000] border transition-colors"
          >
            <MaestroLogo
              variant="hero"
              effectsEnabled={effectsEnabled}
              onLogoClick={onLogoClick}
              clickTitle={t('splash.backTooltip')}
              className="border-transparent shadow-none hover:opacity-90"
            />
          </div>
        </div>

        {/* Option A: Hero Maestro Nu (Contextual Theme: white) */}
        <div
          onMouseDownCapture={() => previewSectionTheme('white')}
          className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 transition-all ${
            themeKey === 'white'
              ? 'theme-card-surface'
              : 'border-white/15 bg-white/[0.03] hover:border-white/30'
          }`}
        >
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
              <MaestroModulesIcon size={14} />
              <span>{t('portal.optA.badge')}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white mt-1">
              {t('portal.optA.title')}
            </h1>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              {t('portal.optA.desc')}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onStartMaestroNu}
            className="theme-btn-primary inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-semibold hover:opacity-90 transition-all cursor-pointer whitespace-nowrap shrink-0 border"
          >
            <MaestroModulesIcon size={16} />
            <span>{t('portal.optA.cta')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Student Space: Espace Révision & Études (Contextual Theme: purple) */}
        <div
          onMouseDownCapture={() => previewSectionTheme('purple')}
          onFocusCapture={() => previewSectionTheme('purple')}
          className={`mt-4 rounded-xl border p-5 space-y-3 transition-all ${
            themeKey === 'purple'
              ? 'theme-card-surface'
              : 'border-white/15 bg-white/[0.025] hover:border-[var(--theme-border)]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>{t('portal.study.badge')}</span>
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-white mt-1">
                {t('portal.study.title')}
              </h2>
              <p className="text-xs text-zinc-300/90 mt-0.5 max-w-3xl">
                {t('portal.study.desc')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr_auto] gap-2.5 items-stretch">
            <input
              value={studySubject}
              disabled={busy}
              onChange={(e) => setStudySubject(e.target.value)}
              placeholder={t('portal.study.subjectPlaceholder')}
              className="theme-input bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 outline-none"
            />

            <label
              onDragOver={(e) => {
                e.preventDefault();
                previewSectionTheme('purple');
                setStudyDragOver(true);
              }}
              onDragLeave={() => setStudyDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setStudyDragOver(false);
                void processStudyFiles(e.dataTransfer.files);
              }}
              className={`theme-dropzone border border-dashed rounded-lg px-3 py-2 flex items-center justify-center gap-2 cursor-pointer text-xs ${
                studyDragOver
                  ? 'dragover text-white'
                  : 'border-white/25 bg-black/40 text-zinc-200'
              }`}
            >
              <Upload className="w-3.5 h-3.5 theme-accent-text shrink-0" />
              <span className="truncate">{t('portal.study.dropLabel')}</span>
              <input
                type="file"
                multiple
                disabled={busy}
                accept=".pdf,.docx,.pptx,.ppt,.pages,.xlsx,.xls,.csv,.txt,.md,.json"
                className="hidden"
                onChange={(e) => {
                  void processStudyFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              disabled={busy || (!studySubject.trim() && studyFiles.length === 0)}
              onClick={() => void handleLaunchStudy()}
              className="theme-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer whitespace-nowrap border transition-all"
            >
              {isGeneratingStudy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('portal.study.generating')}</span>
                </>
              ) : (
                <>
                  <GraduationCap className="w-4 h-4" />
                  <span>{t('portal.study.cta')}</span>
                </>
              )}
            </button>
          </div>

          {studyFiles.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {studyFiles.map((f, idx) => (
                <span
                  key={`${f.name}_${idx}`}
                  className="theme-pill-active inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono-tabular"
                >
                  <FileText className="w-3 h-3" />
                  <span className="max-w-[200px] truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setStudyFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {isAnalyzing && (
          <div className="theme-card-surface mt-4 px-4 py-3 rounded-xl border flex items-center gap-3 text-xs text-white">
            <Loader2 className="w-4 h-4 animate-spin theme-accent-text shrink-0" />
            <div>
              <div className="font-semibold text-white">
                {t('portal.optC.analyzingBtn')}
              </div>
              <div className="text-[11px] theme-accent-text mt-0.5">
                {t('portal.optC.analyzingDesc')}
              </div>
            </div>
          </div>
        )}

        {analysisError && !isAnalyzing && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-400/35 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
            <span>{analysisError}</span>
            <button
              type="button"
              onClick={() => void handleAnalyzeAndGenerate(true)}
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-400/20 border border-amber-400/50 text-amber-200 hover:bg-amber-400/30 cursor-pointer whitespace-nowrap"
            >
              {t('portal.optC.offlineBtn')}
            </button>
          </div>
        )}

        {/* Option B & Option C (Contextual Theme: red for standard project construction) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-4">
          {/* Option B: Manual Quick Planet Builder */}
          <div
            onMouseDownCapture={() => previewSectionTheme('red')}
            onFocusCapture={() => previewSectionTheme('red')}
            className={`rounded-xl border p-5 flex flex-col justify-between transition-all ${
              themeKey === 'red'
                ? 'border-[var(--theme-border)] bg-white/[0.03]'
                : 'border-white/10 bg-white/[0.02] hover:border-[var(--theme-border)]'
            }`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
                    {t('portal.optB.badge')}
                  </div>
                  <h2 className="text-base font-semibold text-white mt-1">
                    {t('portal.optB.title')}
                  </h2>
                </div>
                {onOpenCodeStudio && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenCodeStudio({ focusAi: true })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-purple-400/40 bg-purple-400/12 text-purple-200 hover:bg-purple-400/22 cursor-pointer"
                    >
                      <MaestroSparkIcon size={14} className="text-purple-300" />
                      <span>{t('aiGen.quickCta')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCodeStudio({ focusAi: false })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-sky-400/40 bg-sky-400/12 text-sky-200 hover:bg-sky-400/22 cursor-pointer"
                    >
                      <MaestroCodeIcon size={14} className="text-sky-300" />
                      <span>{t('terminal.headerBtn')}</span>
                    </button>
                  </div>
                )}
              </div>

              <input
                value={builderTitle}
                onChange={(e) => setBuilderTitle(e.target.value)}
                placeholder={t('portal.optB.projectPlaceholder')}
                className="theme-input mt-3 w-full bg-black/40 border border-white/12 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none"
              />

              <div className="mt-3 grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                <input
                  value={planetInput}
                  onChange={(e) => setPlanetInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDraftPlanet();
                    }
                  }}
                  placeholder={t('portal.optB.planetPlaceholder')}
                  className="theme-input bg-black/40 border border-white/12 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-zinc-500 outline-none"
                />
                <input
                  value={tasksInput}
                  onChange={(e) => setTasksInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDraftPlanet();
                    }
                  }}
                  placeholder={t('portal.optB.tasksPlaceholder')}
                  className="theme-input bg-black/40 border border-white/12 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-zinc-500 outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddDraftPlanet}
                  disabled={!planetInput.trim()}
                  className="theme-pill-active inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold border hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('portal.optB.add')}</span>
                </button>
              </div>

              <div className="mt-3 space-y-2 max-h-[160px] overflow-y-auto pr-1">
                {draftPlanets.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/12 p-4 text-center text-[11px] text-zinc-500">
                    {t('portal.optB.empty')}
                  </div>
                ) : (
                  draftPlanets.map((dp, idx) => (
                    <div
                      key={dp.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-black/45 border border-white/10 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-white truncate">
                          {String(idx + 1).padStart(2, '0')}. {dp.name}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {dp.tasks.length > 0
                            ? dp.tasks.join(' · ')
                            : t('portal.optB.noSub')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftPlanet(dp.id)}
                        className="text-zinc-400 hover:text-amber-400 p-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleLaunchManualPlanets}
              className="theme-btn-primary mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border hover:opacity-90 transition-all cursor-pointer"
            >
              <span>
                {t('portal.optB.launch', { count: draftPlanets.length })}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Option C: Import AI & Specialized Workspaces */}
          <div
            onMouseDownCapture={() => previewSectionTheme('red')}
            onFocusCapture={() => previewSectionTheme('red')}
            className={`rounded-xl border p-5 flex flex-col justify-between transition-all ${
              themeKey === 'red'
                ? 'border-[var(--theme-border)] bg-white/[0.03]'
                : 'border-white/10 bg-white/[0.02] hover:border-[var(--theme-border)]'
            }`}
          >
            <div>
              <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
                {t('portal.optC.badge')}
              </div>
              <h2 className="text-base font-semibold text-white mt-1">
                {t('portal.optC.title')}
              </h2>

              <div className="mt-3 space-y-2.5">
                <input
                  value={aiTitle}
                  onChange={(e) => setAiTitle(e.target.value)}
                  disabled={busy}
                  placeholder={t('portal.optC.titlePlaceholder')}
                  className="theme-input w-full bg-black/40 border border-white/12 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none"
                />

                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    previewSectionTheme('red');
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`theme-dropzone border border-dashed rounded-lg flex items-center justify-center gap-3 p-3 cursor-pointer ${
                    dragOver
                      ? 'dragover'
                      : 'border-white/25 bg-black/35'
                  }`}
                >
                  <Upload className="w-4 h-4 theme-accent-text shrink-0" />
                  <div className="text-left">
                    <div className="text-xs font-medium text-white">
                      {t('portal.optC.drop')}
                    </div>
                  </div>
                  <input
                    type="file"
                    accept=".pdf,.docx,.pptx,.ppt,.pages,.xlsx,.xls,.md,.txt,.csv,.json"
                    disabled={busy}
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </label>

                <textarea
                  value={planText}
                  onChange={(e) => setPlanText(e.target.value)}
                  disabled={busy}
                  rows={3}
                  placeholder={t('portal.optC.textPlaceholder')}
                  className="theme-input w-full resize-none bg-black/40 border border-white/12 rounded-lg p-2.5 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none"
                />

                <button
                  type="button"
                  disabled={busy || (!aiTitle.trim() && !planText.trim())}
                  onClick={() => void handleAnalyzeAndGenerate(false)}
                  className="theme-pill-active w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border hover:opacity-90 disabled:opacity-45 cursor-pointer transition-all"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('portal.optC.analyzingBtn')}</span>
                    </>
                  ) : (
                    <>
                      <MaestroSparkIcon size={14} className="theme-accent-text" />
                      <span>{t('portal.optC.analyzeBtn')}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
                <div
                  onMouseDownCapture={(e) => {
                    e.stopPropagation();
                    previewSectionTheme('green');
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onLoadPreset('compta')}
                    className="flex-1 min-w-[200px] text-left rounded-lg px-3 py-2 border border-emerald-400/45 bg-emerald-400/[0.07] hover:bg-emerald-400/[0.15] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                      <MaestroComptaIcon size={14} className="shrink-0" />
                      <span>{t('portal.optC.comptaTitle')}</span>
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      {t('portal.optC.comptaDesc')}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={onOpenComptaDirect}
                    className="px-3 py-2 rounded-lg text-[11px] font-semibold text-emerald-300 border border-emerald-400/35 hover:bg-emerald-400/15 cursor-pointer whitespace-nowrap"
                  >
                    {t('portal.optC.studioDirect')}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onLoadPreset('saas')}
                    className="text-left rounded-lg px-3 py-2 border border-white/10 bg-white/[0.025] hover:border-[var(--theme-border)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-white">
                      <Layers className="w-3 h-3 theme-accent-text shrink-0" />
                      <span className="truncate">{t('portal.optC.saasPreset')}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onLoadPreset('econ')}
                    className="text-left rounded-lg px-3 py-2 border border-white/10 bg-white/[0.025] hover:border-[var(--theme-border)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-white">
                      <FileText className="w-3 h-3 theme-accent-text shrink-0" />
                      <span className="truncate">{t('portal.optC.econPreset')}</span>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-3">
          <span
            className={`font-mono-tabular text-[11px] flex items-center gap-2 ${badgeColorClass}`}
          >
            {badgeStatus === 'loading' && (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            )}
            <span>{badgeText}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
