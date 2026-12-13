import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  FolderPlus,
  Loader2,
  Radio,
  RotateCcw,
  Send,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import {
  MaestroBridgeIcon,
  MaestroBuildsIcon,
  MaestroCodeIcon,
  MaestroComptaIcon,
  MaestroConnectorsIcon,
  MaestroPartitionIcon,
  MaestroPortalIcon,
  MaestroRecenterIcon,
  MaestroSettingsIcon,
  MaestroSparkIcon,
  MaestroStatsIcon,
  MaestroStudyIcon,
  MaestroThemeNightIcon,
  MaestroThemeSunsetIcon,
  MaestroTutorialIcon,
  MaestroVisualCleanIcon,
  MaestroVisualRichIcon,
} from './components/MaestroIcons';
import {
  DEFAULT_COMPTA_STATE,
  EMPTY_MAESTRO_PROJECT,
  PRESETS,
  cloneProject,
  fmtMoney,
} from './data/presets';
import type {
  ComptaState,
  ComptaTab,
  CopilotAction,
  CustomSphereModule,
  LangCode,
  MaestroBackupEnvelope,
  PresetKey,
  ProjectData,
  SelectionState,
  SpatialEdgeKind,
  StudioLinkInfo,
  StudyDataset,
  SubSphere,
  ViewMode,
} from './types/maestro';
import { getStudyModuleDisplayName, useI18n } from './i18n/translations';
import { extractTextFromAnyFile, type NormalizedDocument } from './utils/fileExtractor';
import { analyzeProjectSemantically } from './utils/semanticParser';
import { createStudyProject, translateStudyContent } from './utils/studyEngine';
import { generateAiPlanetFromPrompt } from './utils/aiPlanetGenerator';
import { safeJsonParse, validateMaestroBackupEnvelope } from './utils/safeJson';
import { loadLearningMemory, saveLearningMemory } from './utils/learningMemory';
import type { SdkAddSpherePayload, SdkAddSphereResult } from './utils/maestroSdkBridge';
import {
  detectLocalLmStudio,
  detectLocalOllama,
  getActiveAiBadgeLabel,
  loadAiConfig,
  runSmartAI,
  saveAiConfig,
  subscribeAiConfig,
  subscribeLmStudioDetection,
  subscribeOllamaDetection,
} from './utils/aiProviderConfig';
import {
  isValidHttpUrl,
  maestroBridge,
  type BridgeCommandExecPayload,
  type BridgeDataStreamPayload,
  type BridgeSphereTransferPayload,
  type MaestroBridgeSnapshot,
} from './utils/maestroBridge';
import { checkWebGpuSupport, subscribeWebLlmState } from './utils/webLlmEngine';
import {
  createEmptySubSphere,
  getParentSubSpheresList,
  getSubSphereAtPath,
  resolveSubPath,
} from './utils/spatialGraph';
import { generateMaestroPptx } from './utils/pptxGenerator';
import { Universe3D } from './components/Universe3D';
import { ClassicView } from './components/ClassicView';
import { LandingPortal } from './components/LandingPortal';
import { ComptaStudioModal } from './components/ComptaStudioModal';
import { CopilotDrawer } from './components/CopilotDrawer';
import { FolderDirectoryDrawer } from './components/FolderDirectoryDrawer';
import { InspectorPanel } from './components/InspectorPanel';
import { DocumentStudioApp } from './components/DocumentStudioApp';
import { ModuleWorkspaceView } from './components/ModuleWorkspaceView';
import { InteractiveGalaxy } from './components/InteractiveGalaxy';
import { MaestroLogo } from './components/MaestroLogo';
import {
  LandingGate,
  PARTITION_STUDIO_URL,
  readSkipLandingGatePreference,
} from './components/LandingGate';
import { TutorialModal, type TutorialTabId } from './components/TutorialModal';
import { MozartAvatar } from './components/MozartAvatar';
import { CodeStudioModal, type HostMaestroSdk } from './components/CodeStudioModal';
import { CloudConnectorsModal } from './components/CloudConnectorsModal';
import { AiAdminConsoleDrawer } from './components/AiAdminConsoleDrawer';
import { MaestroBuildsModal } from './components/MaestroBuildsModal';
import {
  cartridgeToProjectData,
  createMaestroBuildCartridge,
  downloadMaestroBuildCartridge,
  mergeMaestroBuildIntoProject,
  restoreSdkStorageSnapshot,
  saveCopilotCustomInstructions,
  validateMaestroBuild,
  type MaestroBuildCartridge,
} from './utils/maestroBuildManager';
import {
  THEMES,
  applyCssThemeVariables,
  loadAppearanceMode,
  resolveContextualTheme,
  saveAppearanceMode,
  type AppThemeKey,
  type AppearanceMode,
} from './utils/themes';

const AUTOSAVE_KEY = 'maestro_autosave_v1';
const TERMINAL_USER_STYLES_KEY = 'maestro_terminal_user_styles_v1';
const TERMINAL_SDK_STORAGE_PREFIX = 'maestro_sdk_store_v1:terminal:';

function applyTerminalUserStyle(id: string, css: string) {
  const cleanId = id.trim() || 'custom';
  let styleEl = document.querySelector<HTMLStyleElement>(
    `style[data-maestro-user-style="${CSS.escape(cleanId)}"]`
  );
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.setAttribute('data-maestro-user-style', cleanId);
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = css;
  try {
    const raw = localStorage.getItem(TERMINAL_USER_STYLES_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[cleanId] = css;
    localStorage.setItem(TERMINAL_USER_STYLES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function removeTerminalUserStyle(id: string) {
  const cleanId = id.trim() || 'custom';
  document
    .querySelectorAll(`style[data-maestro-user-style="${CSS.escape(cleanId)}"]`)
    .forEach((el) => el.remove());
  try {
    const raw = localStorage.getItem(TERMINAL_USER_STYLES_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, string>;
    delete map[cleanId];
    localStorage.setItem(TERMINAL_USER_STYLES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function restorePersistedTerminalStyles() {
  try {
    const raw = localStorage.getItem(TERMINAL_USER_STYLES_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, string>;
    Object.entries(map).forEach(([id, css]) => {
      if (typeof css === 'string') {
        let styleEl = document.querySelector<HTMLStyleElement>(
          `style[data-maestro-user-style="${CSS.escape(id)}"]`
        );
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.setAttribute('data-maestro-user-style', id);
          document.head.appendChild(styleEl);
        }
        styleEl.textContent = css;
      }
    });
  } catch {
    // Ignore restore errors
  }
}

interface AutosavePayload {
  version: number;
  savedAt: string;
  projectData: ProjectData;
  comptaState?: Partial<ComptaState>;
  selection?: SelectionState;
  portalDismissed?: boolean;
}

function readAutosaveSnapshot(): {
  projectData: ProjectData;
  comptaState: ComptaState;
  selection: SelectionState;
  portalDismissed: boolean;
} {
  const fallback = {
    projectData: cloneProject(EMPTY_MAESTRO_PROJECT),
    comptaState: { ...DEFAULT_COMPTA_STATE },
    selection: { type: 'control' as const, poleIdx: -1, subIdx: -1 },
    portalDismissed: false,
  };
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return fallback;
    const parsed = safeJsonParse<AutosavePayload>(raw);
    if (!parsed.ok || !parsed.data) return fallback;
    const validation = validateMaestroBackupEnvelope(parsed.data);
    if (!validation.valid) return fallback;

    const restoredProject = cloneProject(validation.data.projectData);
    const restoredCompta: ComptaState = {
      ...DEFAULT_COMPTA_STATE,
      ...(parsed.data.comptaState || {}),
    };

    let restoredSelection: SelectionState = fallback.selection;
    const rawSel = parsed.data.selection;
    if (
      rawSel &&
      typeof rawSel === 'object' &&
      (rawSel.type === 'control' || rawSel.type === 'pole' || rawSel.type === 'sub')
    ) {
      if (
        rawSel.type === 'pole' &&
        rawSel.poleIdx >= 0 &&
        rawSel.poleIdx < restoredProject.poles.length
      ) {
        restoredSelection = { type: 'pole', poleIdx: rawSel.poleIdx, subIdx: -1 };
      } else if (rawSel.type === 'sub' && rawSel.poleIdx >= 0) {
        const path = resolveSubPath(rawSel);
        if (getSubSphereAtPath(restoredProject.poles, rawSel.poleIdx, path)) {
          restoredSelection = {
            type: 'sub',
            poleIdx: rawSel.poleIdx,
            subIdx: path[0] ?? 0,
            subPath: path,
          };
        }
      }
    }

    return {
      projectData: restoredProject,
      comptaState: restoredCompta,
      selection: restoredSelection,
      portalDismissed: Boolean(parsed.data.portalDismissed),
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const isStandaloneDocStudio =
    typeof window !== 'undefined' &&
    window.location.pathname.startsWith('/studio-document');

  if (isStandaloneDocStudio) {
    return <DocumentStudioApp />;
  }

  return <MaestroWorkspace />;
}

function MaestroWorkspace() {
  const { lang, setLang, t } = useI18n();

  const initialAutosaveRef = useRef<ReturnType<typeof readAutosaveSnapshot> | null>(null);
  if (!initialAutosaveRef.current) {
    initialAutosaveRef.current = readAutosaveSnapshot();
  }
  const initialAutosave = initialAutosaveRef.current;

  const [baseSnapshot, setBaseSnapshot] = useState<ProjectData>(() =>
    cloneProject(initialAutosave.projectData)
  );
  const [projectData, setProjectData] = useState<ProjectData>(() =>
    cloneProject(initialAutosave.projectData)
  );
  const [selection, setSelection] = useState<SelectionState>(
    () => initialAutosave.selection
  );

  const projectDataRef = useRef<ProjectData>(projectData);
  const undoStackRef = useRef<ProjectData[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  const [visualMode, setVisualMode] = useState<'visual' | 'simple'>(() => {
    try {
      const saved = localStorage.getItem('maestro_visual_mode');
      return saved === 'simple' ? 'simple' : 'visual';
    } catch {
      return 'visual';
    }
  });

  const [scene3dEnabled, setScene3dEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('maestro_visual_opts');
      if (raw) {
        const parsed = JSON.parse(raw) as { scene3d?: boolean };
        if (typeof parsed.scene3d === 'boolean') return parsed.scene3d;
      }
      return localStorage.getItem('maestro_visual_mode') !== 'simple';
    } catch {
      return true;
    }
  });

  const [povEnabled, setPovEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('maestro_visual_opts');
      if (raw) {
        const parsed = JSON.parse(raw) as { pov?: boolean };
        if (typeof parsed.pov === 'boolean') return parsed.pov;
      }
      return localStorage.getItem('maestro_visual_mode') !== 'simple';
    } catch {
      return true;
    }
  });

  const [effectsEnabled, setEffectsEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('maestro_visual_opts');
      if (raw) {
        const parsed = JSON.parse(raw) as { effects?: boolean };
        if (typeof parsed.effects === 'boolean') return parsed.effects;
      }
      return localStorage.getItem('maestro_visual_mode') !== 'simple';
    } catch {
      return true;
    }
  });

  const [isVisualMenuOpen, setIsVisualMenuOpen] = useState(false);
  const visualMenuRef = useRef<HTMLDivElement | null>(null);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const [isNewFolderModalOpen, setIsNewFolderModalOpen] = useState(false);
  const viewMode: ViewMode = scene3dEnabled ? '3d' : 'classic';
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false);
  const [isPortalOpen, setIsPortalOpen] = useState(
    () => !initialAutosave.portalDismissed
  );
  const [isGateUnlocked, setIsGateUnlocked] = useState<boolean>(() =>
    readSkipLandingGatePreference()
  );
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [tutorialInitialTab, setTutorialInitialTab] =
    useState<TutorialTabId>('start');
  const [isComptaOpen, setIsComptaOpen] = useState(false);
  const [comptaTab, setComptaTab] = useState<ComptaTab>('pnl');
  const [comptaState, setComptaState] = useState<ComptaState>(
    () => initialAutosave.comptaState
  );
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isDirectoryOpen, setIsDirectoryOpen] = useState(false);
  const [isAiConsoleOpen, setIsAiConsoleOpen] = useState(false);
  const [isCodeStudioOpen, setIsCodeStudioOpen] = useState(false);
  const [terminalInitialSnippet, setTerminalInitialSnippet] = useState<string | null>(null);
  const [isAiPlanetModalOpen, setIsAiPlanetModalOpen] = useState(false);
  const [aiPlanetTargetPoleIdx, setAiPlanetTargetPoleIdx] = useState<number | null>(null);
  const [editingCustomPoleIdx, setEditingCustomPoleIdx] = useState<number | null>(null);
  const [editingCustomSubPath, setEditingCustomSubPath] = useState<number[] | null>(null);
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [connectorsTab, setConnectorsTab] = useState<'drive' | 'ai'>('drive');
  const [isBuildsModalOpen, setIsBuildsModalOpen] = useState(false);
  const [isBridgeOpen, setIsBridgeOpen] = useState(false);
  const [bridgeSnapshot, setBridgeSnapshot] = useState<MaestroBridgeSnapshot>(() =>
    maestroBridge.getSnapshot()
  );
  const [aiStatusVersion, setAiStatusVersion] = useState(0);
  const [isTranslatingStudy, setIsTranslatingStudy] = useState(false);
  const translationSeqRef = useRef(0);
  const [isModified, setIsModified] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [studioLink, setStudioLink] = useState<StudioLinkInfo | null>(null);
  const [isSyncingStudioLink, setIsSyncingStudioLink] = useState(false);
  const [scanPulseSignal, setScanPulseSignal] = useState<{
    colorHex: number;
    id: number;
  } | null>(null);
  const [centerSignal, setCenterSignal] = useState(0);
  const [galaxyFitSignal, setGalaxyFitSignal] = useState(0);
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>(() =>
    loadAppearanceMode()
  );
  const appearanceModeRef = useRef<AppearanceMode>(appearanceMode);
  appearanceModeRef.current = appearanceMode;
  const [themeKey, setThemeKey] = useState<AppThemeKey>(() =>
    applyCssThemeVariables(
      resolveContextualTheme(initialAutosave.projectData),
      loadAppearanceMode()
    ).key
  );
  const themeKeyRef = useRef<AppThemeKey>(themeKey);
  themeKeyRef.current = themeKey;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const unlockMaestroGate = useCallback(() => {
    setIsGateUnlocked(true);
  }, []);

  const returnToSplashGate = useCallback(() => {
    setIsGateUnlocked(false);
    showToast(t('splash.backToast'));
  }, [showToast, t]);

  const openTutorialModal = useCallback((tab: TutorialTabId = 'start') => {
    setTutorialInitialTab(tab);
    setIsTutorialOpen(true);
  }, []);

  const triggerBeam = useCallback((colorHex: number) => {
    setScanPulseSignal({ colorHex, id: Date.now() });
  }, []);

  const setAppTheme = useCallback(
    (nextTheme: AppThemeKey, announce = false) => {
      setThemeKey(nextTheme);
      const applied = applyCssThemeVariables(nextTheme, appearanceModeRef.current);
      if (announce) {
        showToast(t('toast.themeChanged', { name: t(`theme.${applied.key}`) }));
      }
    },
    [showToast, t]
  );

  const setAppearanceAmbience = useCallback(
    (next: AppearanceMode, announce = true) => {
      setAppearanceMode((prev) => {
        if (prev === next) return prev;
        saveAppearanceMode(next);
        applyCssThemeVariables(themeKeyRef.current, next);
        if (announce) {
          showToast(
            next === 'sunset' ? t('toast.sunsetModeOn') : t('toast.nightModeOn')
          );
        }
        return next;
      });
    },
    [showToast, t]
  );

  const toggleAppearanceMode = useCallback(() => {
    setAppearanceMode((prev) => {
      const next: AppearanceMode = prev === 'night' ? 'sunset' : 'night';
      saveAppearanceMode(next);
      applyCssThemeVariables(themeKeyRef.current, next);
      showToast(
        next === 'sunset' ? t('toast.sunsetModeOn') : t('toast.nightModeOn')
      );
      return next;
    });
  }, [showToast, t]);

  // Changement automatique selon le contexte (Maestro Nu -> white, Standard -> red, Compta -> green, Révision -> purple)
  useEffect(() => {
    const contextual = resolveContextualTheme(projectData);
    setAppTheme(contextual, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectData.isStudyMode, projectData.isComptaMode, projectData.poles.length]);

  // Détection silencieuse d'Ollama (:11434), LM Studio (:1234) et WebGPU au démarrage (zéro erreur console)
  useEffect(() => {
    void detectLocalOllama();
    void detectLocalLmStudio();
    void checkWebGpuSupport();
    const bump = () => setAiStatusVersion((v) => v + 1);
    const u1 = subscribeAiConfig(bump);
    const u2 = subscribeOllamaDetection(bump);
    const u3 = subscribeLmStudioDetection(bump);
    const u4 = subscribeWebLlmState(bump);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, []);

  // Démarrage du Bus d'Interconnexion Inter-Logiciels (BroadcastChannel + postMessage + SSE Ingest)
  useEffect(() => {
    maestroBridge.start();
    const unsubState = maestroBridge.subscribeState((snap) => {
      setBridgeSnapshot(snap);
    });
    return () => {
      unsubState();
      maestroBridge.stop();
    };
  }, []);

  // Synchroniser le nom d'espace et le thème actif avec les pairs du Bridge
  useEffect(() => {
    maestroBridge.updateContext({
      spaceName: projectData.title || 'MAESTRO OS',
      theme: themeKey,
    });
  }, [projectData.title, themeKey]);

  const openConnectorsModal = useCallback((tab: 'drive' | 'ai' = 'drive') => {
    setConnectorsTab(tab);
    setIsConnectorsOpen(true);
  }, []);

  void aiStatusVersion;
  const activeAiBadge = getActiveAiBadgeLabel(lang);

  // Persist unified visual mode & fine options
  useEffect(() => {
    try {
      localStorage.setItem('maestro_visual_mode', visualMode);
      localStorage.setItem(
        'maestro_visual_opts',
        JSON.stringify({
          scene3d: scene3dEnabled,
          pov: povEnabled,
          effects: effectsEnabled,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [visualMode, scene3dEnabled, povEnabled, effectsEnabled]);

  // Close visual mode & tools dropdowns on outside click or Escape
  useEffect(() => {
    if (!isVisualMenuOpen && !isToolsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        isVisualMenuOpen &&
        visualMenuRef.current &&
        !visualMenuRef.current.contains(e.target as Node)
      ) {
        setIsVisualMenuOpen(false);
      }
      if (
        isToolsMenuOpen &&
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(e.target as Node)
      ) {
        setIsToolsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsVisualMenuOpen(false);
        setIsToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isVisualMenuOpen, isToolsMenuOpen]);

  // Keep ref in sync for undo snapshots, synchronous copilot mutations, and reactive study translation
  useEffect(() => {
    projectDataRef.current = projectData;
  }, [projectData]);

  // Translate study pole names/roles + full study corpus reactively when switching language
  useEffect(() => {
    const localizedDomain =
      lang === 'en'
        ? 'Student Revision Space'
        : lang === 'zh'
          ? '学生复习空间'
          : 'Espace Révision Étudiant';

    setProjectData((prev) => {
      if (!prev.isStudyMode) return prev;
      let changed = prev.domain !== localizedDomain;
      const nextPoles = prev.poles.map((p) => {
        if (!p.studyModule) return p;
        const localized = getStudyModuleDisplayName(p.studyModule, lang);
        if (p.name === localized.name && p.role === localized.role) return p;
        changed = true;
        return { ...p, name: localized.name, role: localized.role };
      });
      if (!changed) return prev;
      return {
        ...prev,
        domain: localizedDomain,
        poles: nextPoles,
      };
    });

    const current = projectDataRef.current;
    if (!current.isStudyMode || !current.studyData) return;
    if (current.studyData.activeLang === lang) return;

    const seq = ++translationSeqRef.current;
    const sourceStudy = current.studyData;
    setIsTranslatingStudy(true);

    void translateStudyContent(sourceStudy, lang)
      .then((translated) => {
        if (translationSeqRef.current !== seq) return;
        setProjectData((prev) => {
          if (!prev.isStudyMode || !prev.studyData) return prev;
          return {
            ...prev,
            title: translated.subject || prev.title,
            studyData: translated,
          };
        });
        showToast(t('study.translatedToast'));
      })
      .finally(() => {
        if (translationSeqRef.current === seq) {
          setIsTranslatingStudy(false);
        }
      });
  }, [lang, projectData.isStudyMode, projectData.studyData?.activeLang, showToast, t]);

  // Global keyboard shortcuts: Cmd+K / Ctrl+K for CMD // bar, Escape to close topmost overlay
  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if (!isGateUnlocked) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsToolsMenuOpen(false);
        setIsVisualMenuOpen(false);
        setIsNewFolderModalOpen(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setIsDirectoryOpen((prev) => {
          const next = !prev;
          if (next) setIsCopilotOpen(false);
          return next;
        });
        return;
      }

      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (isTutorialOpen) {
          setIsTutorialOpen(false);
          return;
        }
        if (isNewFolderModalOpen) {
          setIsNewFolderModalOpen(false);
          return;
        }
        if (isToolsMenuOpen) {
          setIsToolsMenuOpen(false);
          return;
        }
        if (isVisualMenuOpen) {
          setIsVisualMenuOpen(false);
          return;
        }
        if (isCodeStudioOpen) {
          setIsCodeStudioOpen(false);
          return;
        }
        if (isAiPlanetModalOpen) {
          setIsAiPlanetModalOpen(false);
          return;
        }
        if (isBridgeOpen) {
          setIsBridgeOpen(false);
          return;
        }
        if (isAiConsoleOpen) {
          setIsAiConsoleOpen(false);
          return;
        }
        if (isConnectorsOpen) {
          setIsConnectorsOpen(false);
          return;
        }
        if (isComptaOpen) {
          setIsComptaOpen(false);
          return;
        }
        if (isCopilotOpen) {
          setIsCopilotOpen(false);
          return;
        }
        if (isDirectoryOpen) {
          setIsDirectoryOpen(false);
          return;
        }
        if (isPortalOpen) {
          setIsPortalOpen(false);
          return;
        }
        if (isWorkspaceOpen) {
          setIsWorkspaceOpen(false);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, [
    isAiConsoleOpen,
    isAiPlanetModalOpen,
    isBridgeOpen,
    isCodeStudioOpen,
    isComptaOpen,
    isConnectorsOpen,
    isCopilotOpen,
    isDirectoryOpen,
    isGateUnlocked,
    isNewFolderModalOpen,
    isPortalOpen,
    isToolsMenuOpen,
    isTutorialOpen,
    isVisualMenuOpen,
    isWorkspaceOpen,
  ]);

  // Auto-save active dossier (maestro_autosave_v1) + studio snapshot across refreshes
  useEffect(() => {
    try {
      const now = new Date().toISOString();
      localStorage.setItem(
        AUTOSAVE_KEY,
        JSON.stringify({
          version: 1,
          savedAt: now,
          projectData,
          comptaState,
          selection,
          portalDismissed: !isPortalOpen,
        } satisfies AutosavePayload)
      );
      localStorage.setItem(
        'maestro_studio_snapshot',
        JSON.stringify({
          projectData,
          comptaState,
          updatedAt: now,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [projectData, comptaState, selection, isPortalOpen]);

  const syncExternalStudioLink = useCallback(
    async (copyToClipboard = false) => {
      setIsSyncingStudioLink(true);
      try {
        const resp = await fetch('/api/studio-links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectData,
            comptaState,
            existingId: studioLink?.id,
          }),
        });
        if (!resp.ok) {
          throw new Error('Studio link error');
        }
        const data = (await resp.json()) as StudioLinkInfo;
        setStudioLink(data);
        triggerBeam(0x38bdf8);
        if (copyToClipboard) {
          const fullUrl = `${window.location.origin}${data.path}`;
          await navigator.clipboard?.writeText(fullUrl).catch(() => undefined);
          showToast(t('toast.linkCopied'));
        } else {
          showToast(t('toast.linkReady', { path: data.path }));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error';
        showToast(msg);
      } finally {
        setIsSyncingStudioLink(false);
      }
    },
    [comptaState, projectData, showToast, studioLink?.id, t, triggerBeam]
  );

  const handleExportPptx = useCallback(async () => {
    try {
      await generateMaestroPptx({
        projectData,
        comptaState,
        lang,
      });
      triggerBeam(0xf59e0b);
      showToast(t('doc.toastPptx'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PPTX export failed';
      showToast(msg);
    }
  }, [comptaState, lang, projectData, showToast, t, triggerBeam]);

  const handleSelect = useCallback(
    (
      type: SelectionState['type'],
      poleIdx: number,
      subIdx: number,
      subPath?: number[]
    ) => {
      const normalizedPath =
        type === 'sub'
          ? subPath && subPath.length > 0
            ? subPath
            : subIdx >= 0
              ? [subIdx]
              : undefined
          : undefined;
      setSelection({
        type,
        poleIdx,
        subIdx: normalizedPath ? normalizedPath[0] ?? 0 : subIdx,
        subPath: normalizedPath,
      });
      const pole = poleIdx >= 0 ? projectData.poles[poleIdx] : null;
      if (pole?.id === 'livrable' && type !== 'sub' && !studioLink) {
        void syncExternalStudioLink(false);
      }
    },
    [projectData.poles, studioLink, syncExternalStudioLink]
  );

  const handleSphereOpen = useCallback(
    (
      type: SelectionState['type'],
      poleIdx: number,
      subIdx: number,
      subPath?: number[]
    ) => {
      if (type === 'control' || poleIdx < 0) {
        setIsWorkspaceOpen(false);
        return;
      }
      const normalizedPath =
        type === 'sub'
          ? subPath && subPath.length > 0
            ? subPath
            : subIdx >= 0
              ? [subIdx]
              : undefined
          : undefined;
      setSelection({
        type,
        poleIdx,
        subIdx: normalizedPath ? normalizedPath[0] ?? 0 : subIdx,
        subPath: normalizedPath,
      });
      setIsWorkspaceOpen(true);
    },
    []
  );

  const handleBackTo3d = useCallback(() => {
    setIsWorkspaceOpen(false);
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
  }, []);

  function handleChangeLanguage(nextLang: LangCode) {
    setLang(nextLang);
    const label =
      nextLang === 'en'
        ? 'Language: English'
        : nextLang === 'zh'
          ? '语言：简体中文'
          : 'Langue : Français';
    showToast(label);
  }

  function handleSelectVisualPreset(preset: 'visual' | 'simple') {
    const isRich = preset === 'visual';
    setVisualMode(preset);
    setScene3dEnabled(isRich);
    setPovEnabled(isRich);
    setEffectsEnabled(isRich);
    setIsWorkspaceOpen(false);
    setIsVisualMenuOpen(false);
    showToast(t(isRich ? 'toast.visualFull' : 'toast.visualSimple'));
  }

  function handleToggleScene3d() {
    const next3d = !scene3dEnabled;
    setScene3dEnabled(next3d);
    setIsWorkspaceOpen(false);
    if (!next3d && !povEnabled && !effectsEnabled) {
      setVisualMode('simple');
    } else if (next3d) {
      setVisualMode('visual');
    }
    showToast(t(next3d ? 'toast.mode3d' : 'toast.modeClassic'));
  }

  function handleTogglePov() {
    const nextPov = !povEnabled;
    setPovEnabled(nextPov);
    if (!scene3dEnabled && !nextPov && !effectsEnabled) {
      setVisualMode('simple');
    } else if (nextPov) {
      setVisualMode('visual');
    }
    showToast(t(nextPov ? 'toast.povEnabled' : 'toast.povDisabled'));
  }

  function handleToggleEffects() {
    const nextEff = !effectsEnabled;
    setEffectsEnabled(nextEff);
    if (!scene3dEnabled && !povEnabled && !nextEff) {
      setVisualMode('simple');
    } else if (nextEff) {
      setVisualMode('visual');
    }
    showToast(t(nextEff ? 'toast.effectsEnabled' : 'toast.effectsDisabled'));
  }

  const pushUndoSnapshot = useCallback((snapshot?: ProjectData) => {
    const target = cloneProject(snapshot || projectDataRef.current);
    const nextStack = [...undoStackRef.current.slice(-19), target];
    undoStackRef.current = nextStack;
    setUndoCount(nextStack.length);
    setIsModified(true);
  }, []);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const nextStack = stack.slice(0, -1);
    undoStackRef.current = nextStack;
    setUndoCount(nextStack.length);
    setProjectData(cloneProject(previous));
    setSelection((prevSel) => {
      if (prevSel.poleIdx >= previous.poles.length) {
        return { type: 'control', poleIdx: -1, subIdx: -1 };
      }
      if (prevSel.type === 'sub' && prevSel.poleIdx >= 0) {
        const path = resolveSubPath(prevSel);
        if (!getSubSphereAtPath(previous.poles, prevSel.poleIdx, path)) {
          return { type: 'pole', poleIdx: prevSel.poleIdx, subIdx: -1 };
        }
      }
      return prevSel;
    });
    triggerBeam(0x38bdf8);
    showToast(t('crud.undoDone'));
  }, [showToast, t, triggerBeam]);

  function handleStartMaestroNu() {
    const empty = cloneProject(EMPTY_MAESTRO_PROJECT);
    undoStackRef.current = [];
    setUndoCount(0);
    setBaseSnapshot(cloneProject(empty));
    setProjectData(empty);
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setStudioLink(null);
    setIsModified(false);
    setIsPortalOpen(false);
    triggerBeam(0xffffff);
    showToast(t('toast.maestroNu'));
  }

  function handleLoadPreset(key: PresetKey) {
    const chosen = cloneProject(PRESETS[key]);
    chosen.isStudyMode = false;
    undoStackRef.current = [];
    setUndoCount(0);
    setBaseSnapshot(cloneProject(chosen));
    setProjectData(chosen);
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setStudioLink(null);
    setIsModified(false);
    setIsPortalOpen(false);
    showToast(t('toast.archLoaded', { title: chosen.title }));
  }

  function handleLaunchGenerated(generated: ProjectData, notice?: string) {
    undoStackRef.current = [];
    setUndoCount(0);
    setBaseSnapshot(cloneProject(generated));
    setProjectData(generated);
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setStudioLink(null);
    setIsModified(false);
    setIsPortalOpen(false);
    triggerBeam(generated.analysisMode === 'ai' ? 0x38bdf8 : 0x34d399);
    showToast(
      notice || t('toast.universeGenerated', { count: generated.poles.length })
    );
  }

  function handleOpenComptaDirect() {
    handleLoadPreset('compta');
    setComptaTab('pnl');
    setIsComptaOpen(true);
  }

  function handleToggleComptaMode() {
    pushUndoSnapshot();
    const nextVal = !projectData.isComptaMode;
    setProjectData((prev) => ({
      ...prev,
      isComptaMode: nextVal,
      isStudyMode: nextVal ? false : prev.isStudyMode,
    }));
    if (!nextVal) {
      setIsComptaOpen(false);
    }
    showToast(t(nextVal ? 'toast.comptaEnabled' : 'toast.comptaHidden'));
  }

  function handleUpdateStudyData(nextStudy: StudyDataset) {
    setProjectData((prev) => ({
      ...prev,
      studyData: nextStudy,
    }));
  }

  function handleOpenCodeStudio(
    poleIdx?: number,
    subPath?: number[],
    options?: { focusAi?: boolean }
  ) {
    const hasValidPole =
      typeof poleIdx === 'number' &&
      poleIdx >= 0 &&
      Boolean(projectDataRef.current.poles[poleIdx]);
    const validSubPath =
      hasValidPole &&
      subPath &&
      subPath.length > 0 &&
      getSubSphereAtPath(projectDataRef.current.poles, poleIdx!, subPath)
        ? subPath
        : null;

    if (options?.focusAi) {
      setAiPlanetTargetPoleIdx(hasValidPole ? poleIdx! : null);
      setEditingCustomPoleIdx(hasValidPole ? poleIdx! : null);
      setEditingCustomSubPath(validSubPath);
      setIsAiPlanetModalOpen(true);
      return;
    }

    setEditingCustomPoleIdx(hasValidPole ? poleIdx! : null);
    setEditingCustomSubPath(validSubPath);
    if (hasValidPole) {
      const targetName = validSubPath
        ? getSubSphereAtPath(projectDataRef.current.poles, poleIdx!, validSubPath)?.name
        : projectDataRef.current.poles[poleIdx!]?.name;
      setTerminalInitialSnippet(
        targetName
          ? `MaestroSDK.spatial.list() // target: ${targetName}`
          : null
      );
    } else {
      setTerminalInitialSnippet(null);
    }
    setIsCodeStudioOpen(true);
  }

  function handleDebugCodeInStudio(rawOutput: string, _title: string) {
    const fencedMatch = rawOutput.match(/```(?:js|javascript|ts)?\s*([\s\S]*?)```/i);
    const cleaned = (fencedMatch ? fencedMatch[1] : rawOutput).trim();
    setTerminalInitialSnippet(cleaned || null);
    setIsCodeStudioOpen(true);
  }

  function handleDeployCustomModule(
    mod: CustomSphereModule,
    editIdx: number | null = null
  ) {
    pushUndoSnapshot();
    const targetSubPath = editingCustomSubPath;
    let targetPoleIdx =
      editIdx !== null &&
      editIdx >= 0 &&
      projectDataRef.current.poles[editIdx]
        ? editIdx
        : projectDataRef.current.poles.length;

    setProjectData((prev) => {
      const next = cloneProject(prev);
      if (
        editIdx !== null &&
        editIdx >= 0 &&
        targetSubPath &&
        targetSubPath.length > 0
      ) {
        const sub = getSubSphereAtPath(next.poles, editIdx, targetSubPath);
        if (sub) {
          sub.name = mod.name;
          sub.accentColor = mod.accentColor;
          sub.customModule = mod;
          targetPoleIdx = editIdx;
          return next;
        }
      }
      if (editIdx !== null && editIdx >= 0 && next.poles[editIdx]) {
        const existing = next.poles[editIdx];
        existing.name = mod.name;
        if (
          existing.subSpheres.length === 0 ||
          !existing.role ||
          existing.role.startsWith('Code Studio')
        ) {
          existing.role = `AI Planet · ${mod.mode === 'react' ? 'React/JS' : 'HTML/CSS/JS'}`;
        }
        existing.customModule = mod;
        targetPoleIdx = editIdx;
      } else {
        targetPoleIdx = next.poles.length;
        next.poles.push({
          id: `custom_${mod.id}`,
          name: `${String(next.poles.length + 1).padStart(2, '0')}. ${mod.name}`,
          role: `AI Planet · ${mod.mode === 'react' ? 'React/JS' : 'HTML/CSS/JS'}`,
          customModule: mod,
          subSpheres: [],
        });
      }
      return next;
    });

    setIsCodeStudioOpen(false);
    setIsAiPlanetModalOpen(false);
    setAiPlanetTargetPoleIdx(null);
    setEditingCustomPoleIdx(null);
    setEditingCustomSubPath(null);
    setIsPortalOpen(false);
    if (editIdx !== null && targetSubPath && targetSubPath.length > 0) {
      setSelection({
        type: 'sub',
        poleIdx: targetPoleIdx,
        subIdx: targetSubPath[0] ?? 0,
        subPath: targetSubPath,
      });
    } else {
      setSelection({ type: 'pole', poleIdx: targetPoleIdx, subIdx: -1 });
    }
    setIsWorkspaceOpen(true);
    const hexNum = Number.parseInt(mod.accentColor.replace('#', ''), 16);
    triggerBeam(Number.isFinite(hexNum) ? hexNum : 0xa855f7);
    showToast(
      t(editIdx !== null ? 'codeStudio.updatedToast' : 'codeStudio.deployedToast', {
        name: mod.name,
      })
    );
  }

  function handleSdkAddSphere(payload: SdkAddSpherePayload): SdkAddSphereResult {
    const label = String(payload.name || '').trim();
    const safeColor =
      payload.color && /^#[0-9a-f]{6}$/i.test(payload.color)
        ? payload.color
        : undefined;
    const currentPoles = projectDataRef.current.poles;
    const contextPoleIdx =
      typeof payload.poleIdx === 'number' &&
      payload.poleIdx >= 0 &&
      payload.poleIdx < currentPoles.length
        ? payload.poleIdx
        : editingCustomPoleIdx !== null &&
            editingCustomPoleIdx >= 0 &&
            editingCustomPoleIdx < currentPoles.length
          ? editingCustomPoleIdx
          : selection.poleIdx >= 0 && selection.poleIdx < currentPoles.length
            ? selection.poleIdx
            : -1;

    const shouldCreatePole =
      payload.target === 'pole' ||
      (payload.target !== 'sub' && (currentPoles.length === 0 || contextPoleIdx < 0));

    pushUndoSnapshot();
    let resultPoleIdx = Math.max(0, contextPoleIdx);
    let resultSubIdx: number | undefined;
    let resolvedTarget: 'pole' | 'sub' = shouldCreatePole ? 'pole' : 'sub';

    setProjectData((prev) => {
      const next = cloneProject(prev);
      if (shouldCreatePole) {
        resultPoleIdx = next.poles.length;
        next.poles.push({
          id: `p_sdk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `${String(next.poles.length + 1).padStart(2, '0')}. ${label}`,
          role: payload.role?.trim() || payload.description?.trim() || 'MaestroSDK',
          subSpheres: [],
        });
        resolvedTarget = 'pole';
        return next;
      }

      if (!next.poles[resultPoleIdx]) {
        resultPoleIdx = 0;
      }
      if (!next.poles[resultPoleIdx]) {
        resultPoleIdx = next.poles.length;
        next.poles.push({
          id: `p_sdk_${Date.now()}`,
          name: '01. Core',
          role: 'MaestroSDK',
          subSpheres: [],
        });
      }

      const child = createEmptySubSphere(label, 'MaestroSDK');
      if (payload.description?.trim()) {
        child.description = payload.description.trim();
      }
      if (safeColor) {
        child.accentColor = safeColor;
      }
      resultSubIdx = next.poles[resultPoleIdx].subSpheres.length;
      next.poles[resultPoleIdx].subSpheres.push(child);
      resolvedTarget = 'sub';
      return next;
    });

    const hexNum = safeColor ? Number.parseInt(safeColor.slice(1), 16) : 0x38bdf8;
    triggerBeam(Number.isFinite(hexNum) ? hexNum : 0x38bdf8);
    showToast(t('codeStudio.sdkSphereAdded', { name: label }));
    return {
      ok: true,
      name: label,
      target: resolvedTarget,
      poleIdx: resultPoleIdx,
      subIdx: resultSubIdx,
    };
  }

  function handleSdkSetTheme(themeOrColor: string): { ok: boolean; applied: string } {
    const raw = String(themeOrColor || '').trim().toLowerCase();
    if (raw === 'white' || raw === 'red' || raw === 'green' || raw === 'purple') {
      setAppTheme(raw, true);
      triggerBeam(THEMES[raw].hex);
      return { ok: true, applied: raw };
    }
    if (/^#[0-9a-f]{6}$/i.test(raw)) {
      const targetPoleIdx =
        editingCustomPoleIdx !== null && editingCustomPoleIdx >= 0
          ? editingCustomPoleIdx
          : selection.poleIdx;
      if (targetPoleIdx >= 0 && projectDataRef.current.poles[targetPoleIdx]) {
        const subPath =
          editingCustomSubPath && editingCustomSubPath.length > 0
            ? editingCustomSubPath
            : selection.type === 'sub'
              ? resolveSubPath(selection)
              : [];
        setProjectData((prev) => {
          const next = cloneProject(prev);
          if (subPath.length > 0) {
            const sub = getSubSphereAtPath(next.poles, targetPoleIdx, subPath);
            if (sub) {
              sub.accentColor = raw;
              if (sub.customModule) sub.customModule.accentColor = raw;
            }
          } else if (next.poles[targetPoleIdx]?.customModule) {
            next.poles[targetPoleIdx].customModule!.accentColor = raw;
          }
          return next;
        });
      }
      const hexNum = Number.parseInt(raw.slice(1), 16);
      triggerBeam(Number.isFinite(hexNum) ? hexNum : 0xa855f7);
      showToast(t('codeStudio.sdkThemeUpdated'));
      return { ok: true, applied: raw };
    }
    return { ok: false, applied: raw };
  }

  const bridgeHandlersRef = useRef({
    addSphere: handleSdkAddSphere,
    setTheme: handleSdkSetTheme,
  });
  bridgeHandlersRef.current = {
    addSphere: handleSdkAddSphere,
    setTheme: handleSdkSetTheme,
  };

  const hostMaestroSdk = useMemo<HostMaestroSdk>(
    () => ({
      spatial: {
        addSphere: (input) => {
          const payload: SdkAddSpherePayload =
            typeof input === 'string'
              ? { name: input }
              : {
                  name: String(input?.name || ''),
                  role: input?.role,
                  description: input?.description,
                  target: input?.target,
                  poleIdx: input?.poleIdx,
                  color: input?.color,
                };
          return bridgeHandlersRef.current.addSphere(payload);
        },
        setTheme: (themeOrColor) => bridgeHandlersRef.current.setTheme(themeOrColor),
        list: () =>
          projectDataRef.current.poles.map((p, index) => ({
            index,
            id: p.id,
            name: p.name,
            subCount: p.subSpheres.length,
            hasCustomCode: Boolean(p.customModule),
          })),
      },
      theme: {
        get: () => themeKeyRef.current,
        set: (themeOrColor) => bridgeHandlersRef.current.setTheme(themeOrColor),
      },
      storage: {
        get: <T = unknown,>(key: string, fallback?: T): T => {
          try {
            const raw = localStorage.getItem(`${TERMINAL_SDK_STORAGE_PREFIX}${key}`);
            if (raw === null) return fallback as T;
            return JSON.parse(raw) as T;
          } catch {
            return fallback as T;
          }
        },
        set: (key, value) => {
          try {
            localStorage.setItem(
              `${TERMINAL_SDK_STORAGE_PREFIX}${key}`,
              JSON.stringify(value)
            );
            return true;
          } catch {
            return false;
          }
        },
        remove: (key) => {
          try {
            localStorage.removeItem(`${TERMINAL_SDK_STORAGE_PREFIX}${key}`);
          } catch {
            // Ignore storage errors
          }
        },
        keys: () => {
          const out: string[] = [];
          try {
            for (let i = 0; i < localStorage.length; i += 1) {
              const k = localStorage.key(i);
              if (k && k.startsWith(TERMINAL_SDK_STORAGE_PREFIX)) {
                out.push(k.slice(TERMINAL_SDK_STORAGE_PREFIX.length));
              }
            }
          } catch {
            // Ignore storage errors
          }
          return out;
        },
      },
      bridge: {
        send: (targetAppId, payload) =>
          maestroBridge.broadcastData('terminal.dispatch', payload, targetAppId),
        broadcast: (payload) => maestroBridge.broadcastData('terminal.broadcast', payload),
        onMessage: (callback) =>
          maestroBridge.subscribeMessages((packet) => {
            callback(packet);
          }),
      },
      ui: {
        injectStyle: (id, css) => applyTerminalUserStyle(id, css),
        removeStyle: (id) => removeTerminalUserStyle(id),
      },
      ai: {
        ask: async (prompt, systemHint) => {
          const res = await runSmartAI(
            prompt,
            systemHint || 'You are MAESTRO OS Terminal AI.',
            { source: 'copilot' }
          );
          return { text: res.text, provider: res.providerLabel };
        },
      },
    }),
    []
  );

  useEffect(() => {
    (window as unknown as { MaestroSDK?: HostMaestroSdk }).MaestroSDK = hostMaestroSdk;
    restorePersistedTerminalStyles();
    return () => {
      delete (window as unknown as { MaestroSDK?: HostMaestroSdk }).MaestroSDK;
    };
  }, [hostMaestroSdk]);

  function handleTerminalResetLocal() {
    pushUndoSnapshot();
    setProjectData(cloneProject(baseSnapshot));
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setIsModified(false);
    document
      .querySelectorAll('style[data-maestro-user-style]')
      .forEach((el) => el.remove());
    try {
      localStorage.removeItem(TERMINAL_USER_STYLES_KEY);
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith(TERMINAL_SDK_STORAGE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
    showToast(t('terminal.resetDone'));
  }

  function handleTerminalExportLocal() {
    const cartridge = createMaestroBuildCartridge({
      projectData: projectDataRef.current,
      themeKey: themeKeyRef.current,
      metadata: {
        name: projectDataRef.current.title || 'Maestro Build',
        author: 'MAESTRO Terminal',
        description: 'Local .maestro cartridge exported from Terminal',
      },
      includePersonalData: true,
      comptaState,
      learningMemory: loadLearningMemory(),
    });
    const filename = downloadMaestroBuildCartridge(cartridge);
    showToast(`${t('terminal.exportDone')} (${filename})`);
  }

  useEffect(() => {
    const unsub = maestroBridge.subscribeMessages((packet) => {
      if (packet.type === 'SPHERE_TRANSFER') {
        const p = (packet.payload || {}) as BridgeSphereTransferPayload;
        const stamp = Date.now().toString(36);
        const cloneSubFresh = (rawSub: SubSphere, idx: number): SubSphere => ({
          ...rawSub,
          id: `sub_br_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          keywords: Array.isArray(rawSub.keywords) ? rawSub.keywords : [],
          customModule: rawSub.customModule
            ? {
                ...rawSub.customModule,
                id: `mod_br_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
              }
            : undefined,
          children: Array.isArray(rawSub.children)
            ? rawSub.children.map((ch, cIdx) => cloneSubFresh(ch, cIdx))
            : undefined,
        });

        if (p.pole && typeof p.pole === 'object' && p.pole.name) {
          pushUndoSnapshot();
          const poleName = String(p.pole.name).trim();
          const newPoleIdx = projectDataRef.current.poles.length;
          setProjectData((prev) => {
            const next = cloneProject(prev);
            next.poles.push({
              ...p.pole!,
              id: `p_br_${stamp}_${Math.random().toString(36).slice(2, 5)}`,
              name: poleName,
              role: String(p.pole!.role || `Bridge · ${packet.sourceAppName}`),
              customModule: p.pole!.customModule
                ? {
                    ...p.pole!.customModule,
                    id: `mod_br_${stamp}_${Math.random().toString(36).slice(2, 5)}`,
                  }
                : undefined,
              subSpheres: Array.isArray(p.pole!.subSpheres)
                ? p.pole!.subSpheres.map((s, idx) => cloneSubFresh(s, idx))
                : [],
            });
            return next;
          });
          setSelection({ type: 'pole', poleIdx: newPoleIdx, subIdx: -1 });
          triggerBeam(0x38bdf8);
          showToast(t('bridge.receivedSphereToast', { name: poleName }));
        } else if (p.subSphere && typeof p.subSphere === 'object' && p.subSphere.name) {
          pushUndoSnapshot();
          const sub = cloneSubFresh(p.subSphere, 0);
          const targetPoleIdx =
            selection.poleIdx >= 0 && selection.poleIdx < projectDataRef.current.poles.length
              ? selection.poleIdx
              : 0;
          setProjectData((prev) => {
            const next = cloneProject(prev);
            let pIdx = targetPoleIdx;
            if (!next.poles[pIdx]) {
              pIdx = next.poles.length;
              next.poles.push({
                id: `p_br_${stamp}`,
                name: `${String(next.poles.length + 1).padStart(2, '0')}. Bridge`,
                role: packet.sourceAppName,
                subSpheres: [],
              });
            }
            next.poles[pIdx].subSpheres.push(sub);
            return next;
          });
          triggerBeam(0x34d399);
          showToast(t('bridge.receivedSphereToast', { name: sub.name }));
        }
        return;
      }

      if (packet.type === 'DATA_STREAM') {
        const dp = (packet.payload || {}) as BridgeDataStreamPayload;
        triggerBeam(0xa855f7);
        showToast(
          t('bridge.receivedDataToast', {
            channel: dp.channel || 'stream',
            source: packet.sourceAppName,
          })
        );
        return;
      }

      if (packet.type === 'COMMAND_EXEC') {
        const cp = (packet.payload || {}) as BridgeCommandExecPayload;
        const args = cp.args || {};
        if (cp.command === 'addSphere') {
          const name = String(args.name || '').trim();
          if (name) {
            bridgeHandlersRef.current.addSphere({
              name,
              role: typeof args.role === 'string' ? args.role : undefined,
              description:
                typeof args.description === 'string' ? args.description : undefined,
              target:
                args.target === 'pole' || args.target === 'sub' ? args.target : undefined,
              color: typeof args.color === 'string' ? args.color : undefined,
            });
          }
        } else if (cp.command === 'setTheme') {
          const themeVal = String(args.theme || args.color || 'purple').trim();
          bridgeHandlersRef.current.setTheme(themeVal);
        } else if (cp.command === 'askCopilot') {
          const promptText = String(args.prompt || '').trim();
          if (promptText) {
            setIsCopilotOpen(true);
            showToast(t('bridge.copilotExecToast', { source: packet.sourceAppName }));
            const ctxSummary = `${projectDataRef.current.title} (${projectDataRef.current.poles.length} poles)`;
            void runSmartAI(
              promptText,
              `You are MAESTRO OS Copilot replying via Maestro Bridge. Context: ${ctxSummary}`,
              { source: 'copilot' }
            ).then((res) => {
              maestroBridge.broadcastData(
                'copilot.reply',
                {
                  prompt: promptText,
                  answer: res.text || '',
                  provider: res.providerLabel,
                },
                packet.sourceAppId
              );
            });
          }
        }
      }
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSendActiveSphereToBridge(targetAppId = '*') {
    const current = projectDataRef.current;
    if (selection.type === 'sub' && selection.poleIdx >= 0) {
      const sub = getSubSphereAtPath(
        current.poles,
        selection.poleIdx,
        resolveSubPath(selection)
      );
      if (sub) {
        const cloned = JSON.parse(JSON.stringify(sub)) as SubSphere;
        maestroBridge.sendSphere(
          { title: current.title, subSphere: cloned, sourceNote: current.title },
          targetAppId
        );
        triggerBeam(0x38bdf8);
        showToast(t('bridge.sentSphereToast', { name: sub.name }));
        return;
      }
    }

    const poleToSend =
      selection.poleIdx >= 0 && current.poles[selection.poleIdx]
        ? current.poles[selection.poleIdx]
        : current.poles[0];

    if (!poleToSend) {
      showToast(t('bridge.noSphereToSend'));
      return;
    }

    const clonedPole = JSON.parse(JSON.stringify(poleToSend));
    maestroBridge.sendSphere(
      { title: current.title, pole: clonedPole, sourceNote: current.title },
      targetAppId
    );
    triggerBeam(0x38bdf8);
    showToast(t('bridge.sentSphereToast', { name: poleToSend.name }));
  }

  function handleLoadDriveScriptModule(payload: {
    name: string;
    mode: 'html' | 'react';
    code: string;
  }) {
    const mod: CustomSphereModule = {
      id: `drive_mod_${Date.now()}`,
      name: payload.name,
      themeKey: 'purple',
      accentColor: '#38bdf8',
      mode: payload.mode,
      code: payload.code,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    handleDeployCustomModule(mod, null);
    setIsConnectorsOpen(false);
    showToast(t('connectors.scriptLoaded', { name: payload.name }));
  }

  async function handleImportDriveDocs(params: {
    target: 'project' | 'study';
    title: string;
    files: File[];
    normalizedDocs: NormalizedDocument[];
    combinedText: string;
  }) {
    if (params.target === 'study') {
      const studyProject = await createStudyProject(
        params.title,
        params.files.map((f) => f.name),
        params.combinedText,
        lang,
        params.normalizedDocs.map((d) => ({
          name: d.name,
          format: d.format,
          charCount: d.charCount,
        }))
      );
      handleLaunchGenerated(
        studyProject,
        t('connectors.driveSuccess', { count: params.normalizedDocs.length })
      );
    } else {
      const result = await analyzeProjectSemantically(
        params.title,
        params.combinedText,
        false,
        lang
      );
      handleLaunchGenerated(
        result.project,
        result.warning ||
          t('connectors.driveSuccess', { count: params.normalizedDocs.length })
      );
    }
    setIsConnectorsOpen(false);
    setIsPortalOpen(false);
  }

  function handleAddPlanet(rawName: string, tasksText = '') {
    const name = rawName.trim();
    if (!name) return;
    pushUndoSnapshot();

    const parsedTasks = tasksText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const newIdx = projectDataRef.current.poles.length;
    setProjectData((prev) => {
      const next = cloneProject(prev);
      next.poles.push({
        id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: `${String(next.poles.length + 1).padStart(2, '0')}. ${name}`,
        role: name,
        subSpheres: parsedTasks.map((item, sIdx) => ({
          id: `sub_${Date.now()}_${sIdx}`,
          name: item,
          keywords: item
            .toLowerCase()
            .split(/\s+/)
            .filter((w) => w.length > 2),
          source: t('inspector.dropDoc'),
          url: '',
          status: 'empty',
          file: '',
          rawContent: '',
          audit: null,
        })),
      });
      return next;
    });
    setSelection({ type: 'pole', poleIdx: newIdx, subIdx: -1 });
    triggerBeam(0x38bdf8);
    showToast(t('toast.planetCreated', { name }));
  }

  function handleAddSubSphere(
    poleIdx: number,
    rawName: string,
    parentSubPath?: number[]
  ) {
    const label = rawName.trim();
    if (!label) return;
    pushUndoSnapshot();

    const newChild = createEmptySubSphere(label, t('inspector.dropDoc'));

    setProjectData((prev) => {
      const next = cloneProject(prev);
      if (
        parentSubPath &&
        parentSubPath.length > 0 &&
        poleIdx >= 0 &&
        next.poles[poleIdx]
      ) {
        const parentSub = getSubSphereAtPath(next.poles, poleIdx, parentSubPath);
        if (parentSub) {
          if (!parentSub.children) parentSub.children = [];
          parentSub.children.push(newChild);
          return next;
        }
      }

      let targetIdx = poleIdx;
      if (next.poles.length === 0 || targetIdx < 0 || !next.poles[targetIdx]) {
        next.poles.push({
          id: `p_${Date.now()}`,
          name: `${String(next.poles.length + 1).padStart(2, '0')}. Core`,
          role: label,
          subSpheres: [],
        });
        targetIdx = next.poles.length - 1;
      }
      next.poles[targetIdx].subSpheres.push(newChild);
      return next;
    });

    if (parentSubPath && parentSubPath.length > 0 && poleIdx >= 0) {
      setSelection({
        type: 'sub',
        poleIdx,
        subIdx: parentSubPath[0] ?? 0,
        subPath: parentSubPath,
      });
    } else {
      const resolvedIdx =
        poleIdx >= 0 && poleIdx < projectDataRef.current.poles.length
          ? poleIdx
          : Math.max(0, projectDataRef.current.poles.length);
      setSelection({ type: 'pole', poleIdx: resolvedIdx, subIdx: -1 });
    }
    triggerBeam(0x34d399);
    showToast(t('toast.subAdded', { name: label }));
  }

  function handleEditPole(poleIdx: number, rawName: string, rawRole: string) {
    const name = rawName.trim();
    if (!name || !projectDataRef.current.poles[poleIdx]) return;
    pushUndoSnapshot();
    const role = rawRole.trim();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      if (next.poles[poleIdx]) {
        next.poles[poleIdx].name = name;
        next.poles[poleIdx].role = role || name;
      }
      return next;
    });
    triggerBeam(0x38bdf8);
    showToast(t('crud.renamed'));
  }

  function handleDeletePole(poleIdx: number) {
    const victimPole = projectDataRef.current.poles[poleIdx];
    if (!victimPole) return;
    pushUndoSnapshot();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      const removed = next.poles.splice(poleIdx, 1)[0];
      if (removed && next.edges) {
        const removedIds = new Set<string>([removed.id]);
        const collectIds = (subs: typeof removed.subSpheres) => {
          subs.forEach((s) => {
            removedIds.add(s.id);
            if (s.children) collectIds(s.children);
          });
        };
        collectIds(removed.subSpheres);
        next.edges = next.edges.filter(
          (e) => !removedIds.has(e.fromId) && !removedIds.has(e.toId)
        );
      }
      return next;
    });
    setSelection((prevSel) => {
      if (prevSel.poleIdx === poleIdx) {
        setIsWorkspaceOpen(false);
        return { type: 'control', poleIdx: -1, subIdx: -1 };
      }
      if (prevSel.poleIdx > poleIdx) {
        return { ...prevSel, poleIdx: prevSel.poleIdx - 1 };
      }
      return prevSel;
    });
    triggerBeam(0xf59e0b);
    showToast(t('crud.deletedPole'));
  }

  function handleEditSubSphere(
    poleIdx: number,
    subIdx: number,
    rawName: string,
    rawDescription: string,
    subPath?: number[]
  ) {
    const name = rawName.trim();
    const path = subPath && subPath.length > 0 ? subPath : [subIdx];
    if (!name || !getSubSphereAtPath(projectDataRef.current.poles, poleIdx, path)) {
      return;
    }
    pushUndoSnapshot();
    const description = rawDescription.trim();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      const sub = getSubSphereAtPath(next.poles, poleIdx, path);
      if (sub) {
        sub.name = name;
        sub.description = description || undefined;
      }
      return next;
    });
    triggerBeam(0x38bdf8);
    showToast(t('crud.renamed'));
  }

  function handleDeleteSubSphere(
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) {
    const path = subPath && subPath.length > 0 ? subPath : [subIdx];
    if (!getSubSphereAtPath(projectDataRef.current.poles, poleIdx, path)) return;
    pushUndoSnapshot();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      const parentInfo = getParentSubSpheresList(next.poles, poleIdx, path);
      const targetIdx = path[path.length - 1];
      if (parentInfo && targetIdx >= 0 && targetIdx < parentInfo.list.length) {
        const removed = parentInfo.list.splice(targetIdx, 1)[0];
        if (removed && next.edges) {
          const removedIds = new Set<string>([removed.id]);
          const collectIds = (subs: SubSphere[]) => {
            subs.forEach((s) => {
              removedIds.add(s.id);
              if (s.children) collectIds(s.children);
            });
          };
          if (removed.children) collectIds(removed.children);
          next.edges = next.edges.filter(
            (e) => !removedIds.has(e.fromId) && !removedIds.has(e.toId)
          );
        }
      }
      return next;
    });

    const deletedKey = path.join('.');
    setSelection((prevSel) => {
      if (prevSel.poleIdx !== poleIdx || prevSel.type !== 'sub') return prevSel;
      const prevPath = resolveSubPath(prevSel);
      const prevKey = prevPath.join('.');
      if (prevKey === deletedKey || prevKey.startsWith(`${deletedKey}.`)) {
        setIsWorkspaceOpen(false);
        const parentPath = path.slice(0, -1);
        if (parentPath.length > 0) {
          return {
            type: 'sub',
            poleIdx,
            subIdx: parentPath[0] ?? 0,
            subPath: parentPath,
          };
        }
        return { type: 'pole', poleIdx, subIdx: -1 };
      }
      return prevSel;
    });
    triggerBeam(0xf59e0b);
    showToast(t('crud.deletedSub'));
  }

  function handleAddSpatialEdge(
    fromId: string,
    toId: string,
    kind: SpatialEdgeKind
  ) {
    if (!fromId || !toId || fromId === toId) return;
    pushUndoSnapshot();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      if (!next.edges) next.edges = [];
      const exists = next.edges.some(
        (e) =>
          ((e.fromId === fromId && e.toId === toId) ||
            (e.fromId === toId && e.toId === fromId)) &&
          e.kind === kind
      );
      if (!exists) {
        next.edges.push({
          id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          fromId,
          toId,
          kind,
        });
      }
      return next;
    });
    triggerBeam(
      kind === 'financial' ? 0x34d399 : kind === 'data' ? 0xa855f7 : 0x38bdf8
    );
    showToast(t('graph.edgeAdded'));
  }

  function handleDeleteSpatialEdge(edgeId: string) {
    pushUndoSnapshot();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      next.edges = (next.edges || []).filter((e) => e.id !== edgeId);
      return next;
    });
    showToast(t('graph.edgeDeleted'));
  }

  function handleExportJson(ext: 'json' | 'maestro' = 'maestro') {
    const current = projectDataRef.current;
    const aiCfg = loadAiConfig();
    const envelope: MaestroBackupEnvelope = {
      schema: 'maestro_universe_v2',
      exportedAt: new Date().toISOString(),
      projectData: cloneProject(current),
      comptaState,
      learningMemory: loadLearningMemory(),
      aiProfile: {
        provider: aiCfg.provider,
        model: aiCfg.model,
        temperature: aiCfg.temperature,
      },
    };
    const slug =
      current.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/(^-|-$)/g, '') || 'universe';
    const dateStr = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(envelope, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `maestro-${slug}-${dateStr}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    triggerBeam(0x34d399);
    showToast(t(ext === 'maestro' ? 'backup.exportMaestroToast' : 'backup.exportToast'));
  }

  function handleReplaceWithBuild(cartridge: MaestroBuildCartridge) {
    pushUndoSnapshot();
    const nextProject = cartridgeToProjectData(cartridge);
    setBaseSnapshot(cloneProject(nextProject));
    setProjectData(nextProject);
    restoreSdkStorageSnapshot(cartridge.sdkStorage, 'replace');
    saveCopilotCustomInstructions(cartridge.copilotPersona?.customInstructions || '');

    if (cartridge.personalData?.comptaState) {
      setComptaState({
        ...DEFAULT_COMPTA_STATE,
        ...cartridge.personalData.comptaState,
      });
    }
    if (cartridge.personalData?.learningMemory) {
      saveLearningMemory(cartridge.personalData.learningMemory);
    }
    setAppTheme(cartridge.metadata.theme, false);
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setIsPortalOpen(false);
    setIsBuildsModalOpen(false);
    setIsModified(false);
    setStudioLink(null);
    triggerBeam(THEMES[cartridge.metadata.theme]?.hex || 0x38bdf8);
    showToast(t('builds.replacedToast', { name: cartridge.metadata.name }));
  }

  function handleGraftBuild(cartridge: MaestroBuildCartridge) {
    pushUndoSnapshot();
    const {
      mergedProject,
      addedPolesCount,
      firstAddedPoleIdx,
      moduleIdRemap,
    } = mergeMaestroBuildIntoProject(projectDataRef.current, cartridge);
    setProjectData(mergedProject);
    restoreSdkStorageSnapshot(cartridge.sdkStorage, 'merge', moduleIdRemap);
    if (cartridge.copilotPersona?.customInstructions?.trim()) {
      saveCopilotCustomInstructions(cartridge.copilotPersona.customInstructions);
    }
    setSelection(
      addedPolesCount > 0
        ? { type: 'pole', poleIdx: firstAddedPoleIdx, subIdx: -1 }
        : { type: 'control', poleIdx: -1, subIdx: -1 }
    );
    setIsWorkspaceOpen(false);
    setIsPortalOpen(false);
    setIsBuildsModalOpen(false);
    triggerBeam(0xa855f7);
    showToast(
      t('builds.graftedToast', {
        name: cartridge.metadata.name,
        count: addedPolesCount,
      })
    );
  }

  async function handleImportJsonFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = safeJsonParse<unknown>(text);
      if (!parsed.ok || !parsed.data) {
        showToast(t('backup.importError'));
        return;
      }

      if (
        typeof parsed.data === 'object' &&
        parsed.data !== null &&
        (parsed.data as Record<string, unknown>).schemaVersion === '1.0'
      ) {
        const buildCheck = validateMaestroBuild(parsed.data, lang);
        if (!buildCheck.valid) {
          showToast(buildCheck.errorMessage);
          return;
        }
        handleReplaceWithBuild(buildCheck.cartridge);
        return;
      }

      const validated = validateMaestroBackupEnvelope(parsed.data);
      if (!validated.valid) {
        showToast(t('backup.importError'));
        return;
      }

      pushUndoSnapshot();
      const restored = cloneProject(validated.data.projectData);
      setBaseSnapshot(cloneProject(restored));
      setProjectData(restored);
      if (validated.data.comptaState) {
        setComptaState({
          ...DEFAULT_COMPTA_STATE,
          ...validated.data.comptaState,
        });
      }
      if (validated.data.learningMemory) {
        saveLearningMemory(validated.data.learningMemory);
      }
      if (validated.data.aiProfile) {
        const existingCfg = loadAiConfig();
        saveAiConfig({
          ...existingCfg,
          provider: validated.data.aiProfile.provider,
          model: validated.data.aiProfile.model,
          temperature: validated.data.aiProfile.temperature ?? existingCfg.temperature,
        });
      }
      setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
      setIsWorkspaceOpen(false);
      setIsPortalOpen(false);
      setIsModified(false);
      setStudioLink(null);
      triggerBeam(0x38bdf8);
      showToast(t('backup.importToast', { title: restored.title }));
    } catch {
      showToast(t('backup.importError'));
    }
  }

  function resolvePoleIndexByRef(
    poles: ProjectData['poles'],
    poleIndex?: number,
    nameRef?: string
  ): number {
    if (
      typeof poleIndex === 'number' &&
      poleIndex >= 0 &&
      poleIndex < poles.length
    ) {
      return poleIndex;
    }
    if (nameRef && nameRef.trim()) {
      const needle = nameRef.trim().toLowerCase();
      const exactIdx = poles.findIndex(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          p.role.toLowerCase().includes(needle)
      );
      if (exactIdx >= 0) return exactIdx;
    }
    return -1;
  }

  function handleExecuteCopilotActions(actions: CopilotAction[]): number {
    if (!Array.isArray(actions) || actions.length === 0) return 0;

    const mutatesUniverse = actions.some(
      (a) =>
        a.type === 'create_planets' ||
        a.type === 'add_subsphere' ||
        a.type === 'rename_pole' ||
        a.type === 'delete_pole' ||
        a.type === 'set_compta_mode' ||
        a.type === 'open_compta'
    );

    if (mutatesUniverse) {
      pushUndoSnapshot();
    }

    const next = cloneProject(projectDataRef.current);
    let nextSelection: SelectionState | null = null;
    let applied = 0;

    for (const action of actions) {
      if (action.type === 'create_planets' && Array.isArray(action.planets)) {
        const startIdx = next.poles.length;
        let created = 0;
        for (const item of action.planets) {
          const cleanName = String(item?.name || '').trim();
          if (!cleanName) continue;
          const idxNum = String(next.poles.length + 1).padStart(2, '0');
          const formattedName = /^\d{2}\./.test(cleanName)
            ? cleanName
            : `${idxNum}. ${cleanName}`;
          const subNames = Array.isArray(item.subSpheres)
            ? item.subSpheres.map((s) => String(s).trim()).filter(Boolean)
            : [];
          next.poles.push({
            id: `p_ai_${Date.now()}_${next.poles.length}`,
            name: formattedName,
            role: String(item.role || cleanName).trim(),
            subSpheres: subNames.map((subName, sIdx) => ({
              id: `sub_ai_${Date.now()}_${next.poles.length}_${sIdx}`,
              name: subName,
              keywords: subName
                .toLowerCase()
                .split(/\s+/)
                .filter((w) => w.length > 2),
              source: 'Copilot IA',
              url: '',
              status: 'empty',
              file: '',
              rawContent: '',
              audit: null,
            })),
          });
          created += 1;
        }
        if (created > 0) {
          nextSelection = { type: 'pole', poleIdx: startIdx, subIdx: -1 };
          applied += 1;
        }
      } else if (action.type === 'add_subsphere' && action.name?.trim()) {
        let targetIdx = resolvePoleIndexByRef(
          next.poles,
          action.poleIndex,
          action.poleName
        );
        if (targetIdx < 0) {
          targetIdx =
            selection.poleIdx >= 0 && selection.poleIdx < next.poles.length
              ? selection.poleIdx
              : 0;
        }
        if (next.poles.length === 0) {
          next.poles.push({
            id: `p_ai_${Date.now()}`,
            name: '01. Core',
            role: action.poleName || action.name.trim(),
            subSpheres: [],
          });
          targetIdx = 0;
        }
        const label = action.name.trim();
        next.poles[targetIdx].subSpheres.push({
          id: `sub_ai_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: label,
          description: action.description?.trim() || undefined,
          keywords:
            Array.isArray(action.keywords) && action.keywords.length > 0
              ? action.keywords
              : label
                  .toLowerCase()
                  .split(/\s+/)
                  .filter((w) => w.length > 2),
          source: 'Copilot IA',
          url: '',
          status: 'empty',
          file: '',
          rawContent: '',
          audit: null,
        });
        nextSelection = {
          type: 'sub',
          poleIdx: targetIdx,
          subIdx: next.poles[targetIdx].subSpheres.length - 1,
        };
        applied += 1;
      } else if (action.type === 'rename_pole' && action.newName?.trim()) {
        let targetIdx = resolvePoleIndexByRef(
          next.poles,
          action.poleIndex,
          action.targetName
        );
        if (targetIdx < 0 && selection.poleIdx >= 0) {
          targetIdx = selection.poleIdx;
        }
        if (targetIdx >= 0 && next.poles[targetIdx]) {
          next.poles[targetIdx].name = action.newName.trim();
          if (action.newRole?.trim()) {
            next.poles[targetIdx].role = action.newRole.trim();
          }
          applied += 1;
        }
      } else if (action.type === 'delete_pole') {
        const targetIdx = resolvePoleIndexByRef(
          next.poles,
          action.poleIndex,
          action.targetName
        );
        if (targetIdx >= 0 && next.poles[targetIdx]) {
          next.poles.splice(targetIdx, 1);
          nextSelection = { type: 'control', poleIdx: -1, subIdx: -1 };
          applied += 1;
        }
      } else if (action.type === 'set_compta_mode') {
        next.isComptaMode = Boolean(action.enabled);
        if (action.enabled) {
          next.isStudyMode = false;
          if (action.openStudio) {
            setComptaTab('pnl');
            setIsComptaOpen(true);
          }
        } else {
          setIsComptaOpen(false);
        }
        applied += 1;
      } else if (action.type === 'open_compta') {
        next.isComptaMode = true;
        next.isStudyMode = false;
        setComptaTab(action.tab || 'pnl');
        setIsComptaOpen(true);
        applied += 1;
      } else if (action.type === 'set_view_mode') {
        const use3d = action.mode === '3d';
        setScene3dEnabled(use3d);
        setVisualMode(use3d ? 'visual' : 'simple');
        setIsWorkspaceOpen(false);
        applied += 1;
      } else if (action.type === 'select_pole') {
        const targetIdx = resolvePoleIndexByRef(
          next.poles,
          action.poleIndex,
          action.poleName
        );
        if (targetIdx >= 0) {
          nextSelection = { type: 'pole', poleIdx: targetIdx, subIdx: -1 };
          setIsWorkspaceOpen(false);
          applied += 1;
        } else if (action.poleIndex === -1) {
          nextSelection = { type: 'control', poleIdx: -1, subIdx: -1 };
          setIsWorkspaceOpen(false);
          applied += 1;
        }
      }
    }

    if (mutatesUniverse) {
      setProjectData(next);
    }
    if (nextSelection) {
      setSelection(nextSelection);
    }
    if (applied > 0) {
      triggerBeam(0x38bdf8);
      showToast(t('copilot.actionApplied'));
    }
    return applied;
  }

  function handleUpdateComptaField<K extends keyof ComptaState>(
    key: K,
    value: ComptaState[K]
  ) {
    setComptaState((prev) => ({ ...prev, [key]: value }));
  }

  function handleBulkUpdateCompta(patch: Partial<ComptaState>) {
    setComptaState((prev) => ({ ...prev, ...patch }));
  }

  function handleInjectComptaToProject() {
    pushUndoSnapshot();
    const caTotal = comptaState.salesGoods + comptaState.salesServices;
    const ebe =
      caTotal -
      comptaState.costGoods -
      comptaState.externalCharges -
      comptaState.taxesDuties -
      comptaState.payrollTotal;
    const netResult =
      (ebe - comptaState.depreciation + comptaState.financialNet) *
      (1 - comptaState.corpTaxRate / 100);
    const summaryText = `${comptaState.companyName} (${comptaState.fiscalYear}) : CA = ${fmtMoney(caTotal, comptaState.currency)}, EBE = ${fmtMoney(ebe, comptaState.currency)}, Net = ${fmtMoney(netResult, comptaState.currency)}.`;

    const localizedPoleName =
      lang === 'en'
        ? '01. Financial Statements'
        : lang === 'zh'
          ? '01. 财务报表'
          : '01. États Financiers';
    const localizedPoleRole =
      lang === 'en'
        ? 'P&L, Balance Sheet & Ratios'
        : lang === 'zh'
          ? '损益表、资产负债表与财务比率'
          : 'SIG, Bilan & Ratios';
    const localizedSubName =
      lang === 'en'
        ? `Financial Statements ${comptaState.fiscalYear}`
        : lang === 'zh'
          ? `财务报表 ${comptaState.fiscalYear}`
          : `États Comptables ${comptaState.fiscalYear}`;

    setProjectData((prev) => {
      const next = cloneProject(prev);
      let targetPole =
        next.poles.find((p) => p.id === 'etats' || p.id === 'data') ||
        next.poles[0];
      if (!targetPole) {
        targetPole = {
          id: 'etats',
          name: localizedPoleName,
          role: localizedPoleRole,
          subSpheres: [
            {
              id: `compta_${Date.now()}`,
              name: localizedSubName,
              keywords: ['ca', 'ebe', 'resultat'],
              source: 'COMPTA OS',
              url: '',
              status: 'verified',
              file: `Etats_Comptables_${comptaState.fiscalYear}.pdf`,
              rawContent: summaryText,
              audit: {
                passed: true,
                rows: 12,
                chars: summaryText.length,
                issues: [],
              },
              comptaAction: 'pnl',
            },
          ],
        };
        next.poles.push(targetPole);
      } else if (targetPole.subSpheres[0]) {
        targetPole.subSpheres[0].status = 'verified';
        targetPole.subSpheres[0].file = `Etats_Comptables_${comptaState.fiscalYear}.pdf`;
        targetPole.subSpheres[0].rawContent = summaryText;
        targetPole.subSpheres[0].audit = {
          passed: true,
          rows: 12,
          chars: summaryText.length,
          issues: [],
        };
      }
      return next;
    });

    setIsComptaOpen(false);
    triggerBeam(0x34d399);
    showToast(t('toast.comptaSynced'));
  }

  async function handleFileAudit(
    e: ChangeEvent<HTMLInputElement>,
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const path = subPath && subPath.length > 0 ? subPath : [subIdx];
    showToast(t('toast.extracting', { name: file.name }));

    try {
      const content = await extractTextFromAnyFile(file);
      const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const rows = Math.max(1, lines.length - 1);
      const isRichDoc = /\.(pdf|docx|pptx|ppt|pages|xlsx|xls|md|txt|json)$/i.test(file.name);
      const sample = (file.name + ' ' + content.slice(0, 1500)).toLowerCase();

      pushUndoSnapshot();
      let passed = false;
      setProjectData((prev) => {
        const next = cloneProject(prev);
        const sub = getSubSphereAtPath(next.poles, poleIdx, path);
        if (!sub) return prev;
        const match =
          sub.keywords.length === 0 ||
          sub.keywords.some((k) => sample.includes(k)) ||
          isRichDoc;
        const issues: string[] = [];
        if (content.trim().length < 15) {
          issues.push('< 15 chars');
        }
        if (!match) {
          issues.push(sub.keywords.join(', '));
        }
        passed = issues.length === 0;
        sub.file = file.name;
        sub.rawContent = content;
        sub.audit = {
          passed,
          rows,
          chars: content.length,
          issues,
        };
        sub.status = passed ? 'verified' : 'warning';
        return next;
      });

      triggerBeam(passed ? 0x34d399 : 0xfbbf24);
      showToast(
        passed
          ? t('toast.audited', { name: file.name })
          : t('toast.auditWarning', { name: file.name })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      showToast(msg);
    }
  }

  function handleForceApprove(
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) {
    const path = subPath && subPath.length > 0 ? subPath : [subIdx];
    pushUndoSnapshot();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      const sub = getSubSphereAtPath(next.poles, poleIdx, path);
      if (sub) {
        sub.status = 'verified';
        if (sub.audit) {
          sub.audit.passed = true;
          sub.audit.issues = [];
        }
      }
      return next;
    });
    triggerBeam(0x34d399);
    showToast(t('toast.forceApproved'));
  }

  async function handleQuickCreateFolder(params: {
    kind: 'sub' | 'standard' | 'study' | 'compta' | 'ai';
    name: string;
  }) {
    const clean = params.name.trim();
    if (!clean) return;

    if (params.kind === 'sub') {
      const targetPole = selection.poleIdx >= 0 ? selection.poleIdx : 0;
      const parentSubPath =
        selection.type === 'sub' ? resolveSubPath(selection) : undefined;
      handleAddSubSphere(targetPole, clean, parentSubPath);
      setIsNewFolderModalOpen(false);
      return;
    }

    if (params.kind === 'study') {
      const studyProj = await createStudyProject(clean, [], clean, lang);
      handleLaunchGenerated(
        studyProj,
        t('toast.studyLaunched', { subject: clean })
      );
      setIsNewFolderModalOpen(false);
      return;
    }

    if (params.kind === 'compta') {
      const chosen = cloneProject(PRESETS.compta);
      chosen.isStudyMode = false;
      chosen.title = clean;
      undoStackRef.current = [];
      setUndoCount(0);
      setBaseSnapshot(cloneProject(chosen));
      setProjectData(chosen);
      setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
      setIsWorkspaceOpen(false);
      setStudioLink(null);
      setIsModified(false);
      setIsPortalOpen(false);
      setComptaTab('pnl');
      setIsComptaOpen(true);
      setIsNewFolderModalOpen(false);
      showToast(t('toast.archLoaded', { title: clean }));
      return;
    }

    if (params.kind === 'ai') {
      const res = await generateAiPlanetFromPrompt(clean, 'react', lang);
      setEditingCustomPoleIdx(null);
      setEditingCustomSubPath(null);
      handleDeployCustomModule(res.module, null);
      setIsNewFolderModalOpen(false);
      return;
    }

    // Standard folder / sphere
    if (projectData.isStudyMode) {
      const fresh = cloneProject(EMPTY_MAESTRO_PROJECT);
      fresh.title = clean;
      fresh.isStudyMode = false;
      fresh.isComptaMode = false;
      fresh.poles = [
        {
          id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `01. ${clean}`,
          role: clean,
          subSpheres: [],
        },
      ];
      handleLaunchGenerated(fresh, t('toast.planetCreated', { name: clean }));
      setSelection({ type: 'pole', poleIdx: 0, subIdx: -1 });
    } else {
      handleAddPlanet(clean);
    }
    setIsNewFolderModalOpen(false);
  }

  function handleResetToBase() {
    pushUndoSnapshot();
    setProjectData(cloneProject(baseSnapshot));
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setIsModified(false);
    showToast(t('toast.planRestored'));
  }

  function handleCenterOnCore() {
    setIsWorkspaceOpen(false);
    setIsPortalOpen(false);
    setIsComptaOpen(false);
    setIsVisualMenuOpen(false);
    setIsToolsMenuOpen(false);
    if (!scene3dEnabled) {
      setScene3dEnabled(true);
    }
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setCenterSignal((n) => n + 1);
    triggerBeam(THEMES[themeKey].hex);
    showToast(t('toast.centeredCore'));
  }

  function handleGalaxyRecenter() {
    setIsWorkspaceOpen(false);
    setIsPortalOpen(false);
    setIsComptaOpen(false);
    setIsVisualMenuOpen(false);
    setIsToolsMenuOpen(false);
    if (!scene3dEnabled) {
      setScene3dEnabled(true);
    }
    setGalaxyFitSignal((n) => n + 1);
    triggerBeam(THEMES[themeKey].hex);
    showToast(t('toast.galaxyCentered'));
  }

  let breadcrumb = t('header.controlCenter');
  if (selection.type === 'pole' && projectData.poles[selection.poleIdx]) {
    const p = projectData.poles[selection.poleIdx];
    breadcrumb =
      p.id === 'livrable' ? t('header.livrableExternal') : p.name.toUpperCase();
  } else if (selection.type === 'sub' && projectData.poles[selection.poleIdx]) {
    const p = projectData.poles[selection.poleIdx];
    const path = resolveSubPath(selection);
    const s = getSubSphereAtPath(projectData.poles, selection.poleIdx, path);
    if (s) {
      breadcrumb = `${p.name.toUpperCase()} / ${s.name.toUpperCase()}`;
    }
  }

  const externalStudioHref = studioLink?.path || '/studio-document';

  const activeAiShortText =
    activeAiBadge.tier === 'algorithmic'
      ? lang === 'en'
        ? 'AI : Free'
        : lang === 'zh'
          ? 'AI : 免费'
          : 'IA : Gratuite'
      : activeAiBadge.tier === 'webllm'
        ? lang === 'fr'
          ? 'IA : WebGPU'
          : 'AI : WebGPU'
        : activeAiBadge.tier === 'ollama'
          ? lang === 'fr'
            ? 'IA : Ollama'
            : 'AI : Ollama'
          : activeAiBadge.tier === 'lmstudio'
            ? lang === 'fr'
              ? 'IA : LM Studio'
              : 'AI : LM Studio'
            : activeAiBadge.badgeText;

  const selectedFolderForNewModal =
    !projectData.isStudyMode && selection.poleIdx >= 0 && projectData.poles[selection.poleIdx]
      ? selection.type === 'sub'
        ? getSubSphereAtPath(
            projectData.poles,
            selection.poleIdx,
            resolveSubPath(selection)
          )?.name || projectData.poles[selection.poleIdx].name
        : projectData.poles[selection.poleIdx].name
      : null;

  return (
    <div
      className={`maestro-surface-canvas relative w-screen h-screen overflow-hidden bg-[#020307] text-[#F5F7FF] select-none transition-colors ${
        !effectsEnabled ? 'maestro-simple-mode' : ''
      }`}
    >
      {/* Subtle architectural corner marks */}
      <div className="fixed top-3.5 left-3.5 w-4 h-4 border-t border-l border-white/25 pointer-events-none z-40" />
      <div className="fixed top-3.5 right-3.5 w-4 h-4 border-t border-r border-white/25 pointer-events-none z-40" />
      <div className="fixed bottom-3.5 left-3.5 w-4 h-4 border-b border-l border-white/25 pointer-events-none z-40" />
      <div className="fixed bottom-3.5 right-3.5 w-4 h-4 border-b border-r border-white/25 pointer-events-none z-40" />

      {/* Live 60fps Interactive Galaxy Backdrop behind modules & ClassicView */}
      {isGateUnlocked && (isWorkspaceOpen || viewMode === 'classic') && (
        <InteractiveGalaxy
          effectsEnabled={effectsEnabled}
          intensity="workspace"
        />
      )}

      {/* 3D Astral Universe */}
      <Universe3D
        projectData={projectData}
        selection={selection}
        viewMode={viewMode}
        lang={lang}
        themeKey={themeKey}
        appearanceMode={appearanceMode}
        povEnabled={povEnabled}
        effectsEnabled={effectsEnabled}
        isAiActive={isCopilotOpen}
        isWorkspaceOpen={isWorkspaceOpen}
        scanPulseSignal={scanPulseSignal}
        centerSignal={centerSignal}
        galaxyFitSignal={galaxyFitSignal}
        onSelect={handleSelect}
        onSphereOpen={handleSphereOpen}
      />

      {/* Classic Editorial View */}
      {viewMode === 'classic' && !isWorkspaceOpen && (
        <ClassicView
          projectData={projectData}
          selection={selection}
          canUndo={undoCount > 0}
          onUndo={handleUndo}
          onSelect={handleSelect}
          onOpenModule={handleSphereOpen}
          onRenamePole={handleEditPole}
          onDeletePole={handleDeletePole}
          onEditSubSphere={handleEditSubSphere}
          onDeleteSubSphere={handleDeleteSubSphere}
        />
      )}

      {/* Fullscreen Module Workspace (#module-workspace-view) */}
      {isWorkspaceOpen && (
        <ModuleWorkspaceView
          projectData={projectData}
          selection={selection}
          externalStudioHref={externalStudioHref}
          isTranslatingStudy={isTranslatingStudy}
          appearanceMode={appearanceMode}
          onToggleAppearance={toggleAppearanceMode}
          onSelect={handleSelect}
          onBackTo3d={handleBackTo3d}
          onUpdateStudyData={handleUpdateStudyData}
          onEditCustomModule={(pIdx, sPath) => handleOpenCodeStudio(pIdx, sPath)}
          onFileAudit={(e, pIdx, sIdx, sPath) =>
            void handleFileAudit(e, pIdx, sIdx, sPath)
          }
          onForceApprove={handleForceApprove}
          onOpenCompta={(tab) => {
            setComptaTab(tab);
            setIsComptaOpen(true);
          }}
          onSyncStudioLink={() => void syncExternalStudioLink(false)}
          onExportPptx={() => void handleExportPptx()}
          onOpenAiConnectors={() => openConnectorsModal('ai')}
          onSdkAddSphere={handleSdkAddSphere}
          onSdkSetTheme={handleSdkSetTheme}
        />
      )}

      {/* Clean 3-Zone Fixed Top Header (h-16 / 64px, z-40, zero overflow) */}
      <header
        className={`fixed top-0 inset-x-0 z-40 h-16 flex items-center justify-between px-4 xl:px-6 pointer-events-none gap-2 sm:gap-3 transition-colors ${
          isWorkspaceOpen || viewMode === 'classic'
            ? 'bg-[#020307]/75 backdrop-blur-xl border-b border-white/[0.08]'
            : ''
        }`}
      >
        {/* ZONE GAUCHE : Logo MAESTRO OS + + Nouveau Dossier */}
        <div className="flex items-center gap-2.5 pointer-events-auto shrink-0 min-w-0">
          <div className="bg-[#000000]/95 border border-white/[0.08] rounded-xl pl-1.5 pr-3 py-1 flex items-center gap-2 shadow-lg shrink-0">
            <MaestroLogo
              size="sm"
              variant="compact"
              effectsEnabled={effectsEnabled}
              onLogoClick={returnToSplashGate}
              clickTitle={t('splash.backTooltip')}
              className="border-transparent hover:opacity-90 shrink-0"
            />
            <span className="text-zinc-700 hidden xl:inline">/</span>
            <span className="font-mono-tabular text-[11px] text-zinc-400 max-w-[130px] truncate hidden xl:inline">
              {breadcrumb}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsToolsMenuOpen(false);
              setIsVisualMenuOpen(false);
              setIsNewFolderModalOpen(true);
            }}
            className="theme-btn-primary inline-flex items-center gap-1.5 font-mono-tabular px-3 py-2 rounded-xl text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 shadow-lg hover:opacity-90 transition-opacity"
          >
            <FolderPlus className="w-3.5 h-3.5 shrink-0" />
            <span>{t('header.newFolderBtn')}</span>
          </button>
        </div>

        {/* ZONE CENTRE : Sélecteur mode visuel */}
        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          <div ref={visualMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={isVisualMenuOpen}
              title={t('header.visualModeTitle')}
              onClick={() => {
                setIsToolsMenuOpen(false);
                setIsVisualMenuOpen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 font-mono-tabular px-3 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shadow-lg transition-all ${
                visualMode === 'visual'
                  ? 'theme-pill-active'
                  : 'bg-[#07080d]/95 border-white/[0.08] text-zinc-200 hover:border-[var(--theme-border)]'
              }`}
            >
              {visualMode === 'simple' && !scene3dEnabled && !effectsEnabled ? (
                <MaestroVisualCleanIcon size={14} className="shrink-0" />
              ) : (
                <MaestroVisualRichIcon size={14} className="shrink-0" />
              )}
              <span>
                {visualMode === 'simple' && !scene3dEnabled && !effectsEnabled
                  ? t('header.visualModeSimple')
                  : t('header.visualModeFull')}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  isVisualMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isVisualMenuOpen && (
              <div className="absolute left-0 top-[calc(100%+8px)] w-[278px] rounded-2xl bg-[#05070E]/94 backdrop-blur-xl border border-white/10 p-2.5 shadow-2xl z-60 space-y-2">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectVisualPreset('visual')}
                    className={`w-full text-left px-3 py-2 rounded-xl border cursor-pointer transition-all ${
                      visualMode === 'visual' && scene3dEnabled && povEnabled && effectsEnabled
                        ? 'theme-pill-active'
                        : 'border-white/[0.08] bg-white/[0.02] text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-mono-tabular text-[11px] font-semibold">
                      <MaestroVisualRichIcon size={14} className="shrink-0" />
                      <span>{t('header.visualModeFull')}</span>
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      {t('header.visualModeFullDesc')}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectVisualPreset('simple')}
                    className={`w-full text-left px-3 py-2 rounded-xl border cursor-pointer transition-all ${
                      visualMode === 'simple' && !scene3dEnabled && !povEnabled && !effectsEnabled
                        ? 'theme-pill-active'
                        : 'border-white/[0.08] bg-white/[0.02] text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-mono-tabular text-[11px] font-semibold">
                      <MaestroVisualCleanIcon size={14} className="shrink-0" />
                      <span>{t('header.visualModeSimple')}</span>
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      {t('header.visualModeSimpleDesc')}
                    </div>
                  </button>
                </div>

                <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                  <div className="font-mono-tabular text-[9px] uppercase tracking-wider text-zinc-500 px-1">
                    {t('header.visualFineTitle')}
                  </div>

                  <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.04] cursor-pointer text-xs text-zinc-200">
                    <span>{t('header.visualOpt3d')}</span>
                    <input
                      type="checkbox"
                      checked={scene3dEnabled}
                      onChange={handleToggleScene3d}
                      className="accent-[var(--theme-main)] w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.04] cursor-pointer text-xs text-zinc-200">
                    <span>{t('header.visualOptPov')}</span>
                    <input
                      type="checkbox"
                      checked={povEnabled}
                      onChange={handleTogglePov}
                      className="accent-[var(--theme-main)] w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.04] cursor-pointer text-xs text-zinc-200">
                    <span>{t('header.visualOptEffects')}</span>
                    <input
                      type="checkbox"
                      checked={effectsEnabled}
                      onChange={handleToggleEffects}
                      className="accent-[var(--theme-main)] w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ZONE DROITE : Menu unique Outils (regroupe langue, thèmes, ambiance et outils avancés) */}
        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          <div ref={toolsMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={isToolsMenuOpen}
              onClick={() => {
                setIsVisualMenuOpen(false);
                setIsToolsMenuOpen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 font-mono-tabular px-3 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all ${
                isToolsMenuOpen
                  ? 'theme-pill-active'
                  : 'border-white/[0.08] text-zinc-100 bg-[#07080d]/95 hover:bg-white/12 hover:border-[var(--theme-border)]'
              }`}
            >
              <MaestroSettingsIcon size={14} className="shrink-0" />
              <span>{t('header.toolsBtn')}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  isToolsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isToolsMenuOpen && (
              <div className="maestro-surface-card absolute right-0 top-[calc(100%+8px)] w-[308px] rounded-2xl bg-[#05070E]/94 backdrop-blur-xl border border-white/10 p-3 shadow-2xl z-60 space-y-2.5">
                {/* Language Switcher FR | EN | 中文 */}
                <div
                  role="group"
                  aria-label="Language"
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl border border-white/[0.08] bg-white/[0.03]"
                >
                  {(
                    [
                      { code: 'fr', label: 'FR' },
                      { code: 'en', label: 'EN' },
                      { code: 'zh', label: '中文' },
                    ] as Array<{ code: LangCode; label: string }>
                  ).map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleChangeLanguage(item.code)}
                      className={`font-mono-tabular px-2 py-1.5 rounded-lg text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                        lang === item.code
                          ? 'theme-btn-primary'
                          : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* 4 Pastilles de thèmes visuels sur une seule ligne */}
                <div className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                  <span className="font-mono-tabular text-[11px] text-zinc-300">
                    {t('header.toolsThemes')}
                  </span>
                  <div role="group" aria-label={t('header.toolsThemes')} className="flex items-center gap-2.5">
                    {(['white', 'red', 'green', 'purple'] as AppThemeKey[]).map((key) => {
                      const th = THEMES[key];
                      const isActive = themeKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          title={t(`theme.${key}`)}
                          aria-label={t(`theme.${key}`)}
                          onClick={() => setAppTheme(key, true)}
                          style={{
                            backgroundColor: th.dotColor,
                            boxShadow: isActive
                              ? `0 0 10px ${th.dotColor}, 0 0 0 2px #131822, 0 0 0 3.5px ${th.dotColor}`
                              : `0 0 5px ${th.glow}`,
                          }}
                          className={`w-3 h-3 rounded-full cursor-pointer transition-transform ${
                            isActive ? 'scale-110' : 'opacity-75 hover:opacity-100 hover:scale-110'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Cosmic Night / Golden Hour Sunset ambience toggle */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-white/[0.08] bg-white/[0.03]">
                  <button
                    type="button"
                    onClick={() => setAppearanceAmbience('night')}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                      appearanceMode === 'night'
                        ? 'theme-btn-primary font-semibold'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <MaestroThemeNightIcon size={14} className="shrink-0" />
                    <span>{t('appearance.nightShort')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAppearanceAmbience('sunset')}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                      appearanceMode === 'sunset'
                        ? 'theme-btn-primary font-semibold'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <MaestroThemeSunsetIcon size={14} className="shrink-0" />
                    <span>{t('appearance.sunsetShort')}</span>
                  </button>
                </div>

                {/* Core system tools (zero duplicates) */}
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      handleOpenCodeStudio();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-100 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MaestroCodeIcon size={14} className="text-emerald-400 shrink-0" />
                      <span>{t('header.toolsTerminal')}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      openConnectorsModal('drive');
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-100 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MaestroConnectorsIcon size={14} className="text-sky-400 shrink-0" />
                      <span>{t('header.toolsDrive')}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      openConnectorsModal('ai');
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-100 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <MaestroStatsIcon size={14} className="text-[#C7D2E6] shrink-0" />
                      <span className="truncate">{t('connectors.tabAi')}</span>
                    </span>
                    <span className="font-mono-tabular text-[10px] text-zinc-400 truncate max-w-[110px]">
                      {activeAiShortText}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setIsBuildsModalOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-100 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MaestroBuildsIcon size={14} className="text-purple-300 shrink-0" />
                      <span>{t('header.toolsBuilds')}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setIsBridgeOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-100 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MaestroBridgeIcon size={14} className="text-sky-400 shrink-0" />
                      <span>{t('header.toolsBridge')}</span>
                    </span>
                    {bridgeSnapshot.peers.length > 0 && (
                      <span className="font-mono-tabular text-[10px] text-sky-300">
                        {bridgeSnapshot.peers.length}
                      </span>
                    )}
                  </button>
                </div>

                {/* Secondary Workspace Actions & Orchestra Suite */}
                <div className="pt-2 border-t border-white/[0.08] space-y-1">
                  {!projectData.isStudyMode && projectData.isComptaMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        setComptaTab('pnl');
                        setIsComptaOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-emerald-300 hover:bg-emerald-400/10 cursor-pointer transition-colors"
                    >
                      <MaestroComptaIcon size={14} className="shrink-0" />
                      <span>{t('header.comptaBtn')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setIsAiConsoleOpen((prev) => !prev);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <MaestroSparkIcon size={14} className="text-emerald-400 shrink-0" />
                    <span>{t('console.title')}</span>
                  </button>

                  <a
                    href={externalStudioHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      void syncExternalStudioLink(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/[0.07] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ArrowUpRight className="w-3.5 h-3.5 theme-accent-text shrink-0" />
                      <span>{t('header.studioDocBtn')}</span>
                    </span>
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setIsPortalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <MaestroPortalIcon size={14} className="text-zinc-300 shrink-0" />
                    <span>{t('header.toolsPortal')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      openTutorialModal('start');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#F5F7FF] hover:bg-white/[0.08] cursor-pointer transition-colors"
                  >
                    <MaestroTutorialIcon size={14} className="text-[#C7D2E6] shrink-0" />
                    <span>{t('landingGate.tutorialBtn')}</span>
                  </button>

                  <a
                    href={PARTITION_STUDIO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsToolsMenuOpen(false)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-[#F5F7FF] hover:bg-white/[0.08] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MaestroPartitionIcon size={14} className="text-[#C7D2E6] shrink-0" />
                      <span>{t('landingGate.partitionLink')}</span>
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-zinc-400 shrink-0" />
                  </a>

                  {isModified && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handleResetToBase();
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-amber-300 border border-amber-400/30 bg-amber-400/10 hover:bg-amber-400/20 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{t('header.resetShort')}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-70 px-4 py-2 rounded-lg bg-[#090a10] border border-white/30 font-mono-tabular text-xs text-white shadow-xl pointer-events-none">
          {toastMsg}
        </div>
      )}

      {/* Collapsible Folder Directory Explorer (hidden when fullscreen workspace or Copilot drawer occupies left rail) */}
      {!isWorkspaceOpen && !isCopilotOpen && (
        <FolderDirectoryDrawer
          isOpen={isDirectoryOpen}
          projectData={projectData}
          selection={selection}
          onToggleOpen={(open) => {
            setIsDirectoryOpen(open);
            if (open) setIsCopilotOpen(false);
          }}
          onSelect={handleSelect}
          onOpenFullscreen={handleSphereOpen}
          onOpenNewFolderModal={() => setIsNewFolderModalOpen(true)}
          onAddSubSphere={handleAddSubSphere}
          onRenamePole={handleEditPole}
          onDeletePole={handleDeletePole}
          onEditSubSphere={handleEditSubSphere}
          onDeleteSubSphere={handleDeleteSubSphere}
        />
      )}

      {/* Sculptural Floating Mozart AI Companion Trigger */}
      {!isWorkspaceOpen && !isCopilotOpen && !isDirectoryOpen && (
        <button
          type="button"
          onClick={() => {
            setIsDirectoryOpen(false);
            setIsCopilotOpen(true);
          }}
          title={t('mozart.openTooltip')}
          aria-label="Mozart"
          className="fixed left-4 bottom-[76px] z-25 inline-flex items-center gap-2.5 pl-2 pr-3.5 py-2 rounded-2xl bg-[#05070E]/90 hover:bg-[#0B0F1B] border border-white/10 hover:border-white/25 backdrop-blur-xl shadow-2xl cursor-pointer transition-all duration-200 group"
        >
          <MozartAvatar size="sm" />
          <div className="flex flex-col items-start leading-tight">
            <span className="text-xs font-semibold text-[#F5F7FF] group-hover:text-white">
              Mozart
            </span>
            <span className="font-mono-tabular text-[9px] text-[#C7D2E6]">
              {activeAiShortText}
            </span>
          </div>
        </button>
      )}

      {/* AI Copilot Drawer (Mozart) */}
      <CopilotDrawer
        isOpen={isCopilotOpen}
        themeKey={themeKey}
        projectData={projectData}
        comptaState={comptaState}
        selection={selection}
        onExecuteActions={handleExecuteCopilotActions}
        onOpenAiConnectors={() => openConnectorsModal('ai')}
        onClose={() => setIsCopilotOpen(false)}
      />

      {/* Right Inspector (hidden when fullscreen workspace is active) */}
      {!isWorkspaceOpen && (
        <InspectorPanel
          projectData={projectData}
          selection={selection}
          studioLink={studioLink}
          isSyncingStudioLink={isSyncingStudioLink}
          canUndo={undoCount > 0}
          onUndo={handleUndo}
          onSelect={handleSelect}
          onOpenFullscreen={handleSphereOpen}
          onOpenCompta={(tab) => {
            setComptaTab(tab);
            setIsComptaOpen(true);
          }}
          onOpenPortal={() => setIsPortalOpen(true)}
          onOpenCodeStudio={handleOpenCodeStudio}
          onAddPlanet={handleAddPlanet}
          onAddSubSphere={handleAddSubSphere}
          onRenamePole={handleEditPole}
          onDeletePole={handleDeletePole}
          onEditSubSphere={handleEditSubSphere}
          onDeleteSubSphere={handleDeleteSubSphere}
          onFileAudit={(e, pIdx, sIdx, sPath) =>
            void handleFileAudit(e, pIdx, sIdx, sPath)
          }
          onForceApprove={handleForceApprove}
          onAddEdge={handleAddSpatialEdge}
          onDeleteEdge={handleDeleteSpatialEdge}
          onSyncStudioLink={(copy) => void syncExternalStudioLink(copy)}
          onExportPptx={() => void handleExportPptx()}
          onExportJson={handleExportJson}
          onImportJsonFile={(e) => void handleImportJsonFile(e)}
        />
      )}

      {/* Bottom Pole Navigation & 3D Orbital Quick Control */}
      {!isWorkspaceOpen && (
        <div className="fixed bottom-4 left-5 right-[386px] xl:right-[426px] 2xl:right-[456px] z-10 flex items-center gap-2 pointer-events-none">
          <nav
            aria-label={t('nav.aria')}
            className="pointer-events-auto flex items-center gap-1 p-1.5 rounded-xl bg-[#07080d]/92 border border-white/10 overflow-x-auto max-w-full shadow-lg"
          >
            <button
              type="button"
              onClick={() => handleSelect('control', -1, -1)}
              className={`nav-tab font-mono-tabular px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap shrink-0 cursor-pointer border border-transparent transition-all ${
                selection.type === 'control'
                  ? 'active font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t('nav.control')}
            </button>
            {projectData.poles.map((p, idx) => (
              <button
                type="button"
                key={p.id}
                onClick={() => handleSelect('pole', idx, -1)}
                className={`nav-tab font-mono-tabular px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap shrink-0 cursor-pointer border border-transparent transition-all ${
                  selection.poleIdx === idx
                    ? 'active font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {p.name.toUpperCase()}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={handleGalaxyRecenter}
            title={t('galaxy.recenterTooltip')}
            aria-label={t('galaxy.recenterBtn')}
            className="pointer-events-auto inline-flex items-center gap-1.5 font-mono-tabular px-3 py-2 rounded-xl text-[11px] font-medium bg-[#07080d]/92 border border-white/[0.08] text-zinc-100 hover:bg-white/10 hover:border-[var(--theme-border)] cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all"
          >
            <MaestroRecenterIcon size={14} className="theme-accent-text shrink-0" />
            <span className="hidden lg:inline">{t('galaxy.recenterBtn')}</span>
          </button>
        </div>
      )}

      {/* Landing Portal */}
      <LandingPortal
        isOpen={isPortalOpen}
        isComptaMode={projectData.isComptaMode}
        themeKey={themeKey}
        effectsEnabled={effectsEnabled}
        onSelectTheme={setAppTheme}
        onDismiss={() => setIsPortalOpen(false)}
        onLogoClick={returnToSplashGate}
        onStartMaestroNu={handleStartMaestroNu}
        onLoadPreset={handleLoadPreset}
        onLaunchGenerated={handleLaunchGenerated}
        onOpenComptaDirect={handleOpenComptaDirect}
        onToggleComptaMode={handleToggleComptaMode}
        onImportJsonFile={(e) => void handleImportJsonFile(e)}
        onOpenCodeStudio={(opts) => handleOpenCodeStudio(undefined, undefined, opts)}
        onOpenCloudConnectors={() => openConnectorsModal('drive')}
      />

      {/* Accounting & Payroll Studio Modal (strictly isolated from Study Mode) */}
      {!projectData.isStudyMode && projectData.isComptaMode && (
        <ComptaStudioModal
          isOpen={isComptaOpen}
          activeTab={comptaTab}
          comptaState={comptaState}
          onChangeTab={setComptaTab}
          onUpdateField={handleUpdateComptaField}
          onBulkUpdate={handleBulkUpdateCompta}
          onInjectToProject={handleInjectComptaToProject}
          onToast={showToast}
          onClose={() => setIsComptaOpen(false)}
        />
      )}

      {/* Minimalist macOS Terminal Modal (Local client-side MaestroSDK execution) */}
      <CodeStudioModal
        isOpen={isCodeStudioOpen}
        projectData={projectData}
        sdk={hostMaestroSdk}
        initialSnippet={terminalInitialSnippet}
        onResetLocal={handleTerminalResetLocal}
        onExportLocal={handleTerminalExportLocal}
        onClose={() => {
          setIsCodeStudioOpen(false);
          setTerminalInitialSnippet(null);
          setEditingCustomPoleIdx(null);
          setEditingCustomSubPath(null);
        }}
      />

      {/* No-Code AI Planet Creator Modal (strictly separated from Terminal) */}
      <AiPlanetCreatorModal
        isOpen={isAiPlanetModalOpen}
        lang={lang}
        targetPoleIdx={aiPlanetTargetPoleIdx}
        onClose={() => {
          setIsAiPlanetModalOpen(false);
          setAiPlanetTargetPoleIdx(null);
          setEditingCustomPoleIdx(null);
          setEditingCustomSubPath(null);
        }}
        onDeploy={(mod, editIdx) => handleDeployCustomModule(mod, editIdx)}
        onError={showToast}
      />

      {/* Cloud Connectors & Universal Multi-AI Modal */}
      <CloudConnectorsModal
        isOpen={isConnectorsOpen}
        initialTab={connectorsTab}
        onClose={() => setIsConnectorsOpen(false)}
        onImportDriveDocs={handleImportDriveDocs}
        onLoadDriveScriptModule={handleLoadDriveScriptModule}
        onOpenAiConsole={() => {
          setIsConnectorsOpen(false);
          setIsAiConsoleOpen(true);
        }}
        onAiConfigUpdated={(cfg) => {
          showToast(
            t('connectors.aiSavedToast', {
              provider: cfg.provider.toUpperCase(),
              model: cfg.model,
            })
          );
        }}
      />

      {/* AI Admin & Prompt Telemetry Console Drawer */}
      <AiAdminConsoleDrawer
        isOpen={isAiConsoleOpen}
        onClose={() => setIsAiConsoleOpen(false)}
        onOpenConnectors={() => openConnectorsModal('ai')}
        onDebugCodeInStudio={handleDebugCodeInStudio}
        onAiConfigUpdated={(cfg) => {
          showToast(
            t('connectors.aiSavedToast', {
              provider: cfg.provider.toUpperCase(),
              model: cfg.model,
            })
          );
        }}
      />

      {/* Versions & Shareable Cartridges (.maestro) Modal */}
      <MaestroBuildsModal
        isOpen={isBuildsModalOpen}
        projectData={projectData}
        comptaState={comptaState}
        themeKey={themeKey}
        onClose={() => setIsBuildsModalOpen(false)}
        onReplaceWithBuild={handleReplaceWithBuild}
        onGraftBuild={handleGraftBuild}
        onToast={showToast}
      />

      {/* Maestro Bridge // Interconnexion de Suite */}
      <MaestroBridgeModal
        isOpen={isBridgeOpen}
        snapshot={bridgeSnapshot}
        onClose={() => setIsBridgeOpen(false)}
        onSendActiveSphere={handleSendActiveSphereToBridge}
        onToast={showToast}
      />

      {/* Quick New Folder / Sub-folder / Space Dialog */}
      <NewFolderModal
        isOpen={isNewFolderModalOpen}
        selectedFolderName={selectedFolderForNewModal}
        onClose={() => setIsNewFolderModalOpen(false)}
        onCreate={handleQuickCreateFolder}
        onError={showToast}
      />

      {/* Orchestra Suite Editorial Landing Gate */}
      <LandingGate
        isOpen={!isGateUnlocked}
        effectsEnabled={effectsEnabled}
        onUnlock={unlockMaestroGate}
        onOpenTutorial={() => openTutorialModal('start')}
      />

      {/* Pedagogical Tutorial & API Keys Guide Modal */}
      <TutorialModal
        isOpen={isTutorialOpen}
        initialTab={tutorialInitialTab}
        onClose={() => setIsTutorialOpen(false)}
        onOpenMozartByok={() => {
          if (!isGateUnlocked) {
            unlockMaestroGate();
          }
          setIsDirectoryOpen(false);
          setIsCopilotOpen(true);
          openConnectorsModal('ai');
        }}
      />
    </div>
  );
}

interface NewFolderModalProps {
  isOpen: boolean;
  selectedFolderName: string | null;
  onClose: () => void;
  onCreate: (params: {
    kind: 'sub' | 'standard' | 'study' | 'compta' | 'ai';
    name: string;
  }) => Promise<void>;
  onError: (msg: string) => void;
}

function NewFolderModal({
  isOpen,
  selectedFolderName,
  onClose,
  onCreate,
  onError,
}: NewFolderModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'sub' | 'main'>(
    selectedFolderName ? 'sub' : 'main'
  );
  const [mainKind, setMainKind] = useState<'standard' | 'study' | 'compta' | 'ai'>(
    'standard'
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setScope(selectedFolderName ? 'sub' : 'main');
      setMainKind('standard');
      setSubmitting(false);
    }
  }, [isOpen, selectedFolderName]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      await onCreate({
        kind: scope === 'sub' && selectedFolderName ? 'sub' : mainKind,
        name: clean,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Creation failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('newFolder.title')}
      className="fixed inset-0 z-55 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#090b12] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-white/15 bg-white/[0.06] flex items-center justify-center shrink-0">
              <FolderPlus className="w-4 h-4 theme-accent-text" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                {t('newFolder.title')}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {t('newFolder.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('workspace.close')}
            className="p-1.5 rounded-lg border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {selectedFolderName && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/60 border border-white/10">
              <button
                type="button"
                onClick={() => setScope('sub')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium truncate cursor-pointer transition-colors ${
                  scope === 'sub'
                    ? 'theme-btn-primary font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('newFolder.tabSub', { name: selectedFolderName })}
              </button>
              <button
                type="button"
                onClick={() => setScope('main')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium truncate cursor-pointer transition-colors ${
                  scope === 'main'
                    ? 'theme-btn-primary font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('newFolder.tabMain')}
              </button>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-zinc-300 mb-1.5">
              {scope === 'sub' && selectedFolderName
                ? t('newFolder.subNameLabel', { name: selectedFolderName })
                : t('newFolder.nameLabel')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                scope === 'sub' && selectedFolderName
                  ? t('newFolder.subPlaceholder')
                  : t('newFolder.namePlaceholder')
              }
              autoFocus
              className="w-full rounded-xl bg-black/55 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-[var(--theme-border)]"
            />
          </div>

          {scope === 'main' && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-zinc-300">
                {t('newFolder.typeLabel')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'standard',
                      label: t('newFolder.typeStandard'),
                      desc: t('newFolder.typeStandardDesc'),
                      icon: FolderPlus,
                      color: 'text-sky-300',
                    },
                    {
                      id: 'study',
                      label: t('newFolder.typeStudy'),
                      desc: t('newFolder.typeStudyDesc'),
                      icon: MaestroStudyIcon,
                      color: 'text-purple-300',
                    },
                    {
                      id: 'compta',
                      label: t('newFolder.typeCompta'),
                      desc: t('newFolder.typeComptaDesc'),
                      icon: MaestroComptaIcon,
                      color: 'text-emerald-300',
                    },
                    {
                      id: 'ai',
                      label: t('newFolder.typeAi'),
                      desc: t('newFolder.typeAiDesc'),
                      icon: MaestroSparkIcon,
                      color: 'text-amber-300',
                    },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = mainKind === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMainKind(opt.id)}
                      className={`text-left p-2.5 rounded-xl border cursor-pointer transition-all ${
                        active
                          ? 'theme-pill-active'
                          : 'border-white/12 bg-white/[0.02] hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${opt.color}`} />
                        <span className="truncate">{opt.label}</span>
                      </div>
                      <div className="text-[10px] text-zinc-400 mt-1 line-clamp-2">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-white/15 text-zinc-300 hover:bg-white/10 cursor-pointer"
            >
              {t('crud.cancel')}
            </button>
            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-45 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('newFolder.creating')}</span>
                </>
              ) : (
                <span>{t('newFolder.createBtn')}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface MaestroBridgeModalProps {
  isOpen: boolean;
  snapshot: MaestroBridgeSnapshot;
  onClose: () => void;
  onSendActiveSphere: (targetAppId?: string) => void;
  onToast: (msg: string) => void;
}

function MaestroBridgeModal({
  isOpen,
  snapshot,
  onClose,
  onSendActiveSphere,
  onToast,
}: MaestroBridgeModalProps) {
  const { t } = useI18n();
  const [webhookInput, setWebhookInput] = useState(snapshot.webhookUrl);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [copiedIngest, setCopiedIngest] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setWebhookInput(snapshot.webhookUrl);
    }
  }, [isOpen, snapshot.webhookUrl]);

  if (!isOpen) return null;

  const ingestUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/bridge/ingest`
      : '/api/bridge/ingest';

  function handleSaveWebhook(e: FormEvent) {
    e.preventDefault();
    const res = maestroBridge.setWebhookUrl(webhookInput);
    if (!res.ok) {
      onToast(t('bridge.webhookInvalid'));
      return;
    }
    onToast(res.normalized ? t('bridge.webhookSaved') : t('bridge.webhookCleared'));
  }

  async function handleTestWebhook() {
    if (!webhookInput.trim()) return;
    const saved = maestroBridge.setWebhookUrl(webhookInput);
    if (!saved.ok) {
      onToast(t('bridge.webhookInvalid'));
      return;
    }
    setTestingWebhook(true);
    try {
      const res = await maestroBridge.testWebhookOut();
      onToast(
        res.ok
          ? t('bridge.webhookTestOk', { status: res.statusText })
          : t('bridge.webhookTestFail', { status: res.statusText })
      );
    } finally {
      setTestingWebhook(false);
    }
  }

  async function handleCopyIngestUrl() {
    try {
      await navigator.clipboard.writeText(ingestUrl);
      setCopiedIngest(true);
      onToast(t('bridge.ingestCopied'));
      window.setTimeout(() => setCopiedIngest(false), 1800);
    } catch {
      onToast(ingestUrl);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('bridge.title')}
      className="fixed inset-0 z-55 bg-black/80 backdrop-blur-md flex justify-end"
    >
      <div className="w-full max-w-2xl h-full bg-[#07080f] border-l border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#05060b] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-400/15 border border-sky-400/40 flex items-center justify-center shrink-0">
              <MaestroBridgeIcon size={16} className="text-sky-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                {t('bridge.title')}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {t('bridge.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('workspace.close')}
            className="p-2 rounded-lg border border-white/15 text-zinc-400 hover:text-white hover:border-white/35 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Local Instance Status Bar */}
          <div className="rounded-xl border border-white/12 bg-white/[0.03] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: THEMES[snapshot.theme].dotColor,
                    boxShadow: `0 0 8px ${THEMES[snapshot.theme].dotColor}`,
                  }}
                />
                <span className="text-xs font-semibold text-white truncate">
                  {snapshot.spaceName}
                </span>
                <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-emerald-400/15 border border-emerald-400/30 text-emerald-300">
                  {snapshot.ingestConnected ? 'SSE LIVE' : 'LOCAL BUS'}
                </span>
              </div>
              <div className="font-mono-tabular text-[10px] text-zinc-400 truncate">
                ID: {snapshot.instanceId}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  maestroBridge.announceHello();
                  onToast(t('bridge.pingSentToast'));
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono-tabular border border-white/15 bg-white/[0.04] hover:bg-white/10 text-zinc-200 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 text-sky-400" />
                <span>Ping</span>
              </button>
              <button
                type="button"
                onClick={() => onSendActiveSphere('*')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-400/20 border border-sky-400/50 text-sky-100 hover:bg-sky-400/30 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t('bridge.broadcastSphereBtn')}</span>
              </button>
            </div>
          </div>

          {/* 1. Live Detected Applications */}
          <section className="rounded-xl border border-white/12 bg-white/[0.02] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                {t('bridge.peersSection')} ({snapshot.peers.length})
              </h3>
              <span className="font-mono-tabular text-[10px] text-zinc-400">
                BroadcastChannel + postMessage
              </span>
            </div>

            {snapshot.peers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/15 p-4 text-center text-xs text-zinc-400">
                {t('bridge.noPeers')}
              </div>
            ) : (
              <div className="space-y-2">
                {snapshot.peers.map((peer) => (
                  <div
                    key={peer.appId}
                    className="rounded-lg border border-white/12 bg-black/45 p-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: THEMES[peer.theme]?.dotColor || '#38bdf8',
                          boxShadow: `0 0 8px ${THEMES[peer.theme]?.dotColor || '#38bdf8'}`,
                        }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {peer.spaceName}{' '}
                          <span className="text-zinc-400 font-normal">
                            · {peer.appName}
                          </span>
                        </div>
                        <div className="font-mono-tabular text-[10px] text-zinc-400 truncate">
                          {peer.appId} · {peer.transport}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSendActiveSphere(peer.appId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-sky-400/45 bg-sky-400/15 hover:bg-sky-400/25 text-sky-100 cursor-pointer whitespace-nowrap"
                    >
                      <span>{t('bridge.sendSphereToPeer')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. Webhook OUT & Local Ingest API Gateway */}
          <section className="rounded-xl border border-white/12 bg-white/[0.02] p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Webhook className="w-4 h-4 text-purple-300" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                {t('bridge.gatewaySection')}
              </h3>
            </div>

            <form onSubmit={handleSaveWebhook} className="space-y-2">
              <label className="block text-[11px] text-zinc-300 font-medium">
                {t('bridge.webhookOutLabel')}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  value={webhookInput}
                  onChange={(e) => setWebhookInput(e.target.value)}
                  placeholder="https://n8n.example.com/webhook/maestro-bus"
                  className="flex-1 min-w-[200px] bg-black/55 border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-purple-400"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                >
                  {t('bridge.webhookSaveBtn')}
                </button>
                <button
                  type="button"
                  disabled={!isValidHttpUrl(webhookInput).valid || testingWebhook}
                  onClick={() => void handleTestWebhook()}
                  className="px-3 py-2 rounded-lg text-xs font-semibold border border-purple-400/45 bg-purple-400/15 hover:bg-purple-400/25 text-purple-100 disabled:opacity-45 cursor-pointer"
                >
                  {testingWebhook ? '...' : t('bridge.webhookTestBtn')}
                </button>
              </div>
              {snapshot.lastWebhookStatus !== 'idle' && (
                <div
                  className={`font-mono-tabular text-[10px] ${
                    snapshot.lastWebhookStatus === 'ok'
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                  }`}
                >
                  Webhook OUT: {snapshot.lastWebhookDetail}
                </div>
              )}
            </form>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300 font-medium">
                  {t('bridge.ingestEndpointLabel')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyIngestUrl()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-mono-tabular border border-white/15 bg-white/[0.05] hover:bg-white/12 text-zinc-200 cursor-pointer"
                >
                  {copiedIngest ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{t('bridge.copyBtn')}</span>
                </button>
              </div>
              <div className="px-3 py-2 rounded-lg bg-black/65 border border-white/12 font-mono-tabular text-[11px] text-emerald-300 break-all select-text">
                POST {ingestUrl}
              </div>
              <pre className="p-2.5 rounded-lg bg-black/55 border border-white/10 font-mono-tabular text-[10px] text-zinc-400 overflow-x-auto select-text">
                {`{"type":"COMMAND_EXEC","payload":{"command":"addSphere","args":{"name":"External KPI","target":"pole"}}}`}
              </pre>
            </div>
          </section>

          {/* 3. Real-time Packet Stream Log (last 10) */}
          <section className="rounded-xl border border-white/12 bg-white/[0.02] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                {t('bridge.logsSection')}
              </h3>
              {snapshot.logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => maestroBridge.clearLogs()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-mono-tabular border border-white/15 bg-white/[0.04] hover:bg-white/10 text-zinc-300 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{t('bridge.clearLogsBtn')}</span>
                </button>
              )}
            </div>

            {snapshot.logs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/15 p-4 text-center text-xs text-zinc-500">
                {t('bridge.logsEmpty')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {snapshot.logs.slice(0, 10).map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 font-mono-tabular text-[11px] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-semibold shrink-0 ${
                          entry.direction === 'in'
                            ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/35'
                            : entry.direction === 'out'
                              ? 'bg-sky-400/20 text-sky-300 border border-sky-400/35'
                              : 'bg-purple-400/20 text-purple-300 border border-purple-400/35'
                        }`}
                      >
                        {entry.direction}
                      </span>
                      <span className="text-zinc-300 truncate">{entry.summary}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-zinc-500 shrink-0">
                      <span>{entry.packet.sourceAppName}</span>
                      <span>{entry.timestamp}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

interface AiPlanetCreatorModalProps {
  isOpen: boolean;
  lang: LangCode;
  targetPoleIdx: number | null;
  onClose: () => void;
  onDeploy: (mod: CustomSphereModule, editIdx: number | null) => void;
  onError: (msg: string) => void;
}

function AiPlanetCreatorModal({
  isOpen,
  lang,
  targetPoleIdx,
  onClose,
  onDeploy,
  onError,
}: AiPlanetCreatorModalProps) {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = prompt.trim();
    if (!clean || isGenerating) return;
    setIsGenerating(true);
    try {
      const res = await generateAiPlanetFromPrompt(clean, 'react', lang);
      setPrompt('');
      onDeploy(res.module, targetPoleIdx);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Generation error');
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('aiPlanetSimple.title')}
      className="fixed inset-0 z-55 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#090b12] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-purple-400/40 bg-purple-400/15 flex items-center justify-center">
              <MaestroSparkIcon size={16} className="text-purple-300" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                {t('aiPlanetSimple.title')}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {t('aiPlanetSimple.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('workspace.close')}
            className="p-1.5 rounded-lg border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('aiPlanetSimple.placeholder')}
            autoFocus
            className="w-full rounded-xl bg-black/55 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-purple-400 resize-none"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-white/15 text-zinc-300 hover:bg-white/10 cursor-pointer"
            >
              {t('workspace.close')}
            </button>
            <button
              type="submit"
              disabled={!prompt.trim() || isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-45 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('aiPlanetSimple.creatingBtn')}</span>
                </>
              ) : (
                <>
                  <MaestroSparkIcon size={14} />
                  <span>{t('aiPlanetSimple.createBtn')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

