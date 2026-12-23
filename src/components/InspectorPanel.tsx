import { useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Copy,
  Download,
  ExternalLink,
  FolderUp,
  GitBranch,
  GraduationCap,
  Link2,
  Maximize2,
  Pencil,
  Plus,
  Presentation,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  MaestroCodeIcon,
  MaestroComptaIcon,
  MaestroModulesIcon,
  MaestroPartitionIcon,
} from './MaestroIcons';
import { PARTITION_STUDIO_URL } from './LandingGate';
import { StructuredTaskSheetCard } from './StructuredTaskSheetCard';
import type {
  ComptaTab,
  LangCode,
  ProjectData,
  SelectionState,
  SpatialEdgeKind,
  StudioLinkInfo,
} from '../types/maestro';
import { SimpleVocabBanner, VocabularyToggle } from './VocabularyToggle';
import { getInspectorVocabHint, useVocabularyMode } from '../utils/vocabularyMode';
import { useI18n } from '../i18n/translations';
import {
  getLocalizedNodeDescription,
  getLocalizedNodeFile,
  getLocalizedNodeSource,
  getLocalizedNodeTitle,
  getLocalizedProjectDomain,
} from '../utils/nodeLocalization';
import {
  countAllSubSpheres,
  flattenSpatialNodes,
  getSubSphereAtPath,
  resolveSubPath,
} from '../utils/spatialGraph';

interface InspectorPanelProps {
  projectData: ProjectData;
  selection: SelectionState;
  studioLink: StudioLinkInfo | null;
  isSyncingStudioLink: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onSelect: (
    type: SelectionState['type'],
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onOpenFullscreen: (
    type: SelectionState['type'],
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onOpenCompta: (tab: ComptaTab) => void;
  onDeployComptaPlanets?: () => void;
  onStartComptaBlank?: () => void;
  onOpenPortal: () => void;
  onOpenCodeStudio: (
    poleIdx?: number,
    subPath?: number[],
    options?: { focusAi?: boolean }
  ) => void;
  onAddPlanet: (name: string, tasksText?: string) => void;
  onAddSubSphere: (poleIdx: number, name: string, parentSubPath?: number[]) => void;
  onRenamePole: (poleIdx: number, name: string, role: string) => void;
  onDeletePole: (poleIdx: number) => void;
  onEditSubSphere: (
    poleIdx: number,
    subIdx: number,
    name: string,
    description: string,
    subPath?: number[]
  ) => void;
  onDeleteSubSphere: (poleIdx: number, subIdx: number, subPath?: number[]) => void;
  onFileAudit: (
    e: ChangeEvent<HTMLInputElement>,
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onForceApprove: (poleIdx: number, subIdx: number, subPath?: number[]) => void;
  onAddEdge: (fromId: string, toId: string, kind: SpatialEdgeKind) => void;
  onDeleteEdge: (edgeId: string) => void;
  onSyncStudioLink: (copyToClipboard?: boolean) => void;
  onExportPptx?: () => void;
  onExportJson: (ext?: 'json' | 'maestro') => void;
  onImportJsonFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onToggleTaskStep?: (
    poleIdx: number,
    subPath: number[],
    stepIndex: number,
    nextCompleted: number[]
  ) => void;
  isCollapsed?: boolean;
  panelWidth?: number;
  onToggleCollapse?: () => void;
  onResizeWidth?: (width: number) => void;
}

export function InspectorPanel({
  projectData,
  selection,
  studioLink,
  isSyncingStudioLink,
  canUndo,
  onUndo,
  onSelect,
  onOpenFullscreen,
  onOpenCompta,
  onDeployComptaPlanets,
  onStartComptaBlank,
  onOpenPortal,
  onOpenCodeStudio,
  onAddPlanet,
  onAddSubSphere,
  onRenamePole,
  onDeletePole,
  onEditSubSphere,
  onDeleteSubSphere,
  onFileAudit,
  onForceApprove,
  onAddEdge,
  onDeleteEdge,
  onSyncStudioLink,
  onExportPptx,
  onExportJson,
  onImportJsonFile,
  onToggleTaskStep,
  isCollapsed = false,
  panelWidth,
  onToggleCollapse,
  onResizeWidth,
}: InspectorPanelProps) {
  const { lang, t } = useI18n();
  const { vocabMode } = useVocabularyMode();
  const inspectorVocabHint = getInspectorVocabHint(lang as LangCode, vocabMode);
  const dragStateRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [newPlanetName, setNewPlanetName] = useState('');
  const [newPlanetTasks, setNewPlanetTasks] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newChildName, setNewChildName] = useState('');
  const [targetPoleIdx, setTargetPoleIdx] = useState<number>(0);
  const [editingPoleIdx, setEditingPoleIdx] = useState<number | null>(null);
  const [editPoleName, setEditPoleName] = useState('');
  const [editPoleRole, setEditPoleRole] = useState('');
  const [editingSubKey, setEditingSubKey] = useState<string | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubDesc, setEditSubDesc] = useState('');
  const [edgeFromId, setEdgeFromId] = useState('');
  const [edgeToId, setEdgeToId] = useState('');
  const [edgeKind, setEdgeKind] = useState<SpatialEdgeKind>('logical');

  let total = 0;
  let verified = 0;
  let warns = 0;
  projectData.poles.forEach((p) => {
    const counts = countAllSubSpheres(p.subSpheres);
    total += counts.total;
    verified += counts.verified;
    warns += counts.warnings;
  });
  const pct = total ? Math.round((verified / total) * 100) : 0;

  const selectedPole =
    selection.poleIdx >= 0 ? projectData.poles[selection.poleIdx] : null;
  const activeSubPath = resolveSubPath(selection);
  const selectedSub =
    selection.type === 'sub' && selectedPole && activeSubPath.length > 0
      ? getSubSphereAtPath(projectData.poles, selection.poleIdx, activeSubPath)
      : null;
  const isLivrable = selectedPole?.id === 'livrable' && selection.type !== 'sub';
  const isStudy = Boolean(projectData.isStudyMode);

  const flatNodes = flattenSpatialNodes(projectData, lang);
  const edges = projectData.edges || [];
  const effectiveFromId =
    edgeFromId && flatNodes.some((n) => n.id === edgeFromId)
      ? edgeFromId
      : flatNodes[0]?.id || '';
  const effectiveToId =
    edgeToId && flatNodes.some((n) => n.id === edgeToId)
      ? edgeToId
      : flatNodes[1]?.id || flatNodes[0]?.id || '';

  void studioLink;
  void isSyncingStudioLink;
  void onSyncStudioLink;
  const externalPath = PARTITION_STUDIO_URL;
  const fullExternalUrl = PARTITION_STUDIO_URL;

  function handleCopyLink() {
    void navigator.clipboard?.writeText(fullExternalUrl).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  function handleCreatePlanetSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newPlanetName.trim()) return;
    onAddPlanet(newPlanetName, newPlanetTasks);
    setNewPlanetName('');
    setNewPlanetTasks('');
  }

  function handleCreateSubSubmit(e: FormEvent, explicitPoleIdx?: number) {
    e.preventDefault();
    if (!newSubName.trim()) return;
    const poleToUse =
      typeof explicitPoleIdx === 'number'
        ? explicitPoleIdx
        : projectData.poles.length > 0
          ? Math.min(targetPoleIdx, projectData.poles.length - 1)
          : -1;
    onAddSubSphere(poleToUse, newSubName);
    setNewSubName('');
  }

  function handleCreateChildSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newChildName.trim() || selection.poleIdx < 0 || activeSubPath.length === 0) return;
    onAddSubSphere(selection.poleIdx, newChildName, activeSubPath);
    setNewChildName('');
  }

  function handleCreateEdgeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!effectiveFromId || !effectiveToId || effectiveFromId === effectiveToId) return;
    onAddEdge(effectiveFromId, effectiveToId, edgeKind);
  }

  function handleResizePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!onResizeWidth) return;
    e.preventDefault();
    const startWidth = panelWidth ?? 370;
    dragStateRef.current = { startX: e.clientX, startWidth };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues in synthetic tests
    }
  }

  function handleResizePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStateRef.current || !onResizeWidth) return;
    const delta = dragStateRef.current.startX - e.clientX;
    const maxAllowed = Math.max(280, Math.min(540, Math.round(window.innerWidth * 0.52)));
    const nextWidth = Math.max(260, Math.min(maxAllowed, Math.round(dragStateRef.current.startWidth + delta)));
    onResizeWidth(nextWidth);
  }

  function handleResizePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    dragStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  }

  if (isCollapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapse}
        title={t('inspector.expandPanel')}
        aria-label={t('inspector.expandPanel')}
        className="maestro-surface-pill fixed right-0 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center justify-center gap-1.5 w-8 h-24 rounded-l-2xl border border-r-0 shadow-2xl cursor-pointer transition-all hover:w-9"
        style={{
          backgroundColor: 'var(--surface-card)',
          borderColor: 'var(--theme-border)',
          color: 'var(--text-primary)',
        }}
      >
        <span
          className="w-1 h-5 rounded-full"
          style={{ backgroundColor: 'var(--theme-main)' }}
        />
        <ChevronLeft className="w-4 h-4 shrink-0" style={{ color: 'var(--text-primary)' }} />
      </button>
    );
  }

  return (
    <>
      {onToggleCollapse && (
        <button
          type="button"
          onClick={onToggleCollapse}
          title={t('inspector.collapsePanel')}
          aria-label={t('inspector.collapsePanel')}
          className="maestro-surface-pill fixed right-1 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center justify-center gap-1.5 w-7 h-20 rounded-xl border shadow-2xl cursor-pointer transition-all hover:scale-105"
          style={{
            backgroundColor: 'var(--surface-card)',
            borderColor: 'var(--theme-border)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            className="w-1 h-4 rounded-full"
            style={{ backgroundColor: 'var(--theme-main)' }}
          />
          <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-primary)' }} />
        </button>
      )}
      <aside
        aria-label={t('inspector.controlCenter')}
        style={
          panelWidth
            ? { width: `min(${panelWidth}px, calc(100vw - 32px))` }
            : undefined
        }
        className="maestro-surface-card fixed right-5 top-[76px] bottom-[80px] z-20 w-[350px] xl:w-[390px] 2xl:w-[410px] max-w-[calc(100vw-40px)] rounded-2xl bg-[#0F131E]/92 border border-white/[0.10] shadow-2xl p-5 flex flex-col justify-between overflow-y-auto select-text leading-relaxed transition-colors"
      >
      {/* Left-edge drag-resize handle */}
      {onResizeWidth && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('inspector.resizePanel')}
          title={t('inspector.resizePanel')}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
          className="hidden md:flex absolute left-0 top-4 bottom-4 w-2.5 -translate-x-1/2 items-center justify-center cursor-col-resize z-30 group touch-none"
        >
          <span className="w-1 h-12 rounded-full bg-white/15 group-hover:bg-[var(--theme-main)] transition-colors" />
        </div>
      )}

      {/* BODY */}
      <div>
        {/* Quick Dossier Persistence & Undo Strip */}
        <div className="space-y-2 pb-3 mb-3 border-b border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono-tabular text-[10px] text-emerald-400/90 inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>{t('backup.autosaved')}</span>
            </span>
            <VocabularyToggle variant="compact" />
          </div>
          <SimpleVocabBanner hint={inspectorVocabHint} className="!py-2 !px-2.5" />

          <div className="flex flex-wrap items-center justify-end gap-1">
            {canUndo && (
              <button
                type="button"
                onClick={onUndo}
                title={t('crud.undo')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono-tabular border border-amber-400/35 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                <span>{t('crud.undo')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onExportJson('maestro')}
              title={t('backup.exportMaestroBtn')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono-tabular border border-purple-400/35 bg-purple-400/10 text-purple-200 hover:border-purple-400/60 cursor-pointer"
            >
              <Download className="w-3 h-3 text-purple-300" />
              <span>.MAESTRO</span>
            </button>
            <button
              type="button"
              onClick={() => onExportJson('json')}
              title={t('backup.exportBtn')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono-tabular border border-white/[0.1] bg-white/[0.03] text-[#E2E8F0] hover:border-white/30 cursor-pointer"
            >
              <Download className="w-3 h-3 text-sky-400" />
              <span>.JSON</span>
            </button>
            <label
              title={t('backup.importBtn')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono-tabular border border-white/[0.1] bg-white/[0.03] text-[#E2E8F0] hover:border-white/30 cursor-pointer"
            >
              <FolderUp className="w-3 h-3 text-emerald-400" />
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
          </div>
        </div>

        {selection.type === 'control' && (
          <>
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#94A3B8]">
              {t('inspector.controlCenter')}
            </p>
            <h1 className="text-xl font-semibold text-[#F1F5F9] tracking-tight mt-2 text-balance">
              {getLocalizedNodeTitle(projectData, lang)}
            </h1>
            {projectData.domain && (
              <div className="mt-1.5 inline-flex items-center gap-2 font-mono-tabular text-[10px] theme-accent-text">
                <span>
                  {t('inspector.domain')} : {getLocalizedProjectDomain(projectData, lang).toUpperCase()}
                </span>
              </div>
            )}

            {isStudy ? (
              <div className="mt-3 p-3.5 rounded-xl bg-[var(--theme-soft)] border border-[var(--theme-border)] text-xs text-[#E2E8F0] leading-relaxed flex items-start gap-2.5">
                <GraduationCap className="w-4 h-4 theme-accent-text shrink-0 mt-0.5" />
                <span>{t('inspector.studyNotice')}</span>
              </div>
            ) : projectData.poles.length === 0 ? (
              <div className="mt-3 p-3.5 rounded-xl bg-[var(--theme-soft)] border border-[var(--theme-border)] text-xs text-[#E2E8F0] leading-relaxed">
                {t('inspector.emptyNotice')}
              </div>
            ) : (
              <p className="text-xs text-[#94A3B8] leading-relaxed mt-2">
                {t('inspector.intro')}
              </p>
            )}

            {!isStudy && (
              <div className="grid grid-cols-2 gap-px bg-white/[0.08] border border-white/[0.08] rounded-lg overflow-hidden mt-4">
                <div className="bg-[#0A0C12]/80 px-3.5 py-3">
                  <div className="text-[10px] uppercase tracking-[0.08em] text-[#94A3B8]">
                    {t('inspector.maturity')}
                  </div>
                  <div className="font-mono-tabular text-base font-semibold text-[#F1F5F9] mt-1">
                    {pct}%{' '}
                    <span className="text-xs font-normal text-[#94A3B8]">
                      ({verified}/{total})
                    </span>
                  </div>
                </div>
                <div className="bg-[#0A0C12]/80 px-3.5 py-3">
                  <div className="text-[10px] uppercase tracking-[0.08em] text-[#94A3B8]">
                    {t('inspector.alerts')}
                  </div>
                  <div
                    className={`font-mono-tabular text-base font-semibold mt-1 ${
                      warns > 0 ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    {warns}
                  </div>
                </div>
              </div>
            )}

            {!isStudy &&
              (projectData.isComptaMode ||
                projectData.workspaceProfile === 'compta_quant') && (
                <div className="mt-4 space-y-2.5">
                  <div className="rounded-xl border border-emerald-400/25 bg-[rgba(12,15,24,0.82)] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                        <MaestroModulesIcon size={13} className="text-emerald-400 shrink-0" />
                        <span>{t('comptaDeploy.title')}</span>
                      </div>
                      <span className="font-mono-tabular text-[10px] text-[#94A3B8]">
                        {projectData.poles.length}/4
                      </span>
                    </div>

                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {t('comptaDeploy.orbitPreviewLabel')}
                    </div>

                    <div className="grid grid-cols-1 gap-1">
                      {(
                        [
                          ['gl_vat', t('comptaDeploy.planet1')],
                          ['expenses_jurisprudence', t('comptaDeploy.planet2')],
                          ['statements_payroll', t('comptaDeploy.planet3')],
                          ['quant_econometrics', t('comptaDeploy.planet4')],
                        ] as const
                      ).map(([poleId, label]) => {
                        const isInOrbit = projectData.poles.some(
                          (p) =>
                            p.id === poleId ||
                            p.name === label ||
                            getLocalizedNodeTitle(p, lang) === label
                        );
                        return (
                          <div
                            key={poleId}
                            className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06] text-[11px] text-[#E2E8F0]"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isInOrbit ? 'bg-emerald-400' : 'bg-slate-600'
                              }`}
                            />
                            <span className="truncate">{label}</span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-1.5 pt-1">
                      {onDeployComptaPlanets && (
                        <button
                          type="button"
                          onClick={onDeployComptaPlanets}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold text-[#05070C] bg-emerald-400 hover:bg-emerald-300 transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{t('comptaDeploy.deployFullBtn')}</span>
                        </button>
                      )}
                      {onStartComptaBlank && (
                        <button
                          type="button"
                          onClick={onStartComptaBlank}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium border border-white/15 bg-white/[0.04] text-[#E2E8F0] hover:bg-white/[0.09] transition cursor-pointer"
                        >
                          <span className="truncate">{t('comptaDeploy.startBlankBtn')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {projectData.isComptaMode && (
                    <button
                      type="button"
                      onClick={() => onOpenCompta('pnl')}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-emerald-400 bg-emerald-400/15 border border-emerald-400/45 hover:bg-emerald-400/25 cursor-pointer"
                    >
                      <MaestroComptaIcon size={14} />
                      <span>{t('inspector.openCompta')}</span>
                    </button>
                  )}
                </div>
              )}

            {!isStudy && (
              <div className="mt-4 space-y-3">
                <form
                  onSubmit={handleCreatePlanetSubmit}
                  className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2"
                >
                  <div className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t('inspector.createPlanet')}</span>
                  </div>
                  <input
                    value={newPlanetName}
                    onChange={(e) => setNewPlanetName(e.target.value)}
                    placeholder={t('inspector.planetNamePh')}
                    className="w-full bg-black/50 border border-white/12 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-white/45"
                  />
                  <div className="flex gap-2">
                    <input
                      value={newPlanetTasks}
                      onChange={(e) => setNewPlanetTasks(e.target.value)}
                      placeholder={t('inspector.planetTasksPh')}
                      className="flex-1 min-w-0 bg-black/50 border border-white/12 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder:text-zinc-500 outline-none focus:border-white/45"
                    />
                    <button
                      type="submit"
                      disabled={!newPlanetName.trim()}
                      className="px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-[11px] font-semibold hover:bg-zinc-200 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {t('inspector.createBtn')}
                    </button>
                  </div>
                </form>

                <form
                  onSubmit={(e) => handleCreateSubSubmit(e)}
                  className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2"
                >
                  <div className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t('inspector.addSub')}</span>
                  </div>
                  {projectData.poles.length > 0 && (
                    <select
                      value={Math.min(targetPoleIdx, projectData.poles.length - 1)}
                      onChange={(e) => setTargetPoleIdx(Number(e.target.value))}
                      className="w-full bg-black/50 border border-white/12 rounded-lg px-2.5 py-1.5 text-[11px] text-zinc-200 outline-none focus:border-white/45"
                    >
                      {projectData.poles.map((p, idx) => (
                        <option key={p.id} value={idx}>
                          {t('inspector.inPole', { name: getLocalizedNodeTitle(p, lang) })}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      placeholder={t('inspector.subNamePh')}
                      className="flex-1 min-w-0 bg-black/50 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-white/45"
                    />
                    <button
                      type="submit"
                      disabled={!newSubName.trim()}
                      className="px-3 py-1.5 rounded-lg bg-white/15 border border-white/25 text-white text-[11px] font-semibold hover:bg-white hover:text-zinc-950 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {t('inspector.addBtn')}
                    </button>
                  </div>
                </form>

                {flatNodes.length >= 2 && (
                  <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
                    <div className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-sky-400" />
                      <span>{t('graph.edgesTitle', { count: edges.length })}</span>
                    </div>

                    <form onSubmit={handleCreateEdgeSubmit} className="space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          aria-label={t('graph.edgeFrom')}
                          value={effectiveFromId}
                          onChange={(e) => setEdgeFromId(e.target.value)}
                          className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2 py-1.5 text-[10px] text-[#E2E8F0] outline-none"
                        >
                          {flatNodes.map((n) => (
                            <option key={`from_${n.id}`} value={n.id}>
                              {n.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={t('graph.edgeTo')}
                          value={effectiveToId}
                          onChange={(e) => setEdgeToId(e.target.value)}
                          className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2 py-1.5 text-[10px] text-[#E2E8F0] outline-none"
                        >
                          {flatNodes.map((n) => (
                            <option key={`to_${n.id}`} value={n.id}>
                              {n.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex gap-1.5">
                        <select
                          value={edgeKind}
                          onChange={(e) => setEdgeKind(e.target.value as SpatialEdgeKind)}
                          className="flex-1 bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2 py-1.5 text-[10px] text-[#E2E8F0] outline-none"
                        >
                          <option value="logical">{t('graph.edgeKindLogical')}</option>
                          <option value="financial">{t('graph.edgeKindFinancial')}</option>
                          <option value="data">{t('graph.edgeKindData')}</option>
                        </select>
                        <button
                          type="submit"
                          disabled={!effectiveFromId || !effectiveToId || effectiveFromId === effectiveToId}
                          className="px-3 py-1.5 rounded-lg bg-sky-400/20 border border-sky-400/45 text-sky-200 text-[10px] font-semibold hover:bg-sky-400/30 disabled:opacity-45 cursor-pointer shrink-0"
                        >
                          {t('graph.edgeAddBtn')}
                        </button>
                      </div>
                    </form>

                    {edges.length > 0 && (
                      <div className="space-y-1 max-h-28 overflow-y-auto pt-1">
                        {edges.map((edge) => {
                          const fromNode = flatNodes.find((n) => n.id === edge.fromId);
                          const toNode = flatNodes.find((n) => n.id === edge.toId);
                          const dotCls =
                            edge.kind === 'financial'
                              ? 'bg-emerald-400'
                              : edge.kind === 'data'
                                ? 'bg-purple-400'
                                : 'bg-sky-400';
                          return (
                            <div
                              key={edge.id}
                              className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-black/45 border border-white/10 text-[10px] text-zinc-300"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} />
                                <span className="truncate">
                                  {fromNode?.label || edge.fromId} → {toNode?.label || edge.toId}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onDeleteEdge(edge.id)}
                                title={t('crud.delete')}
                                className="text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {projectData.poles.length > 0 && (
              <div className="mt-5">
                <p className="text-[11px] uppercase tracking-[0.14em] text-zinc-400 mb-2">
                  {t('inspector.orbiting', { count: projectData.poles.length })}
                </p>
                <div className="space-y-2">
                  {projectData.poles.map((p, idx) => {
                    const poleCounts = countAllSubSpheres(p.subSpheres);
                    const ok = poleCounts.verified;
                    const isEditingThis = editingPoleIdx === idx;
                    if (isEditingThis) {
                      return (
                        <div
                          key={p.id}
                          className="rounded-lg border border-sky-400/50 bg-[#0A0C12]/80 p-3 space-y-2"
                        >
                          <input
                            value={editPoleName}
                            onChange={(e) => setEditPoleName(e.target.value)}
                            placeholder={t('crud.poleName')}
                            className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                          />
                          <input
                            value={editPoleRole}
                            onChange={(e) => setEditPoleRole(e.target.value)}
                            placeholder={t('crud.poleRole')}
                            className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-[11px] text-zinc-200 outline-none"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingPoleIdx(null)}
                              className="px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-white border border-white/12 cursor-pointer"
                            >
                              {t('crud.cancel')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (editPoleName.trim()) {
                                  onRenamePole(idx, editPoleName.trim(), editPoleRole.trim());
                                }
                                setEditingPoleIdx(null);
                              }}
                              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                            >
                              {t('crud.save')}
                            </button>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={p.id}
                        className="group bg-white/[0.02] border border-white/10 hover:bg-white/[0.06] hover:border-white/30 rounded-lg px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            isStudy
                              ? onOpenFullscreen('pole', idx, -1)
                              : onSelect('pole', idx, -1)
                          }
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="text-xs font-medium text-white truncate">
                            {getLocalizedNodeTitle(p, lang)}
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
                            {getLocalizedNodeDescription(p, lang)}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {!isStudy && (
                            <>
                              <button
                                type="button"
                                title={t('crud.rename')}
                                onClick={() => {
                                  setEditingPoleIdx(idx);
                                  setEditPoleName(getLocalizedNodeTitle(p, lang));
                                  setEditPoleRole(getLocalizedNodeDescription(p, lang));
                                }}
                                className="p-1 rounded text-zinc-400 hover:text-sky-300 hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title={t('crud.delete')}
                                onClick={() => onDeletePole(idx)}
                                className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-white/10 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          <span className="font-mono-tabular text-xs text-white pl-1">
                            {poleCounts.total > 0
                              ? `${ok}/${poleCounts.total} →`
                              : '→'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {selection.type !== 'control' && isLivrable && (
          <>
            <button
              type="button"
              onClick={() => onSelect('control', -1, -1)}
              className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-zinc-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>{t('inspector.controlCenter')}</span>
            </button>

            <div className="mt-3 flex items-center gap-2">
              <span className="font-mono-tabular text-[10px] px-2 py-0.5 rounded bg-sky-400/15 border border-sky-400/35 text-sky-300">
                {t('doc.badge')}
              </span>
            </div>

            <h2 className="text-xl font-semibold text-white tracking-tight mt-2.5">
              {t('doc.title')}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed mt-2">
              {t('doc.panelDesc')}
            </p>

            <div className="mt-5 p-4 rounded-xl bg-[#0A0C12]/65 border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between text-[11px] text-[#E2E8F0]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Link2 className="w-3.5 h-3.5 text-sky-400" />
                  <span>{t('header.studioDocBtn')}</span>
                </span>
                <span className="font-mono-tabular text-[10px] text-emerald-400">
                  Orchestra Suite
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0A0C12]/80 border border-white/[0.08] font-mono-tabular text-[11px] text-[#94A3B8] break-all select-all">
                {fullExternalUrl}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? t('doc.copied') : t('doc.copyLink')}</span>
                </button>

                <a
                  href={PARTITION_STUDIO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] whitespace-nowrap"
                >
                  <MaestroPartitionIcon size={13} className="text-[#94A3B8]" />
                  <span>{t('landingGate.partitionLink')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                </a>
              </div>

              {onExportPptx && (
                <button
                  type="button"
                  onClick={onExportPptx}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold border border-amber-400/45 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 cursor-pointer"
                >
                  <Presentation className="w-3.5 h-3.5" />
                  <span>{t('doc.exportPptx')}</span>
                </button>
              )}
            </div>
          </>
        )}

        {selection.type === 'pole' && selectedPole && !isLivrable && (
          <>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelect('control', -1, -1)}
                className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-zinc-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>{t('inspector.controlCenter')}</span>
              </button>
              {!isStudy && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title={t('crud.rename')}
                    onClick={() => {
                      setEditingPoleIdx(selection.poleIdx);
                      setEditPoleName(getLocalizedNodeTitle(selectedPole, lang));
                      setEditPoleRole(getLocalizedNodeDescription(selectedPole, lang));
                    }}
                    className="p-1.5 rounded-md border border-white/12 bg-white/[0.03] text-zinc-300 hover:text-sky-300 hover:border-sky-400/40 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title={t('crud.delete')}
                    onClick={() => onDeletePole(selection.poleIdx)}
                    className="p-1.5 rounded-md border border-white/12 bg-white/[0.03] text-zinc-300 hover:text-rose-400 hover:border-rose-400/40 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {editingPoleIdx === selection.poleIdx ? (
              <div className="mt-2.5 p-3 rounded-lg border border-sky-400/50 bg-[#0A0C12]/80 space-y-2">
                <input
                  value={editPoleName}
                  onChange={(e) => setEditPoleName(e.target.value)}
                  placeholder={t('crud.poleName')}
                  className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                />
                <input
                  value={editPoleRole}
                  onChange={(e) => setEditPoleRole(e.target.value)}
                  placeholder={t('crud.poleRole')}
                  className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-[11px] text-zinc-200 outline-none"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingPoleIdx(null)}
                    className="px-2.5 py-1 rounded text-[11px] text-zinc-400 hover:text-white border border-white/15 cursor-pointer"
                  >
                    {t('crud.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editPoleName.trim()) {
                        onRenamePole(selection.poleIdx, editPoleName.trim(), editPoleRole.trim());
                      }
                      setEditingPoleIdx(null);
                    }}
                    className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                  >
                    {t('crud.save')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h2 className="text-xl font-semibold text-white tracking-tight mt-2.5">
                  {getLocalizedNodeTitle(selectedPole, lang)}
                </h2>
                <p className="text-xs text-zinc-400 leading-relaxed mt-1.5">
                  {getLocalizedNodeDescription(selectedPole, lang)}
                </p>
              </>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenFullscreen('pole', selection.poleIdx, -1)}
                className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold bg-sky-400/20 border border-sky-400/45 text-sky-200 hover:bg-sky-400/30 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{t('inspector.openFullscreen')}</span>
              </button>
              {!isStudy && (
                <button
                  type="button"
                  onClick={() => onOpenCodeStudio(selection.poleIdx)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold border border-purple-400/45 bg-purple-400/15 text-purple-100 hover:bg-purple-400/25 cursor-pointer"
                >
                  <MaestroCodeIcon size={14} className="text-purple-300" />
                  <span>{t('codeStudio.editCode')}</span>
                </button>
              )}
            </div>

            {!isStudy && (
              <>
                <form
                  onSubmit={(e) => handleCreateSubSubmit(e, selection.poleIdx)}
                  className="mt-4 p-3 rounded-xl bg-white/[0.025] border border-white/10 space-y-2"
                >
                  <div className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      {t('inspector.addSubInPole', { name: getLocalizedNodeTitle(selectedPole, lang) })}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      placeholder={t('inspector.subNamePh')}
                      className="flex-1 min-w-0 bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-white/35"
                    />
                    <button
                      type="submit"
                      disabled={!newSubName.trim()}
                      className="px-3 py-2 rounded-lg bg-[#E2E8F0] text-[#0A0C12] text-xs font-semibold hover:bg-[#F1F5F9] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {t('inspector.addBtn')}
                    </button>
                  </div>
                </form>

                <div className="mt-4">
                  <p className="text-[11px] uppercase tracking-[0.12em] text-zinc-400 mb-2">
                    {t('inspector.components', {
                      count: selectedPole.subSpheres.length,
                    })}
                  </p>
                  <div className="space-y-2.5">
                    {selectedPole.subSpheres.length === 0 ? (
                      <div className="p-3.5 rounded-lg border border-dashed border-white/12 text-xs text-zinc-500">
                        {t('inspector.noSub')}
                      </div>
                    ) : (
                      selectedPole.subSpheres.map((sub, sIdx) => {
                        const subPath = [sIdx];
                        const subKey = `${selection.poleIdx}_${subPath.join('.')}`;
                        if (editingSubKey === subKey) {
                          return (
                            <div
                              key={sub.id}
                              className="p-3 rounded-lg border border-sky-400/50 bg-[#0A0C12]/80 space-y-2"
                            >
                              <input
                                value={editSubName}
                                onChange={(e) => setEditSubName(e.target.value)}
                                placeholder={t('crud.subName')}
                                className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                              />
                              <input
                                value={editSubDesc}
                                onChange={(e) => setEditSubDesc(e.target.value)}
                                placeholder={t('crud.subDesc')}
                                className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-[11px] text-zinc-200 outline-none"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingSubKey(null)}
                                  className="px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-white border border-white/12 cursor-pointer"
                                >
                                  {t('crud.cancel')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editSubName.trim()) {
                                      onEditSubSphere(
                                        selection.poleIdx,
                                        sIdx,
                                        editSubName.trim(),
                                        editSubDesc.trim(),
                                        subPath
                                      );
                                    }
                                    setEditingSubKey(null);
                                  }}
                                  className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                                >
                                  {t('crud.save')}
                                </button>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div
                            key={sub.id}
                            className="bg-white/[0.02] border border-white/10 hover:bg-white/[0.06] hover:border-white/30 rounded-lg px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => onSelect('sub', selection.poleIdx, sIdx, subPath)}
                              className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                            >
                              {sub.status === 'verified' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                              ) : sub.status === 'warning' ? (
                                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                              ) : (
                                <CircleDashed className="w-4 h-4 text-zinc-400 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-white truncate">
                                  {getLocalizedNodeTitle(sub, lang)}
                                  {sub.children && sub.children.length > 0 && (
                                    <span className="ml-1.5 font-mono-tabular text-[10px] text-sky-300">
                                      (+{sub.children.length})
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono-tabular text-[10px] text-zinc-400 mt-0.5 truncate">
                                  {getLocalizedNodeFile(sub, lang) || getLocalizedNodeSource(sub, lang)}
                                </div>
                              </div>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                title={t('crud.edit')}
                                onClick={() => {
                                  setEditingSubKey(subKey);
                                  setEditSubName(getLocalizedNodeTitle(sub, lang));
                                  setEditSubDesc(getLocalizedNodeDescription(sub, lang));
                                }}
                                className="p-1 rounded text-zinc-400 hover:text-sky-300 hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title={t('crud.delete')}
                                onClick={() => onDeleteSubSphere(selection.poleIdx, sIdx, subPath)}
                                className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-white/10 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                              <ArrowRight className="w-3.5 h-3.5 text-zinc-400 ml-0.5" />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {selection.type === 'sub' &&
          selectedPole &&
          selectedSub &&
          (() => {
            const sub = selectedSub;
            const pathKey = activeSubPath.join('.');
            const subKey = `${selection.poleIdx}_${pathKey}`;
            const parentPath = activeSubPath.slice(0, -1);
            const parentSub =
              parentPath.length > 0
                ? getSubSphereAtPath(projectData.poles, selection.poleIdx, parentPath)
                : null;

            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      parentPath.length > 0
                        ? onSelect(
                            'sub',
                            selection.poleIdx,
                            parentPath[0] ?? 0,
                            parentPath
                          )
                        : onSelect('pole', selection.poleIdx, -1)
                    }
                    className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span className="truncate max-w-[200px]">
                      {parentSub ? getLocalizedNodeTitle(parentSub, lang) : getLocalizedNodeTitle(selectedPole, lang)}
                    </span>
                  </button>
                  {!isStudy && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title={t('crud.edit')}
                        onClick={() => {
                          setEditingSubKey(subKey);
                          setEditSubName(getLocalizedNodeTitle(sub, lang));
                          setEditSubDesc(getLocalizedNodeDescription(sub, lang));
                        }}
                        className="p-1.5 rounded-md border border-white/12 bg-white/[0.03] text-zinc-300 hover:text-sky-300 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title={t('crud.delete')}
                        onClick={() =>
                          onDeleteSubSphere(
                            selection.poleIdx,
                            activeSubPath[0] ?? 0,
                            activeSubPath
                          )
                        }
                        className="p-1.5 rounded-md border border-white/12 bg-white/[0.03] text-zinc-300 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {editingSubKey === subKey ? (
                  <div className="mt-2.5 p-3 rounded-lg border border-sky-400/50 bg-[#0A0C12]/80 space-y-2">
                    <input
                      value={editSubName}
                      onChange={(e) => setEditSubName(e.target.value)}
                      placeholder={t('crud.subName')}
                      className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <input
                      value={editSubDesc}
                      onChange={(e) => setEditSubDesc(e.target.value)}
                      placeholder={t('crud.subDesc')}
                      className="w-full bg-white/[0.05] border border-white/15 rounded px-2.5 py-1.5 text-[11px] text-zinc-200 outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingSubKey(null)}
                        className="px-2.5 py-1 rounded text-[11px] text-zinc-400 hover:text-white border border-white/15 cursor-pointer"
                      >
                        {t('crud.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editSubName.trim()) {
                            onEditSubSphere(
                              selection.poleIdx,
                              activeSubPath[0] ?? 0,
                              editSubName.trim(),
                              editSubDesc.trim(),
                              activeSubPath
                            );
                          }
                          setEditingSubKey(null);
                        }}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                      >
                        {t('crud.save')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <h2 className="text-xl font-semibold text-white tracking-tight mt-2.5">
                      {getLocalizedNodeTitle(sub, lang)}
                    </h2>
                    {getLocalizedNodeDescription(sub, lang) && (
                      <p className="text-xs text-zinc-300 leading-relaxed mt-1.5">
                        {getLocalizedNodeDescription(sub, lang)}
                      </p>
                    )}
                  </>
                )}
                <p className="font-mono-tabular text-[11px] text-zinc-400 mt-1.5">
                  {t('inspector.keywords')} {sub.keywords.join(' · ')}
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenFullscreen(
                        'sub',
                        selection.poleIdx,
                        activeSubPath[0] ?? 0,
                        activeSubPath
                      )
                    }
                    className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-400/20 border border-sky-400/45 text-sky-200 hover:bg-sky-400/30 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{t('inspector.openFullscreen')}</span>
                  </button>
                  {!isStudy && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCodeStudio(selection.poleIdx, activeSubPath)
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-purple-400/45 bg-purple-400/15 text-purple-100 hover:bg-purple-400/25 cursor-pointer"
                    >
                      <MaestroCodeIcon size={14} className="text-purple-300" />
                      <span>{t('codeStudio.editCode')}</span>
                    </button>
                  )}
                </div>

                {sub.taskSheet && (
                  <StructuredTaskSheetCard
                    sheet={sub.taskSheet}
                    onToggleStep={(stepIdx, nextCompleted) =>
                      onToggleTaskStep?.(
                        selection.poleIdx,
                        activeSubPath,
                        stepIdx,
                        nextCompleted
                      )
                    }
                  />
                )}

                {!isStudy && (
                  <div className="mt-4 p-3.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2.5">
                    <div className="text-[11px] font-semibold text-white flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Plus className="w-3.5 h-3.5 text-sky-400" />
                        <span>{t('graph.addChildSub')}</span>
                      </span>
                      <span className="font-mono-tabular text-[10px] text-zinc-400">
                        {t('graph.childCount', { count: sub.children?.length ?? 0 })}
                      </span>
                    </div>
                    <form onSubmit={handleCreateChildSubmit} className="flex gap-2">
                      <input
                        value={newChildName}
                        onChange={(e) => setNewChildName(e.target.value)}
                        placeholder={t('graph.childPlaceholder')}
                        className="flex-1 min-w-0 bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-white/35"
                      />
                      <button
                        type="submit"
                        disabled={!newChildName.trim()}
                        className="px-3 py-1.5 rounded-lg bg-[#E2E8F0] text-[#0A0C12] text-[11px] font-semibold hover:bg-[#F1F5F9] disabled:opacity-45 cursor-pointer shrink-0"
                      >
                        {t('inspector.addBtn')}
                      </button>
                    </form>
                    {sub.children && sub.children.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {sub.children.map((child, cIdx) => {
                          const childPath = [...activeSubPath, cIdx];
                          return (
                            <div
                              key={child.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] hover:border-white/25 text-xs"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onSelect(
                                    'sub',
                                    selection.poleIdx,
                                    childPath[0] ?? 0,
                                    childPath
                                  )
                                }
                                className="flex-1 flex items-center gap-2 min-w-0 text-left text-zinc-200 hover:text-white cursor-pointer"
                              >
                                <span className="truncate">{getLocalizedNodeTitle(child, lang)}</span>
                              </button>
                              <button
                                type="button"
                                title={t('crud.delete')}
                                onClick={() =>
                                  onDeleteSubSphere(
                                    selection.poleIdx,
                                    childPath[0] ?? 0,
                                    childPath
                                  )
                                }
                                className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                              <ArrowRight className="w-3 h-3 text-zinc-500 shrink-0" />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 p-4 rounded-xl bg-white/[0.02] border border-white/10">
                  {!isStudy && projectData.isComptaMode && sub.comptaAction && (
                    <button
                      type="button"
                      onClick={() => onOpenCompta(sub.comptaAction!)}
                      className="w-full mb-3 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold text-emerald-400 bg-emerald-400/15 border border-emerald-400/45 hover:bg-emerald-400/25 cursor-pointer"
                    >
                      <MaestroComptaIcon size={14} />
                      <span>{t('inspector.openComptaDedicated')}</span>
                    </button>
                  )}

                  {sub.url && (
                    <a
                      href={sub.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between text-xs text-white hover:underline mb-3"
                    >
                      <span>
                        {t('inspector.source')} {getLocalizedNodeSource(sub, lang)}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                    </a>
                  )}

                  <label className="flex flex-col items-center justify-center gap-1.5 border border-dashed border-white/25 bg-white/[0.02] hover:border-white hover:bg-white/[0.05] rounded-lg p-4 text-center text-xs text-zinc-200 cursor-pointer">
                    <Upload className="w-4 h-4 text-zinc-300" />
                    <span>
                      {getLocalizedNodeFile(sub, lang)
                        ? t('inspector.indexedReplace', { file: getLocalizedNodeFile(sub, lang) })
                        : t('inspector.dropDoc')}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.docx,.pptx,.ppt,.pages,.xlsx,.xls,.csv,.txt,.md,.json"
                      className="hidden"
                      onChange={(e) =>
                        onFileAudit(
                          e,
                          selection.poleIdx,
                          activeSubPath[0] ?? 0,
                          activeSubPath
                        )
                      }
                    />
                  </label>
                </div>

                {sub.audit && (
                  <div
                    className={`mt-4 p-3.5 rounded-xl border ${
                      sub.audit.passed
                        ? 'border-emerald-400/40 bg-emerald-400/[0.06]'
                        : 'border-amber-400/45 bg-amber-400/[0.08]'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 font-mono-tabular text-[11px] font-semibold ${
                        sub.audit.passed ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {sub.audit.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {sub.audit.passed
                          ? t('inspector.docValidated', {
                              count: sub.audit.chars || sub.audit.rows,
                            })
                          : t('inspector.docAlert')}
                      </span>
                    </div>

                    {sub.audit.issues.map((issue, idx) => (
                      <p key={idx} className="text-[11px] text-amber-200 mt-1.5">
                        — {issue}
                      </p>
                    ))}

                    {sub.rawContent && (
                      <div className="mt-2.5 p-2.5 bg-black/45 rounded-lg text-[11px] font-mono-tabular text-zinc-300 max-h-24 overflow-y-auto">
                        {sub.rawContent.slice(0, 350)}
                        {sub.rawContent.length > 350 ? '...' : ''}
                      </div>
                    )}

                    {!sub.audit.passed && (
                      <button
                        type="button"
                        onClick={() =>
                          onForceApprove(
                            selection.poleIdx,
                            activeSubPath[0] ?? 0,
                            activeSubPath
                          )
                        }
                        className="w-full mt-2.5 px-3 py-2 rounded-lg text-[11px] font-semibold text-amber-300 border border-amber-400/40 bg-amber-400/10 hover:bg-amber-400/20 cursor-pointer"
                      >
                        {t('inspector.forceApprove')}
                      </button>
                    )}
                  </div>
                )}
              </>
            );
          })()}
      </div>

      {/* FOOTER */}
      <div className="pt-4 mt-4 border-t border-white/[0.08]">
        {selection.type === 'control' &&
          (projectData.poles.length === 0 ? (
            <button
              type="button"
              onClick={onOpenPortal}
              className="w-full py-3 rounded-lg bg-[#E2E8F0] text-[#0A0C12] text-xs font-semibold hover:bg-[#F1F5F9] cursor-pointer transition-colors"
            >
              {t('inspector.openPortalCta')}
            </button>
          ) : (
            <a
              href={externalPath}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-lg bg-[#E2E8F0] text-[#0A0C12] text-xs font-semibold hover:bg-[#F1F5F9] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span>{t('inspector.openStudioCta')}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          ))}

        {selection.type !== 'control' && isLivrable && (
          <a
            href={externalPath}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 rounded-lg bg-[#E2E8F0] text-[#0A0C12] text-xs font-semibold hover:bg-[#F1F5F9] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span>{t('inspector.openStudioCta')}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        )}

        {selection.type === 'pole' && !isLivrable && (
          <button
            type="button"
            onClick={() => {
              const next = selection.poleIdx + 1;
              if (next < projectData.poles.length) {
                onSelect('pole', next, -1);
              } else {
                onSelect('control', -1, -1);
              }
            }}
            className="w-full py-3 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 cursor-pointer"
          >
            {selection.poleIdx + 1 < projectData.poles.length
              ? t('inspector.nextPole', {
                  name: getLocalizedNodeTitle(projectData.poles[selection.poleIdx + 1], lang),
                })
              : t('inspector.backControl')}
          </button>
        )}

        {selection.type === 'sub' && (
          <button
            type="button"
            onClick={() => {
              const parentPath = activeSubPath.slice(0, -1);
              if (parentPath.length > 0) {
                onSelect('sub', selection.poleIdx, parentPath[0] ?? 0, parentPath);
              } else {
                onSelect('pole', selection.poleIdx, -1);
              }
            }}
            className="w-full py-3 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 cursor-pointer"
          >
            {t('inspector.finishSub')}
          </button>
        )}
      </div>
    </aside>
    </>
  );
}
