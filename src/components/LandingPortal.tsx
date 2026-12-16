import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ArrowRight,
  Check,
  FileText,
  FolderUp,
  GraduationCap,
  HelpCircle,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Pole,
  PresetKey,
  ProjectData,
  ProjectTemplateKey,
  SubSphere,
  ViewMode,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { extractTextFromAnyFile, normalizeAllDocuments } from '../utils/fileExtractor';
import { analyzeProjectSemantically } from '../utils/semanticParser';
import { createStudyProject } from '../utils/studyEngine';
import {
  PROJECT_TEMPLATES,
  generateAdaptiveProjectSystem,
} from '../utils/projectEngine';
import { THEMES, type AppThemeKey } from '../utils/themes';
import {
  MaestroCodeIcon,
  MaestroComptaIcon,
  MaestroConnectorsIcon,
  MaestroModulesIcon,
  MaestroProjectIcon,
  MaestroSparkIcon,
  MaestroStatsIcon,
  MaestroStudyIcon,
  MaestroVisualCleanIcon,
  MaestroVisualRichIcon,
} from './MaestroIcons';
import { MaestroLogo } from './MaestroLogo';
import { LanguageDropdown } from './LanguageDropdown';

export type ConfigurationKind = 'study' | 'compta_quant' | 'code_nu' | 'projet';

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
  viewMode: ViewMode;
  themeKey: AppThemeKey;
  effectsEnabled: boolean;
  onSelectTheme: (theme: AppThemeKey, announce?: boolean) => void;
  onSelectViewMode: (mode: ViewMode) => void;
  onEnterConfiguration: (mode: ViewMode) => void;
  onCreateConfiguredSpace: (params: {
    config: ConfigurationKind;
    name: string;
    mode: ViewMode;
    comptaBlank?: boolean;
  }) => void;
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
  onReplayMozartIntro?: () => void;
}

export function LandingPortal({
  isOpen,
  isComptaMode,
  viewMode,
  themeKey,
  effectsEnabled,
  onSelectTheme,
  onSelectViewMode,
  onEnterConfiguration,
  onCreateConfiguredSpace,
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
  onReplayMozartIntro,
}: LandingPortalProps) {
  const { lang, t } = useI18n();

  // Unified Configuration Catalog State
  const [selectedConfig, setSelectedConfig] = useState<ConfigurationKind>('study');
  const [folderName, setFolderName] = useState('');
  const [comptaDeployMode, setComptaDeployMode] = useState<'full' | 'blank'>('full');
  const [studyFiles, setStudyFiles] = useState<UploadedStudyFile[]>([]);
  const [studyDragOver, setStudyDragOver] = useState(false);
  const [isGeneratingStudy, setIsGeneratingStudy] = useState(false);

  // Projet Configuration State (Template + Brief + Deadline)
  const [projectTemplate, setProjectTemplate] =
    useState<ProjectTemplateKey>('software');
  const [projectObjective, setProjectObjective] = useState('');
  const [projectDeadline, setProjectDeadline] = useState('2026-12-20');
  const [isGeneratingProject, setIsGeneratingProject] = useState(false);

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

  const busy = isAnalyzing || isGeneratingStudy || isGeneratingProject;

  function previewSectionTheme(next: AppThemeKey) {
    if (themeKey !== next) {
      onSelectTheme(next, false);
    }
  }

  const configurationsCatalog: Array<{
    id: ConfigurationKind;
    title: string;
    desc: string;
    theme: AppThemeKey;
    modules: string[];
    icon: typeof MaestroStudyIcon;
  }> = [
    {
      id: 'study',
      title: t('portal.configs.studyTitle'),
      desc: t('portal.configs.studyDesc'),
      theme: 'purple',
      icon: MaestroStudyIcon,
      modules:
        lang === 'en'
          ? ['Color Summary', 'Active Exam MCQ', 'Flashcards', 'Timed Mock', 'Feynman', 'AI Tutor']
          : lang === 'zh'
            ? ['彩色讲义', '主动自测QCM', '记忆卡片', '模拟考', '费曼测试', 'AI导师']
            : ['Fiche Couleur', 'Simulateur QCM', 'Flashcards', 'Examen', 'Feynman', 'Tuteur IA'],
    },
    {
      id: 'compta_quant',
      title: t('portal.configs.comptaQuantTitle'),
      desc: t('portal.configs.comptaQuantDesc'),
      theme: 'green',
      icon: MaestroComptaIcon,
      modules:
        lang === 'en'
          ? ['Compta Studio', 'Expenses & Air-Gap', 'P&L & Payroll', 'ADF / Granger / ARDL', 'VAR & CSV']
          : lang === 'zh'
            ? ['财务工作室', '报销与零泄漏护盾', '损益薪酬', 'ADF/Granger/ARDL', 'VAR建模']
            : ['Compta Studio', 'Notes de frais (Local)', 'P&L & TVA', 'ADF / Granger / ARDL', 'Modèle VAR'],
    },
    {
      id: 'code_nu',
      title: t('portal.configs.codeNuTitle'),
      desc: t('portal.configs.codeNuDesc'),
      theme: 'white',
      icon: MaestroCodeIcon,
      modules:
        lang === 'en'
          ? ['Maestro Nu (Blank)', 'Universal Terminal', 'Syntax Reader', 'JS/TS/Py Sandbox', 'Free Modules']
          : lang === 'zh'
            ? ['Maestro Nu 空白空间', '多语言终端', '语法阅读器', 'JS/TS/Py沙盒', '自由模块']
            : ['Maestro Nu (Vierge)', 'Terminal Universel', 'Lecteur Pliable', 'Sandbox JS/Py/HTML', 'Modules Libres'],
    },
    {
      id: 'projet',
      title: t('portal.configs.projetTitle'),
      desc: t('portal.configs.projetDesc'),
      theme: 'red',
      icon: MaestroProjectIcon,
      modules:
        lang === 'en'
          ? ['Adaptive Planets', 'Roadmap & Kanban', 'Mozart Breakdown', 'Bottleneck Scan', 'Partition Studio']
          : lang === 'zh'
            ? ['自适应星体系统', '路线图与看板', 'Mozart目标拆解', '瓶颈扫描', 'Partition Studio']
            : ['Planètes Adaptatives', 'Roadmap & Kanban', 'Décomposition Mozart', 'Détecteur Goulots', 'Partition Studio'],
    },
  ];

  const activeConfigMeta =
    configurationsCatalog.find((c) => c.id === selectedConfig) ||
    configurationsCatalog[0];

  async function processStudyFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setSelectedConfig('study');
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
      if (!folderName.trim()) {
        setFolderName(
          loaded[0].name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ')
        );
      }
      setBadgeStatus('ok');
      setBadgeText(t('portal.study.filesLoaded', { count: loaded.length }));
    }
  }

  async function handleLaunchConfiguredSpace() {
    if (busy) return;
    const cleanName = folderName.trim();

    if (selectedConfig === 'study') {
      const resolvedSubject =
        cleanName ||
        (studyFiles[0]?.name
          ? studyFiles[0].name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ')
          : t('portal.configs.studyTitle'));
      setIsGeneratingStudy(true);
      setBadgeStatus('loading');
      setBadgeText(t('portal.study.generating'));
      try {
        onSelectViewMode(viewMode);
        const corpus = await normalizeAllDocuments(studyFiles);
        const project = await createStudyProject(
          resolvedSubject,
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
      return;
    }

    if (selectedConfig === 'projet') {
      setIsGeneratingProject(true);
      setBadgeStatus('loading');
      setBadgeText(t('projet.generatingPlan'));
      try {
        onSelectViewMode(viewMode);
        const generatedProject = await generateAdaptiveProjectSystem({
          title: cleanName,
          template: projectTemplate,
          objective: projectObjective,
          deadline: projectDeadline,
          lang,
        });
        setBadgeStatus('ok');
        onLaunchGenerated(
          generatedProject,
          t('toast.universeGenerated', { count: generatedProject.poles.length })
        );
      } finally {
        setIsGeneratingProject(false);
      }
      return;
    }

    onCreateConfiguredSpace({
      config: selectedConfig,
      name: cleanName,
      mode: viewMode,
      comptaBlank: selectedConfig === 'compta_quant' && comptaDeployMode === 'blank',
    });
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
        folderName.trim() ||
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
      <div className="portal-card portal-reveal-anim w-full max-w-[1080px] rounded-2xl p-6 sm:p-8 select-text my-auto">
        {/* Top Bar: 4 Theme Selection Dots + Utility Controls + Official Hero Logo */}
        <div className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#0A0C12]/70 border border-white/[0.08]">
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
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
                          ? `0 0 0 2px #121621, 0 0 0 3.5px ${th.dotColor}`
                          : undefined,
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
                  className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] px-2.5 py-1 rounded-md border border-sky-400/30 bg-sky-400/10 hover:bg-sky-400/18 text-sky-200 cursor-pointer transition-colors"
                >
                  <MaestroConnectorsIcon size={14} className="text-sky-300" />
                  <span>{t('connectors.portalBtn')}</span>
                </button>
              )}

              <label className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] px-2.5 py-1 rounded-md border border-white/[0.1] bg-white/[0.03] hover:border-white/25 text-[#E2E8F0] hover:text-[#F1F5F9] cursor-pointer transition-colors">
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
                    ? 'border-emerald-400/45 bg-emerald-400/12 text-emerald-300'
                    : 'border-white/[0.1] bg-white/[0.03] text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {t('portal.comptaToggle', {
                  state: isComptaMode ? t('portal.enabled') : t('portal.disabled'),
                })}
              </button>

              {onReplayMozartIntro && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onReplayMozartIntro}
                  className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('mozartIntro.replayLink')}</span>
                </button>
              )}

              <LanguageDropdown align="right" />

              <button
                type="button"
                disabled={busy}
                onClick={onDismiss}
                className="text-xs text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {t('portal.close')}
              </button>
            </div>
          </div>

          <div
            style={{ borderColor: 'var(--theme-border)' }}
            className="flex justify-center py-2 px-4 rounded-2xl bg-[#0A0C12]/80 border transition-colors"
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

        {/* PRIMARY HUB: Choix de Configuration & Nouveau Dossier */}
        <div className="rounded-2xl border border-white/[0.10] bg-[#121621]/82 backdrop-blur-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
                {t('portal.config.badge')}
              </div>
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#F1F5F9] mt-0.5">
                {t('portal.configs.title')}
              </h1>
              <p className="text-xs text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
                {t('portal.configs.subtitle')}
              </p>
            </div>

            {/* 3D vs Classic Environment Mode Switch */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0A0C12]/80 border border-white/[0.08] shrink-0">
              <button
                type="button"
                onClick={() => onSelectViewMode('3d')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono-tabular cursor-pointer transition-colors ${
                  viewMode === '3d'
                    ? 'theme-btn-primary font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <MaestroVisualRichIcon size={13} />
                <span>{t('header.view3d')}</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectViewMode('classic')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono-tabular cursor-pointer transition-colors ${
                  viewMode === 'classic'
                    ? 'theme-btn-primary font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <MaestroVisualCleanIcon size={13} />
                <span>{t('header.viewClassic')}</span>
              </button>
            </div>
          </div>

          {/* 4 Configuration Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {configurationsCatalog.map((cfg) => {
              const Icon = cfg.icon;
              const isSelected = selectedConfig === cfg.id;
              const dotHex = THEMES[cfg.theme].dotColor;
              return (
                <button
                  key={cfg.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSelectedConfig(cfg.id);
                    previewSectionTheme(cfg.theme);
                  }}
                  style={
                    isSelected
                      ? {
                          borderColor: `${dotHex}88`,
                          boxShadow: `0 0 0 1px ${dotHex}33`,
                        }
                      : undefined
                  }
                  className={`group text-left rounded-xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-white/[0.07]'
                      : 'border-white/[0.08] bg-[#0A0C12]/60 hover:border-white/25 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                          <Icon
                            className="w-4 h-4"
                            style={{ color: dotHex }}
                          />
                        </div>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotHex }}
                        />
                      </div>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F5F7FF] text-[#05070E] font-mono-tabular text-[9px] font-semibold uppercase tracking-wider">
                          <Check className="w-2.5 h-2.5" />
                          <span>{t('portal.configs.selectedTag')}</span>
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#F1F5F9] leading-snug">
                        {cfg.title}
                      </div>
                      <p className="text-[11px] text-[#94A3B8] mt-1 leading-relaxed line-clamp-3">
                        {cfg.desc}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Pre-Activated Modules Preview + Folder Name + Launch CTA */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0A0C12]/72 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  {t('portal.configs.modulesPreview')} :
                </span>
                {activeConfigMeta.modules.map((mod) => (
                  <span
                    key={mod}
                    className="px-2 py-0.5 rounded-md border border-white/[0.10] bg-white/[0.04] font-mono-tabular text-[11px] text-[#E2E8F0]"
                  >
                    {mod}
                  </span>
                ))}
              </div>

              {selectedConfig === 'compta_quant' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onOpenComptaDirect}
                  className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                >
                  {t('portal.optC.studioDirect')}
                </button>
              )}
              {selectedConfig === 'code_nu' && onOpenCodeStudio && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onOpenCodeStudio({ focusAi: false })}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer"
                >
                  <MaestroCodeIcon size={13} />
                  <span>{t('terminal.headerBtn')}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_auto] gap-3 items-end">
              <div>
                <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  {selectedConfig === 'projet'
                    ? t('projet.projectNameLabel')
                    : t('portal.configs.folderNameLabel')}
                </label>
                <input
                  value={folderName}
                  disabled={busy}
                  onChange={(e) => setFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleLaunchConfiguredSpace();
                    }
                  }}
                  placeholder={
                    selectedConfig === 'projet'
                      ? t('projet.projectNamePlaceholder')
                      : t('portal.configs.folderNamePh')
                  }
                  className="theme-input w-full bg-[#121621]/90 border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#64748B] outline-none focus:border-white/35"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLaunchConfiguredSpace()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white disabled:opacity-45 cursor-pointer whitespace-nowrap shadow-lg transition-all"
                >
                  {isGeneratingStudy || isGeneratingProject ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        {isGeneratingProject
                          ? t('projet.generatingPlan')
                          : t('portal.study.generating')}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{t('portal.configs.enterBtn')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onEnterConfiguration(viewMode)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium border border-white/[0.12] bg-white/[0.03] text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
                >
                  <span>
                    {viewMode === '3d'
                      ? t('portal.config.3dEnter')
                      : t('portal.config.classicEnter')}
                  </span>
                </button>
              </div>
            </div>

            {/* Compta & Quant 4-Planet System vs Blank Model Selector */}
            {selectedConfig === 'compta_quant' && (
              <div className="pt-3 border-t border-white/[0.08] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-emerald-300">
                    <MaestroModulesIcon size={13} className="text-emerald-400" />
                    <span>{t('comptaDeploy.title')}</span>
                  </div>
                  <span className="text-[11px] text-[#94A3B8]">
                    {t('comptaDeploy.orbitPreviewLabel')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setComptaDeployMode('full')}
                    className={`text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer ${
                      comptaDeployMode === 'full'
                        ? 'border-emerald-400/55 bg-emerald-500/14 text-emerald-100'
                        : 'border-white/[0.08] bg-[#121621]/70 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        {t('comptaDeploy.deployFullBtn')}
                      </span>
                      {comptaDeployMode === 'full' && (
                        <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setComptaDeployMode('blank')}
                    className={`text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer ${
                      comptaDeployMode === 'blank'
                        ? 'border-white/40 bg-white/[0.09] text-[#F1F5F9]'
                        : 'border-white/[0.08] bg-[#121621]/70 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        {t('comptaDeploy.startBlankBtn')}
                      </span>
                      {comptaDeployMode === 'blank' && (
                        <Check className="w-3.5 h-3.5 text-[#E2E8F0] shrink-0" />
                      )}
                    </div>
                  </button>
                </div>

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 transition-opacity ${
                    comptaDeployMode === 'blank' ? 'opacity-45' : 'opacity-100'
                  }`}
                >
                  {(
                    [
                      t('comptaDeploy.planet1'),
                      t('comptaDeploy.planet2'),
                      t('comptaDeploy.planet3'),
                      t('comptaDeploy.planet4'),
                    ] as const
                  ).map((planetLabel) => (
                    <div
                      key={planetLabel}
                      className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0A0C12]/70 px-2.5 py-1.5 text-[11px] text-[#E2E8F0]"
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          comptaDeployMode === 'full'
                            ? 'bg-emerald-400'
                            : 'bg-slate-500'
                        }`}
                      />
                      <span className="truncate">{planetLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Adaptive Projet Template + Brief + Deadline Configurator */}
            {selectedConfig === 'projet' && (
              <div className="pt-3 border-t border-white/[0.08] space-y-3">
                <div>
                  <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-red-300 mb-2">
                    {t('projet.templatePickerLabel')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {PROJECT_TEMPLATES.map((tpl) => {
                      const active = projectTemplate === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={busy}
                          onClick={() => setProjectTemplate(tpl.id)}
                          className={`text-left rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                            active
                              ? 'border-red-400/50 bg-red-500/15 text-red-100'
                              : 'border-white/[0.08] bg-[#121621]/70 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="text-xs font-semibold">{t(tpl.labelKey)}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                            {t(tpl.descKey)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                      {t('projet.briefLabel')}
                    </label>
                    <input
                      type="text"
                      value={projectObjective}
                      disabled={busy}
                      onChange={(e) => setProjectObjective(e.target.value)}
                      placeholder={t('projet.briefPlaceholder')}
                      className="w-full rounded-xl bg-[#121621]/90 border border-white/[0.12] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] outline-none focus:border-red-400/50"
                    />
                  </div>
                  <div>
                    <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                      {t('projet.deadlineLabel')}
                    </label>
                    <input
                      type="date"
                      value={projectDeadline}
                      disabled={busy}
                      onChange={(e) => setProjectDeadline(e.target.value)}
                      className="w-full rounded-xl bg-[#121621]/90 border border-white/[0.12] px-3 py-2 text-xs text-[#F1F5F9] font-mono-tabular outline-none focus:border-red-400/50"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Study Course Upload (shown cleanly inside launch bar when Student config is active) */}
            {selectedConfig === 'study' && (
              <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setStudyDragOver(true);
                  }}
                  onDragLeave={() => setStudyDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setStudyDragOver(false);
                    void processStudyFiles(e.dataTransfer.files);
                  }}
                  className={`theme-dropzone border border-dashed rounded-xl px-4 py-2.5 flex items-center justify-center gap-2.5 cursor-pointer text-xs ${
                    studyDragOver
                      ? 'dragover text-[#F1F5F9]'
                      : 'border-white/20 bg-[#121621]/60 text-[#E2E8F0]'
                  }`}
                >
                  <GraduationCap className="w-4 h-4 theme-accent-text shrink-0" />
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

                {studyFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2">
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
                          className="text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {isAnalyzing && (
          <div className="theme-card-surface mt-4 px-4 py-3 rounded-xl border flex items-center gap-3 text-xs text-[#E2E8F0]">
            <Loader2 className="w-4 h-4 animate-spin theme-accent-text shrink-0" />
            <div>
              <div className="font-semibold text-[#F1F5F9]">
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

        {/* Advanced Builders: Manual Sphere Builder & AI Document Import */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
          {/* Manual Quick Planet Builder */}
          <div
            onMouseDownCapture={() => previewSectionTheme('red')}
            onFocusCapture={() => previewSectionTheme('red')}
            className={`rounded-xl border p-5 flex flex-col justify-between transition-all ${
              themeKey === 'red'
                ? 'border-[var(--theme-border)] bg-[#121621]/72'
                : 'border-white/[0.08] bg-[#121621]/60 hover:border-[var(--theme-border)]'
            }`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
                    {t('portal.optB.badge')}
                  </div>
                  <h2 className="text-base font-semibold text-[#F1F5F9] mt-1">
                    {t('portal.optB.title')}
                  </h2>
                </div>
                {onOpenCodeStudio && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenCodeStudio({ focusAi: true })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-purple-400/35 bg-purple-400/10 text-purple-200 hover:bg-purple-400/18 cursor-pointer"
                    >
                      <MaestroSparkIcon size={14} className="text-purple-300" />
                      <span>{t('aiGen.quickCta')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCodeStudio({ focusAi: false })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-sky-400/35 bg-sky-400/10 text-sky-200 hover:bg-sky-400/18 cursor-pointer"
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
                className="theme-input mt-3 w-full bg-[#0A0C12]/70 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none"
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
                  className="theme-input bg-[#0A0C12]/70 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none"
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
                  className="theme-input bg-[#0A0C12]/70 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none"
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

              <div className="mt-3 space-y-2 max-h-[140px] overflow-y-auto pr-1">
                {draftPlanets.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/[0.1] p-4 text-center text-[11px] text-[#94A3B8]">
                    {t('portal.optB.empty')}
                  </div>
                ) : (
                  draftPlanets.map((dp, idx) => (
                    <div
                      key={dp.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#F1F5F9] truncate">
                          {String(idx + 1).padStart(2, '0')}. {dp.name}
                        </div>
                        <div className="text-[11px] text-[#94A3B8] truncate">
                          {dp.tasks.length > 0
                            ? dp.tasks.join(' · ')
                            : t('portal.optB.noSub')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftPlanet(dp.id)}
                        className="text-[#94A3B8] hover:text-amber-400 p-1 cursor-pointer shrink-0"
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

          {/* Import AI & Additional Presets */}
          <div
            onMouseDownCapture={() => previewSectionTheme('red')}
            onFocusCapture={() => previewSectionTheme('red')}
            className={`rounded-xl border p-5 flex flex-col justify-between transition-all ${
              themeKey === 'red'
                ? 'border-[var(--theme-border)] bg-[#121621]/72'
                : 'border-white/[0.08] bg-[#121621]/60 hover:border-[var(--theme-border)]'
            }`}
          >
            <div>
              <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
                {t('portal.optC.badge')}
              </div>
              <h2 className="text-base font-semibold text-[#F1F5F9] mt-1">
                {t('portal.optC.title')}
              </h2>

              <div className="mt-3 space-y-2.5">
                <input
                  value={aiTitle}
                  onChange={(e) => setAiTitle(e.target.value)}
                  disabled={busy}
                  placeholder={t('portal.optC.titlePlaceholder')}
                  className="theme-input w-full bg-[#0A0C12]/70 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none"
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
                      : 'border-white/20 bg-[#0A0C12]/60'
                  }`}
                >
                  <Upload className="w-4 h-4 theme-accent-text shrink-0" />
                  <div className="text-left">
                    <div className="text-xs font-medium text-[#E2E8F0]">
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
                  className="theme-input w-full resize-none bg-[#0A0C12]/70 border border-white/[0.08] rounded-lg p-2.5 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none"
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

              <div className="mt-4 pt-3 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onLoadPreset('compta_quant')}
                  className="text-left rounded-lg px-3 py-2 border border-white/[0.08] bg-[#0A0C12]/55 hover:border-emerald-400/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#E2E8F0]">
                    <MaestroStatsIcon size={13} className="text-emerald-300 shrink-0" />
                    <span className="truncate">{t('portal.configs.comptaQuantTitle')}</span>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onLoadPreset('code_nu')}
                  className="text-left rounded-lg px-3 py-2 border border-white/[0.08] bg-[#0A0C12]/55 hover:border-white/35 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#E2E8F0]">
                    <MaestroCodeIcon size={13} className="text-slate-200 shrink-0" />
                    <span className="truncate">{t('portal.configs.codeNuTitle')}</span>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onLoadPreset('projet')}
                  className="text-left rounded-lg px-3 py-2 border border-white/[0.08] bg-[#0A0C12]/55 hover:border-red-400/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#E2E8F0]">
                    <MaestroProjectIcon size={13} className="text-red-300 shrink-0" />
                    <span className="truncate">{t('portal.configs.projetTitle')}</span>
                  </div>
                </button>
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
