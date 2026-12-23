import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  X,
  Zap,
} from 'lucide-react';
import {
  MaestroAiCoreIcon,
  MaestroCodeIcon,
  MaestroConnectorsIcon,
  MaestroKeyIcon,
  MaestroSparkIcon,
} from './MaestroIcons';
import type { AiProviderConfig, AiProviderId } from '../types/maestro';
import type { NormalizedDocument } from '../utils/fileExtractor';
import {
  AI_PROVIDER_CATALOG,
  detectLocalLmStudio,
  detectLocalOllama,
  fetchGroqModels,
  getActiveAiEngineSummary,
  getDefaultAiConfig,
  getExpectedKeyFormat,
  getLmStudioDetectionState,
  getOllamaDetectionState,
  hasUserCloudKey,
  loadAiConfig,
  resetAiConfig,
  saveAiConfig,
  subscribeLmStudioDetection,
  subscribeOllamaDetection,
  testActiveAiEngine,
  validateCloudApiKey,
  type ActiveAiLiveTestResult,
  type ApiKeyValidationResult,
  type LmStudioDetectionState,
  type OllamaDetectionState,
} from '../utils/aiProviderConfig';
import {
  checkWebGpuSupport,
  disableWebLlmEngine,
  getWebLlmState,
  initWebLlmEngine,
  setWebLlmModel,
  subscribeWebLlmState,
  WEBLLM_MODELS,
  type WebLlmStateSnapshot,
} from '../utils/webLlmEngine';
import {
  clearCachedDriveToken,
  downloadDriveFileAsModulePayload,
  DriveApiError,
  getCachedDriveToken,
  getDriveConfigDiagnostics,
  getDriveFileMetadata,
  importDriveItemsToNormalizedDocs,
  importDriveUrlFallback,
  listDriveFiles,
  loadSyncedDriveFolder,
  openGoogleDrivePicker,
  parseDriveIdFromUrl,
  saveSyncedDriveFolder,
  signInGoogleDrive,
  signOutGoogleDrive,
  subscribeDriveAuth,
  type DriveAuthSnapshot,
  type DriveFileItem,
  type SyncedDriveFolderMeta,
} from '../utils/googleDrive';
import { useI18n } from '../i18n/translations';

interface CloudConnectorsModalProps {
  isOpen: boolean;
  initialTab?: 'drive' | 'ai';
  onClose: () => void;
  onImportDriveDocs: (params: {
    target: 'project' | 'study';
    title: string;
    files: File[];
    normalizedDocs: NormalizedDocument[];
    combinedText: string;
  }) => Promise<void> | void;
  onLoadDriveScriptModule?: (payload: {
    name: string;
    mode: 'html' | 'react';
    code: string;
  }) => void;
  onOpenAiConsole?: () => void;
  onAiConfigUpdated?: (cfg: AiProviderConfig) => void;
}

function isDriveScriptItem(item: DriveFileItem): boolean {
  if (item.mimeType === 'application/vnd.google-apps.folder') return false;
  return /\.(js|jsx|html|htm|json)$/i.test(item.name);
}

export function CloudConnectorsModal({
  isOpen,
  initialTab = 'drive',
  onClose,
  onImportDriveDocs,
  onLoadDriveScriptModule,
  onOpenAiConsole,
  onAiConfigUpdated,
}: CloudConnectorsModalProps) {
  const { lang, t } = useI18n();
  const [activeTab, setActiveTab] = useState<'drive' | 'ai'>(initialTab);

  // Google Drive Auth & Explorer State
  const [authState, setAuthState] = useState<DriveAuthSnapshot>({
    user: null,
    hasToken: false,
  });
  const [driveToken, setDriveToken] = useState<string | null>(() =>
    getCachedDriveToken()
  );
  const [authLoading, setAuthLoading] = useState(false);
  const [driveItems, setDriveItems] = useState<DriveFileItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [folderStack, setFolderStack] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [driveUrlInput, setDriveUrlInput] = useState('');
  const [importTarget, setImportTarget] = useState<'project' | 'study'>('study');
  const [customTitle, setCustomTitle] = useState('');
  const [loadingDriveList, setLoadingDriveList] = useState(false);
  const [importingDrive, setImportingDrive] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveAuthIssue, setDriveAuthIssue] = useState<
    'auth' | 'scopes' | 'api_disabled' | 'config' | null
  >(null);
  const [driveSuccess, setDriveSuccess] = useState<string | null>(null);
  const [syncedFolder, setSyncedFolder] = useState<SyncedDriveFolderMeta | null>(() =>
    loadSyncedDriveFolder()
  );

  // Simplified 3-Card AI Hub State
  const [aiConfig, setAiConfig] = useState<AiProviderConfig>(() => loadAiConfig());
  const [cloudProvider, setCloudProvider] = useState<AiProviderId>(() => {
    const cfg = loadAiConfig();
    return AI_PROVIDER_CATALOG[cfg.provider]?.group === 'cloud' ? cfg.provider : 'gemini';
  });
  const [cloudModel, setCloudModel] = useState<string>(() => {
    const cfg = loadAiConfig();
    return AI_PROVIDER_CATALOG[cfg.provider]?.group === 'cloud'
      ? cfg.model
      : AI_PROVIDER_CATALOG.gemini.defaultModel;
  });
  const [cloudApiKey, setCloudApiKey] = useState<string>(() => {
    const cfg = loadAiConfig();
    return AI_PROVIDER_CATALOG[cfg.provider]?.group === 'cloud' ? cfg.apiKey || '' : '';
  });
  const [showKey, setShowKey] = useState(false);
  const [cloudSavedNotice, setCloudSavedNotice] = useState(false);
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState<string>(
    () => loadAiConfig().customBaseUrl || 'http://localhost:8080/v1'
  );
  const [customModel, setCustomModel] = useState<string>(() => {
    const cfg = loadAiConfig();
    return cfg.provider === 'custom' ? cfg.model : AI_PROVIDER_CATALOG.custom.defaultModel;
  });
  const [customKey, setCustomKey] = useState<string>(() => {
    const cfg = loadAiConfig();
    return cfg.provider === 'custom' ? cfg.apiKey || '' : '';
  });
  const [customSavedNotice, setCustomSavedNotice] = useState(false);
  const [webLlmState, setWebLlmState] = useState<WebLlmStateSnapshot>(() =>
    getWebLlmState()
  );
  const [ollamaState, setOllamaState] = useState<OllamaDetectionState>(() =>
    getOllamaDetectionState()
  );
  const [lmStudioState, setLmStudioState] = useState<LmStudioDetectionState>(() =>
    getLmStudioDetectionState()
  );
  const [scanningLocal, setScanningLocal] = useState(false);
  const [testingLive, setTestingLive] = useState(false);
  const [liveTestResult, setLiveTestResult] = useState<ActiveAiLiveTestResult | null>(
    null
  );
  const [validatingCloudKey, setValidatingCloudKey] = useState(false);
  const [cloudValidation, setCloudValidation] =
    useState<ApiKeyValidationResult | null>(null);
  const [loadingGroqModels, setLoadingGroqModels] = useState(false);
  const [groqModels, setGroqModels] = useState<Array<{ id: string; label: string }>>(
    () => AI_PROVIDER_CATALOG.groq.models
  );

  const driveConfig = getDriveConfigDiagnostics();

  function applyDriveError(err: unknown, fallbackKey: string) {
    if (err instanceof DriveApiError) {
      if (err.code === 'CONFIG_MISSING') {
        setDriveAuthIssue('config');
        setDriveError(t('connectors.driveConfigMissing'));
        return;
      }
      if (err.code === 'AUTH_EXPIRED' || err.code === 'NO_TOKEN') {
        clearCachedDriveToken();
        setDriveToken(null);
        setDriveAuthIssue('auth');
        setDriveError(t('connectors.driveAuthReconnect'));
        return;
      }
      if (err.code === 'INSUFFICIENT_SCOPES') {
        setDriveAuthIssue('scopes');
        setDriveError(t('connectors.driveScopeError'));
        return;
      }
      if (err.code === 'API_DISABLED') {
        setDriveAuthIssue('api_disabled');
        setDriveError(
          t('connectors.driveApiDisabled', {
            project: driveConfig.projectId || 'GCP',
          })
        );
        return;
      }
      if (err.code === 'PERMISSION_DENIED') {
        setDriveAuthIssue('auth');
        setDriveError(
          t('connectors.drivePermissionError', {
            detail: err.apiMessage || err.reason || '403',
          })
        );
        return;
      }
      if (err.code === 'NETWORK') {
        setDriveError(t('connectors.driveNetworkError'));
        return;
      }
      setDriveError(
        t('connectors.driveDetailedError', {
          status: String(err.status || 'ERR'),
          detail: err.apiMessage || err.reason || err.message || t(fallbackKey),
        })
      );
      return;
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('DRIVE_AUTH_401')) {
      clearCachedDriveToken();
      setDriveToken(null);
      setDriveAuthIssue('auth');
      setDriveError(t('connectors.driveAuthReconnect'));
      return;
    }
    setDriveError(msg || t(fallbackKey));
  }

  useEffect(() => {
    const unsub = subscribeDriveAuth((snap) => {
      setAuthState(snap);
      if (!snap.user) {
        setDriveToken(null);
        setDriveItems([]);
        setSelectedIds(new Set());
        setDriveAuthIssue(null);
      } else {
        setDriveToken(getCachedDriveToken());
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    const unsubWeb = subscribeWebLlmState(setWebLlmState);
    const unsubOllama = subscribeOllamaDetection(setOllamaState);
    const unsubLm = subscribeLmStudioDetection(setLmStudioState);
    return () => {
      unsubWeb();
      unsubOllama();
      unsubLm();
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      const latestAi = loadAiConfig();
      setAiConfig(latestAi);
      if (AI_PROVIDER_CATALOG[latestAi.provider]?.group === 'cloud') {
        setCloudProvider(latestAi.provider);
        setCloudModel(latestAi.model);
        setCloudApiKey(latestAi.apiKey || '');
      }
      if (latestAi.provider === 'custom') {
        setCustomUrl(latestAi.customBaseUrl || 'http://localhost:8080/v1');
        setCustomModel(latestAi.model || AI_PROVIDER_CATALOG.custom.defaultModel);
        setCustomKey(latestAi.apiKey || '');
      }
      setSyncedFolder(loadSyncedDriveFolder());
      setCloudSavedNotice(false);
      setCustomSavedNotice(false);
      setLiveTestResult(null);
      setDriveError(null);
      setDriveSuccess(null);
      void detectLocalOllama(latestAi.ollamaUrl);
      void detectLocalLmStudio(latestAi.lmstudioUrl);
      void checkWebGpuSupport();
      const token = getCachedDriveToken();
      if (token) {
        setDriveToken(token);
        void refreshDriveFolder(token, {
          folderId: folderStack[folderStack.length - 1]?.id,
          query: searchQuery,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab]);

  async function refreshDriveFolder(
    token: string,
    opts?: { folderId?: string; query?: string }
  ) {
    if (!driveConfig.configured) {
      setDriveAuthIssue('config');
      setDriveError(t('connectors.driveConfigMissing'));
      return;
    }
    setLoadingDriveList(true);
    setDriveError(null);
    try {
      const files = await listDriveFiles(token, {
        folderId: opts?.folderId,
        query: opts?.query,
        pageSize: 35,
      });
      setDriveItems(files);
      setDriveAuthIssue(null);
    } catch (err) {
      applyDriveError(err, 'connectors.driveListError');
    } finally {
      setLoadingDriveList(false);
    }
  }

  async function handleGoogleSignIn() {
    setAuthLoading(true);
    setDriveError(null);
    setDriveAuthIssue(null);
    try {
      const res = await signInGoogleDrive();
      setDriveToken(res.accessToken);
      setFolderStack([]);
      if (!res.hasDriveScope) {
        setDriveAuthIssue('scopes');
        setDriveError(t('connectors.driveScopeError'));
        return;
      }
      await refreshDriveFolder(res.accessToken);
    } catch (err) {
      if (err instanceof DriveApiError) {
        applyDriveError(err, 'connectors.driveSignInError');
      } else {
        setDriveError(t('connectors.driveSignInError'));
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleGoogleSignOut() {
    await signOutGoogleDrive();
    setDriveToken(null);
    setDriveItems([]);
    setSelectedIds(new Set());
    setFolderStack([]);
    setDriveAuthIssue(null);
    setDriveError(null);
  }

  async function handleLaunchPicker() {
    if (!driveToken) return;
    setDriveError(null);
    try {
      const picked = await openGoogleDrivePicker(driveToken);
      if (picked.length > 0) {
        await runDriveImport(picked);
      }
    } catch {
      setDriveError(t('connectors.pickerUnavailable'));
    }
  }

  async function handleImportFromUrl() {
    if (!driveUrlInput.trim()) return;
    const parsed = parseDriveIdFromUrl(driveUrlInput);
    if (!parsed) {
      setDriveError(t('connectors.invalidDriveUrl'));
      return;
    }
    setDriveError(null);
    setDriveSuccess(null);
    setImportingDrive(true);
    setProgressText(t('connectors.resolvingLink'));

    if (driveToken) {
      try {
        const meta = await getDriveFileMetadata(driveToken, parsed.id);
        await runDriveImport([meta]);
        setDriveUrlInput('');
        return;
      } catch (authErr) {
        // If authenticated metadata/download fails on a shared file, try public link fallback before failing
        if (!parsed.isFolder) {
          try {
            const fallbackRes = await importDriveUrlFallback(parsed);
            const inferredTitle =
              customTitle.trim() ||
              fallbackRes.files[0]?.name.replace(/\.[^/.]+$/, '') ||
              'Google Drive Dossier';
            await onImportDriveDocs({
              target: importTarget,
              title: inferredTitle,
              files: fallbackRes.files,
              normalizedDocs: fallbackRes.normalizedDocs,
              combinedText: fallbackRes.combinedText,
            });
            setDriveSuccess(
              t('connectors.driveSuccess', {
                count: fallbackRes.normalizedDocs.length,
              })
            );
            setDriveUrlInput('');
            setImportingDrive(false);
            setProgressText('');
            return;
          } catch {
            // Fall through to report the original authenticated Drive error
          }
        }
        setImportingDrive(false);
        setProgressText('');
        applyDriveError(authErr, 'connectors.driveLinkError');
        return;
      }
    }

    // Unauthenticated / post-list-failure fallback via shared Drive link
    try {
      const fallbackRes = await importDriveUrlFallback(parsed);
      const inferredTitle =
        customTitle.trim() ||
        fallbackRes.files[0]?.name.replace(/\.[^/.]+$/, '') ||
        'Google Drive Dossier';
      await onImportDriveDocs({
        target: importTarget,
        title: inferredTitle,
        files: fallbackRes.files,
        normalizedDocs: fallbackRes.normalizedDocs,
        combinedText: fallbackRes.combinedText,
      });
      setDriveSuccess(
        t('connectors.driveSuccess', {
          count: fallbackRes.normalizedDocs.length,
        })
      );
      setDriveUrlInput('');
    } catch (err) {
      if (err instanceof DriveApiError && err.code === 'PERMISSION_DENIED') {
        setDriveError(t('connectors.drivePrivateLinkAuth'));
      } else {
        applyDriveError(err, 'connectors.driveLinkError');
      }
    } finally {
      setImportingDrive(false);
      setProgressText('');
    }
  }

  async function runDriveImport(items: DriveFileItem[]) {
    if (!driveToken || items.length === 0) return;
    setImportingDrive(true);
    setDriveError(null);
    setDriveSuccess(null);
    try {
      const res = await importDriveItemsToNormalizedDocs(
        driveToken,
        items,
        (current, total, fileName) => {
          setProgressText(`${current}/${total} · ${fileName}`);
        }
      );
      if (!res.combinedText.trim() || res.normalizedDocs.length === 0) {
        setDriveError(t('connectors.driveEmptyParse'));
        return;
      }
      const inferredTitle =
        customTitle.trim() ||
        items[0]?.name.replace(/\.[^/.]+$/, '') ||
        'Google Drive Dossier';

      await onImportDriveDocs({
        target: importTarget,
        title: inferredTitle,
        files: res.files,
        normalizedDocs: res.normalizedDocs,
        combinedText: res.combinedText,
      });
      setDriveSuccess(
        t('connectors.driveSuccess', {
          count: res.normalizedDocs.length,
        })
      );
      setSelectedIds(new Set());
    } catch (err) {
      applyDriveError(err, 'connectors.driveImportError');
    } finally {
      setImportingDrive(false);
      setProgressText('');
    }
  }

  async function handleSyncCurrentFolder() {
    if (!driveToken) return;
    const currentFolder = folderStack[folderStack.length - 1] || {
      id: 'root',
      name: t('connectors.myDrive'),
    };
    const meta: SyncedDriveFolderMeta = {
      id: currentFolder.id,
      name: currentFolder.name,
      target: importTarget,
      lastSyncedAt: new Date().toISOString(),
    };
    saveSyncedDriveFolder(meta);
    setSyncedFolder(meta);
    if (currentFolder.id === 'root') {
      await runDriveImport(driveItems.filter((it) => it.mimeType !== 'application/vnd.google-apps.folder'));
    } else {
      await runDriveImport([
        {
          id: currentFolder.id,
          name: currentFolder.name,
          mimeType: 'application/vnd.google-apps.folder',
        },
      ]);
    }
  }

  async function handleResyncSavedFolder() {
    if (!driveToken || !syncedFolder) return;
    const updated: SyncedDriveFolderMeta = {
      ...syncedFolder,
      lastSyncedAt: new Date().toISOString(),
    };
    saveSyncedDriveFolder(updated);
    setSyncedFolder(updated);
    try {
      if (syncedFolder.id === 'root') {
        const rootItems = await listDriveFiles(driveToken, { pageSize: 20 });
        await runDriveImport(
          rootItems.filter((it) => it.mimeType !== 'application/vnd.google-apps.folder')
        );
      } else {
        await runDriveImport([
          {
            id: syncedFolder.id,
            name: syncedFolder.name,
            mimeType: 'application/vnd.google-apps.folder',
          },
        ]);
      }
    } catch (err) {
      applyDriveError(err, 'connectors.driveListError');
    }
  }

  async function handleLoadScriptAsSphere(item: DriveFileItem) {
    if (!driveToken || !onLoadDriveScriptModule) return;
    setImportingDrive(true);
    setDriveError(null);
    setProgressText(item.name);
    try {
      const payload = await downloadDriveFileAsModulePayload(driveToken, item);
      onLoadDriveScriptModule(payload);
      setDriveSuccess(t('connectors.scriptLoaded', { name: payload.name }));
    } catch (err) {
      applyDriveError(err, 'connectors.driveImportError');
    } finally {
      setImportingDrive(false);
      setProgressText('');
    }
  }

  function handleSelectCloudProvider(provider: AiProviderId) {
    const cat = AI_PROVIDER_CATALOG[provider];
    setCloudProvider(provider);
    setCloudModel(
      aiConfig.provider === provider && aiConfig.model
        ? aiConfig.model
        : cat.defaultModel
    );
    if (aiConfig.provider === provider) {
      setCloudApiKey(aiConfig.apiKey || '');
    }
    setCloudSavedNotice(false);
    setCloudValidation(null);
  }

  function handleSaveCloudAi() {
    const trimmedKey = cloudApiKey.trim();
    setCloudApiKey(trimmedKey);
    const saved = saveAiConfig({
      ...aiConfig,
      provider: cloudProvider,
      model: cloudModel.trim() || AI_PROVIDER_CATALOG[cloudProvider].defaultModel,
      apiKey: trimmedKey,
    });
    setAiConfig(saved);
    setCloudSavedNotice(true);
    setLiveTestResult(null);
    onAiConfigUpdated?.(saved);
  }

  async function handleValidateCloudKey() {
    const trimmedKey = cloudApiKey.trim();
    setCloudApiKey(trimmedKey);
    setValidatingCloudKey(true);
    setCloudValidation(null);
    try {
      const res = await validateCloudApiKey({
        provider: cloudProvider,
        apiKey: trimmedKey,
        model: cloudModel,
        lang,
      });
      setCloudValidation(res);
      if (res.ok) {
        const saved = saveAiConfig({
          ...aiConfig,
          provider: cloudProvider,
          model: res.model,
          apiKey: trimmedKey,
        });
        setAiConfig(saved);
        setCloudSavedNotice(true);
        onAiConfigUpdated?.(saved);
      }
    } finally {
      setValidatingCloudKey(false);
    }
  }

  async function handleLoadGroqModels() {
    const trimmedKey = cloudApiKey.trim();
    setCloudApiKey(trimmedKey);
    setLoadingGroqModels(true);
    setCloudValidation(null);
    try {
      const res = await fetchGroqModels(trimmedKey, lang);
      setGroqModels(res.models);
      if (res.ok && res.models.length > 0 && !res.models.some((m) => m.id === cloudModel)) {
        setCloudModel(res.models[0].id);
      }
      if (!res.ok && res.error) {
        setCloudValidation({
          ok: false,
          statusCode: res.statusCode,
          latencyMs: 1,
          provider: 'groq',
          model: cloudModel,
          headline: t('byok.failBadge'),
          detail: res.error,
        });
      }
    } finally {
      setLoadingGroqModels(false);
    }
  }

  function handleActivateLocalProvider(provider: 'ollama' | 'lmstudio', model: string) {
    const saved = saveAiConfig({
      ...aiConfig,
      provider,
      model,
      apiKey: '',
    });
    setAiConfig(saved);
    setCloudSavedNotice(false);
    setCustomSavedNotice(false);
    setLiveTestResult(null);
    onAiConfigUpdated?.(saved);
  }

  function handleSaveCustomEndpoint() {
    const saved = saveAiConfig({
      ...aiConfig,
      provider: 'custom',
      customBaseUrl: customUrl.trim() || 'http://localhost:8080/v1',
      model: customModel.trim() || AI_PROVIDER_CATALOG.custom.defaultModel,
      apiKey: customKey,
    });
    setAiConfig(saved);
    setCustomSavedNotice(true);
    setLiveTestResult(null);
    onAiConfigUpdated?.(saved);
  }

  function handleResetToFreeBaseAi() {
    const def = resetAiConfig();
    const nextCfg = def || getDefaultAiConfig();
    setAiConfig(nextCfg);
    setCloudSavedNotice(false);
    setCustomSavedNotice(false);
    setLiveTestResult(null);
    onAiConfigUpdated?.(nextCfg);
  }

  async function handleTestLiveEngine() {
    setTestingLive(true);
    setLiveTestResult(null);
    try {
      const res = await testActiveAiEngine(lang);
      setLiveTestResult(res);
    } finally {
      setTestingLive(false);
    }
  }

  if (!isOpen) return null;

  const activeSummary = getActiveAiEngineSummary(lang);
  const activeCloudCatalog = AI_PROVIDER_CATALOG[cloudProvider];
  const cloudProviderIds: AiProviderId[] = [
    'gemini',
    'groq',
    'openai',
    'anthropic',
    'deepseek',
    'mistral',
    'openrouter',
  ];

  const statusDotClass =
    activeSummary.statusColor === 'green'
      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
      : activeSummary.statusColor === 'blue'
        ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
        : 'bg-amber-400 shadow-[0_0_8px_#fbbf24]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('connectors.title')}
      className="fixed inset-0 z-55 bg-[#0A0C12]/82 backdrop-blur-md flex items-center justify-center p-3 pt-20 sm:p-6 sm:pt-20"
    >
      <div className="w-full max-w-4xl max-h-[calc(100vh-96px)] bg-[#0F131C] border border-white/[0.08] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] bg-[#121621] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center">
              <Cloud className="w-4 h-4 theme-accent-text" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F1F5F9]">
                {t('connectors.title')}
              </h2>
              <p className="text-xs text-[#94A3B8]">{t('connectors.subtitle')}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('workspace.close')}
            className="p-2 rounded-lg border border-white/12 text-[#94A3B8] hover:text-[#F1F5F9] hover:border-white/30 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-white/[0.08] bg-[#121621]/70 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('drive')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer transition-colors ${
              activeTab === 'drive'
                ? 'border-sky-400 text-white'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 text-sky-400" />
            <span>{t('connectors.tabDrive')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer transition-colors ${
              activeTab === 'ai'
                ? 'border-emerald-400 text-white'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <MaestroAiCoreIcon size={14} className="text-emerald-400" />
            <span>{t('connectors.tabAi')}</span>
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] px-2 py-0.5 rounded bg-white/10 text-zinc-200">
              <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
              <span>{activeSummary.badgeText}</span>
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeTab === 'drive' ? (
            <div className="space-y-5">
              {/* Connection Bar */}
              <div className="rounded-xl border border-white/12 bg-white/[0.025] p-4 flex flex-wrap items-center justify-between gap-4">
                {driveToken && authState.user ? (
                  <div className="flex items-center gap-3">
                    {authState.user.photoURL ? (
                      <img
                        src={authState.user.photoURL}
                        alt={authState.user.displayName || 'Google User'}
                        className="w-9 h-9 rounded-full border border-white/20"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-sky-400/20 border border-sky-400/40 flex items-center justify-center text-xs font-bold text-sky-200">
                        {(authState.user.displayName || 'G')[0]}
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-semibold text-white flex items-center gap-1.5 flex-wrap">
                        <span>{authState.user.displayName || authState.user.email}</span>
                        {driveAuthIssue ? (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/40 text-amber-300">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            {t('connectors.authWarningBadge')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-400/15 border border-emerald-400/35 text-emerald-300">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            {t('connectors.connected')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {authState.user.email}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h3 className="text-xs font-semibold text-white">
                      {t('connectors.driveConnectTitle')}
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {authState.user?.email
                        ? t('connectors.sessionNeedsReactivation', {
                            email: authState.user.email,
                          })
                        : t('connectors.driveConnectDesc')}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {!driveToken ? (
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => void handleGoogleSignIn()}
                      className="gsi-material-button"
                    >
                      <span className="gsi-material-button-state" />
                      <span className="gsi-material-button-content-wrapper">
                        <span className="gsi-material-button-icon">
                          <svg
                            version="1.1"
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 48 48"
                            style={{ display: 'block', width: '18px', height: '18px' }}
                          >
                            <path
                              fill="#EA4335"
                              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                            />
                            <path
                              fill="#4285F4"
                              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                            />
                            <path
                              fill="#34A853"
                              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                            />
                          </svg>
                        </span>
                        <span className="gsi-material-button-contents">
                          {authLoading ? t('connectors.connecting') : t('connectors.signInGoogle')}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <>
                      {driveAuthIssue && (
                        <button
                          type="button"
                          disabled={authLoading}
                          onClick={() => void handleGoogleSignIn()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-400/20 border border-amber-400/45 text-amber-200 hover:bg-amber-400/30 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${authLoading ? 'animate-spin' : ''}`} />
                          <span>{t('connectors.reconnectBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleLaunchPicker()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-400/20 border border-sky-400/45 text-sky-200 hover:bg-sky-400/30 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{t('connectors.openPicker')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleGoogleSignOut()}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-300 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t('connectors.disconnect')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Destination target + Title */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-2">
                    {t('connectors.targetMode')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setImportTarget('study')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                        importTarget === 'study'
                          ? 'bg-purple-500/20 border-purple-400/55 text-purple-200'
                          : 'bg-black/40 border-white/12 text-zinc-300'
                      }`}
                    >
                      {t('connectors.targetStudy')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportTarget('project')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                        importTarget === 'project'
                          ? 'bg-rose-500/20 border-rose-400/55 text-rose-200'
                          : 'bg-black/40 border-white/12 text-zinc-300'
                      }`}
                    >
                      {t('connectors.targetProject')}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-2">
                    {t('connectors.dossierTitle')}
                  </label>
                  <input
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={t('connectors.dossierTitlePh')}
                    className="w-full bg-black/50 border border-white/12 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              {driveError && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                    <span className="leading-relaxed">{driveError}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={loadingDriveList || authLoading}
                      onClick={() => {
                        if (driveToken) {
                          void refreshDriveFolder(driveToken, {
                            folderId: folderStack[folderStack.length - 1]?.id,
                            query: searchQuery,
                          });
                        } else {
                          void handleGoogleSignIn();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-white/15 border border-white/25 text-white hover:bg-white/25 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${loadingDriveList ? 'animate-spin' : ''}`}
                      />
                      <span>{t('connectors.retryBtn')}</span>
                    </button>
                    {(driveAuthIssue === 'auth' ||
                      driveAuthIssue === 'scopes' ||
                      !driveToken) && (
                      <button
                        type="button"
                        disabled={authLoading}
                        onClick={() => void handleGoogleSignIn()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-400/20 border border-amber-400/45 text-amber-100 hover:bg-amber-400/30 disabled:opacity-50 cursor-pointer"
                      >
                        <span>{t('connectors.reconnectBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {driveSuccess && (
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{driveSuccess}</span>
                </div>
              )}

              {/* Always-available Paste Drive File / Folder Link Fallback */}
              <div className="rounded-xl border border-white/12 bg-white/[0.025] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                    <Link2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>{t('connectors.driveLinkFallbackTitle')}</span>
                  </div>
                  {importingDrive && progressText && (
                    <span className="font-mono-tabular text-[11px] text-sky-300">
                      {progressText}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={driveUrlInput}
                    onChange={(e) => setDriveUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && driveUrlInput.trim() && !importingDrive) {
                        void handleImportFromUrl();
                      }
                    }}
                    placeholder={t('connectors.driveLinkPh')}
                    className="flex-1 min-w-[220px] bg-black/50 border border-white/12 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    disabled={!driveUrlInput.trim() || importingDrive}
                    onClick={() => void handleImportFromUrl()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-45 cursor-pointer"
                  >
                    {importingDrive && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t('connectors.importLinkBtn')}</span>
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400">
                  {t('connectors.driveLinkFallbackHint')}
                </p>
              </div>

              {driveToken && (
                <>
                  {/* Drive File Explorer */}
                  <div className="rounded-xl border border-white/12 bg-black/40 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs text-zinc-300">
                        <button
                          type="button"
                          onClick={() => {
                            setFolderStack([]);
                            void refreshDriveFolder(driveToken, { query: searchQuery });
                          }}
                          className="hover:text-white font-medium cursor-pointer"
                        >
                          {t('connectors.myDrive')}
                        </button>
                        {folderStack.map((f, idx) => (
                          <span key={f.id} className="inline-flex items-center gap-1.5">
                            <span className="text-zinc-500">/</span>
                            <button
                              type="button"
                              onClick={() => {
                                const sliced = folderStack.slice(0, idx + 1);
                                setFolderStack(sliced);
                                void refreshDriveFolder(driveToken, { folderId: f.id });
                              }}
                              className="hover:text-white cursor-pointer"
                            >
                              {f.name}
                            </button>
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                void refreshDriveFolder(driveToken, {
                                  folderId: folderStack[folderStack.length - 1]?.id,
                                  query: searchQuery,
                                });
                              }
                            }}
                            placeholder={t('connectors.searchDrivePh')}
                            className="bg-black/60 border border-white/12 rounded-lg pl-8 pr-3 py-1.5 text-[11px] text-white placeholder:text-zinc-500 outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void refreshDriveFolder(driveToken, {
                              folderId: folderStack[folderStack.length - 1]?.id,
                              query: searchQuery,
                            })
                          }
                          className="p-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/12 text-zinc-300 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${loadingDriveList ? 'animate-spin' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06]">
                      {loadingDriveList ? (
                        <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{t('connectors.loadingDrive')}</span>
                        </div>
                      ) : driveItems.length === 0 ? (
                        <div className="py-8 text-center text-xs text-zinc-500">
                          {t('connectors.emptyDrive')}
                        </div>
                      ) : (
                        driveItems.map((item) => {
                          const isFolder =
                            item.mimeType === 'application/vnd.google-apps.folder';
                          const checked = selectedIds.has(item.id);
                          return (
                            <div
                              key={item.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.03]"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    setSelectedIds((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(item.id)) next.delete(item.id);
                                      else next.add(item.id);
                                      return next;
                                    });
                                  }}
                                  className="rounded border-white/25 cursor-pointer"
                                />
                                {isFolder ? (
                                  <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                                ) : (
                                  <MaestroSparkIcon size={14} className="text-sky-400 shrink-0" />
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isFolder) {
                                      setFolderStack((prev) => [
                                        ...prev,
                                        { id: item.id, name: item.name },
                                      ]);
                                      void refreshDriveFolder(driveToken, {
                                        folderId: item.id,
                                      });
                                    } else {
                                      setSelectedIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(item.id)) next.delete(item.id);
                                        else next.add(item.id);
                                        return next;
                                      });
                                    }
                                  }}
                                  className="text-left text-xs text-zinc-200 hover:text-white truncate cursor-pointer"
                                >
                                  {item.name}
                                </button>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {onLoadDriveScriptModule && isDriveScriptItem(item) && (
                                  <button
                                    type="button"
                                    disabled={importingDrive}
                                    onClick={() => void handleLoadScriptAsSphere(item)}
                                    className="px-2 py-1 rounded text-[10px] font-semibold bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                                  >
                                    {t('connectors.loadAsSphereBtn')}
                                  </button>
                                )}
                                <span className="font-mono-tabular text-[10px] text-zinc-500">
                                  {isFolder ? 'FOLDER' : item.mimeType.split('.').pop()?.slice(0, 14)}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="px-4 py-3 border-t border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[11px] font-mono-tabular text-zinc-400">
                        {importingDrive
                          ? progressText
                          : t('connectors.selectedCount', { count: selectedIds.size })}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={importingDrive || driveItems.length === 0}
                          onClick={() => void handleSyncCurrentFolder()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-sky-400/40 bg-sky-500/12 text-sky-200 hover:bg-sky-500/20 disabled:opacity-45 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{t('connectors.syncFolderBtn')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={selectedIds.size === 0 || importingDrive}
                          onClick={() => {
                            const chosen = driveItems.filter((it) =>
                              selectedIds.has(it.id)
                            );
                            void runDriveImport(chosen);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-45 cursor-pointer"
                        >
                          {importingDrive ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>{t('connectors.importSelectedBtn')}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Synced Drive Folder Workspace Status */}
                  {syncedFolder && (
                    <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.05] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-zinc-200">
                        <span className="text-sky-300 font-semibold">
                          {t('connectors.syncedFolderLabel')} :
                        </span>{' '}
                        <span className="font-mono-tabular">{syncedFolder.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={importingDrive}
                          onClick={() => void handleResyncSavedFolder()}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-sky-400/20 border border-sky-400/40 text-sky-100 hover:bg-sky-400/30 cursor-pointer"
                        >
                          {t('connectors.resyncBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            saveSyncedDriveFolder(null);
                            setSyncedFolder(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] border border-white/12 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          {t('crud.delete')}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* BANDEAU SUPÉRIEUR : MOTEUR ACTIF EN DIRECT */}
              <div className="rounded-2xl border border-white/15 bg-gradient-to-br from-white/[0.06] via-white/[0.02] to-transparent p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusDotClass}`} />
                      <span>{t('aiHub.liveBannerTitle')}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-lg font-semibold text-white tracking-tight">
                        {activeSummary.engineName}
                      </h3>
                      <span
                        className={`font-mono-tabular text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                          activeSummary.isFree
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : 'bg-sky-500/15 border-sky-400/35 text-sky-300'
                        }`}
                      >
                        {activeSummary.costLabel}
                      </span>
                    </div>
                    <p className="font-mono-tabular text-xs text-zinc-400 truncate">
                      {t('aiHub.modelActiveLabel')} :{' '}
                      <span className="text-zinc-200">{activeSummary.modelName}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(hasUserCloudKey(aiConfig) || aiConfig.provider === 'custom') && (
                      <button
                        type="button"
                        onClick={handleResetToFreeBaseAi}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-white/15 bg-white/[0.04] hover:bg-white/10 text-zinc-200 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('aiHub.backToFreeBtn')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={testingLive}
                      onClick={() => void handleTestLiveEngine()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 cursor-pointer shadow-md"
                    >
                      {testingLive ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Zap className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      <span>
                        {testingLive ? t('connectors.testing') : t('aiHub.testNowBtn')}
                      </span>
                    </button>
                  </div>
                </div>

                {liveTestResult && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                      liveTestResult.ok
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono-tabular text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        {liveTestResult.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                        <span>
                          {liveTestResult.engineName} ({liveTestResult.model})
                        </span>
                      </span>
                      <span className="text-zinc-300">{liveTestResult.latencyMs} ms</span>
                    </div>
                    <p className="text-xs text-white/95 leading-relaxed">
                      {liveTestResult.reply}
                    </p>
                  </div>
                )}
              </div>

              {/* CARTE 1 : IA DE BASE GRATUITE (POUR TOUT LE MONDE, SANS COMPTE NI CLÉ) */}
              <section className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.03] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-emerald-400" />
                      <h3 className="text-sm font-semibold text-white">
                        {t('aiHub.card1Title')}
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {t('aiHub.card1Subtitle')}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-[10px] font-semibold px-2 py-1 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                    {t('aiHub.freeTag')}
                  </span>
                </div>

                {/* Cerveau Navigateur (WebGPU — Qwen 2.5 / Llama 3.2) */}
                <div className="rounded-xl border border-white/12 bg-black/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        {t('aiHub.webgpuTitle')}
                      </div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {t('aiHub.webgpuCacheDesc')}
                      </div>
                    </div>

                    <select
                      aria-label={t('webllm.modelLabel')}
                      value={webLlmState.modelId}
                      disabled={webLlmState.status === 'loading'}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setWebLlmModel(nextId);
                        if (aiConfig.provider === 'webllm') {
                          const saved = saveAiConfig({ ...aiConfig, model: nextId });
                          setAiConfig(saved);
                        }
                      }}
                      className="bg-black/70 border border-white/15 rounded-lg px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-400"
                    >
                      {WEBLLM_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.vramHint})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={!webLlmState.supported || webLlmState.status === 'loading'}
                      onClick={async () => {
                        if (webLlmState.status === 'ready') {
                          await disableWebLlmEngine();
                        } else {
                          const ok = await initWebLlmEngine(webLlmState.modelId);
                          if (ok) {
                            const saved = saveAiConfig({
                              ...aiConfig,
                              provider: 'webllm',
                              model: webLlmState.modelId,
                              apiKey: '',
                            });
                            setAiConfig(saved);
                            setLiveTestResult(null);
                            onAiConfigUpdated?.(saved);
                          }
                        }
                      }}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-all ${
                        webLlmState.status === 'ready'
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                          : 'border-emerald-400/45 bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-lg'
                      }`}
                    >
                      {webLlmState.status === 'loading' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Zap className="w-4 h-4" />
                      )}
                      <span>
                        {webLlmState.status === 'ready'
                          ? t('webllm.disableBtn')
                          : webLlmState.status === 'loading'
                            ? t('webllm.loadingStatus', { pct: webLlmState.progress })
                            : t('aiHub.enableWebgpuBtn')}
                      </span>
                    </button>

                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular ${
                        webLlmState.status === 'ready'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                          : webLlmState.status === 'unsupported'
                            ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                            : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      {webLlmState.status === 'ready'
                        ? t('webllm.readyStatus')
                        : webLlmState.status === 'loading'
                          ? t('webllm.loadingStatus', { pct: webLlmState.progress })
                          : webLlmState.status === 'unsupported'
                            ? t('webllm.unsupportedStatus')
                            : webLlmState.status === 'error'
                              ? t('webllm.errorStatus')
                              : t('webllm.idleStatus')}
                    </span>
                  </div>

                  {webLlmState.status === 'loading' && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px] text-emerald-200">
                        <span className="truncate">
                          {webLlmState.progressText || webLlmState.modelId}
                        </span>
                        <span className="font-mono-tabular font-semibold">
                          {webLlmState.progress}%
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-300"
                          style={{ width: `${Math.max(4, webLlmState.progress)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {webLlmState.status === 'error' && webLlmState.errorMessage && (
                    <div className="text-xs text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{webLlmState.errorMessage}</span>
                    </div>
                  )}
                </div>

                {/* IA Locale Ordinateur (Ollama / LM Studio) */}
                <div className="rounded-xl border border-white/12 bg-black/40 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white">
                      {t('aiHub.localComputerTitle')}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {ollamaState.detected ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-medium text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Ollama · {t('aiHub.detectedOnMachine')}</span>
                          </span>
                          {ollamaState.availableModels.slice(0, 3).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => handleActivateLocalProvider('ollama', m)}
                              className={`font-mono-tabular text-[11px] px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                                aiConfig.provider === 'ollama' && aiConfig.model === m
                                  ? 'bg-emerald-500 text-zinc-950 border-emerald-400 font-semibold'
                                  : 'bg-white/[0.05] border-white/15 text-zinc-200 hover:border-emerald-400/50'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-zinc-400">
                          {t('ollama.notDetected')}
                        </span>
                      )}
                    </div>

                    {lmStudioState.detected && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-medium text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>LM Studio · {t('aiHub.detectedOnMachine')}</span>
                        </span>
                        {lmStudioState.availableModels.slice(0, 2).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => handleActivateLocalProvider('lmstudio', m)}
                            className={`font-mono-tabular text-[11px] px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                              aiConfig.provider === 'lmstudio' && aiConfig.model === m
                                ? 'bg-emerald-500 text-zinc-950 border-emerald-400 font-semibold'
                                : 'bg-white/[0.05] border-white/15 text-zinc-200 hover:border-emerald-400/50'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={scanningLocal}
                    onClick={async () => {
                      setScanningLocal(true);
                      try {
                        await Promise.all([
                          detectLocalOllama(aiConfig.ollamaUrl, { force: true }),
                          detectLocalLmStudio(aiConfig.lmstudioUrl, { force: true }),
                        ]);
                      } finally {
                        setScanningLocal(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-white/15 bg-white/[0.05] hover:bg-white/12 text-zinc-200 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${scanningLocal ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {scanningLocal ? t('ollama.scanning') : t('aiHub.rescanBtn')}
                    </span>
                  </button>
                </div>
              </section>

              {/* CARTE 2 : CONNECTER MA PROPRE IA (LIBERTÉ TOTALE / CLÉ API) */}
              <section className="rounded-2xl border border-white/12 bg-white/[0.02] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <MaestroKeyIcon size={16} className="text-sky-400" />
                      <h3 className="text-sm font-semibold text-white">
                        {t('aiHub.card2Title')}
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {t('aiHub.card2Subtitle')}
                    </p>
                  </div>
                </div>

                {/* Simple Provider Picker */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                  {cloudProviderIds.map((pid) => {
                    const entry = AI_PROVIDER_CATALOG[pid];
                    const selected = cloudProvider === pid;
                    const isCurrentlyActive =
                      aiConfig.provider === pid && hasUserCloudKey(aiConfig);
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => handleSelectCloudProvider(pid)}
                        className={`px-2.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-sky-400/70 bg-sky-500/15 text-white'
                            : 'border-white/10 bg-black/40 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold truncate">
                            {entry.shortLabel}
                          </span>
                          {isCurrentlyActive && (
                            <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Single API Key + Simple Model Selector */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      {t('connectors.apiKeyLabel')} ({activeCloudCatalog.shortLabel})
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={cloudApiKey}
                        onChange={(e) => {
                          setCloudApiKey(e.target.value.trim());
                          setCloudSavedNotice(false);
                          setCloudValidation(null);
                        }}
                        placeholder={`${t('connectors.apiKeyPh')} (${getExpectedKeyFormat(cloudProvider)})`}
                        autoComplete="off"
                        className="w-full bg-black/55 border border-white/15 rounded-xl pl-3.5 pr-10 py-2.5 font-mono-tabular text-xs text-white placeholder:text-zinc-500 outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        aria-label={showKey ? t('byok.hideKey') : t('byok.showKey')}
                        onClick={() => setShowKey((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {showKey ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-zinc-300">
                        {t('connectors.modelLabel')}
                      </label>
                      {cloudProvider === 'groq' && (
                        <button
                          type="button"
                          disabled={loadingGroqModels || !cloudApiKey.trim()}
                          onClick={() => void handleLoadGroqModels()}
                          className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-sky-300 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${loadingGroqModels ? 'animate-spin' : ''}`} />
                          <span>{t('byok.loadGroqModels')}</span>
                        </button>
                      )}
                    </div>
                    <select
                      value={
                        (cloudProvider === 'groq' ? groqModels : activeCloudCatalog.models).some(
                          (m) => m.id === cloudModel
                        )
                          ? cloudModel
                          : activeCloudCatalog.defaultModel
                      }
                      onChange={(e) => {
                        setCloudModel(e.target.value);
                        setCloudSavedNotice(false);
                        setCloudValidation(null);
                      }}
                      className="w-full bg-black/55 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-sky-400"
                    >
                      {(cloudProvider === 'groq' ? groqModels : activeCloudCatalog.models).map(
                        (m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>

                {cloudValidation && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                      cloudValidation.ok
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-100'
                        : 'border-rose-500/40 bg-rose-500/12 text-rose-100'
                    }`}
                  >
                    <span className="font-semibold">{cloudValidation.headline}</span>
                    <span className="text-[11px] opacity-90">{cloudValidation.detail}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-zinc-500">
                    {t('connectors.keyStorageHint')}
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {cloudSavedNotice && !cloudValidation && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t('connectors.aiSaved')}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={!cloudApiKey.trim() || validatingCloudKey}
                      onClick={() => void handleValidateCloudKey()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-white/20 bg-white/[0.06] hover:bg-white/12 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {validatingCloudKey ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Zap className="w-3.5 h-3.5 text-emerald-300" />
                      )}
                      <span>{t('byok.testValidateBtn')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!cloudApiKey.trim()}
                      onClick={handleSaveCloudAi}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-sky-500 text-zinc-950 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t('aiHub.saveAndActivateBtn')}</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* CARTE 3 : SERVEUR PRIVÉ / ENDPOINT LIBRE (AVANCÉ, REPLIÉ PAR DÉFAUT) */}
              <section className="rounded-2xl border border-white/10 bg-white/[0.015] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsCustomOpen((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Server className="w-4 h-4 text-zinc-400 shrink-0" />
                    <div>
                      <span className="text-xs font-semibold text-zinc-200">
                        {t('aiHub.card3Title')}
                      </span>
                      <span className="ml-2 text-[11px] text-zinc-500">
                        {t('aiHub.card3Hint')}
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${
                      isCustomOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isCustomOpen && (
                  <div className="px-5 pb-5 pt-2 border-t border-white/10 space-y-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                          {t('connectors.customUrlField')}
                        </label>
                        <input
                          value={customUrl}
                          onChange={(e) => {
                            setCustomUrl(e.target.value);
                            setCustomSavedNotice(false);
                          }}
                          placeholder="http://localhost:8080/v1"
                          className="w-full bg-black/55 border border-white/15 rounded-xl px-3.5 py-2 font-mono-tabular text-xs text-white outline-none focus:border-sky-400"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                          {t('connectors.customModelField')}
                        </label>
                        <input
                          value={customModel}
                          onChange={(e) => {
                            setCustomModel(e.target.value);
                            setCustomSavedNotice(false);
                          }}
                          placeholder="local-model"
                          className="w-full bg-black/55 border border-white/15 rounded-xl px-3.5 py-2 font-mono-tabular text-xs text-white outline-none focus:border-sky-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        {t('connectors.customKeyField')}
                      </label>
                      <input
                        type="password"
                        value={customKey}
                        onChange={(e) => {
                          setCustomKey(e.target.value);
                          setCustomSavedNotice(false);
                        }}
                        placeholder={t('connectors.apiKeyPh')}
                        autoComplete="off"
                        className="w-full bg-black/55 border border-white/15 rounded-xl px-3.5 py-2 font-mono-tabular text-xs text-white outline-none focus:border-sky-400"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      {onOpenAiConsole ? (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAiConsole();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs border border-white/15 bg-white/[0.04] hover:bg-white/10 text-zinc-300 cursor-pointer"
                        >
                          <MaestroCodeIcon size={14} className="text-emerald-400" />
                          <span>{t('console.openBtn')}</span>
                        </button>
                      ) : (
                        <span />
                      )}

                      <div className="flex items-center gap-3">
                        {customSavedNotice && (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t('connectors.aiSaved')}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveCustomEndpoint}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('aiHub.saveAndActivateBtn')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
