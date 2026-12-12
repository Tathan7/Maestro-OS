import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  GitBranch,
  Layers,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  ComptaState,
  MaestroLearningMemory,
  ProjectData,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { loadLearningMemory } from '../utils/learningMemory';
import {
  collectSdkStorageSnapshot,
  createMaestroBuildCartridge,
  downloadMaestroBuildCartridge,
  loadCopilotCustomInstructions,
  saveCopilotCustomInstructions,
  summarizeBuildCartridge,
  validateMaestroBuild,
  type BuildIdentitySummary,
  type MaestroBuildCartridge,
} from '../utils/maestroBuildManager';
import { THEMES, type AppThemeKey } from '../utils/themes';

interface MaestroBuildsModalProps {
  isOpen: boolean;
  projectData: ProjectData;
  comptaState: ComptaState;
  themeKey: AppThemeKey;
  onClose: () => void;
  onReplaceWithBuild: (cartridge: MaestroBuildCartridge) => void;
  onGraftBuild: (cartridge: MaestroBuildCartridge) => void;
  onToast: (msg: string) => void;
}

export function MaestroBuildsModal({
  isOpen,
  projectData,
  comptaState,
  themeKey,
  onClose,
  onReplaceWithBuild,
  onGraftBuild,
  onToast,
}: MaestroBuildsModalProps) {
  const { lang, t } = useI18n();
  const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');
  const [buildName, setBuildName] = useState('');
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [customInstructions, setCustomInstructions] = useState('');
  const [includePersonalData, setIncludePersonalData] = useState(false);

  const [dragOver, setDragOver] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [loadedCartridge, setLoadedCartridge] =
    useState<MaestroBuildCartridge | null>(null);
  const [loadedSummary, setLoadedSummary] = useState<BuildIdentitySummary | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) return;
    setBuildName(projectData.title || 'Maestro Custom Build');
    setAuthor('');
    setDescription('');
    setCustomInstructions(loadCopilotCustomInstructions());
    setIncludePersonalData(false);
    setImportError(null);
    setLoadedCartridge(null);
    setLoadedSummary(null);
  }, [isOpen, projectData.title]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [isOpen, onClose]);

  const exportStats = useMemo(() => {
    const sdkKeys = Object.keys(collectSdkStorageSnapshot()).length;
    const draft = createMaestroBuildCartridge({
      projectData,
      themeKey,
      metadata: {
        name: buildName || projectData.title,
        author: author || 'MAESTRO Architect',
        description,
      },
      includePersonalData: false,
    });
    const sum = summarizeBuildCartridge(draft);
    return {
      poles: sum.poleCount,
      modules: sum.customModuleCount,
      edges: sum.edgeCount,
      sdk: sdkKeys,
    };
  }, [projectData, themeKey, buildName, author, description]);

  if (!isOpen) return null;

  function handleExportBuild() {
    saveCopilotCustomInstructions(customInstructions);
    const memory: MaestroLearningMemory | undefined = includePersonalData
      ? loadLearningMemory()
      : undefined;
    const cartridge = createMaestroBuildCartridge({
      projectData,
      themeKey,
      metadata: {
        name: buildName.trim() || projectData.title || 'Maestro Build',
        author: author.trim() || 'MAESTRO Architect',
        description: description.trim(),
      },
      includePersonalData,
      comptaState: includePersonalData ? comptaState : undefined,
      learningMemory: memory,
      copilotPersona: {
        activePersona:
          themeKey === 'purple'
            ? 'study'
            : themeKey === 'green'
              ? 'compta'
              : themeKey === 'red'
                ? 'project'
                : 'nu',
        customInstructions,
      },
    });
    downloadMaestroBuildCartridge(cartridge);
    onToast(t('builds.exportedToast', { name: cartridge.metadata.name }));
  }

  async function processImportedFile(file: File) {
    setImportError(null);
    setLoadedCartridge(null);
    setLoadedSummary(null);
    try {
      const text = await file.text();
      const validation = validateMaestroBuild(text, lang);
      if (!validation.valid) {
        setImportError(validation.errorMessage);
        return;
      }
      setLoadedCartridge(validation.cartridge);
      setLoadedSummary(validation.summary);
    } catch {
      setImportError(t('backup.importError'));
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processImportedFile(file);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processImportedFile(file);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('builds.title')}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#08090f] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#05060a] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-400/15 border border-purple-400/40 flex items-center justify-center shrink-0">
              <Package className="w-4.5 h-4.5 text-purple-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                {t('builds.title')}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {t('builds.subtitle')}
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

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-white/10 bg-white/[0.02] flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`px-3.5 py-2 rounded-t-lg text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
              activeTab === 'export'
                ? 'border-purple-400 text-white bg-purple-400/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {t('builds.tabExport')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-3.5 py-2 rounded-t-lg text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
              activeTab === 'import'
                ? 'border-sky-400 text-white bg-sky-400/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {t('builds.tabImport')}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 select-text">
          {activeTab === 'export' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1">
                    {t('builds.nameLabel')}
                  </label>
                  <input
                    value={buildName}
                    onChange={(e) => setBuildName(e.target.value)}
                    placeholder={t('builds.namePh')}
                    className="w-full bg-black/55 border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-purple-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1">
                    {t('builds.authorLabel')}
                  </label>
                  <input
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder={t('builds.authorPh')}
                    className="w-full bg-black/55 border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1">
                  {t('builds.descLabel')}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('builds.descPh')}
                  className="w-full resize-none bg-black/55 border border-white/15 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1">
                  {t('builds.personaLabel')}
                </label>
                <textarea
                  rows={2}
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  placeholder={t('builds.personaPh')}
                  className="w-full resize-none bg-black/55 border border-white/15 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none focus:border-purple-400"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-white/12 bg-white/[0.02] hover:border-white/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePersonalData}
                  onChange={(e) => setIncludePersonalData(e.target.checked)}
                  className="mt-0.5 accent-purple-400 w-4 h-4 cursor-pointer shrink-0"
                />
                <div>
                  <div className="text-xs font-medium text-white">
                    {t('builds.includePersonal')}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {t('builds.includePersonalHint')}
                  </div>
                </div>
              </label>

              <div className="px-3.5 py-2.5 rounded-xl bg-black/45 border border-white/10 font-mono-tabular text-[11px] text-zinc-300 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                <span>{t('builds.exportSummary', exportStats)}</span>
              </div>

              <button
                type="button"
                onClick={handleExportBuild}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{t('builds.downloadBtn')}</span>
              </button>
            </>
          ) : (
            <>
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center gap-2 p-6 rounded-xl border border-dashed text-center cursor-pointer transition-colors ${
                  dragOver
                    ? 'border-sky-400 bg-sky-400/10'
                    : 'border-white/25 bg-black/40 hover:border-white/50'
                }`}
              >
                <Upload className="w-5 h-5 text-sky-300" />
                <div className="text-xs font-semibold text-white">
                  {t('builds.dropTitle')}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {t('builds.dropSubtitle')}
                </div>
                <input
                  type="file"
                  accept=".maestro,.json,application/json"
                  onChange={handleFileInput}
                  className="hidden"
                />
              </label>

              {importError && (
                <div className="p-3.5 rounded-xl border border-rose-400/45 bg-rose-500/12 flex items-start gap-2.5 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {loadedCartridge && loadedSummary && (
                <div className="p-4 rounded-xl border border-sky-400/35 bg-sky-400/[0.05] space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>
                          {t('builds.identityTitle')} · v{loadedSummary.schemaVersion}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-white mt-1">
                        {loadedSummary.name}
                      </h3>
                    </div>
                    <span
                      title={t(`theme.${loadedSummary.theme}`)}
                      className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0 mt-1"
                      style={{
                        backgroundColor:
                          THEMES[loadedSummary.theme]?.dotColor || '#38bdf8',
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3 h-3 text-zinc-400" />
                      <span>
                        {t('builds.authorMeta', { author: loadedSummary.author })}
                      </span>
                    </span>
                    <span className="font-mono-tabular text-zinc-500">
                      {new Date(loadedSummary.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  {loadedSummary.description && (
                    <p className="text-xs text-zinc-300 leading-relaxed bg-black/40 p-2.5 rounded-lg border border-white/10">
                      {loadedSummary.description}
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2.5 rounded-lg bg-black/45 border border-white/10 text-[11px] font-mono-tabular text-zinc-200 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="truncate">
                        {t('builds.spheresStat', {
                          count: loadedSummary.totalSphereCount,
                        })}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/45 border border-white/10 text-[11px] font-mono-tabular text-zinc-200 flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span className="truncate">
                        {t('builds.modulesStat', {
                          count: loadedSummary.customModuleCount,
                        })}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/45 border border-white/10 text-[11px] font-mono-tabular text-zinc-200 flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">
                        {t('builds.edgesStat', {
                          count: loadedSummary.edgeCount,
                        })}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/45 border border-white/10 text-[11px] font-mono-tabular text-zinc-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">
                        {t('builds.sdkStat', {
                          count: loadedSummary.sdkKeyCount,
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] font-mono-tabular">
                    {loadedSummary.hasPersonalData ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-400/12 border border-amber-400/35 text-amber-200">
                        {t('builds.personalIncludedBadge')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-400/12 border border-emerald-400/35 text-emerald-200">
                        {t('builds.cleanTemplateBadge')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onReplaceWithBuild(loadedCartridge)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-white/25 bg-white/[0.06] hover:bg-white/15 text-white cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-sky-300" />
                      <span>{t('builds.replaceBtn')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onGraftBuild(loadedCartridge)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('builds.graftBtn')}</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
