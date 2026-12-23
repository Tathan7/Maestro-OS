import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  ArrowRight,
  Check,
  FileText,
  FolderUp,
  GraduationCap,
  HelpCircle,
  Loader2,
  Plus,
  SlidersHorizontal,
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
import { createStudyProject } from '../utils/studyEngine';
import {
  PROJECT_TEMPLATES,
} from '../utils/projectEngine';
import { detectSolarDomain } from '../utils/solarDomainDetector';
import {
  getActiveAiEngineSummary,
  subscribeAiConfig,
} from '../utils/aiProviderConfig';
import {
  loadMozartPreconfig,
  subscribeMozartPreconfig,
} from '../utils/mozartPreconfig';
import { isSampleProjectTitle } from '../utils/maestroPureEngine';
import { compileSolarSystemProject } from '../utils/solarSystemCompiler';
import {
  subscribeWebLlmState,
} from '../utils/webLlmEngine';
import { THEMES, type AppThemeKey } from '../utils/themes';
import { MozartPreconfigPanel } from './MozartPreconfigPanel';
import {
  MaestroCodeIcon,
  MaestroComptaIcon,
  MaestroConnectorsIcon,
  MaestroModulesIcon,
  MaestroProjectIcon,
  MaestroSparkIcon,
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
  onOpenMozartSetup?: () => void;
  initialConfig?: ConfigurationKind;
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
  onOpenMozartSetup,
  initialConfig,
}: LandingPortalProps) {
  const { lang, t } = useI18n();

  // Unified Configuration Catalog State
  const [selectedConfig, setSelectedConfig] = useState<ConfigurationKind>(
    initialConfig ?? 'study'
  );
  useEffect(() => {
    if (isOpen && initialConfig) {
      setSelectedConfig(initialConfig);
    }
  }, [isOpen, initialConfig]);
  const [folderName, setFolderName] = useState('');
  const [comptaDeployMode, setComptaDeployMode] = useState<'full' | 'blank'>('full');
  const [studyFiles, setStudyFiles] = useState<UploadedStudyFile[]>([]);
  const [studyDragOver, setStudyDragOver] = useState(false);
  const [isGeneratingStudy, setIsGeneratingStudy] = useState(false);

  // Projet Configuration State (Universal Solar System Compiler)
  const [projectTemplate, setProjectTemplate] =
    useState<ProjectTemplateKey>('custom');
  const [projectObjective, setProjectObjective] = useState('');
  const [projectDeadline, setProjectDeadline] = useState('2026-12-20');
  const [projectFiles, setProjectFiles] = useState<UploadedStudyFile[]>([]);
  const [projectDragOver, setProjectDragOver] = useState(false);
  const [isReadingProjectFiles, setIsReadingProjectFiles] = useState(false);
  const [isGeneratingProject, setIsGeneratingProject] = useState(false);
  const [isGeneratingProjectNoAi, setIsGeneratingProjectNoAi] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);

  // Manual Planet Builder state
  const [builderTitle, setBuilderTitle] = useState('');
  const [planetInput, setPlanetInput] = useState('');
  const [tasksInput, setTasksInput] = useState('');
  const [draftPlanets, setDraftPlanets] = useState<DraftPlanet[]>([]);

  const [badgeText, setBadgeText] = useState(() => t('portal.statusReady'));
  const [badgeStatus, setBadgeStatus] = useState<
    'idle' | 'loading' | 'ok' | 'error'
  >('idle');

  const [mozartPreconfig, setMozartPreconfig] = useState(() =>
    loadMozartPreconfig()
  );
  const [aiRev, setAiRev] = useState(0);

  useEffect(() => {
    const unsubPre = subscribeMozartPreconfig(setMozartPreconfig);
    const unsubAi = subscribeAiConfig(() => setAiRev((r) => r + 1));
    const unsubWeb = subscribeWebLlmState(() => setAiRev((r) => r + 1));
    return () => {
      unsubPre();
      unsubAi();
      unsubWeb();
    };
  }, []);

  const activeAiSummary = useMemo(
    () => getActiveAiEngineSummary(lang),
    [lang, aiRev, mozartPreconfig.mode]
  );
  const isAiModeSelected = mozartPreconfig.mode !== 'local_deterministic';
  const isAiEngineReady =
    isAiModeSelected && activeAiSummary.tier !== 'algorithmic';

  useEffect(() => {
    if (badgeStatus === 'idle') {
      setBadgeText(t('portal.statusReady'));
    }
  }, [badgeStatus, lang, t]);

  const detectedSolarDomain = useMemo(() => {
    const usableTitle =
      isSampleProjectTitle(folderName) && projectObjective.trim()
        ? ''
        : folderName;
    return detectSolarDomain(
      `${projectObjective}\n${projectObjective}\n${usableTitle}\n${projectFiles
        .map((f) => f.name)
        .join(' ')}`
    );
  }, [folderName, projectObjective, projectFiles]);

  if (!isOpen) return null;

  const busy =
    isGeneratingStudy ||
    isGeneratingProject ||
    isGeneratingProjectNoAi ||
    isReadingProjectFiles;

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

  async function processProjectFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setIsReadingProjectFiles(true);
    setProjectError(null);
    const loaded: UploadedStudyFile[] = [];
    try {
      for (const file of Array.from(fileList)) {
        try {
          const text = await extractTextFromAnyFile(file);
          loaded.push({ name: file.name, text });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Read error';
          setProjectError(`${file.name}: ${msg}`);
        }
      }
      if (loaded.length > 0) {
        setProjectFiles((prev) => [...prev, ...loaded]);
        if (!folderName.trim()) {
          setFolderName(
            loaded[0].name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')
          );
        }
        setBadgeStatus('ok');
        setBadgeText(t('compiler.filesLoaded', { count: loaded.length }));
      }
    } finally {
      setIsReadingProjectFiles(false);
    }
  }

  async function runCompileProject(forceNoAi: boolean) {
    if (busy) return;
    const cleanName = folderName.trim();
    setProjectError(null);
    const preconfig = loadMozartPreconfig();
    const wantsAi = !forceNoAi && preconfig.mode !== 'local_deterministic';
    const currentAi = getActiveAiEngineSummary(lang);

    if (wantsAi && currentAi.tier === 'algorithmic') {
      setProjectError(t('compiler.aiNotReadyWebGpu'));
      setBadgeStatus('error');
      setBadgeText(t('compiler.modeLocalBadge'));
      return;
    }

    if (forceNoAi || !wantsAi) {
      setIsGeneratingProjectNoAi(true);
    } else {
      setIsGeneratingProject(true);
    }
    setBadgeStatus('loading');
    setBadgeText(
      forceNoAi || !wantsAi ? t('compiler.compilingLocal') : t('compiler.compiling')
    );
    try {
      onSelectViewMode(viewMode);
      const corpus =
        projectFiles.length > 0
          ? await normalizeAllDocuments(projectFiles)
          : { mergedText: '', documents: [], totalChars: 0 };
      const cleanNameForCompile =
        isSampleProjectTitle(cleanName) && projectObjective.trim()
          ? ''
          : cleanName;
      const compiled = await compileSolarSystemProject({
        title: cleanNameForCompile,
        promptText: projectObjective,
        documentsText: corpus.mergedText,
        documentNames: projectFiles.map((f) => f.name),
        deadline: projectDeadline,
        lang,
        forceNoAi: forceNoAi || !wantsAi,
        preconfig,
        onStatus: (statusMsg) => setBadgeText(statusMsg),
      });
      setBadgeStatus('ok');
      const fallbackMsg = compiled.aiFallbackReason
        ? t('compiler.aiFallbackNotice', { reason: compiled.aiFallbackReason })
        : null;
      const compiledToast = t('compiler.compiledToast', {
        count: compiled.poles.length,
        mode:
          compiled.analysisMode === 'ai'
            ? t('compiler.modeAiBadge')
            : t('compiler.modeLocalBadge'),
      });
      onLaunchGenerated(
        compiled,
        fallbackMsg ? `${compiledToast} — ${fallbackMsg}` : compiledToast
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('compiler.compileError');
      setProjectError(msg);
      setBadgeStatus('error');
      setBadgeText(msg);
    } finally {
      setIsGeneratingProject(false);
      setIsGeneratingProjectNoAi(false);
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
      await runCompileProject(false);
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

              {onOpenMozartSetup && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onOpenMozartSetup}
                  className="inline-flex items-center gap-1 text-[11px] text-[#E2E8F0] hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('mozartSetup.replayLink')}</span>
                </button>
              )}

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

          {/* 4 Configuration Cards with distinct permanent color identities */}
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
                  style={{
                    borderColor: isSelected ? `${dotHex}BB` : `${dotHex}38`,
                    backgroundColor: isSelected ? `${dotHex}18` : `${dotHex}08`,
                    boxShadow: isSelected ? `0 0 0 1px ${dotHex}44` : undefined,
                  }}
                  className="group text-left rounded-xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 hover:brightness-110"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
                          style={{
                            borderColor: `${dotHex}45`,
                            backgroundColor: `${dotHex}1A`,
                          }}
                        >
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
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono-tabular text-[9px] font-semibold uppercase tracking-wider"
                          style={{
                            backgroundColor: dotHex,
                            color: '#0A0C12',
                          }}
                        >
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

            <div
              className={`grid grid-cols-1 gap-3 items-end ${
                selectedConfig === 'projet' ? '' : 'lg:grid-cols-[1.2fr_auto]'
              }`}
            >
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

              {selectedConfig !== 'projet' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLaunchConfiguredSpace()}
                    className="maestro-primary-cta inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap shadow-lg transition-all"
                  >
                    {isGeneratingStudy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{t('portal.study.generating')}</span>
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
              )}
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

            {/* Universal Solar System Compiler (Prompt + Plan/Document Import + Mozart Pre-Config) */}
            {selectedConfig === 'projet' && (
              <div
                className="pt-3 border-t space-y-3"
                style={{ borderColor: 'var(--surface-border)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-wider theme-accent-text font-semibold">
                    {t('compiler.sectionTitle')}
                  </div>
                  <div
                    className="font-mono-tabular text-[10px] px-2 py-0.5 rounded-md border"
                    style={{
                      backgroundColor: 'var(--surface-canvas)',
                      borderColor: 'var(--surface-border)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {t('compiler.detectedDomainLabel', {
                      domain: t(`compiler.domain.${detectedSolarDomain}`),
                    })}
                  </div>
                </div>

                {/* Quick-fill preset pills (optional shortcuts, never empty shells) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="font-mono-tabular text-[10px] mr-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('compiler.quickFillLabel')}
                  </span>
                  {PROJECT_TEMPLATES.map((tpl) => {
                    const active = projectTemplate === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setProjectTemplate(tpl.id);
                          if (!projectObjective.trim()) {
                            setProjectObjective(t(`compiler.sample.${tpl.id}`));
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          active ? 'theme-pill-active' : 'maestro-surface-pill'
                        }`}
                      >
                        {t(tpl.labelKey)}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setProjectTemplate('custom');
                      setFolderName(t('compiler.sampleCarTitle'));
                      setProjectObjective(t('compiler.sampleCarPrompt'));
                    }}
                    className="maestro-surface-pill px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
                  >
                    {t('compiler.sampleCarBtn')}
                  </button>
                </div>

                {/* Unified Prompt / Plan Textarea + Deadline */}
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-3 space-y-1.5">
                    <label
                      className="block font-mono-tabular text-[10px] uppercase tracking-wider"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('compiler.promptLabel')}
                    </label>
                    <textarea
                      rows={4}
                      value={projectObjective}
                      disabled={busy}
                      onChange={(e) => setProjectObjective(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          void runCompileProject(!isAiModeSelected);
                        }
                      }}
                      placeholder={t('compiler.promptPlaceholder')}
                      className="w-full rounded-xl border px-3 py-2.5 text-xs outline-none resize-y leading-relaxed"
                      style={{
                        backgroundColor: 'var(--surface-canvas)',
                        borderColor: 'var(--surface-border)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <div>
                      <label
                        className="block font-mono-tabular text-[10px] uppercase tracking-wider mb-1"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('projet.deadlineLabel')}
                      </label>
                      <input
                        type="date"
                        value={projectDeadline}
                        disabled={busy}
                        onChange={(e) => setProjectDeadline(e.target.value)}
                        className="w-full rounded-xl border px-3 py-2 text-xs font-mono-tabular outline-none"
                        style={{
                          backgroundColor: 'var(--surface-canvas)',
                          borderColor: 'var(--surface-border)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                    <p
                      className="text-[11px] leading-snug"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('compiler.localPrivacyHint')}
                    </p>
                  </div>
                </div>

                {/* Unified Local File Dropzone */}
                <div className="space-y-2">
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setProjectDragOver(true);
                    }}
                    onDragLeave={() => setProjectDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setProjectDragOver(false);
                      void processProjectFiles(e.dataTransfer.files);
                    }}
                    className={`theme-dropzone border border-dashed rounded-xl px-4 py-3 flex items-center justify-center gap-2.5 cursor-pointer text-xs ${
                      projectDragOver ? 'dragover' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--surface-canvas)',
                      borderColor: projectDragOver
                        ? 'var(--theme-main)'
                        : 'var(--surface-border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {isReadingProjectFiles ? (
                      <Loader2 className="w-4 h-4 animate-spin theme-accent-text shrink-0" />
                    ) : (
                      <Upload className="w-4 h-4 theme-accent-text shrink-0" />
                    )}
                    <span className="truncate">
                      {isReadingProjectFiles
                        ? t('compiler.readingFiles')
                        : t('compiler.dropzoneLabel')}
                    </span>
                    <input
                      type="file"
                      multiple
                      disabled={busy}
                      accept=".md,.txt,.pdf,.docx,.csv,.json,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => {
                        void processProjectFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {projectFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {projectFiles.map((f, idx) => (
                        <span
                          key={`${f.name}_${idx}`}
                          className="theme-pill-active inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono-tabular"
                        >
                          <FileText className="w-3 h-3 shrink-0" />
                          <span className="max-w-[180px] truncate">{f.name}</span>
                          <span className="opacity-75 text-[10px]">
                            ({Math.max(1, Math.round(f.text.length / 100) / 10)}k)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setProjectFiles((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="cursor-pointer opacity-80 hover:opacity-100"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {projectError && (
                    <div className="rounded-lg border border-amber-500/45 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-200">
                      {projectError}
                    </div>
                  )}
                </div>

                {/* Mandatory Mozart Pre-Configuration Step before folder creation */}
                <MozartPreconfigPanel
                  compact
                  onOpenConnectorsModal={onOpenCloudConnectors}
                />

                {/* Dedicated bottom launch bar directly where the user finishes configuring */}
                <div
                  className="pt-4 border-t flex flex-wrap items-center justify-between gap-3"
                  style={{ borderColor: 'var(--surface-border)' }}
                >
                  <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#94A3B8]">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: THEMES.red.dotColor }}
                    />
                    <span>
                      {isAiModeSelected && isAiEngineReady
                        ? `${t('compiler.modeAiBadge')} · ${activeAiSummary.engineName}`
                        : t('compiler.modeLocalBadge')}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {isAiModeSelected ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runCompileProject(true)}
                          className="maestro-surface-pill inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border disabled:opacity-45 cursor-pointer whitespace-nowrap transition-all"
                        >
                          {isGeneratingProjectNoAi ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>{t('compiler.compilingLocal')}</span>
                            </>
                          ) : (
                            <span>{t('compiler.draftNoAiBtn')}</span>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runCompileProject(false)}
                          className="maestro-primary-cta inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap shadow-lg transition-all"
                        >
                          {isGeneratingProject ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t('compiler.compiling')}</span>
                            </>
                          ) : (
                            <>
                              <MaestroSparkIcon size={15} />
                              <span>
                                {isAiEngineReady
                                  ? t('compiler.compileAiWithEngine', {
                                      engine: activeAiSummary.engineName,
                                    })
                                  : t('compiler.compileBtn')}
                              </span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </>
                    ) : (
                      <>
                        {(onOpenMozartSetup || onOpenCloudConnectors) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (onOpenMozartSetup) {
                                onOpenMozartSetup();
                              } else {
                                onOpenCloudConnectors?.();
                              }
                            }}
                            className="maestro-surface-pill inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border disabled:opacity-45 cursor-pointer whitespace-nowrap transition-all"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>{t('compiler.configureAiBtn')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runCompileProject(true)}
                          className="maestro-primary-cta inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap shadow-lg transition-all"
                        >
                          {isGeneratingProjectNoAi ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t('compiler.compilingLocal')}</span>
                            </>
                          ) : (
                            <>
                              <MaestroSparkIcon size={15} />
                              <span>{t('compiler.compilePureBtn')}</span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </>
                    )}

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

        {/* Standalone Manual Planet Builder (Amber identity — zero duplication with top 4 configs) */}
        <div className="mt-5 rounded-2xl border border-amber-400/30 bg-[#121621]/90 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-amber-300 font-semibold">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span>{t('portal.optB.badge')}</span>
              </div>
              <h2 className="text-base font-semibold text-[#F1F5F9] mt-1">
                {t('portal.optB.title')}
              </h2>
              <p className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed max-w-2xl">
                {t('portal.optB.subtitle')}
              </p>
            </div>
            {onOpenCodeStudio && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenCodeStudio({ focusAi: true })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-violet-400/40 bg-violet-500/12 text-violet-200 hover:bg-violet-500/20 cursor-pointer transition-colors"
                >
                  <MaestroSparkIcon size={14} className="text-violet-300" />
                  <span>{t('aiGen.quickCta')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCodeStudio({ focusAi: false })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-sky-400/40 bg-sky-500/12 text-sky-200 hover:bg-sky-500/20 cursor-pointer transition-colors"
                >
                  <MaestroCodeIcon size={14} className="text-sky-300" />
                  <span>{t('terminal.headerBtn')}</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4 items-start">
            <div className="space-y-2.5">
              <input
                value={builderTitle}
                onChange={(e) => setBuilderTitle(e.target.value)}
                placeholder={t('portal.optB.projectPlaceholder')}
                className="w-full bg-[#0A0C12]/80 border border-white/[0.10] focus:border-amber-400/55 rounded-xl px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none transition-colors"
              />

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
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
                  className="bg-[#0A0C12]/80 border border-white/[0.10] focus:border-amber-400/55 rounded-xl px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none transition-colors"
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
                  className="bg-[#0A0C12]/80 border border-white/[0.10] focus:border-amber-400/55 rounded-xl px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={handleAddDraftPlanet}
                  disabled={!planetInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('portal.optB.add')}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="space-y-2 max-h-[150px] overflow-y-auto pr-1">
                {draftPlanets.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-amber-400/25 bg-amber-500/[0.04] p-4 text-center text-[11px] text-[#94A3B8]">
                    {t('portal.optB.empty')}
                  </div>
                ) : (
                  draftPlanets.map((dp, idx) => (
                    <div
                      key={dp.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0A0C12]/75 border border-amber-400/20 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#F1F5F9] truncate">
                          <span className="font-mono-tabular text-amber-300 mr-1.5">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {dp.name}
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
                        className="text-[#94A3B8] hover:text-amber-300 p-1 cursor-pointer shrink-0 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={handleLaunchManualPlanets}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-[#0A0C12] transition-colors cursor-pointer"
              >
                <span>
                  {t('portal.optB.launch', { count: draftPlanets.length })}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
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
