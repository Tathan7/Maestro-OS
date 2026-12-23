import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  GitMerge,
  Layers,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  LangCode,
  Pole,
  ProjectData,
  ProjectResourceItem,
  ProjectRiskItem,
  ProjectWorkStatus,
  SelectionState,
  SubSphere,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  getLocalizedNodeDescription,
  getLocalizedNodeTitle,
  getLocalizedProjectObjective,
  getLocalizedProjectSummary,
} from '../utils/nodeLocalization';
import { cloneProject } from '../data/presets';
import {
  analyzeProjectBottlenecks,
  computePoleProgress,
  computeProjectProgress,
  decomposeGoalWithMozart,
  exportProjectMarkdownBrief,
  mergeProjectPoles,
  reorderProjectPoles,
  resolveSubWorkStatus,
  type ProjectBottleneckAlert,
} from '../utils/projectEngine';
import {
  MaestroMozartIcon,
  MaestroPartitionIcon,
  MaestroProjectIcon,
} from './MaestroIcons';
import { PARTITION_STUDIO_URL } from './LandingGate';

interface ProjectWorkspaceViewProps {
  projectData: ProjectData;
  onUpdateProjectData: (updater: (prev: ProjectData) => ProjectData) => void;
  onSelect: (sel: SelectionState) => void;
  onExportPptx?: () => void;
  onSyncStudioLink?: () => void;
  onToast?: (msg: string) => void;
}

type OperationalSubTab = 'roadmap' | 'kanban' | 'governance';

const WORK_STATUS_ORDER: ProjectWorkStatus[] = [
  'todo',
  'in_progress',
  'done',
  'blocked',
];

function statusStyle(ws: ProjectWorkStatus): {
  bg: string;
  text: string;
  border: string;
} {
  switch (ws) {
    case 'done':
      return {
        bg: 'bg-emerald-500/10',
        text: 'text-emerald-300',
        border: 'border-emerald-400/30',
      };
    case 'in_progress':
      return {
        bg: 'bg-amber-500/10',
        text: 'text-amber-300',
        border: 'border-amber-400/30',
      };
    case 'blocked':
      return {
        bg: 'bg-red-500/15',
        text: 'text-red-300',
        border: 'border-red-400/40',
      };
    default:
      return {
        bg: 'bg-white/[0.04]',
        text: 'text-slate-300',
        border: 'border-white/15',
      };
  }
}

export function ProjectWorkspaceView({
  projectData,
  onUpdateProjectData,
  onSelect,
  onExportPptx,
  onSyncStudioLink,
  onToast,
}: ProjectWorkspaceViewProps) {
  const { lang, t } = useI18n();
  const [subTab, setSubTab] = useState<OperationalSubTab>('roadmap');
  const [goalInput, setGoalInput] = useState('');
  const [goalTargetPole, setGoalTargetPole] = useState<number>(-1);
  const [isDecomposing, setIsDecomposing] = useState(false);

  const [isScanningBottlenecks, setIsScanningBottlenecks] = useState(false);
  const [bottleneckReport, setBottleneckReport] = useState<{
    alerts: ProjectBottleneckAlert[];
    recommendation: string;
  } | null>(null);

  const [addingPhase, setAddingPhase] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseRole, setNewPhaseRole] = useState('');

  const [addingSubForPole, setAddingSubForPole] = useState<number | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [newSubDue, setNewSubDue] = useState('');
  const [newSubAssignee, setNewSubAssignee] = useState('');

  const [mergeSourceIdx, setMergeSourceIdx] = useState<number | null>(null);
  const [kanbanPoleFilter, setKanbanPoleFilter] = useState<number>(-1);

  const [newRiskLabel, setNewRiskLabel] = useState('');
  const [newRiskSeverity, setNewRiskSeverity] = useState<'low' | 'medium' | 'high'>('medium');
  const [newRiskMitigation, setNewRiskMitigation] = useState('');

  const [newResourceRole, setNewResourceRole] = useState('');
  const [newResourceAlloc, setNewResourceAlloc] = useState('25%');

  const stats = useMemo(
    () => computeProjectProgress(projectData),
    [projectData]
  );

  const meta = projectData.projectMeta || {
    template: 'custom' as const,
    objective: '',
    deadline: '',
    executiveSummary: '',
    risks: [],
    resources: [],
    workingNotes: '',
  };

  const workStatusLabel = (ws: ProjectWorkStatus): string => {
    switch (ws) {
      case 'done':
        return t('projet.status.done');
      case 'in_progress':
        return t('projet.status.inProgress');
      case 'blocked':
        return t('projet.status.blocked');
      default:
        return t('projet.status.todo');
    }
  };

  const updateMeta = (patch: Partial<typeof meta>) => {
    onUpdateProjectData((prev) => {
      const next = cloneProject(prev);
      next.projectMeta = {
        ...(next.projectMeta || meta),
        ...patch,
      };
      return next;
    });
  };

  const handleDecomposeGoal = async () => {
    if (!goalInput.trim() || isDecomposing) return;
    setIsDecomposing(true);
    try {
      const res = await decomposeGoalWithMozart({
        projectData,
        goalText: goalInput,
        targetPoleIdx: goalTargetPole,
        lang: lang as LangCode,
      });
      onUpdateProjectData(() => res.nextProjectData);
      setGoalInput('');
      if (res.summary) onToast?.(res.summary);
    } finally {
      setIsDecomposing(false);
    }
  };

  const handleScanBottlenecks = async () => {
    if (isScanningBottlenecks) return;
    setIsScanningBottlenecks(true);
    try {
      const res = await analyzeProjectBottlenecks(projectData, lang as LangCode);
      setBottleneckReport(res);
    } finally {
      setIsScanningBottlenecks(false);
    }
  };

  const handleSetSubWorkStatus = (
    poleIdx: number,
    subIdx: number,
    ws: ProjectWorkStatus
  ) => {
    onUpdateProjectData((prev) => {
      const next = cloneProject(prev);
      const sub = next.poles[poleIdx]?.subSpheres[subIdx];
      if (!sub) return prev;
      sub.workStatus = ws;
      sub.status = ws === 'done' ? 'verified' : ws === 'blocked' ? 'warning' : 'empty';
      next.poles[poleIdx].progressPct = computePoleProgress(next.poles[poleIdx]);
      return next;
    });
  };

  const handleCycleSubStatus = (poleIdx: number, subIdx: number) => {
    const sub = projectData.poles[poleIdx]?.subSpheres[subIdx];
    if (!sub) return;
    const current = resolveSubWorkStatus(sub);
    const nextWs =
      WORK_STATUS_ORDER[
        (WORK_STATUS_ORDER.indexOf(current) + 1) % WORK_STATUS_ORDER.length
      ];
    handleSetSubWorkStatus(poleIdx, subIdx, nextWs);
  };

  const handleSetPoleWeight = (poleIdx: number, weight: number) => {
    onUpdateProjectData((prev) => {
      const next = cloneProject(prev);
      if (!next.poles[poleIdx]) return prev;
      next.poles[poleIdx].weight = Math.max(1, Math.min(5, weight));
      return next;
    });
  };

  const handleReorderPole = (fromIdx: number, toIdx: number) => {
    onUpdateProjectData((prev) => reorderProjectPoles(prev, fromIdx, toIdx));
  };

  const handleMergePole = (sourceIdx: number, targetIdx: number) => {
    onUpdateProjectData((prev) => mergeProjectPoles(prev, sourceIdx, targetIdx));
    setMergeSourceIdx(null);
    onToast?.(t('projet.mergedOk'));
  };

  const handleDeletePole = (poleIdx: number) => {
    if (projectData.poles.length <= 1) return;
    onUpdateProjectData((prev) => {
      const next = cloneProject(prev);
      const removed = next.poles[poleIdx];
      next.poles.splice(poleIdx, 1);
      if (removed) {
        next.edges = (next.edges || []).filter(
          (e) => e.fromId !== removed.id && e.toId !== removed.id
        );
      }
      return next;
    });
  };

  const handleCreatePhase = () => {
    if (!newPhaseName.trim()) return;
    onUpdateProjectData((prev) => {
      const next = cloneProject(prev);
      const num = next.poles.length + 1;
      const prefix = num < 10 ? `0${num}` : `${num}`;
      const poleId = `pole_${Date.now().toString(36)}`;
      const cleanName = /^\d+\./.test(newPhaseName.trim())
        ? newPhaseName.trim()
        : `${prefix}. ${newPhaseName.trim()}`;
      const newPole: Pole = {
        id: poleId,
        name: cleanName,
        role: newPhaseRole.trim() || t('projet.defaultPhaseRole'),
        weight: 3,
        progressPct: 0,
        dueDate: meta.deadline || '',
        subSpheres: [],
      };
      next.poles.push(newPole);
      if (next.poles.length >= 2) {
        const prevPole = next.poles[next.poles.length - 2];
        next.edges = [
          ...(next.edges || []),
          {
            id: `edge_${Date.now().toString(36)}`,
            fromId: prevPole.id,
            toId: newPole.id,
            kind: 'logical',
            label: `${prevPole.name.slice(0, 12)} → ${newPole.name.slice(0, 12)}`,
          },
        ];
      }
      return next;
    });
    setNewPhaseName('');
    setNewPhaseRole('');
    setAddingPhase(false);
  };

  const handleAddSubSphere = (poleIdx: number) => {
    if (!newSubName.trim()) return;
    onUpdateProjectData((prev) => {
      const next = cloneProject(prev);
      const pole = next.poles[poleIdx];
      if (!pole) return prev;
      const newSub: SubSphere = {
        id: `sub_${Date.now().toString(36)}`,
        name: newSubName.trim(),
        keywords: ['jalon'],
        source: 'Pilotage Projet',
        url: '',
        status: 'empty',
        workStatus: 'todo',
        dueDate: newSubDue.trim() || pole.dueDate || meta.deadline || '',
        assignee: newSubAssignee.trim(),
        file: '',
        rawContent: '',
        audit: null,
      };
      pole.subSpheres.push(newSub);
      pole.progressPct = computePoleProgress(pole);
      return next;
    });
    setNewSubName('');
    setNewSubDue('');
    setNewSubAssignee('');
    setAddingSubForPole(null);
  };

  const handleDeleteSubSphere = (poleIdx: number, subIdx: number) => {
    onUpdateProjectData((prev) => {
      const next = cloneProject(prev);
      const pole = next.poles[poleIdx];
      if (!pole) return prev;
      pole.subSpheres.splice(subIdx, 1);
      pole.progressPct = computePoleProgress(pole);
      return next;
    });
  };

  const handleDownloadBrief = () => {
    const md = exportProjectMarkdownBrief(projectData, lang as LangCode);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectData.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')}_brief.md`;
    a.click();
    URL.revokeObjectURL(url);
    onToast?.(t('projet.briefExported'));
  };

  const handleAddRisk = () => {
    if (!newRiskLabel.trim()) return;
    const item: ProjectRiskItem = {
      id: `rk_${Date.now().toString(36)}`,
      label: newRiskLabel.trim(),
      severity: newRiskSeverity,
      mitigation: newRiskMitigation.trim(),
    };
    updateMeta({ risks: [...(meta.risks || []), item] });
    setNewRiskLabel('');
    setNewRiskMitigation('');
  };

  const handleDeleteRisk = (id: string) => {
    updateMeta({ risks: (meta.risks || []).filter((r) => r.id !== id) });
  };

  const handleAddResource = () => {
    if (!newResourceRole.trim()) return;
    const item: ProjectResourceItem = {
      id: `res_${Date.now().toString(36)}`,
      role: newResourceRole.trim(),
      allocation: newResourceAlloc.trim() || '25%',
    };
    updateMeta({ resources: [...(meta.resources || []), item] });
    setNewResourceRole('');
  };

  const handleDeleteResource = (id: string) => {
    updateMeta({
      resources: (meta.resources || []).filter((r) => r.id !== id),
    });
  };

  const allKanbanItems = useMemo(() => {
    const list: Array<{
      poleIdx: number;
      poleName: string;
      subIdx: number;
      sub: SubSphere;
      ws: ProjectWorkStatus;
    }> = [];
    projectData.poles.forEach((pole, poleIdx) => {
      if (kanbanPoleFilter >= 0 && kanbanPoleFilter !== poleIdx) return;
      const localizedPoleName = getLocalizedNodeTitle(pole, lang);
      pole.subSpheres.forEach((sub, subIdx) => {
        list.push({
          poleIdx,
          poleName: localizedPoleName,
          subIdx,
          sub,
          ws: resolveSubWorkStatus(sub),
        });
      });
    });
    return list;
  }, [projectData.poles, kanbanPoleFilter, lang]);

  return (
    <div className="space-y-5">
      {/* ÉTOILE CENTRALE : EN-TÊTE EXÉCUTIF DU PROJET */}
      <section className="rounded-2xl border border-red-400/25 bg-[#10141F]/90 p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex items-center gap-2.5 text-xs uppercase tracking-[0.14em] text-red-300 font-semibold">
              <MaestroProjectIcon size={16} className="text-red-400" />
              <span>{t('projet.centralStarLabel')}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-tabular tabular-nums text-slate-300">
                {projectData.poles.length} {t('projet.phasesCount')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[11px] text-slate-400 uppercase tracking-wider mb-1">
                  {t('projet.objectiveLabel')}
                </label>
                <input
                  type="text"
                  value={getLocalizedProjectObjective(meta, lang)}
                  onChange={(e) => updateMeta({ objective: e.target.value })}
                  placeholder={t('projet.objectivePlaceholder')}
                  className="w-full rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-red-400/50"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 uppercase tracking-wider mb-1">
                  {t('projet.deadlineLabel')}
                </label>
                <input
                  type="date"
                  value={meta.deadline}
                  onChange={(e) => updateMeta({ deadline: e.target.value })}
                  className="w-full rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 text-sm text-slate-100 font-mono-tabular focus:outline-none focus:border-red-400/50"
                />
              </div>
            </div>

            {meta.executiveSummary && (
              <p className="text-xs text-slate-300 leading-relaxed">
                {getLocalizedProjectSummary(meta, lang)}
              </p>
            )}
          </div>

          {/* PROGRESSION GLOBALE + EXPORT / SYNC */}
          <div className="w-full lg:w-80 shrink-0 rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                {t('projet.globalProgress')}
              </span>
              <span className="text-2xl font-bold text-red-300 font-mono-tabular tabular-nums">
                {stats.overallPct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-red-500 to-rose-400 transition-all duration-300"
                style={{ width: `${stats.overallPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono-tabular tabular-nums">
              <span className="text-emerald-300">
                {stats.doneTasks} {t('projet.status.done')}
              </span>
              <span>·</span>
              <span className="text-amber-300">
                {stats.inProgressTasks} {t('projet.status.inProgress')}
              </span>
              <span>·</span>
              <span className="text-red-300">
                {stats.blockedTasks} {t('projet.status.blocked')}
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleDownloadBrief}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] transition"
              >
                <Download size={13} />
                <span>{t('projet.exportBrief')}</span>
              </button>
              {onExportPptx && (
                <button
                  type="button"
                  onClick={onExportPptx}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] transition"
                >
                  <FileText size={13} />
                  <span>PPTX</span>
                </button>
              )}
              <a
                href={PARTITION_STUDIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onSyncStudioLink?.()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/25 transition"
              >
                <MaestroPartitionIcon size={13} className="text-red-300" />
                <span>{t('projet.syncPartition')}</span>
                <ArrowUpRight size={12} />
              </a>
            </div>
          </div>
        </div>

        {/* BARRE MOZART : DÉCOMPOSITION D'OBJECTIF & DÉTECTEUR DE GOULOTS */}
        <div className="mt-4 pt-4 border-t border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-8 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleDecomposeGoal();
                }}
                placeholder={t('projet.mozartGoalPlaceholder')}
                className="w-full rounded-xl bg-white/[0.04] border border-white/10 pl-3.5 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-red-400/50"
              />
            </div>
            <select
              value={goalTargetPole}
              onChange={(e) => setGoalTargetPole(Number(e.target.value))}
              className="rounded-xl bg-[#0D111A] border border-white/10 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-red-400/50"
            >
              <option value={-1}>{t('projet.mozartNewPhaseOption')}</option>
              {projectData.poles.map((p, idx) => (
                <option key={p.id} value={idx}>
                  {getLocalizedNodeTitle(p, lang)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleDecomposeGoal}
              disabled={!goalInput.trim() || isDecomposing}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-500/20 border border-red-400/40 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30 disabled:opacity-45 transition shrink-0"
            >
              {isDecomposing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <MaestroMozartIcon size={14} className="text-red-300" />
              )}
              <span>{t('projet.mozartDecomposeBtn')}</span>
            </button>
          </div>

          <div className="lg:col-span-4 flex justify-end">
            <button
              type="button"
              onClick={handleScanBottlenecks}
              disabled={isScanningBottlenecks}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition"
            >
              {isScanningBottlenecks ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <AlertTriangle size={14} className="text-amber-300" />
              )}
              <span>{t('projet.scanBottlenecksBtn')}</span>
            </button>
          </div>
        </div>

        {bottleneckReport && (
          <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-200">
                {t('projet.bottleneckReportTitle')}
              </span>
              <button
                type="button"
                onClick={() => setBottleneckReport(null)}
                className="text-[11px] text-slate-400 hover:text-slate-200"
              >
                {t('projet.dismiss')}
              </button>
            </div>
            <div className="space-y-1.5">
              {bottleneckReport.alerts.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
                >
                  <span
                    className={
                      a.severity === 'high'
                        ? 'text-red-300 font-medium'
                        : a.severity === 'medium'
                          ? 'text-amber-200 font-medium'
                          : 'text-emerald-300 font-medium'
                    }
                  >
                    {a.title}
                  </span>
                  <span className="text-slate-400 text-[11px]">{a.detail}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-300 pt-1 border-t border-white/10">
              {bottleneckReport.recommendation}
            </p>
          </div>
        )}
      </section>

      {/* SOUS-ONGLETS OPÉRATIONNELS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-white/10 bg-[#10141F]/90 p-1 gap-1">
          {(
            [
              ['roadmap', t('projet.subTab.roadmap')],
              ['kanban', t('projet.subTab.kanban')],
              ['governance', t('projet.subTab.governance')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                subTab === id
                  ? 'bg-red-500/20 text-red-200 border border-red-400/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'roadmap' && (
          <button
            type="button"
            onClick={() => setAddingPhase((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/25 transition"
          >
            <Plus size={14} />
            <span>{t('projet.addPhaseBtn')}</span>
          </button>
        )}
      </div>

      {/* VUE 1 : ROADMAP & GESTION DES PLANÈTES ADAPTATIVES */}
      {subTab === 'roadmap' && (
        <div className="space-y-4">
          {addingPhase && (
            <div className="rounded-xl border border-red-400/30 bg-[#121622] p-4 flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t('projet.newPhaseName')}
                </label>
                <input
                  type="text"
                  value={newPhaseName}
                  onChange={(e) => setNewPhaseName(e.target.value)}
                  placeholder={t('projet.newPhasePlaceholder')}
                  className="w-full rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-red-400/50"
                />
              </div>
              <div className="flex-1 w-full">
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t('projet.newPhaseRole')}
                </label>
                <input
                  type="text"
                  value={newPhaseRole}
                  onChange={(e) => setNewPhaseRole(e.target.value)}
                  placeholder={t('projet.newPhaseRolePlaceholder')}
                  className="w-full rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-red-400/50"
                />
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCreatePhase}
                  className="rounded-lg bg-red-500/25 border border-red-400/40 px-4 py-2 text-xs font-semibold text-red-100 hover:bg-red-500/35"
                >
                  {t('projet.createBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setAddingPhase(false)}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.06]"
                >
                  {t('projet.cancelBtn')}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {projectData.poles.map((pole, pIdx) => {
              const pct = computePoleProgress(pole);
              const weight = Math.max(1, Math.min(5, Math.round(pole.weight ?? 3)));
              return (
                <div
                  key={pole.id}
                  className="rounded-2xl border border-white/10 bg-[#10141F]/90 p-5 flex flex-col justify-between gap-4 hover:border-red-400/30 transition"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onSelect({ type: 'pole', poleIdx: pIdx, subIdx: -1 })
                        }
                        className="text-left group min-w-0"
                      >
                        <h3 className="text-sm font-semibold text-slate-100 group-hover:text-red-200 transition truncate">
                          {getLocalizedNodeTitle(pole, lang)}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                          {getLocalizedNodeDescription(pole, lang)}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleReorderPole(pIdx, pIdx - 1)}
                          disabled={pIdx === 0}
                          title={t('projet.moveUp')}
                          className="p-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-slate-100 disabled:opacity-30"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorderPole(pIdx, pIdx + 1)}
                          disabled={pIdx === projectData.poles.length - 1}
                          title={t('projet.moveDown')}
                          className="p-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-slate-100 disabled:opacity-30"
                        >
                          <ArrowDown size={13} />
                        </button>
                        {projectData.poles.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setMergeSourceIdx(
                                mergeSourceIdx === pIdx ? null : pIdx
                              )
                            }
                            title={t('projet.mergePhase')}
                            className={`p-1.5 rounded-lg border text-xs transition ${
                              mergeSourceIdx === pIdx
                                ? 'border-red-400/50 bg-red-500/20 text-red-200'
                                : 'border-white/10 text-slate-400 hover:text-slate-100'
                            }`}
                          >
                            <GitMerge size={13} />
                          </button>
                        )}
                        {projectData.poles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeletePole(pIdx)}
                            title={t('projet.deletePhase')}
                            className="p-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-red-300"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {mergeSourceIdx === pIdx && (
                      <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-2.5 flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-red-200 font-medium">
                          {t('projet.mergeIntoPrompt')}
                        </span>
                        {projectData.poles.map((targetPole, tIdx) =>
                          tIdx === pIdx ? null : (
                            <button
                              key={targetPole.id}
                              type="button"
                              onClick={() => handleMergePole(pIdx, tIdx)}
                              className="rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] text-slate-100 hover:border-red-400/50"
                            >
                              {getLocalizedNodeTitle(targetPole, lang)}
                            </button>
                          )
                        )}
                      </div>
                    )}

                    {/* POIDS D'IMPORTANCE (IMPACT GALAXIE 3D) & AVANCEMENT */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        <span>{t('projet.planetWeight')}</span>
                        <div className="inline-flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() => handleSetPoleWeight(pIdx, w)}
                              className={`w-5 h-5 rounded text-[11px] font-mono-tabular tabular-nums border transition ${
                                w <= weight
                                  ? 'bg-red-500/25 border-red-400/45 text-red-200'
                                  : 'bg-white/[0.03] border-white/10 text-slate-500 hover:text-slate-300'
                              }`}
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-200 font-mono-tabular tabular-nums">
                          {pct}%
                        </span>
                        <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-red-400 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* LISTE DES SATELLITES / JALONS */}
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      {pole.subSpheres.length === 0 ? (
                        <p className="text-xs text-slate-500 py-2">
                          {t('projet.noMilestones')}
                        </p>
                      ) : (
                        pole.subSpheres.map((sub, sIdx) => {
                          const ws = resolveSubWorkStatus(sub);
                          const st = statusStyle(ws);
                          return (
                            <div
                              key={sub.id}
                              className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-white/[0.04] transition"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => handleCycleSubStatus(pIdx, sIdx)}
                                  title={t('projet.cycleStatus')}
                                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${st.bg} ${st.text} ${st.border}`}
                                >
                                  {workStatusLabel(ws)}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelect({
                                      type: 'sub',
                                      poleIdx: pIdx,
                                      subIdx: sIdx,
                                    })
                                  }
                                  className="text-left min-w-0 flex-1"
                                >
                                  <div
                                    className={`text-xs font-medium truncate ${
                                      ws === 'done'
                                        ? 'text-slate-400 line-through'
                                        : 'text-slate-100'
                                    }`}
                                  >
                                    {getLocalizedNodeTitle(sub, lang)}
                                  </div>
                                  {(sub.dueDate || sub.assignee) && (
                                    <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
                                      {[sub.assignee, sub.dueDate]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </div>
                                  )}
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleDeleteSubSphere(pIdx, sIdx)}
                                className="p-1 text-slate-500 hover:text-red-300 transition shrink-0"
                                title={t('projet.deleteMilestone')}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* AJOUTER UN JALON / SATELLITE */}
                  {addingSubForPole === pIdx ? (
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
                      <input
                        type="text"
                        value={newSubName}
                        onChange={(e) => setNewSubName(e.target.value)}
                        placeholder={t('projet.newMilestoneName')}
                        className="w-full rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-red-400/50"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={newSubAssignee}
                          onChange={(e) => setNewSubAssignee(e.target.value)}
                          placeholder={t('projet.assigneePlaceholder')}
                          className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-red-400/50"
                        />
                        <input
                          type="date"
                          value={newSubDue}
                          onChange={(e) => setNewSubDue(e.target.value)}
                          className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100 font-mono-tabular focus:outline-none focus:border-red-400/50"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddSubSphere(pIdx)}
                          className="rounded-lg bg-red-500/25 border border-red-400/40 px-3 py-1 text-xs font-semibold text-red-100"
                        >
                          {t('projet.addBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingSubForPole(null)}
                          className="rounded-lg border border-white/10 px-3 py-1 text-xs text-slate-400"
                        >
                          {t('projet.cancelBtn')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingSubForPole(pIdx)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 py-2 text-xs text-slate-400 hover:text-red-200 hover:border-red-400/40 transition"
                    >
                      <Plus size={13} />
                      <span>{t('projet.addMilestoneBtn')}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VUE 2 : TABLEAU KANBAN */}
      {subTab === 'kanban' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Layers size={14} className="text-slate-400" />
            <select
              value={kanbanPoleFilter}
              onChange={(e) => setKanbanPoleFilter(Number(e.target.value))}
              className="rounded-xl bg-[#10141F] border border-white/10 px-3 py-1.5 text-xs text-slate-200"
            >
              <option value={-1}>{t('projet.allPhasesFilter')}</option>
              {projectData.poles.map((p, idx) => (
                <option key={p.id} value={idx}>
                  {getLocalizedNodeTitle(p, lang)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {WORK_STATUS_ORDER.map((colStatus) => {
              const items = allKanbanItems.filter((it) => it.ws === colStatus);
              const st = statusStyle(colStatus);
              return (
                <div
                  key={colStatus}
                  className="rounded-2xl border border-white/10 bg-[#10141F]/90 p-3.5 flex flex-col gap-3 min-h-[260px]"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-white/10">
                    <span className={`text-xs font-semibold ${st.text}`}>
                      {workStatusLabel(colStatus)}
                    </span>
                    <span className="text-xs font-mono-tabular tabular-nums text-slate-400">
                      {items.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {items.map((item) => (
                      <div
                        key={`${item.poleIdx}_${item.sub.id}`}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2"
                      >
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                          {item.poleName}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onSelect({
                              type: 'sub',
                              poleIdx: item.poleIdx,
                              subIdx: item.subIdx,
                            })
                          }
                          className="text-left text-xs font-semibold text-slate-100 hover:text-red-200 transition block"
                        >
                          {getLocalizedNodeTitle(item.sub, lang)}
                        </button>
                        {(item.sub.dueDate || item.sub.assignee) && (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-tabular">
                            <Clock size={11} />
                            <span>
                              {[item.sub.assignee, item.sub.dueDate]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1 pt-1">
                          {WORK_STATUS_ORDER.filter((w) => w !== colStatus).map(
                            (targetWs) => (
                              <button
                                key={targetWs}
                                type="button"
                                onClick={() =>
                                  handleSetSubWorkStatus(
                                    item.poleIdx,
                                    item.subIdx,
                                    targetWs
                                  )
                                }
                                className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-red-400/40 hover:text-red-200 transition"
                              >
                                → {workStatusLabel(targetWs)}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VUE 3 : RISQUES, RESSOURCES & NOTES DE TRAVAIL */}
      {subTab === 'governance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* MATRICE DES RISQUES */}
          <div className="rounded-2xl border border-white/10 bg-[#10141F]/90 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">
              {t('projet.risksTitle')}
            </h3>
            <div className="space-y-2.5">
              {(meta.risks || []).map((rk) => (
                <div
                  key={rk.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded border ${
                          rk.severity === 'high'
                            ? 'bg-red-500/15 text-red-300 border-red-400/35'
                            : rk.severity === 'medium'
                              ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                              : 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30'
                        }`}
                      >
                        {rk.severity === 'high'
                          ? lang === 'zh'
                            ? '高'
                            : lang === 'en'
                              ? 'High'
                              : 'Élevé'
                          : rk.severity === 'medium'
                            ? lang === 'zh'
                              ? '中'
                              : lang === 'en'
                                ? 'Medium'
                                : 'Moyen'
                            : lang === 'zh'
                              ? '低'
                              : lang === 'en'
                                ? 'Low'
                                : 'Faible'}
                      </span>
                      <span className="text-xs font-medium text-slate-100">
                        {rk.label}
                      </span>
                    </div>
                    {rk.mitigation && (
                      <p className="text-xs text-slate-400">{rk.mitigation}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRisk(rk.id)}
                    className="p-1 text-slate-500 hover:text-red-300 shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRiskLabel}
                  onChange={(e) => setNewRiskLabel(e.target.value)}
                  placeholder={t('projet.riskLabelPlaceholder')}
                  className="flex-1 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100"
                />
                <select
                  value={newRiskSeverity}
                  onChange={(e) =>
                    setNewRiskSeverity(
                      e.target.value as 'low' | 'medium' | 'high'
                    )
                  }
                  className="rounded-lg bg-[#0D111A] border border-white/10 px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="low">{lang === 'zh' ? '低' : lang === 'en' ? 'Low' : 'Faible'}</option>
                  <option value="medium">{lang === 'zh' ? '中' : lang === 'en' ? 'Medium' : 'Moyen'}</option>
                  <option value="high">{lang === 'zh' ? '高' : lang === 'en' ? 'High' : 'Élevé'}</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRiskMitigation}
                  onChange={(e) => setNewRiskMitigation(e.target.value)}
                  placeholder={t('projet.riskMitigationPlaceholder')}
                  className="flex-1 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddRisk}
                  className="rounded-lg bg-red-500/20 border border-red-400/35 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/30"
                >
                  {t('projet.addBtn')}
                </button>
              </div>
            </div>
          </div>

          {/* RESSOURCES & NOTES DE TRAVAIL */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-[#10141F]/90 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-100">
                {t('projet.resourcesTitle')}
              </h3>
              <div className="space-y-2">
                {(meta.resources || []).map((res) => (
                  <div
                    key={res.id}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-slate-100 font-medium">{res.role}</span>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-tabular tabular-nums text-red-300 font-semibold">
                        {res.allocation}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteResource(res.id)}
                        className="text-slate-500 hover:text-red-300"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-2 border-t border-white/10">
                <input
                  type="text"
                  value={newResourceRole}
                  onChange={(e) => setNewResourceRole(e.target.value)}
                  placeholder={t('projet.resourceRolePlaceholder')}
                  className="flex-1 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100"
                />
                <input
                  type="text"
                  value={newResourceAlloc}
                  onChange={(e) => setNewResourceAlloc(e.target.value)}
                  className="w-20 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100 font-mono-tabular text-center"
                />
                <button
                  type="button"
                  onClick={handleAddResource}
                  className="rounded-lg bg-red-500/20 border border-red-400/35 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/30"
                >
                  {t('projet.addBtn')}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#10141F]/90 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">
                  {t('projet.notesTitle')}
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                  <CheckCircle2 size={12} />
                  <span>{t('projet.autoSaved')}</span>
                </span>
              </div>
              <textarea
                rows={5}
                value={meta.workingNotes}
                onChange={(e) => updateMeta({ workingNotes: e.target.value })}
                placeholder={t('projet.notesPlaceholder')}
                className="w-full rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-red-400/50 resize-y"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
