import {
  Suspense,
  lazy,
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
  Clock,
  Copy,
  Download,
  FolderPlus,
  FolderTree,
  Gamepad2,
  GraduationCap,
  HelpCircle,
  Layers,
  Loader2,
  Radio,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
  Webhook,
  X,
} from 'lucide-react';
import {
  MaestroAiCoreIcon,
  MaestroBridgeIcon,
  MaestroBuildsIcon,
  MaestroCodeIcon,
  MaestroConnectorsIcon,
  MaestroPartitionIcon,
  MaestroPortalIcon,
  MaestroRecenterIcon,
  MaestroSettingsIcon,
  MaestroSparkIcon,
  MaestroSurfaceEditorialIcon,
  MaestroThemeDayIcon,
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
import {
  getLocalizedNodeDescription,
  getLocalizedNodeTitle,
} from './utils/nodeLocalization';
import { extractTextFromAnyFile, type NormalizedDocument } from './utils/fileExtractor';
import { analyzeProjectSemantically } from './utils/semanticParser';
import { createStudyProject, translateStudyContent } from './utils/studyEngine';
import { generateAiPlanetFromPrompt } from './utils/aiPlanetGenerator';
import { safeJsonParse, validateMaestroBackupEnvelope } from './utils/safeJson';
import { loadLearningMemory, saveLearningMemory } from './utils/learningMemory';
import {
  formatLocalClock,
  getLocalTimezoneLabel,
  loadAppearancePreference,
  resolveSolarAppearanceMode,
  saveAppearancePreference,
  type AppearancePreference,
} from './utils/solarTimeTheme';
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
  computePoleProgressRatio,
  createEmptySubSphere,
  getParentSubSpheresList,
  getSubSphereAtPath,
  resolveSubPath,
} from './utils/spatialGraph';
import { generateMaestroPptx } from './utils/pptxGenerator';
import { Universe3D } from './components/Universe3D';
import { ClassicView } from './components/ClassicView';
import { LandingPortal, type ConfigurationKind } from './components/LandingPortal';
import { MozartPreconfigPanel } from './components/MozartPreconfigPanel';
import { CopilotDrawer } from './components/CopilotDrawer';
import { FolderDirectoryDrawer } from './components/FolderDirectoryDrawer';
import { InspectorPanel } from './components/InspectorPanel';
import { ModuleWorkspaceView } from './components/ModuleWorkspaceView';
import { InteractiveGalaxy } from './components/InteractiveGalaxy';
import { LanguageDropdown } from './components/LanguageDropdown';
import { VocabularyToggle } from './components/VocabularyToggle';
import { RobotMiniGameModal } from './components/RobotMiniGameModal';
import { MaestroLogo } from './components/MaestroLogo';
import {
  LandingGate,
  PARTITION_STUDIO_URL,
  readSkipLandingGatePreference,
} from './components/LandingGate';
import {
  MozartBriefingView,
  readSkipIntroPreference,
  writeSkipIntroPreference,
} from './components/MozartBriefingView';
import {
  MozartSetupView,
  readSkipMozartSetupPreference,
  writeSkipMozartSetupPreference,
} from './components/MozartSetupView';
import type { TutorialTabId } from './components/TutorialModal';
import { MozartAvatar } from './components/MozartAvatar';
import type { HostMaestroSdk } from './components/CodeStudioModal';

const ComptaStudioModal = lazy(() =>
  import('./components/ComptaStudioModal').then((m) => ({
    default: m.ComptaStudioModal,
  }))
);
const DocumentStudioApp = lazy(() =>
  import('./components/DocumentStudioApp').then((m) => ({
    default: m.DocumentStudioApp,
  }))
);
const TutorialModal = lazy(() =>
  import('./components/TutorialModal').then((m) => ({
    default: m.TutorialModal,
  }))
);
const CodeStudioModal = lazy(() =>
  import('./components/CodeStudioModal').then((m) => ({
    default: m.CodeStudioModal,
  }))
);
const CloudConnectorsModal = lazy(() =>
  import('./components/CloudConnectorsModal').then((m) => ({
    default: m.CloudConnectorsModal,
  }))
);
const AiAdminConsoleDrawer = lazy(() =>
  import('./components/AiAdminConsoleDrawer').then((m) => ({
    default: m.AiAdminConsoleDrawer,
  }))
);
const MaestroBuildsModal = lazy(() =>
  import('./components/MaestroBuildsModal').then((m) => ({
    default: m.MaestroBuildsModal,
  }))
);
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
  loadSurfaceMode,
  resolveContextualTheme,
  saveAppearanceMode,
  saveSurfaceMode,
  type AppThemeKey,
  type AppearanceMode,
  type SurfaceMode,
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
    return (
      <Suspense fallback={null}>
        <DocumentStudioApp />
      </Suspense>
    );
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
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('maestro_inspector_collapsed_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [inspectorWidth, setInspectorWidth] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('maestro_inspector_width_v1'));
      if (Number.isFinite(raw) && raw >= 260 && raw <= 540) return Math.round(raw);
    } catch {
      // ignore
    }
    return 370;
  });
  const [isMdViewport, setIsMdViewport] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsMdViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('maestro_inspector_collapsed_v1', String(isInspectorCollapsed));
    } catch {
      // ignore
    }
  }, [isInspectorCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('maestro_inspector_width_v1', String(inspectorWidth));
    } catch {
      // ignore
    }
  }, [inspectorWidth]);

  const inspectorReservePx =
    !isMdViewport || isInspectorCollapsed ? 0 : inspectorWidth + 20;
  const visualMenuRef = useRef<HTMLDivElement | null>(null);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const [isQuickSwitchOpen, setIsQuickSwitchOpen] = useState(false);
  const quickSwitchRef = useRef<HTMLDivElement | null>(null);
  const quickBackupInputRef = useRef<HTMLInputElement | null>(null);
  const [portalInitialConfig, setPortalInitialConfig] = useState<
    ConfigurationKind | undefined
  >(undefined);
  const viewMode: ViewMode = scene3dEnabled ? '3d' : 'classic';
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false);
  const [isGateUnlocked, setIsGateUnlocked] = useState<boolean>(() =>
    readSkipLandingGatePreference()
  );
  const [isIntroBriefingOpen, setIsIntroBriefingOpen] = useState<boolean>(() =>
    readSkipLandingGatePreference() && !readSkipIntroPreference()
  );
  const [isMozartSetupOpen, setIsMozartSetupOpen] = useState<boolean>(() =>
    readSkipLandingGatePreference() &&
    readSkipIntroPreference() &&
    !readSkipMozartSetupPreference()
  );
  const [isPortalOpen, setIsPortalOpen] = useState<boolean>(
    () =>
      readSkipLandingGatePreference() &&
      readSkipIntroPreference() &&
      readSkipMozartSetupPreference()
  );
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [tutorialInitialTab, setTutorialInitialTab] =
    useState<TutorialTabId>('start');
  const [isComptaOpen, setIsComptaOpen] = useState(false);
  const [comptaTab, setComptaTab] = useState<ComptaTab>('close');
  const [comptaState, setComptaState] = useState<ComptaState>(
    () => initialAutosave.comptaState
  );
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isMozartPreconfigOpen, setIsMozartPreconfigOpen] = useState(false);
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
  const [isRobotGameOpen, setIsRobotGameOpen] = useState(false);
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
  const [appearancePreference, setAppearancePreference] = useState<AppearancePreference>(() =>
    loadAppearancePreference()
  );
  const appearancePrefRef = useRef<AppearancePreference>(appearancePreference);
  appearancePrefRef.current = appearancePreference;
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>(() => {
    const pref = loadAppearancePreference();
    return pref === 'auto' ? resolveSolarAppearanceMode() : pref;
  });
  const appearanceModeRef = useRef<AppearanceMode>(appearanceMode);
  appearanceModeRef.current = appearanceMode;
  const [localClockText, setLocalClockText] = useState<string>(() =>
    formatLocalClock(new Date(), 'fr')
  );
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>(() =>
    loadSurfaceMode()
  );
  const surfaceModeRef = useRef<SurfaceMode>(surfaceMode);
  surfaceModeRef.current = surfaceMode;
  const [themeKey, setThemeKey] = useState<AppThemeKey>(() => {
    const initPref = loadAppearancePreference();
    const initMode = initPref === 'auto' ? resolveSolarAppearanceMode() : initPref;
    return applyCssThemeVariables(
      resolveContextualTheme(initialAutosave.projectData),
      initMode,
      loadSurfaceMode()
    ).key;
  });
  const themeKeyRef = useRef<AppThemeKey>(themeKey);
  themeKeyRef.current = themeKey;

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const unlockMaestroGate = useCallback(() => {
    setIsGateUnlocked(true);
    if (!readSkipIntroPreference()) {
      setIsIntroBriefingOpen(true);
      setIsMozartSetupOpen(false);
      setIsPortalOpen(false);
    } else if (!readSkipMozartSetupPreference()) {
      setIsIntroBriefingOpen(false);
      setIsMozartSetupOpen(true);
      setIsPortalOpen(false);
    } else {
      setIsIntroBriefingOpen(false);
      setIsMozartSetupOpen(false);
      setIsPortalOpen(true);
    }
  }, []);

  const returnToSplashGate = useCallback(() => {
    setIsIntroBriefingOpen(false);
    setIsMozartSetupOpen(false);
    setIsGateUnlocked(false);
    showToast(t('splash.backToast'));
  }, [showToast, t]);

  const openMozartBriefing = useCallback(() => {
    writeSkipIntroPreference(false);
    setIsToolsMenuOpen(false);
    setIsVisualMenuOpen(false);
    setIsPortalOpen(false);
    setIsMozartSetupOpen(false);
    setIsGateUnlocked(true);
    setIsIntroBriefingOpen(true);
  }, []);

  const openMozartSetup = useCallback(() => {
    writeSkipMozartSetupPreference(false);
    setIsToolsMenuOpen(false);
    setIsVisualMenuOpen(false);
    setIsPortalOpen(false);
    setIsIntroBriefingOpen(false);
    setIsGateUnlocked(true);
    setIsMozartSetupOpen(true);
  }, []);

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
      const applied = applyCssThemeVariables(
        nextTheme,
        appearanceModeRef.current,
        surfaceModeRef.current
      );
      if (announce) {
        showToast(t('toast.themeChanged', { name: t(`theme.${applied.key}`) }));
      }
    },
    [showToast, t]
  );

  const setAppearanceAmbience = useCallback(
    (next: AppearancePreference, announce = true) => {
      setAppearancePreference(next);
      saveAppearancePreference(next);
      const resolved: AppearanceMode =
        next === 'auto' ? resolveSolarAppearanceMode() : next;
      setAppearanceMode((prev) => {
        if (prev !== resolved) {
          saveAppearanceMode(resolved);
          applyCssThemeVariables(themeKeyRef.current, resolved, surfaceModeRef.current);
        }
        return resolved;
      });
      setLocalClockText(formatLocalClock(new Date(), lang));
      if (announce) {
        if (next === 'auto') {
          showToast(
            t('appearance.autoComfortDesc', {
              time: formatLocalClock(new Date(), lang),
              tz: getLocalTimezoneLabel() || 'local',
            })
          );
        } else {
          showToast(
            resolved === 'day'
              ? t('toast.dayModeOn')
              : resolved === 'sunset'
                ? t('toast.sunsetModeOn')
                : t('toast.nightModeOn')
          );
        }
      }
    },
    [lang, showToast, t]
  );

  // Sync automatically with real local clock & timezone while in Auto mode
  useEffect(() => {
    const syncSolarClock = () => {
      const now = new Date();
      setLocalClockText(formatLocalClock(now, lang));
      if (appearancePrefRef.current === 'auto') {
        const resolved = resolveSolarAppearanceMode(now);
        setAppearanceMode((prev) => {
          if (prev === resolved) return prev;
          saveAppearanceMode(resolved);
          applyCssThemeVariables(themeKeyRef.current, resolved, surfaceModeRef.current);
          return resolved;
        });
      }
    };
    syncSolarClock();
    const intervalId = window.setInterval(syncSolarClock, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncSolarClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [lang]);

  const setInterfaceSurface = useCallback(
    (next: SurfaceMode, announce = true) => {
      setSurfaceMode((prev) => {
        if (prev === next) return prev;
        saveSurfaceMode(next);
        applyCssThemeVariables(themeKeyRef.current, appearanceModeRef.current, next);
        if (announce) {
          showToast(
            next === 'editorial'
              ? t('toast.surfaceEditorialOn')
              : t('toast.surfaceGalaxyOn')
          );
        }
        return next;
      });
    },
    [showToast, t]
  );

  const toggleAppearanceMode = useCallback(() => {
    const cur = appearancePrefRef.current;
    const nextPref: AppearancePreference =
      cur === 'auto'
        ? 'night'
        : cur === 'night'
          ? 'sunset'
          : cur === 'sunset'
            ? 'day'
            : 'auto';
    setAppearanceAmbience(nextPref, true);
  }, [setAppearanceAmbience]);

  // Changement automatique selon le contexte (Code & Maestro Nu -> white, Projet -> red, Compta & Quant -> green, Révision -> purple)
  useEffect(() => {
    const contextual = resolveContextualTheme(projectData);
    setAppTheme(contextual, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    projectData.workspaceProfile,
    projectData.isStudyMode,
    projectData.isComptaMode,
    projectData.poles.length,
  ]);

  // Détection silencieuse d'Ollama (:11434), LM Studio (:1234) et WebGPU au démarrage (zéro erreur console)
  useEffect(() => {
    void detectLocalOllama().catch(() => undefined);
    void detectLocalLmStudio().catch(() => undefined);
    void checkWebGpuSupport().catch(() => undefined);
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
      spaceName: getLocalizedNodeTitle(projectData, lang) || 'MAESTRO OS',
      theme: themeKey,
    });
  }, [projectData, lang, themeKey]);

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

  // Close visual mode, tools & quick-switch dropdowns on outside click or Escape
  useEffect(() => {
    if (!isVisualMenuOpen && !isToolsMenuOpen && !isQuickSwitchOpen) return;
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
      if (
        isQuickSwitchOpen &&
        quickSwitchRef.current &&
        !quickSwitchRef.current.contains(e.target as Node)
      ) {
        setIsQuickSwitchOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsVisualMenuOpen(false);
        setIsToolsMenuOpen(false);
        setIsQuickSwitchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isVisualMenuOpen, isToolsMenuOpen, isQuickSwitchOpen]);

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
      .catch(() => {
        // Keep current study content safely if translation request fails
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
        setIsPortalOpen(true);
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
        if (isIntroBriefingOpen) {
          setIsIntroBriefingOpen(false);
          setIsPortalOpen(true);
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
    isIntroBriefingOpen,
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
    },
    []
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

  function handleSelectViewMode(nextMode: ViewMode) {
    const want3d = nextMode === '3d';
    setScene3dEnabled(want3d);
    if (want3d) {
      setPovEnabled(true);
      setEffectsEnabled(true);
      setVisualMode('visual');
    } else {
      setVisualMode('simple');
    }
  }

  function handleEnterConfiguration(nextMode: ViewMode) {
    handleSelectViewMode(nextMode);
    setIsWorkspaceOpen(false);
    setIsPortalOpen(false);
    showToast(t(nextMode === '3d' ? 'toast.mode3d' : 'toast.modeClassic'));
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
    setCenterSignal((n) => n + 1);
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
    showToast(t('toast.archLoaded', { title: getLocalizedNodeTitle(chosen, lang) }));
  }

  function handleLaunchGenerated(generated: ProjectData, notice?: string) {
    undoStackRef.current = [];
    setUndoCount(0);
    setBaseSnapshot(cloneProject(generated));
    setProjectData(generated);
    setAppTheme(resolveContextualTheme(generated), false);
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setStudioLink(null);
    setIsModified(false);
    setIsPortalOpen(false);
    triggerBeam(
      generated.workspaceProfile === 'projet'
        ? 0xe05252
        : generated.analysisMode === 'ai'
          ? 0x38bdf8
          : 0x34d399
    );
    showToast(
      notice || t('toast.universeGenerated', { count: generated.poles.length })
    );
  }

  function handleOpenComptaDirect() {
    handleLoadPreset('compta_quant');
    setComptaTab('close');
    setIsComptaOpen(true);
  }

  function handleUpdateProjectData(
    updater: (prev: ProjectData) => ProjectData
  ) {
    setProjectData((prev) => updater(prev));
    setIsModified(true);
  }

  const handleDeployComptaPlanets = useCallback(() => {
    pushUndoSnapshot();
    const fresh = cloneProject(PRESETS.compta_quant);
    setProjectData((prev) => ({
      ...prev,
      isComptaMode: true,
      isStudyMode: false,
      workspaceProfile: 'compta_quant',
      poles: fresh.poles,
      edges: [],
    }));
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    triggerBeam(0x10b981);
    showToast(t('comptaDeploy.deployedToast'));
  }, [pushUndoSnapshot, showToast, t, triggerBeam]);

  const handleStartComptaBlank = useCallback(() => {
    pushUndoSnapshot();
    setProjectData((prev) => ({
      ...prev,
      isComptaMode: true,
      isStudyMode: false,
      workspaceProfile: 'compta_quant',
      poles: [],
      edges: [],
    }));
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    triggerBeam(0xe2e8f0);
    setCenterSignal((n) => n + 1);
    showToast(t('comptaDeploy.blankToast'));
  }, [pushUndoSnapshot, showToast, t, triggerBeam]);

  function handleCreateConfiguredSpace(params: {
    config: ConfigurationKind;
    name: string;
    mode: ViewMode;
    comptaBlank?: boolean;
  }) {
    const cleanName = params.name.trim();
    handleSelectViewMode(params.mode);

    if (params.config === 'code_nu') {
      const codeSpace = cloneProject(PRESETS.code_nu);
      codeSpace.workspaceProfile = 'code_nu';
      codeSpace.isStudyMode = false;
      codeSpace.isComptaMode = false;
      if (cleanName) {
        codeSpace.title = cleanName;
        codeSpace.translationKey = undefined;
      }
      undoStackRef.current = [];
      setUndoCount(0);
      setBaseSnapshot(cloneProject(codeSpace));
      setProjectData(codeSpace);
      setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
      setIsWorkspaceOpen(false);
      setStudioLink(null);
      setIsModified(false);
      setIsPortalOpen(false);
      setCenterSignal((n) => n + 1);
      triggerBeam(0xffffff);
      showToast(
        cleanName
          ? t('toast.planetCreated', { name: cleanName })
          : t('toast.maestroNu')
      );
      return;
    }

    const presetKey: PresetKey =
      params.config === 'compta_quant'
        ? 'compta_quant'
        : params.config === 'projet'
          ? 'projet'
          : 'code_nu';
    const chosen = cloneProject(PRESETS[presetKey]);
    chosen.isStudyMode = false;
    chosen.workspaceProfile =
      params.config === 'compta_quant'
        ? 'compta_quant'
        : params.config === 'projet'
          ? 'projet'
          : 'code_nu';
    if (params.config === 'compta_quant' && params.comptaBlank) {
      chosen.poles = [];
      chosen.edges = [];
    }
    if (cleanName) {
      chosen.title = cleanName;
      chosen.translationKey = undefined;
    }
    undoStackRef.current = [];
    setUndoCount(0);
    setBaseSnapshot(cloneProject(chosen));
    setProjectData(chosen);
    setSelection({ type: 'control', poleIdx: -1, subIdx: -1 });
    setIsWorkspaceOpen(false);
    setStudioLink(null);
    setIsModified(false);
    setIsPortalOpen(false);
    setCenterSignal((n) => n + 1);
    triggerBeam(
      presetKey === 'compta_quant'
        ? 0x34d399
        : presetKey === 'projet'
          ? 0xef4444
          : 0xffffff
    );
    showToast(
      params.config === 'compta_quant' && params.comptaBlank
        ? t('comptaDeploy.blankToast')
        : t('toast.archLoaded', { title: getLocalizedNodeTitle(chosen, lang) })
    );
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
      const targetSub = validSubPath
        ? getSubSphereAtPath(projectDataRef.current.poles, poleIdx!, validSubPath)
        : null;
      const targetNode = targetSub || projectDataRef.current.poles[poleIdx!];
      const targetName = targetNode ? getLocalizedNodeTitle(targetNode, lang) : '';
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

  const langRef = useRef<LangCode>(lang);
  langRef.current = lang;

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
            name: getLocalizedNodeTitle(p, langRef.current),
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
            }).catch(() => {
              maestroBridge.broadcastData(
                'copilot.reply',
                {
                  prompt: promptText,
                  answer: '',
                  provider: 'offline',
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
        const localizedTitle = getLocalizedNodeTitle(current, lang);
        maestroBridge.sendSphere(
          { title: localizedTitle, subSphere: cloned, sourceNote: localizedTitle },
          targetAppId
        );
        triggerBeam(0x38bdf8);
        showToast(t('bridge.sentSphereToast', { name: getLocalizedNodeTitle(sub, lang) }));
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
    const localizedTitle = getLocalizedNodeTitle(current, lang);
    maestroBridge.sendSphere(
      { title: localizedTitle, pole: clonedPole, sourceNote: localizedTitle },
      targetAppId
    );
    triggerBeam(0x38bdf8);
    showToast(t('bridge.sentSphereToast', { name: getLocalizedNodeTitle(poleToSend, lang) }));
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
    const existingPole = projectDataRef.current.poles[poleIdx];
    if (!name || !existingPole) return;
    const role = rawRole.trim();
    const prevName = getLocalizedNodeTitle(existingPole, lang).trim();
    const prevRole = getLocalizedNodeDescription(existingPole, lang).trim();
    if (name === prevName && (role || prevName) === prevRole) {
      return;
    }
    pushUndoSnapshot();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      if (next.poles[poleIdx]) {
        next.poles[poleIdx].name = name;
        next.poles[poleIdx].role = role || name;
        next.poles[poleIdx].translationKey = undefined;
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
    const existingSub = getSubSphereAtPath(projectDataRef.current.poles, poleIdx, path);
    if (!name || !existingSub) {
      return;
    }
    const description = rawDescription.trim();
    const prevName = getLocalizedNodeTitle(existingSub, lang).trim();
    const prevDesc = getLocalizedNodeDescription(existingSub, lang).trim();
    if (name === prevName && description === prevDesc) {
      return;
    }
    pushUndoSnapshot();
    setProjectData((prev) => {
      const next = cloneProject(prev);
      const sub = getSubSphereAtPath(next.poles, poleIdx, path);
      if (sub) {
        sub.name = name;
        sub.description = description || undefined;
        sub.translationKey = undefined;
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

  function handleToggleTaskStep(
    poleIdx: number,
    subPath: number[],
    _stepIndex: number,
    nextCompleted: number[]
  ) {
    let justCompletedSheet = false;
    setProjectData((prev) => {
      const next = cloneProject(prev);
      const pole = next.poles[poleIdx];
      const sub = getSubSphereAtPath(next.poles, poleIdx, subPath);
      if (!pole || !sub || !sub.taskSheet) return prev;
      const totalSteps = sub.taskSheet.steps?.length ?? 0;
      const cleanSteps = Array.from(
        new Set(
          nextCompleted.filter(
            (i) => Number.isInteger(i) && i >= 0 && i < totalSteps
          )
        )
      ).sort((a, b) => a - b);
      const prevLen = sub.taskSheet.completedSteps?.length ?? 0;
      sub.taskSheet.completedSteps = cleanSteps;

      if (totalSteps > 0 && cleanSteps.length >= totalSteps) {
        sub.workStatus = 'done';
        sub.status = 'verified';
        if (prevLen < totalSteps) justCompletedSheet = true;
      } else if (cleanSteps.length > 0) {
        sub.workStatus = 'in_progress';
        sub.status = 'empty';
      } else {
        sub.workStatus = 'todo';
        sub.status = 'empty';
      }
      pole.progressPct = Math.round(computePoleProgressRatio(pole) * 100);
      return next;
    });
    setIsModified(true);
    if (justCompletedSheet) {
      triggerBeam(0x34d399);
      showToast(t('toast.taskStepDone'));
    }
  }

  function handleQuickSwitchMode(target: ConfigurationKind) {
    setIsQuickSwitchOpen(false);
    setIsVisualMenuOpen(false);
    setIsToolsMenuOpen(false);
    if (target === 'study') {
      if (!projectDataRef.current.isStudyMode) {
        setPortalInitialConfig('study');
        setIsPortalOpen(true);
      } else {
        setIsWorkspaceOpen(false);
      }
      return;
    }
    const activeKind: ConfigurationKind = projectDataRef.current.isStudyMode
      ? 'study'
      : projectDataRef.current.workspaceProfile === 'compta_quant' ||
          projectDataRef.current.isComptaMode
        ? 'compta_quant'
        : projectDataRef.current.workspaceProfile === 'code_nu'
          ? 'code_nu'
          : 'projet';
    if (target === activeKind) {
      setIsWorkspaceOpen(false);
      return;
    }
    pushUndoSnapshot();
    handleCreateConfiguredSpace({
      config: target,
      name: '',
      mode: viewMode,
      comptaBlank: false,
    });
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
      p.id === 'livrable'
        ? t('header.livrableExternal')
        : getLocalizedNodeTitle(p, lang).toUpperCase();
  } else if (selection.type === 'sub' && projectData.poles[selection.poleIdx]) {
    const p = projectData.poles[selection.poleIdx];
    const path = resolveSubPath(selection);
    const s = getSubSphereAtPath(projectData.poles, selection.poleIdx, path);
    if (s) {
      breadcrumb = `${getLocalizedNodeTitle(p, lang).toUpperCase()} / ${getLocalizedNodeTitle(s, lang).toUpperCase()}`;
    }
  }

  const externalStudioHref = PARTITION_STUDIO_URL;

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



  return (
    <div
      className={`maestro-surface-canvas relative w-screen h-screen overflow-hidden bg-[#0A0C12] text-[#E2E8F0] select-none transition-colors ${
        !effectsEnabled ? 'maestro-simple-mode' : ''
      }`}
    >
      {/* Subtle architectural corner marks */}
      <div className="fixed top-3.5 left-3.5 w-4 h-4 border-t border-l border-white/15 pointer-events-none z-40" />
      <div className="fixed top-3.5 right-3.5 w-4 h-4 border-t border-r border-white/15 pointer-events-none z-40" />
      <div className="fixed bottom-3.5 left-3.5 w-4 h-4 border-b border-l border-white/15 pointer-events-none z-40" />
      <div className="fixed bottom-3.5 right-3.5 w-4 h-4 border-b border-r border-white/15 pointer-events-none z-40" />

      {/* Live 60fps Interactive Galaxy Backdrop behind modules & ClassicView */}
      {isGateUnlocked && (isWorkspaceOpen || viewMode === 'classic') && (
        <InteractiveGalaxy
          effectsEnabled={effectsEnabled}
          intensity="workspace"
          appearanceMode={appearanceMode}
          surfaceMode={surfaceMode}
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
        appearancePreference={appearancePreference}
        surfaceMode={surfaceMode}
        povEnabled={povEnabled}
        effectsEnabled={effectsEnabled}
        isAiActive={isCopilotOpen}
        isWorkspaceOpen={isWorkspaceOpen}
        scanPulseSignal={scanPulseSignal}
        centerSignal={centerSignal}
        galaxyFitSignal={galaxyFitSignal}
        onSelect={handleSelect}
        onSphereOpen={handleSphereOpen}
        onToggleAppearance={toggleAppearanceMode}
        inspectorReservePx={inspectorReservePx}
      />

      {/* Classic Editorial & Fused Dashboards View */}
      {viewMode === 'classic' && !isWorkspaceOpen && (
        <ClassicView
          projectData={projectData}
          selection={selection}
          canUndo={undoCount > 0}
          comptaState={comptaState}
          sdk={hostMaestroSdk}
          terminalInitialSnippet={terminalInitialSnippet}
          onUndo={handleUndo}
          onSelect={handleSelect}
          onOpenModule={handleSphereOpen}
          onRenamePole={handleEditPole}
          onDeletePole={handleDeletePole}
          onEditSubSphere={handleEditSubSphere}
          onDeleteSubSphere={handleDeleteSubSphere}
          onUpdateProjectData={handleUpdateProjectData}
          onOpenCompta={(tab = 'pnl') => {
            setComptaTab(tab);
            setIsComptaOpen(true);
          }}
          onDeployComptaPlanets={handleDeployComptaPlanets}
          onStartComptaBlank={handleStartComptaBlank}
          onSwitchTo3d={() => {
            handleSelectViewMode('3d');
            setIsWorkspaceOpen(false);
          }}
          onOpenAiPlanetCreator={() =>
            handleOpenCodeStudio(undefined, undefined, { focusAi: true })
          }
          onExportPptx={() => void handleExportPptx()}
          onSyncStudioLink={() => void syncExternalStudioLink(false)}
          onResetLocal={handleTerminalResetLocal}
          onExportLocal={handleTerminalExportLocal}
          onToast={showToast}
          inspectorReservePx={inspectorReservePx}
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
          onToggleTaskStep={handleToggleTaskStep}
        />
      )}

      {/* Clean 3-Zone Fixed Top Header (h-16 / 64px, z-40, zero overflow) */}
      <header
        className={`fixed top-0 inset-x-0 z-45 h-16 flex items-center justify-between px-4 xl:px-6 pointer-events-none gap-2 sm:gap-3 transition-colors ${
          isWorkspaceOpen || viewMode === 'classic'
            ? 'bg-[#0A0C12]/80 backdrop-blur-xl border-b border-white/[0.08]'
            : ''
        }`}
      >
        {/* ZONE GAUCHE : Logo MAESTRO OS + + Nouveau Dossier */}
        <div className="flex items-center gap-2.5 pointer-events-auto shrink-0 min-w-0">
          <div className="maestro-surface-pill bg-[#121621]/72 backdrop-blur-xl border border-white/[0.08] rounded-xl pl-1.5 pr-3 py-1 flex items-center gap-2 shadow-lg shrink-0">
            <MaestroLogo
              size="sm"
              variant="compact"
              effectsEnabled={effectsEnabled}
              onLogoClick={returnToSplashGate}
              clickTitle={t('splash.backTooltip')}
              className="border-transparent hover:opacity-90 shrink-0"
            />
            <span className="text-[#64748B] hidden xl:inline">/</span>
            <span className="font-mono-tabular text-[11px] text-[#94A3B8] max-w-[130px] truncate hidden xl:inline">
              {breadcrumb}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsToolsMenuOpen(false);
              setIsVisualMenuOpen(false);
              setIsQuickSwitchOpen(false);
              setPortalInitialConfig(undefined);
              setIsPortalOpen(true);
            }}
            title={t('header.newFolderBtn')}
            className="theme-btn-primary inline-flex items-center gap-1.5 font-mono-tabular px-2.5 lg:px-3 py-2 rounded-xl text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 shadow-lg hover:opacity-90 transition-opacity"
          >
            <FolderPlus className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">{t('header.newFolderBtn')}</span>
          </button>

          {!isWorkspaceOpen && (
            <button
              type="button"
              onClick={() => {
                setIsToolsMenuOpen(false);
                setIsVisualMenuOpen(false);
                setIsQuickSwitchOpen(false);
                setIsDirectoryOpen((prev) => {
                  const next = !prev;
                  if (next) setIsCopilotOpen(false);
                  return next;
                });
              }}
              aria-expanded={isDirectoryOpen}
              title={t('directory.openTooltip')}
              aria-label={t('directory.title')}
              className={`inline-flex items-center gap-1.5 font-mono-tabular px-2.5 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all ${
                isDirectoryOpen
                  ? 'theme-pill-active'
                  : 'maestro-surface-pill border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] backdrop-blur-xl hover:bg-white/[0.08] hover:border-[var(--theme-border)]'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5 theme-accent-text shrink-0" />
              <span className="hidden xl:inline">{t('directory.shortBtn')}</span>
              <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.08] text-[#CBD5E1] leading-none">
                {projectData.poles.length}
              </span>
            </button>
          )}
        </div>

        {/* ZONE CENTRE : Sélecteur rapide de mode + Menu Visuel */}
        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          {(() => {
            const activeModeKind: ConfigurationKind = projectData.isStudyMode
              ? 'study'
              : projectData.workspaceProfile === 'compta_quant' ||
                  projectData.isComptaMode
                ? 'compta_quant'
                : projectData.workspaceProfile === 'code_nu'
                  ? 'code_nu'
                  : 'projet';
            const modeItems: Array<{
              id: ConfigurationKind;
              labelKey: string;
              descKey: string;
            }> = [
              { id: 'projet', labelKey: 'quickSwitch.projet', descKey: 'quickSwitch.projetDesc' },
              { id: 'study', labelKey: 'quickSwitch.study', descKey: 'quickSwitch.studyDesc' },
              { id: 'compta_quant', labelKey: 'quickSwitch.compta', descKey: 'quickSwitch.comptaDesc' },
              { id: 'code_nu', labelKey: 'quickSwitch.code', descKey: 'quickSwitch.codeDesc' },
            ];
            const activeItem =
              modeItems.find((m) => m.id === activeModeKind) ?? modeItems[0];

            return (
              <div ref={quickSwitchRef} className="relative">
                <input
                  ref={quickBackupInputRef}
                  type="file"
                  accept=".maestro,.json,application/json"
                  className="hidden"
                  onChange={(e) => void handleImportJsonFile(e)}
                />
                <button
                  type="button"
                  aria-expanded={isQuickSwitchOpen}
                  title={t('quickSwitch.title')}
                  onClick={() => {
                    setIsVisualMenuOpen(false);
                    setIsToolsMenuOpen(false);
                    setIsQuickSwitchOpen((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-1.5 font-mono-tabular px-3 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shadow-lg transition-all ${
                    isQuickSwitchOpen
                      ? 'theme-pill-active'
                      : 'maestro-surface-pill border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] hover:border-[var(--theme-border)]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 theme-accent-text shrink-0" />
                  <span className="hidden md:inline">{t(activeItem.labelKey)}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      isQuickSwitchOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isQuickSwitchOpen && (
                  <div
                    className="maestro-surface-card absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 top-[calc(100%+8px)] w-[264px] max-w-[calc(100vw-24px)] rounded-2xl border p-2 shadow-2xl z-60 space-y-1"
                    style={{
                      backgroundColor: 'var(--surface-card)',
                      borderColor: 'var(--surface-border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {modeItems.map((m) => {
                      const isActive = m.id === activeModeKind;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleQuickSwitchMode(m.id)}
                          className={`w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition cursor-pointer ${
                            isActive ? 'theme-pill-active' : 'border-transparent hover:opacity-90'
                          }`}
                          style={
                            isActive
                              ? undefined
                              : {
                                  backgroundColor: 'transparent',
                                  color: 'var(--text-primary)',
                                }
                          }
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                              {m.id === 'study' && (
                                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{t(m.labelKey)}</span>
                            </div>
                            <div
                              className="text-[10px] truncate mt-0.5"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {t(m.descKey)}
                            </div>
                          </div>
                          {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}

                    <div
                      className="pt-1.5 mt-1 border-t space-y-1"
                      style={{ borderColor: 'var(--surface-border)' }}
                    >
                      <div
                        className="font-mono-tabular text-[9px] uppercase tracking-wider px-2"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('quickSwitch.backupSection')}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsQuickSwitchOpen(false);
                          handleExportJson('maestro');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--surface-canvas)',
                          borderColor: 'var(--surface-border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Download className="w-3.5 h-3.5 theme-accent-text shrink-0" />
                        <span>{t('quickSwitch.saveBackup')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsQuickSwitchOpen(false);
                          quickBackupInputRef.current?.click();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--surface-canvas)',
                          borderColor: 'var(--surface-border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                        <span>{t('quickSwitch.restoreBackup')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div ref={visualMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={isVisualMenuOpen}
              title={t('header.visualModeTitle')}
              onClick={() => {
                setIsToolsMenuOpen(false);
                setIsQuickSwitchOpen(false);
                setIsVisualMenuOpen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 font-mono-tabular px-3 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shadow-lg transition-all ${
                isVisualMenuOpen || visualMode === 'visual'
                  ? 'theme-pill-active'
                  : 'maestro-surface-pill bg-[rgba(12,15,24,0.82)] backdrop-blur-xl border-white/[0.08] text-[#E2E8F0] hover:border-[var(--theme-border)]'
              }`}
            >
              {visualMode === 'simple' && !scene3dEnabled && !effectsEnabled ? (
                <MaestroVisualCleanIcon size={14} className="shrink-0" />
              ) : (
                <MaestroVisualRichIcon size={14} className="shrink-0" />
              )}
              <span className="hidden lg:inline">{t('header.visualMenuBtn')}</span>
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0 hidden sm:inline-block"
                style={{ backgroundColor: THEMES[themeKey].dotColor }}
              />
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  isVisualMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isVisualMenuOpen && (
              <div className="maestro-surface-card absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 top-[calc(100%+8px)] w-[308px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-84px)] overflow-y-auto rounded-2xl bg-[rgba(12,15,24,0.94)] backdrop-blur-xl border border-white/[0.08] p-3 shadow-2xl z-60 space-y-3">
                {/* SECTION 1 : Ambiance / Lumière (Auto fuseau horaire / Nuit / Coucher de soleil / Jour) */}
                <div className="space-y-1.5">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] px-0.5">
                    {t('header.visualSectionAmbience')}
                  </div>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl border border-white/[0.08] bg-white/[0.03]">
                    <button
                      type="button"
                      onClick={() => setAppearanceAmbience('auto')}
                      className={`inline-flex flex-col items-center justify-center gap-1 px-1 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer transition-colors ${
                        appearancePreference === 'auto'
                          ? 'theme-btn-primary font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate max-w-full">{t('appearance.autoShort')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppearanceAmbience('night')}
                      className={`inline-flex flex-col items-center justify-center gap-1 px-1 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer transition-colors ${
                        appearancePreference === 'night'
                          ? 'theme-btn-primary font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
                      }`}
                    >
                      <MaestroThemeNightIcon size={14} className="shrink-0" />
                      <span className="truncate max-w-full">{t('appearance.nightShort')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppearanceAmbience('sunset')}
                      className={`inline-flex flex-col items-center justify-center gap-1 px-1 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer transition-colors ${
                        appearancePreference === 'sunset'
                          ? 'theme-btn-primary font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
                      }`}
                    >
                      <MaestroThemeSunsetIcon size={14} className="shrink-0" />
                      <span className="truncate max-w-full">{t('appearance.sunsetShort')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppearanceAmbience('day')}
                      className={`inline-flex flex-col items-center justify-center gap-1 px-1 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer transition-colors ${
                        appearancePreference === 'day'
                          ? 'theme-btn-primary font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
                      }`}
                    >
                      <MaestroThemeDayIcon size={14} className="shrink-0" />
                      <span className="truncate max-w-full">{t('appearance.dayShort')}</span>
                    </button>
                  </div>
                  <p className="text-[10px] text-[#8C9AB0] px-1 leading-snug">
                    {appearancePreference === 'auto'
                      ? t('appearance.autoComfortDesc', {
                          time: localClockText,
                          tz: getLocalTimezoneLabel() || 'local',
                        })
                      : appearanceMode === 'day'
                        ? t('appearance.dayComfortDesc')
                        : appearanceMode === 'sunset'
                          ? t('appearance.sunsetComfortDesc')
                          : t('appearance.nightComfortDesc')}
                  </p>
                </div>

                {/* SECTION 1B : Surface de l'interface (Galaxie / Blanc Éditorial) */}
                <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] px-0.5">
                    {t('header.visualSectionSurface')}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-white/[0.08] bg-white/[0.03]">
                    <button
                      type="button"
                      onClick={() => setInterfaceSurface('galaxy')}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                        surfaceMode === 'galaxy'
                          ? 'theme-btn-primary font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
                      }`}
                    >
                      <MaestroVisualRichIcon size={13} className="shrink-0" />
                      <span className="truncate">{t('surface.galaxy')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInterfaceSurface('editorial')}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                        surfaceMode === 'editorial'
                          ? 'theme-btn-primary font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
                      }`}
                    >
                      <MaestroSurfaceEditorialIcon size={13} className="shrink-0" />
                      <span className="truncate">{t('surface.editorial')}</span>
                    </button>
                  </div>
                  <p className="text-[10px] text-[#8C9AB0] px-1 leading-snug">
                    {surfaceMode === 'editorial'
                      ? t('surface.editorialComfortDesc')
                      : t('surface.galaxyComfortDesc')}
                  </p>
                </div>

                {/* SECTION 2 : Couleur du dossier */}
                <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#94A3B8]">
                      {t('header.visualSectionTheme')}
                    </span>
                    <span className="font-mono-tabular text-[10px] theme-accent-text truncate">
                      {t(`theme.${themeKey}`)}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label={t('header.visualSectionTheme')}
                    className="grid grid-cols-4 gap-1.5 p-1.5 rounded-xl bg-white/[0.03] border border-white/[0.08]"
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
                          onClick={() => setAppTheme(key, true)}
                          className={`flex items-center justify-center py-1.5 rounded-lg border transition-all cursor-pointer ${
                            isActive
                              ? 'border-white/30 bg-white/[0.08]'
                              : 'border-transparent hover:bg-white/[0.04]'
                          }`}
                        >
                          <span
                            style={{
                              backgroundColor: th.dotColor,
                              boxShadow: isActive
                                ? `0 0 8px ${th.dotColor}`
                                : undefined,
                            }}
                            className={`w-3.5 h-3.5 rounded-full transition-transform ${
                              isActive ? 'scale-110' : 'opacity-80'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SECTION 3 : Densité d'affichage */}
                <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] px-0.5">
                    {t('header.visualSectionDensity')}
                  </div>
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

                  <div className="pt-1.5 border-t border-white/[0.06] space-y-1">
                    <div className="font-mono-tabular text-[9px] uppercase tracking-wider text-zinc-500 px-1">
                      {t('header.visualFineTitle')}
                    </div>

                    <label className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-white/[0.04] cursor-pointer text-xs text-zinc-200">
                      <span>{t('header.visualOpt3d')}</span>
                      <input
                        type="checkbox"
                        checked={scene3dEnabled}
                        onChange={handleToggleScene3d}
                        className="accent-[var(--theme-main)] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-white/[0.04] cursor-pointer text-xs text-zinc-200">
                      <span>{t('header.visualOptPov')}</span>
                      <input
                        type="checkbox"
                        checked={povEnabled}
                        onChange={handleTogglePov}
                        className="accent-[var(--theme-main)] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-white/[0.04] cursor-pointer text-xs text-zinc-200">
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
              </div>
            )}
          </div>
        </div>

        {/* ZONE DROITE : Mozart permanent + Guide Maestro + Sélecteur de langue + Menu Outils allégé */}
        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsDirectoryOpen(false);
              setIsCopilotOpen((prev) => !prev);
            }}
            title={t('mozart.openTooltip')}
            className={`inline-flex items-center gap-1.5 font-mono-tabular px-2.5 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all ${
              isCopilotOpen
                ? 'theme-pill-active'
                : 'maestro-surface-pill border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] backdrop-blur-xl hover:bg-white/[0.08] hover:border-[var(--theme-border)]'
            }`}
          >
            <MozartAvatar size="xs" />
            <span className="hidden sm:inline">{t('header.mozartBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMozartPreconfigOpen(true)}
            title={t('header.mozartPreBtn')}
            aria-label={t('header.mozartPreBtn')}
            className="maestro-surface-pill inline-flex items-center justify-center gap-1.5 font-mono-tabular px-2.5 py-2 rounded-xl text-[11px] font-semibold border border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] backdrop-blur-xl hover:bg-white/[0.08] hover:border-[var(--theme-border)] cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-[#94A3B8]" />
          </button>

          <button
            type="button"
            onClick={openMozartBriefing}
            title={t('mozartIntro.replayLink')}
            aria-label={t('header.guideBtn')}
            className="maestro-surface-pill inline-flex items-center gap-1.5 font-mono-tabular px-2.5 py-2 rounded-xl text-[11px] font-semibold border border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] backdrop-blur-xl hover:bg-white/[0.08] hover:border-[var(--theme-border)] cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all"
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0 text-[#94A3B8]" />
            <span className="hidden xl:inline">{t('header.guideBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsRobotGameOpen(true)}
            title={
              lang === 'en'
                ? 'Robot Mini-Game (Q, S, D, Z)'
                : lang === 'zh'
                  ? '机器人小游戏 (Q, S, D, Z)'
                  : 'Mini-jeu Robot (Q, S, D, Z)'
            }
            aria-label={
              lang === 'en'
                ? 'Robot Mini-Game'
                : lang === 'zh'
                  ? '机器人小游戏'
                  : 'Mini-jeu Robot'
            }
            className={`inline-flex items-center gap-1.5 font-mono-tabular px-2.5 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all ${
              isRobotGameOpen
                ? 'theme-pill-active'
                : 'maestro-surface-pill border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] backdrop-blur-xl hover:bg-white/[0.08] hover:border-[var(--theme-border)]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            <span className="hidden 2xl:inline">
              {lang === 'en' ? 'Game' : lang === 'zh' ? '游戏' : 'Jeu'}
            </span>
          </button>

          <LanguageDropdown onSelectLanguage={handleChangeLanguage} />

          <div ref={toolsMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={isToolsMenuOpen}
              title={t('header.toolsBtn')}
              aria-label={t('header.toolsBtn')}
              onClick={() => {
                setIsVisualMenuOpen(false);
                setIsQuickSwitchOpen(false);
                setIsToolsMenuOpen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 font-mono-tabular px-2.5 lg:px-3 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all ${
                isToolsMenuOpen
                  ? 'theme-pill-active'
                  : 'maestro-surface-pill border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] backdrop-blur-xl hover:bg-white/[0.08] hover:border-[var(--theme-border)]'
              }`}
            >
              <MaestroSettingsIcon size={14} className="shrink-0" />
              <span className="hidden xl:inline">{t('header.toolsBtn')}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  isToolsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isToolsMenuOpen && (
              <div className="maestro-surface-card absolute right-0 top-[calc(100%+8px)] w-[272px] max-w-[calc(100vw-24px)] rounded-2xl bg-[rgba(12,15,24,0.94)] backdrop-blur-xl border border-white/[0.08] p-2.5 shadow-2xl z-60 space-y-1.5">
                {/* Outils fonctionnels */}
                <div className="space-y-0.5">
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
                      <MaestroAiCoreIcon size={14} className="text-[#C7D2E6] shrink-0" />
                      <span className="truncate">{t('connectors.tabAi')}</span>
                    </span>
                    <span className="font-mono-tabular text-[10px] text-zinc-400 truncate max-w-[100px]">
                      {activeAiShortText}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setIsMozartPreconfigOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-100 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 theme-accent-text shrink-0" />
                      <span>{t('header.mozartPreBtn')}</span>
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
                      setIsRobotGameOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-100 hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Gamepad2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>
                        {lang === 'en'
                          ? 'Robot Mini-Game'
                          : lang === 'zh'
                            ? '机器人小游戏'
                            : 'Mini-jeu Robot'}
                      </span>
                    </span>
                    <span className="font-mono-tabular text-[10px] text-zinc-400">
                      Z Q S D
                    </span>
                  </button>
                </div>

                {/* Configuration, Suite Orchestra & Tutoriel */}
                <div className="pt-1.5 border-t border-white/[0.08] space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setIsPortalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#E2E8F0] hover:bg-white/[0.07] cursor-pointer transition-colors"
                  >
                    <MaestroPortalIcon size={14} className="text-[#94A3B8] shrink-0" />
                    <span>{t('header.toolsPortal')}</span>
                  </button>

                  <a
                    href={PARTITION_STUDIO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsToolsMenuOpen(false)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-[#E2E8F0] hover:bg-white/[0.07] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MaestroPartitionIcon size={14} className="text-[#94A3B8] shrink-0" />
                      <span>{t('header.studioDocBtn')}</span>
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-[#94A3B8] shrink-0" />
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      openTutorialModal('start');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer transition-colors"
                  >
                    <MaestroTutorialIcon size={14} className="text-[#94A3B8] shrink-0" />
                    <span>{t('landingGate.tutorialBtn')}</span>
                  </button>

                  <VocabularyToggle variant="menu" className="mt-1.5 px-0.5" />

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
        <div
          style={
            !isWorkspaceOpen
              ? { right: `${inspectorReservePx + 16}px` }
              : undefined
          }
          className={`fixed ${
            !isWorkspaceOpen
              ? 'bottom-[80px] left-4 md:left-[168px]'
              : 'bottom-6 left-5 right-5'
          } z-50 flex justify-center pointer-events-none`}
        >
          <div className="maestro-surface-pill px-4 py-2 rounded-lg bg-[#121621]/90 backdrop-blur-xl border border-white/[0.12] font-mono-tabular text-xs text-[#F1F5F9] shadow-xl pointer-events-none max-w-full text-center">
            {toastMsg}
          </div>
        </div>
      )}

      {/* Collapsible Folder Directory Explorer (hidden when fullscreen workspace or Copilot drawer occupies left rail) */}
      {!isWorkspaceOpen && !isCopilotOpen && (
        <FolderDirectoryDrawer
          isOpen={isDirectoryOpen}
          hideFloatingButton
          projectData={projectData}
          selection={selection}
          onToggleOpen={(open) => {
            setIsDirectoryOpen(open);
            if (open) setIsCopilotOpen(false);
          }}
          onSelect={handleSelect}
          onOpenFullscreen={handleSphereOpen}
          onOpenNewFolderModal={() => {
            setIsDirectoryOpen(false);
            setIsPortalOpen(true);
          }}
          onAddSubSphere={handleAddSubSphere}
          onRenamePole={handleEditPole}
          onDeletePole={handleDeletePole}
          onEditSubSphere={handleEditSubSphere}
          onDeleteSubSphere={handleDeleteSubSphere}
        />
      )}

      {/* Single Mozart entry point stays in the top header bar across all views */}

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
          onDeployComptaPlanets={handleDeployComptaPlanets}
          onStartComptaBlank={handleStartComptaBlank}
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
          onToggleTaskStep={handleToggleTaskStep}
          isCollapsed={isInspectorCollapsed}
          panelWidth={inspectorWidth}
          onToggleCollapse={() => setIsInspectorCollapsed((prev) => !prev)}
          onResizeWidth={(nextWidth) => setInspectorWidth(nextWidth)}
        />
      )}

      {/* Bottom Pole Navigation & 3D Orbital Quick Control */}
      {!isWorkspaceOpen && (
        <div
          style={{ right: `${inspectorReservePx + 16}px` }}
          className="fixed bottom-4 left-4 z-20 flex items-center gap-2 pointer-events-none overflow-hidden"
        >
          <nav
            aria-label={t('nav.aria')}
            className="pointer-events-auto flex-1 min-w-0 flex items-center gap-1 p-1.5 rounded-xl bg-[#0F131E]/90 border border-white/[0.10] overflow-x-auto shadow-lg"
          >
            <button
              type="button"
              onClick={() => handleSelect('control', -1, -1)}
              className={`nav-tab font-mono-tabular px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap shrink-0 cursor-pointer border border-transparent transition-all ${
                selection.type === 'control'
                  ? 'active font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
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
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {getLocalizedNodeTitle(p, lang).toUpperCase()}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={handleGalaxyRecenter}
            title={t('galaxy.recenterTooltip')}
            aria-label={t('galaxy.recenterBtn')}
            className="pointer-events-auto inline-flex items-center gap-1.5 font-mono-tabular px-3 py-2 rounded-xl text-[11px] font-medium bg-[#0F131E]/90 border border-white/[0.10] text-[#E2E8F0] hover:bg-white/[0.08] hover:border-[var(--theme-border)] cursor-pointer whitespace-nowrap shrink-0 shadow-lg transition-all"
          >
            <MaestroRecenterIcon size={14} className="theme-accent-text shrink-0" />
            <span className="hidden lg:inline">{t('galaxy.recenterBtn')}</span>
          </button>
        </div>
      )}

      {/* Landing Portal (Choix de la configuration) */}
      <LandingPortal
        isOpen={isPortalOpen}
        isComptaMode={projectData.isComptaMode}
        viewMode={viewMode}
        themeKey={themeKey}
        effectsEnabled={effectsEnabled}
        onSelectTheme={setAppTheme}
        onSelectViewMode={handleSelectViewMode}
        onEnterConfiguration={handleEnterConfiguration}
        onCreateConfiguredSpace={handleCreateConfiguredSpace}
        onDismiss={() => {
          setPortalInitialConfig(undefined);
          setIsPortalOpen(false);
        }}
        onLogoClick={returnToSplashGate}
        onStartMaestroNu={handleStartMaestroNu}
        onLoadPreset={handleLoadPreset}
        onLaunchGenerated={handleLaunchGenerated}
        onOpenComptaDirect={handleOpenComptaDirect}
        onToggleComptaMode={handleToggleComptaMode}
        onImportJsonFile={(e) => void handleImportJsonFile(e)}
        onOpenCodeStudio={(opts) => handleOpenCodeStudio(undefined, undefined, opts)}
        onOpenCloudConnectors={() => openConnectorsModal('drive')}
        onReplayMozartIntro={openMozartBriefing}
        onOpenMozartSetup={openMozartSetup}
        initialConfig={portalInitialConfig}
      />

      {isMozartPreconfigOpen && (
        <div
          className="maestro-modal-backdrop fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/55 backdrop-blur-md"
          onClick={() => setIsMozartPreconfigOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <MozartPreconfigPanel
              onOpenConnectorsModal={() => {
                setIsMozartPreconfigOpen(false);
                openConnectorsModal('ai');
              }}
              onClose={() => setIsMozartPreconfigOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Accounting & Payroll Studio Modal (strictly isolated from Study Mode) */}
      {!projectData.isStudyMode && projectData.isComptaMode && isComptaOpen && (
        <Suspense fallback={null}>
          <ComptaStudioModal
            isOpen={isComptaOpen}
            activeTab={comptaTab}
            comptaState={comptaState}
            projectData={projectData}
            onChangeTab={setComptaTab}
            onUpdateField={handleUpdateComptaField}
            onBulkUpdate={handleBulkUpdateCompta}
            onInjectToProject={handleInjectComptaToProject}
            onToast={showToast}
            onClose={() => setIsComptaOpen(false)}
          />
        </Suspense>
      )}

      {/* Minimalist macOS Terminal Modal (Local client-side MaestroSDK execution) */}
      {isCodeStudioOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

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
      {isConnectorsOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {/* AI Admin & Prompt Telemetry Console Drawer */}
      {isAiConsoleOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {/* Versions & Shareable Cartridges (.maestro) Modal */}
      {isBuildsModalOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      <RobotMiniGameModal
        isOpen={isRobotGameOpen}
        themeKey={themeKey}
        onClose={() => setIsRobotGameOpen(false)}
      />

      {/* Maestro Bridge // Interconnexion de Suite */}
      <MaestroBridgeModal
        isOpen={isBridgeOpen}
        snapshot={bridgeSnapshot}
        onClose={() => setIsBridgeOpen(false)}
        onSendActiveSphere={handleSendActiveSphereToBridge}
        onToast={showToast}
      />

      {/* Orchestra Suite Editorial Landing Gate (Step 1) */}
      <LandingGate
        isOpen={!isGateUnlocked}
        effectsEnabled={effectsEnabled}
        appearanceMode={appearanceMode}
        surfaceMode={surfaceMode}
        onUnlock={unlockMaestroGate}
        onOpenBriefing={openMozartBriefing}
        onOpenTutorial={() => openTutorialModal('start')}
      />

      {/* Interactive Maestro Overview Briefing View (Step 2 of 4) */}
      <MozartBriefingView
        isOpen={isGateUnlocked && isIntroBriefingOpen}
        effectsEnabled={effectsEnabled}
        appearanceMode={appearanceMode}
        surfaceMode={surfaceMode}
        onContinueToConfigs={() => {
          setIsIntroBriefingOpen(false);
          if (readSkipMozartSetupPreference()) {
            setIsMozartSetupOpen(false);
            setIsPortalOpen(true);
          } else {
            setIsMozartSetupOpen(true);
            setIsPortalOpen(false);
          }
        }}
        onOpenAiConnectors={() => {
          setIsIntroBriefingOpen(false);
          setIsMozartSetupOpen(true);
          setIsPortalOpen(false);
        }}
      />

      {/* Dedicated Mozart AI Setup & Maestro Pur Selection View (Step 3 of 4) */}
      <MozartSetupView
        isOpen={isGateUnlocked && !isIntroBriefingOpen && isMozartSetupOpen}
        effectsEnabled={effectsEnabled}
        appearanceMode={appearanceMode}
        surfaceMode={surfaceMode}
        onBack={() => {
          setIsMozartSetupOpen(false);
          setIsIntroBriefingOpen(true);
        }}
        onContinue={() => {
          setIsMozartSetupOpen(false);
          setIsPortalOpen(true);
        }}
        onSkipPure={() => {
          setIsMozartSetupOpen(false);
          setIsPortalOpen(true);
        }}
        onOpenAiConnectors={() => {
          setIsMozartSetupOpen(false);
          setIsPortalOpen(true);
          openConnectorsModal('ai');
        }}
      />

      {/* Pedagogical Tutorial & API Keys Guide Modal */}
      {isTutorialOpen && (
        <Suspense fallback={null}>
          <TutorialModal
            isOpen={isTutorialOpen}
            initialTab={tutorialInitialTab}
            onClose={() => setIsTutorialOpen(false)}
            onOpenMozartByok={() => {
              if (!isGateUnlocked) {
                unlockMaestroGate();
              }
              setIsPortalOpen(false);
              setIsDirectoryOpen(false);
              setIsCopilotOpen(true);
              openConnectorsModal('ai');
            }}
          />
        </Suspense>
      )}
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
      className="fixed inset-0 z-55 bg-[#0A0C12]/80 backdrop-blur-md flex justify-end"
    >
      <div className="maestro-surface-card w-full max-w-2xl h-full bg-[#0F131C] border-l border-white/[0.08] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#121621]/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-400/15 border border-sky-400/40 flex items-center justify-center shrink-0">
              <MaestroBridgeIcon size={16} className="text-sky-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-[#F1F5F9] truncate">
                {t('bridge.title')}
              </h2>
              <p className="text-[11px] text-[#94A3B8] truncate">
                {t('bridge.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('workspace.close')}
            className="p-2 rounded-lg border border-white/[0.10] text-[#94A3B8] hover:text-[#F1F5F9] hover:border-white/30 cursor-pointer"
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
      className="fixed inset-0 z-55 bg-[#0A0C12]/78 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="maestro-surface-card w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#121621]/92 backdrop-blur-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-purple-400/40 bg-purple-400/15 flex items-center justify-center">
              <MaestroSparkIcon size={16} className="text-purple-300" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                {t('aiPlanetSimple.title')}
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                {t('aiPlanetSimple.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('workspace.close')}
            className="p-1.5 rounded-lg border border-white/[0.08] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/10 cursor-pointer"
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
            className="w-full rounded-xl bg-[#0A0C12]/70 border border-white/[0.10] px-3.5 py-2.5 text-sm text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-purple-400 resize-none"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-white/[0.10] text-[#E2E8F0] hover:bg-white/10 cursor-pointer"
            >
              {t('workspace.close')}
            </button>
            <button
              type="submit"
              disabled={!prompt.trim() || isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E2E8F0] text-[#0A0C12] hover:bg-[#F1F5F9] disabled:opacity-45 cursor-pointer"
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

