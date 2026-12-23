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
  getProjectVocabCopy,
  useIsLightUi,
  useVocabularyMode,
} from '../utils/vocabularyMode';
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

function statusStyle(
  ws: ProjectWorkStatus,
  isLight: boolean
): {
  bg: string;
  text: string;
  border: string;
} {
  switch (ws) {
    case 'done':
      return isLight
        ? {
            bg: 'bg-emerald-50',
            text: 'text-emerald-800',
            border: 'border-emerald-300',
          }
        : {
            bg: 'bg-emerald-500/12',
            text: 'text-emerald-300',
            border: 'border-emerald-400/35',
          };
    case 'in_progress':
      return isLight
        ? {
            bg: 'bg-amber-50',
            text: 'text-amber-800',
            border: 'border-amber-300',
          }
        : {
            bg: 'bg-amber-500/12',
            text: 'text-amber-300',
            border: 'border-amber-400/35',
          };
    case 'blocked':
      return isLight
        ? {
            bg: 'bg-red-50',
            text: 'text-red-800',
            border: 'border-red-300',
          }
        : {
            bg: 'bg-red-500/15',
            text: 'text-red-300',
            border: 'border-red-400/40',
          };
    default:
      return isLight
        ? {
            bg: 'bg-slate-100',
            text: 'text-slate-700',
            border: 'border-slate-300',
          }
        : {
            bg: 'bg-white/[0.05]',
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
  const { vocabMode, isSimple, setVocabMode } = useVocabularyMode();
  const isLight = useIsLightUi();
  const v = getProjectVocabCopy(lang as LangCode, vocabMode);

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
        return v.statusDone;
      case 'in_progress':
        return v.statusInProgress;
      case 'blocked':
        return v.statusBlocked;
      default:
        return v.statusTodo;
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
            label: `${prevPole.name.slice(0, 12)} -> ${newPole.name.slice(0, 12)}`,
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

  // Unified high-contrast surface tokens for Light (day/editorial) & Dark/Sunset
  const cardSurface = isLight
    ? 'border-slate-200 bg-white shadow-sm'
    : 'border-white/10 bg-[#10141F]/90 shadow-xl';
  const subBoxSurface = isLight
    ? 'border-slate-200 bg-slate-50/90'
    : 'border-white/10 bg-white/[0.03]';
  const inputSurface = isLight
    ? 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-red-500'
    : 'border-white/12 bg-white/[0.04] text-slate-100 placeholder:text-slate-500 focus:border-red-400/50';
  const selectSurface = isLight
    ? 'border-slate-300 bg-white text-slate-900 focus:border-red-500'
    : 'border-white/12 bg-[#0D111A] text-slate-200 focus:border-red-400/50';
  const neutralBtn = isLight
    ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 hover:border-slate-400'
    : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.10]';
  const accentBtn = isLight
    ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100 hover:border-red-400 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-500'
    : 'border-red-400/40 bg-red-500/20 text-red-200 hover:bg-red-500/30 disabled:opacity-50';
  const accentSolidBtn = isLight
    ? 'border-red-700 bg-red-600 text-[#F8FAFC] hover:bg-red-700'
    : 'border-red-400/45 bg-red-500/25 text-red-100 hover:bg-red-500/35';
  const headingText = isLight ? 'text-slate-900' : 'text-slate-100';
  const bodyText = isLight ? 'text-slate-700' : 'text-slate-300';
  const mutedText = isLight ? 'text-slate-600' : 'text-slate-400';
  const dividerClass = isLight ? 'border-slate-200' : 'border-white/10';
  const trackBg = isLight ? 'bg-slate-200' : 'bg-white/10';

  const activeSubTabHelp =
    subTab === 'roadmap'
      ? v.tabRoadmapHelp
      : subTab === 'kanban'
        ? v.tabKanbanHelp
        : v.tabGovernanceHelp;

  return (
    <div className="space-y-5">
      {/* BARRE DE CHOIX DE VOCABULAIRE : SIMPLE (EXPLIQUÉ) VS TECHNIQUE (EXPERT) */}
      <div
        className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
          isLight
            ? 'border-slate-200 bg-white/95 shadow-sm'
            : 'border-white/10 bg-[#10141F]/85'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-mono-tabular text-[10px] uppercase tracking-wider font-semibold ${mutedText}`}>
              {v.toggleLabel}
            </span>
            {isSimple && v.modeHint && (
              <span className={`text-xs ${bodyText}`}>{v.modeHint}</span>
            )}
          </div>
        </div>

        <div
          role="group"
          aria-label={v.toggleLabel}
          className={`inline-flex rounded-lg border p-0.5 gap-0.5 shrink-0 ${
            isLight
              ? 'border-slate-300 bg-slate-100'
              : 'border-white/12 bg-[#0A0C12]'
          }`}
        >
          {(['simple', 'technical'] as const).map((mode) => {
            const active = vocabMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setVocabMode(mode)}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  active
                    ? isLight
                      ? 'bg-slate-900 text-[#F8FAFC] shadow-sm'
                      : 'bg-white text-[#0A0C12] shadow-sm'
                    : isLight
                      ? 'text-slate-700 hover:text-slate-900'
                      : 'text-slate-300 hover:text-white'
                }`}
              >
                {mode === 'simple' ? v.simpleBtn : v.technicalBtn}
              </button>
            );
          })}
        </div>
      </div>

      {/* ÉTOILE CENTRALE / COEUR DU PROJET */}
      <section
        className={`rounded-2xl border p-5 sm:p-6 ${
          isLight
            ? 'border-red-200 bg-white shadow-sm'
            : 'border-red-400/25 bg-[#10141F]/90 shadow-xl'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="flex-1 min-w-0 space-y-3">
            <div
              className={`flex items-center gap-2.5 text-xs uppercase tracking-[0.14em] font-semibold ${
                isLight ? 'text-red-700' : 'text-red-300'
              }`}
            >
              <MaestroProjectIcon
                size={16}
                className={isLight ? 'text-red-600' : 'text-red-400'}
              />
              <span>{v.centralLabel}</span>
              <span className={mutedText}>·</span>
              <span className={`font-mono-tabular tabular-nums ${bodyText}`}>
                {projectData.poles.length} {v.phasesUnit}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className={`block text-[11px] font-semibold uppercase tracking-wider mb-1 ${mutedText}`}>
                  {v.objectiveLabel}
                </label>
                <input
                  type="text"
                  value={getLocalizedProjectObjective(meta, lang)}
                  onChange={(e) => updateMeta({ objective: e.target.value })}
                  placeholder={t('projet.objectivePlaceholder')}
                  className={`w-full rounded-xl border px-3 py-2 text-sm focus:outline-none ${inputSurface}`}
                />
                {isSimple && v.objectiveHelp && (
                  <p className={`text-[11px] mt-1 ${mutedText}`}>{v.objectiveHelp}</p>
                )}
              </div>
              <div>
                <label className={`block text-[11px] font-semibold uppercase tracking-wider mb-1 ${mutedText}`}>
                  {v.deadlineLabel}
                </label>
                <input
                  type="date"
                  value={meta.deadline}
                  onChange={(e) => updateMeta({ deadline: e.target.value })}
                  className={`w-full rounded-xl border px-3 py-2 text-sm font-mono-tabular focus:outline-none ${inputSurface}`}
                />
                {isSimple && v.deadlineHelp && (
                  <p className={`text-[11px] mt-1 ${mutedText}`}>{v.deadlineHelp}</p>
                )}
              </div>
            </div>

            {meta.executiveSummary && (
              <p className={`text-xs leading-relaxed ${bodyText}`}>
                {getLocalizedProjectSummary(meta, lang)}
              </p>
            )}
          </div>

          {/* PROGRESSION GLOBALE + EXPORT / SYNC */}
          <div className={`w-full lg:w-80 shrink-0 rounded-xl border p-4 space-y-3 ${subBoxSurface}`}>
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-xs uppercase tracking-wider font-semibold ${mutedText}`}>
                  {v.progressTitle}
                </span>
                <span
                  className={`text-2xl font-bold font-mono-tabular tabular-nums ${
                    isLight ? 'text-red-700' : 'text-red-300'
                  }`}
                >
                  {stats.overallPct}%
                </span>
              </div>
              {isSimple && v.progressHelp && (
                <p className={`text-[11px] leading-snug ${mutedText}`}>{v.progressHelp}</p>
              )}
            </div>

            <div className={`h-2 rounded-full overflow-hidden ${trackBg}`}>
              <div
                className="h-full rounded-full bg-gradient-to-r from-red-600 to-rose-500 transition-all duration-300"
                style={{ width: `${stats.overallPct}%` }}
              />
            </div>

            <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium font-mono-tabular tabular-nums ${mutedText}`}>
              <span className={isLight ? 'text-emerald-700' : 'text-emerald-300'}>
                {stats.doneTasks} {v.statusDone}
              </span>
              <span>·</span>
              <span className={isLight ? 'text-amber-700' : 'text-amber-300'}>
                {stats.inProgressTasks} {v.statusInProgress}
              </span>
              <span>·</span>
              <span className={isLight ? 'text-red-700' : 'text-red-300'}>
                {stats.blockedTasks} {v.statusBlocked}
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleDownloadBrief}
                title={v.exportBriefTitle}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${neutralBtn}`}
              >
                <Download size={13} />
                <span>{v.exportBriefBtn}</span>
              </button>
              {onExportPptx && (
                <button
                  type="button"
                  onClick={onExportPptx}
                  title={v.exportPptxTitle}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${neutralBtn}`}
                >
                  <FileText size={13} />
                  <span>{v.exportPptxBtn}</span>
                </button>
              )}
              <a
                href={PARTITION_STUDIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                title={v.syncPartitionTitle}
                onClick={() => onSyncStudioLink?.()}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${accentBtn}`}
              >
                <MaestroPartitionIcon
                  size={13}
                  className={isLight ? 'text-red-700' : 'text-red-300'}
                />
                <span>{v.syncPartitionBtn}</span>
                <ArrowUpRight size={12} />
              </a>
            </div>
          </div>
        </div>

        {/* BARRE MOZART : DÉCOMPOSITION D'OBJECTIF & DÉTECTEUR DE BLOCAGES */}
        <div className={`mt-4 pt-4 border-t space-y-2.5 ${dividerClass}`}>
          {isSimple && (v.mozartHelp || v.bottleneckHelp) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 text-[11px]">
              <p className={`lg:col-span-8 ${mutedText}`}>{v.mozartHelp}</p>
              <p className={`lg:col-span-4 lg:text-right ${mutedText}`}>{v.bottleneckHelp}</p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
            <div className="lg:col-span-8 flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleDecomposeGoal();
                  }}
                  placeholder={v.mozartPlaceholder}
                  className={`w-full rounded-xl border pl-3.5 pr-3 py-2 text-xs focus:outline-none ${inputSurface}`}
                />
              </div>
              <select
                value={goalTargetPole}
                onChange={(e) => setGoalTargetPole(Number(e.target.value))}
                className={`rounded-xl border px-3 py-2 text-xs focus:outline-none ${selectSurface}`}
              >
                <option value={-1}>{v.mozartTargetNew}</option>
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
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition shrink-0 cursor-pointer disabled:cursor-not-allowed ${accentBtn}`}
              >
                {isDecomposing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <MaestroMozartIcon size={14} />
                )}
                <span>{v.mozartBtn}</span>
              </button>
            </div>

            <div className="lg:col-span-4 flex justify-end">
              <button
                type="button"
                onClick={handleScanBottlenecks}
                disabled={isScanningBottlenecks}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${neutralBtn}`}
              >
                {isScanningBottlenecks ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <AlertTriangle
                    size={14}
                    className={isLight ? 'text-amber-600' : 'text-amber-300'}
                  />
                )}
                <span>{v.bottleneckBtn}</span>
              </button>
            </div>
          </div>
        </div>

        {bottleneckReport && (
          <div
            className={`mt-3 rounded-xl border p-3.5 space-y-2 ${
              isLight
                ? 'border-amber-300 bg-amber-50'
                : 'border-amber-400/25 bg-amber-500/[0.06]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-semibold ${
                  isLight ? 'text-amber-900' : 'text-amber-200'
                }`}
              >
                {t('projet.bottleneckReportTitle')}
              </span>
              <button
                type="button"
                onClick={() => setBottleneckReport(null)}
                className={`text-[11px] font-medium cursor-pointer ${mutedText} hover:underline`}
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
                        ? isLight
                          ? 'text-red-700 font-semibold'
                          : 'text-red-300 font-medium'
                        : a.severity === 'medium'
                          ? isLight
                            ? 'text-amber-800 font-semibold'
                            : 'text-amber-200 font-medium'
                          : isLight
                            ? 'text-emerald-700 font-semibold'
                            : 'text-emerald-300 font-medium'
                    }
                  >
                    {a.title}
                  </span>
                  <span className={`text-[11px] ${mutedText}`}>{a.detail}</span>
                </div>
              ))}
            </div>
            <p className={`text-xs pt-1 border-t ${dividerClass} ${bodyText}`}>
              {bottleneckReport.recommendation}
            </p>
          </div>
        )}
      </section>

      {/* SOUS-ONGLETS OPÉRATIONNELS */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className={`inline-flex flex-wrap rounded-xl border p-1 gap-1 ${
              isLight
                ? 'border-slate-300 bg-slate-100'
                : 'border-white/10 bg-[#10141F]/90'
            }`}
          >
            {(
              [
                ['roadmap', v.tabRoadmap],
                ['kanban', v.tabKanban],
                ['governance', v.tabGovernance],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  subTab === id
                    ? isLight
                      ? 'bg-red-600 text-[#F8FAFC] shadow-sm'
                      : 'bg-red-500/20 text-red-200 border border-red-400/35'
                    : isLight
                      ? 'text-slate-700 hover:bg-white hover:text-slate-900'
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
              onClick={() => setAddingPhase((vState) => !vState)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${accentBtn}`}
            >
              <Plus size={14} />
              <span>{v.addPhaseBtn}</span>
            </button>
          )}
        </div>

        {isSimple && activeSubTabHelp && (
          <p className={`text-xs px-1 ${mutedText}`}>{activeSubTabHelp}</p>
        )}
      </div>

      {/* VUE 1 : ROADMAP / ÉTAPES DU PROJET */}
      {subTab === 'roadmap' && (
        <div className="space-y-4">
          {addingPhase && (
            <div
              className={`rounded-xl border p-4 flex flex-col sm:flex-row gap-3 items-end ${
                isLight
                  ? 'border-red-300 bg-red-50/60'
                  : 'border-red-400/30 bg-[#121622]'
              }`}
            >
              <div className="flex-1 w-full">
                <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                  {t('projet.newPhaseName')}
                </label>
                <input
                  type="text"
                  value={newPhaseName}
                  onChange={(e) => setNewPhaseName(e.target.value)}
                  placeholder={t('projet.newPhasePlaceholder')}
                  className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-none ${inputSurface}`}
                />
              </div>
              <div className="flex-1 w-full">
                <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                  {t('projet.newPhaseRole')}
                </label>
                <input
                  type="text"
                  value={newPhaseRole}
                  onChange={(e) => setNewPhaseRole(e.target.value)}
                  placeholder={t('projet.newPhaseRolePlaceholder')}
                  className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-none ${inputSurface}`}
                />
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCreatePhase}
                  className={`rounded-lg border px-4 py-2 text-xs font-semibold cursor-pointer ${accentSolidBtn}`}
                >
                  {t('projet.createBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setAddingPhase(false)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${neutralBtn}`}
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
                  className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition ${cardSurface} ${
                    isLight ? 'hover:border-red-300' : 'hover:border-red-400/30'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onSelect({ type: 'pole', poleIdx: pIdx, subIdx: -1 })
                        }
                        className="text-left group min-w-0 cursor-pointer"
                      >
                        <h3
                          className={`text-sm font-semibold transition truncate ${headingText} ${
                            isLight ? 'group-hover:text-red-700' : 'group-hover:text-red-200'
                          }`}
                        >
                          {getLocalizedNodeTitle(pole, lang)}
                        </h3>
                        <p className={`text-xs mt-0.5 line-clamp-2 ${mutedText}`}>
                          {getLocalizedNodeDescription(pole, lang)}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleReorderPole(pIdx, pIdx - 1)}
                          disabled={pIdx === 0}
                          title={t('projet.moveUp')}
                          className={`p-1.5 rounded-lg border disabled:opacity-35 cursor-pointer ${neutralBtn}`}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorderPole(pIdx, pIdx + 1)}
                          disabled={pIdx === projectData.poles.length - 1}
                          title={t('projet.moveDown')}
                          className={`p-1.5 rounded-lg border disabled:opacity-35 cursor-pointer ${neutralBtn}`}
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
                            className={`p-1.5 rounded-lg border text-xs transition cursor-pointer ${
                              mergeSourceIdx === pIdx ? accentBtn : neutralBtn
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
                            className={`p-1.5 rounded-lg border cursor-pointer ${neutralBtn} ${
                              isLight ? 'hover:text-red-700 hover:border-red-300' : 'hover:text-red-300'
                            }`}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {mergeSourceIdx === pIdx && (
                      <div
                        className={`rounded-lg border p-2.5 flex flex-wrap items-center gap-2 text-xs ${
                          isLight
                            ? 'border-red-300 bg-red-50'
                            : 'border-red-400/30 bg-red-500/10'
                        }`}
                      >
                        <span
                          className={`font-semibold ${
                            isLight ? 'text-red-800' : 'text-red-200'
                          }`}
                        >
                          {t('projet.mergeIntoPrompt')}
                        </span>
                        {projectData.poles.map((targetPole, tIdx) =>
                          tIdx === pIdx ? null : (
                            <button
                              key={targetPole.id}
                              type="button"
                              onClick={() => handleMergePole(pIdx, tIdx)}
                              className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${neutralBtn}`}
                            >
                              {getLocalizedNodeTitle(targetPole, lang)}
                            </button>
                          )
                        )}
                      </div>
                    )}

                    {/* POIDS D'IMPORTANCE & AVANCEMENT */}
                    <div className="space-y-1 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className={`flex items-center gap-2 text-[11px] font-medium ${mutedText}`}>
                          <span>{v.weightLabel}</span>
                          <div className="inline-flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => handleSetPoleWeight(pIdx, w)}
                                className={`w-6 h-6 rounded-md text-[11px] font-semibold font-mono-tabular tabular-nums border transition cursor-pointer ${
                                  w <= weight
                                    ? isLight
                                      ? 'bg-red-600 border-red-700 text-[#F8FAFC]'
                                      : 'bg-red-500/25 border-red-400/45 text-red-200'
                                    : isLight
                                      ? 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
                                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {w}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className={`text-xs font-semibold font-mono-tabular tabular-nums ${headingText}`}>
                            {pct}%
                          </span>
                          <div className={`w-20 h-1.5 rounded-full overflow-hidden ${trackBg}`}>
                            <div
                              className="h-full rounded-full bg-red-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      {isSimple && v.weightHelp && (
                        <p className={`text-[10px] ${mutedText}`}>{v.weightHelp}</p>
                      )}
                    </div>

                    {/* LISTE DES TÂCHES / JALONS */}
                    <div className={`space-y-2 pt-2 border-t ${dividerClass}`}>
                      {pole.subSpheres.length === 0 ? (
                        <p className={`text-xs py-2 ${mutedText}`}>{v.noMilestones}</p>
                      ) : (
                        pole.subSpheres.map((sub, sIdx) => {
                          const ws = resolveSubWorkStatus(sub);
                          const st = statusStyle(ws, isLight);
                          return (
                            <div
                              key={sub.id}
                              className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition ${subBoxSurface}`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => handleCycleSubStatus(pIdx, sIdx)}
                                  title={t('projet.cycleStatus')}
                                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${st.bg} ${st.text} ${st.border}`}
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
                                  className="text-left min-w-0 flex-1 cursor-pointer"
                                >
                                  <div
                                    className={`text-xs font-medium truncate ${
                                      ws === 'done'
                                        ? `${mutedText} line-through`
                                        : headingText
                                    }`}
                                  >
                                    {getLocalizedNodeTitle(sub, lang)}
                                  </div>
                                  {(sub.dueDate || sub.assignee) && (
                                    <div className={`text-[11px] font-mono-tabular truncate ${mutedText}`}>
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
                                className={`p-1 transition shrink-0 cursor-pointer ${mutedText} ${
                                  isLight ? 'hover:text-red-700' : 'hover:text-red-300'
                                }`}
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

                  {/* AJOUTER UNE TÂCHE / UN JALON */}
                  {addingSubForPole === pIdx ? (
                    <div className={`rounded-xl border p-3 space-y-2 ${subBoxSurface}`}>
                      <input
                        type="text"
                        value={newSubName}
                        onChange={(e) => setNewSubName(e.target.value)}
                        placeholder={t('projet.newMilestoneName')}
                        className={`w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputSurface}`}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={newSubAssignee}
                          onChange={(e) => setNewSubAssignee(e.target.value)}
                          placeholder={t('projet.assigneePlaceholder')}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputSurface}`}
                        />
                        <input
                          type="date"
                          value={newSubDue}
                          onChange={(e) => setNewSubDue(e.target.value)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono-tabular focus:outline-none ${inputSurface}`}
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddSubSphere(pIdx)}
                          className={`rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer ${accentSolidBtn}`}
                        >
                          {t('projet.addBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingSubForPole(null)}
                          className={`rounded-lg border px-3 py-1 text-xs font-medium cursor-pointer ${neutralBtn}`}
                        >
                          {t('projet.cancelBtn')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingSubForPole(pIdx)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed py-2 text-xs font-semibold transition cursor-pointer ${
                        isLight
                          ? 'border-slate-300 text-slate-700 hover:text-red-700 hover:border-red-400 hover:bg-red-50/50'
                          : 'border-white/15 text-slate-300 hover:text-red-200 hover:border-red-400/40'
                      }`}
                    >
                      <Plus size={13} />
                      <span>{v.addMilestoneBtn}</span>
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
            <Layers size={14} className={mutedText} />
            <select
              value={kanbanPoleFilter}
              onChange={(e) => setKanbanPoleFilter(Number(e.target.value))}
              className={`rounded-xl border px-3 py-1.5 text-xs ${selectSurface}`}
            >
              <option value={-1}>{v.allPhasesFilter}</option>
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
              const st = statusStyle(colStatus, isLight);
              return (
                <div
                  key={colStatus}
                  className={`rounded-2xl border p-3.5 flex flex-col gap-3 min-h-[260px] ${cardSurface}`}
                >
                  <div className={`flex items-center justify-between pb-2 border-b ${dividerClass}`}>
                    <span className={`text-xs font-semibold ${st.text}`}>
                      {workStatusLabel(colStatus)}
                    </span>
                    <span className={`text-xs font-semibold font-mono-tabular tabular-nums ${mutedText}`}>
                      {items.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {items.map((item) => (
                      <div
                        key={`${item.poleIdx}_${item.sub.id}`}
                        className={`rounded-xl border p-3 space-y-2 ${subBoxSurface}`}
                      >
                        <div className={`text-[10px] uppercase tracking-wider font-medium truncate ${mutedText}`}>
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
                          className={`text-left text-xs font-semibold transition block cursor-pointer ${headingText} ${
                            isLight ? 'hover:text-red-700' : 'hover:text-red-200'
                          }`}
                        >
                          {getLocalizedNodeTitle(item.sub, lang)}
                        </button>
                        {(item.sub.dueDate || item.sub.assignee) && (
                          <div className={`flex items-center gap-1.5 text-[11px] font-mono-tabular ${mutedText}`}>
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
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition cursor-pointer ${neutralBtn}`}
                              >
                                -&gt; {workStatusLabel(targetWs)}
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

      {/* VUE 3 : RISQUES, RESSOURCES & NOTES */}
      {subTab === 'governance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* MATRICE DES RISQUES */}
          <div className={`rounded-2xl border p-5 space-y-4 ${cardSurface}`}>
            <div>
              <h3 className={`text-sm font-semibold ${headingText}`}>{v.risksTitle}</h3>
              {isSimple && v.risksHelp && (
                <p className={`text-xs mt-0.5 ${mutedText}`}>{v.risksHelp}</p>
              )}
            </div>
            <div className="space-y-2.5">
              {(meta.risks || []).map((rk) => (
                <div
                  key={rk.id}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${subBoxSurface}`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded border ${
                          rk.severity === 'high'
                            ? isLight
                              ? 'bg-red-50 text-red-800 border-red-300'
                              : 'bg-red-500/15 text-red-300 border-red-400/35'
                            : rk.severity === 'medium'
                              ? isLight
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                              : isLight
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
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
                      <span className={`text-xs font-medium ${headingText}`}>
                        {rk.label}
                      </span>
                    </div>
                    {rk.mitigation && (
                      <p className={`text-xs ${mutedText}`}>{rk.mitigation}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRisk(rk.id)}
                    className={`p-1 shrink-0 cursor-pointer ${mutedText} ${
                      isLight ? 'hover:text-red-700' : 'hover:text-red-300'
                    }`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className={`pt-3 border-t space-y-2 ${dividerClass}`}>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRiskLabel}
                  onChange={(e) => setNewRiskLabel(e.target.value)}
                  placeholder={t('projet.riskLabelPlaceholder')}
                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputSurface}`}
                />
                <select
                  value={newRiskSeverity}
                  onChange={(e) =>
                    setNewRiskSeverity(
                      e.target.value as 'low' | 'medium' | 'high'
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1.5 text-xs ${selectSurface}`}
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
                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputSurface}`}
                />
                <button
                  type="button"
                  onClick={handleAddRisk}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${accentBtn}`}
                >
                  {t('projet.addBtn')}
                </button>
              </div>
            </div>
          </div>

          {/* RESSOURCES & NOTES */}
          <div className="space-y-4">
            <div className={`rounded-2xl border p-5 space-y-4 ${cardSurface}`}>
              <div>
                <h3 className={`text-sm font-semibold ${headingText}`}>
                  {v.resourcesTitle}
                </h3>
                {isSimple && v.resourcesHelp && (
                  <p className={`text-xs mt-0.5 ${mutedText}`}>{v.resourcesHelp}</p>
                )}
              </div>
              <div className="space-y-2">
                {(meta.resources || []).map((res) => (
                  <div
                    key={res.id}
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${subBoxSurface}`}
                  >
                    <span className={`font-medium ${headingText}`}>{res.role}</span>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`font-mono-tabular tabular-nums font-semibold ${
                          isLight ? 'text-red-700' : 'text-red-300'
                        }`}
                      >
                        {res.allocation}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteResource(res.id)}
                        className={`cursor-pointer ${mutedText} ${
                          isLight ? 'hover:text-red-700' : 'hover:text-red-300'
                        }`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className={`flex gap-2 pt-2 border-t ${dividerClass}`}>
                <input
                  type="text"
                  value={newResourceRole}
                  onChange={(e) => setNewResourceRole(e.target.value)}
                  placeholder={t('projet.resourceRolePlaceholder')}
                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputSurface}`}
                />
                <input
                  type="text"
                  value={newResourceAlloc}
                  onChange={(e) => setNewResourceAlloc(e.target.value)}
                  className={`w-20 rounded-lg border px-2.5 py-1.5 text-xs font-mono-tabular text-center focus:outline-none ${inputSurface}`}
                />
                <button
                  type="button"
                  onClick={handleAddResource}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${accentBtn}`}
                >
                  {t('projet.addBtn')}
                </button>
              </div>
            </div>

            <div className={`rounded-2xl border p-5 space-y-3 ${cardSurface}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className={`text-sm font-semibold ${headingText}`}>
                    {v.notesTitle}
                  </h3>
                  {isSimple && v.notesHelp && (
                    <p className={`text-xs mt-0.5 ${mutedText}`}>{v.notesHelp}</p>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                    isLight ? 'text-emerald-700' : 'text-emerald-300'
                  }`}
                >
                  <CheckCircle2 size={12} />
                  <span>{t('projet.autoSaved')}</span>
                </span>
              </div>
              <textarea
                rows={5}
                value={meta.workingNotes}
                onChange={(e) => updateMeta({ workingNotes: e.target.value })}
                placeholder={t('projet.notesPlaceholder')}
                className={`w-full rounded-xl border p-3 text-xs focus:outline-none resize-y ${inputSurface}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
