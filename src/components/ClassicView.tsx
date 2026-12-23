import { Suspense, lazy, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  GitBranch,
  Lock,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  ComptaState,
  ComptaTab,
  ProjectData,
  SelectionState,
  SubSphere,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  getLocalizedNodeDescription,
  getLocalizedNodeTitle,
} from '../utils/nodeLocalization';
import { countAllSubSpheres, resolveSubPath } from '../utils/spatialGraph';
import { DEFAULT_COMPTA_STATE, fmtMoney } from '../data/presets';
import {
  loadPrivacyMode,
  savePrivacyMode,
  type ComptaPrivacyMode,
} from '../utils/comptaExpensesEngine';
import { ComptaExpensesTab } from './ComptaExpensesTab';
import { EconometricsLabCard } from './EconometricsLabCard';
import type { HostMaestroSdk } from './CodeStudioModal';

const CodeStudioModal = lazy(() =>
  import('./CodeStudioModal').then((m) => ({
    default: m.CodeStudioModal,
  }))
);
import { ProjectWorkspaceView } from './ProjectWorkspaceView';
import {
  MaestroCodeIcon,
  MaestroComptaIcon,
  MaestroModulesIcon,
  MaestroProjectIcon,
  MaestroSparkIcon,
  MaestroStatsIcon,
  MaestroVisualRichIcon,
} from './MaestroIcons';
import { computePoleProgress } from '../utils/projectEngine';

interface ClassicViewProps {
  projectData: ProjectData;
  selection: SelectionState;
  canUndo: boolean;
  comptaState?: ComptaState;
  sdk?: HostMaestroSdk;
  terminalInitialSnippet?: string | null;
  inspectorReservePx?: number;
  onUndo: () => void;
  onSelect: (
    type: SelectionState['type'],
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onOpenModule: (
    type: SelectionState['type'],
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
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
  onUpdateProjectData?: (updater: (prev: ProjectData) => ProjectData) => void;
  onOpenCompta?: (tab?: ComptaTab) => void;
  onDeployComptaPlanets?: () => void;
  onStartComptaBlank?: () => void;
  onSwitchTo3d?: () => void;
  onOpenAiPlanetCreator?: () => void;
  onExportPptx?: () => void;
  onSyncStudioLink?: () => void;
  onResetLocal?: () => void;
  onExportLocal?: () => void;
  onToast?: (msg: string) => void;
}

type ComptaQuantSubTab = 'compta' | 'quant' | 'planets';
type CodeNuSubTab = 'nu' | 'code' | 'modules';
type ProjetSubTab = 'operational' | 'planets';

export function ClassicView({
  projectData,
  selection,
  canUndo,
  comptaState = DEFAULT_COMPTA_STATE,
  sdk,
  terminalInitialSnippet,
  onUndo,
  onSelect,
  onOpenModule,
  onRenamePole,
  onDeletePole,
  onEditSubSphere,
  onDeleteSubSphere,
  onUpdateProjectData,
  onOpenCompta,
  onDeployComptaPlanets,
  onStartComptaBlank,
  onSwitchTo3d,
  onOpenAiPlanetCreator,
  onExportPptx,
  onSyncStudioLink,
  onResetLocal,
  onExportLocal,
  onToast,
  inspectorReservePx,
}: ClassicViewProps) {
  const { lang, t } = useI18n();
  const [editingPoleIdx, setEditingPoleIdx] = useState<number | null>(null);
  const [editPoleName, setEditPoleName] = useState('');
  const [editPoleRole, setEditPoleRole] = useState('');
  const [editingSubKey, setEditingSubKey] = useState<string | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubDesc, setEditSubDesc] = useState('');

  const [comptaQuantTab, setComptaQuantTab] = useState<ComptaQuantSubTab>('compta');
  const [codeNuTab, setCodeNuTab] = useState<CodeNuSubTab>('nu');
  const [projetTab, setProjetTab] = useState<ProjetSubTab>('operational');
  const [privacyMode, setPrivacyMode] = useState<ComptaPrivacyMode>(() =>
    loadPrivacyMode()
  );

  // Reset sub-tab nicely when workspaceProfile switches
  useEffect(() => {
    setComptaQuantTab('compta');
    setCodeNuTab('nu');
    setProjetTab('operational');
  }, [projectData.workspaceProfile]);

  const isStudy = Boolean(projectData.isStudyMode);
  const isProjet =
    projectData.workspaceProfile === 'projet' || Boolean(projectData.projectMeta);
  const isComptaQuant =
    !isStudy &&
    !isProjet &&
    (projectData.workspaceProfile === 'compta_quant' || projectData.isComptaMode);
  const isCodeNu = !isStudy && !isProjet && !isComptaQuant;

  let total = 0;
  let verified = 0;
  projectData.poles.forEach((p) => {
    const counts = countAllSubSpheres(p.subSpheres);
    total += counts.total;
    verified += counts.verified;
  });
  const pct = total ? Math.round((verified / total) * 100) : 0;
  const activeSubPathKey = resolveSubPath(selection).join('.');
  const edgeCount = projectData.edges?.length ?? 0;

  // Quick accounting KPIs for Compta & Analyse Quantitative hub
  const revenueTotal = comptaState.salesGoods + comptaState.salesServices;
  const operatingMargin =
    revenueTotal -
    comptaState.costGoods -
    comptaState.externalCharges -
    comptaState.taxesDuties -
    comptaState.payrollTotal -
    comptaState.depreciation;
  const vatNet =
    (comptaState.vatSalesHT * comptaState.vatSalesRate) / 100 -
    (comptaState.vatPurchasesHT * comptaState.vatPurchasesRate) / 100 -
    comptaState.vatCreditPrev;

  function handleChangePrivacy(mode: ComptaPrivacyMode) {
    setPrivacyMode(mode);
    savePrivacyMode(mode);
    onToast?.(
      mode === 'local_airgap'
        ? t('comptaExp.privacyAirgapToast')
        : t('comptaExp.privacyAnonToast')
    );
  }

  function renderSubTree(
    sub: SubSphere,
    pIdx: number,
    subPath: number[],
    depth: number
  ) {
    const pathKey = subPath.join('.');
    const subKey = `${pIdx}_${pathKey}`;
    const isSubSel =
      selection.type === 'sub' &&
      selection.poleIdx === pIdx &&
      activeSubPathKey === pathKey;

    return (
      <div key={sub.id} className="space-y-1.5">
        {editingSubKey === subKey ? (
          <div className="p-2.5 rounded-lg border border-sky-400/50 bg-[#0A0C12]/80 space-y-1.5">
            <input
              value={editSubName}
              onChange={(e) => setEditSubName(e.target.value)}
              placeholder={t('crud.subName')}
              className="w-full bg-[#121621]/80 border border-white/[0.12] rounded px-2 py-1 text-xs text-[#E2E8F0] outline-none"
            />
            <input
              value={editSubDesc}
              onChange={(e) => setEditSubDesc(e.target.value)}
              placeholder={t('crud.subDesc')}
              className="w-full bg-[#121621]/80 border border-white/[0.12] rounded px-2 py-1 text-[11px] text-[#E2E8F0] outline-none"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditingSubKey(null)}
                className="px-2 py-0.5 rounded text-[10px] text-[#94A3B8] border border-white/[0.10] cursor-pointer"
              >
                {t('crud.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (editSubName.trim()) {
                    onEditSubSphere(
                      pIdx,
                      subPath[0] ?? 0,
                      editSubName.trim(),
                      editSubDesc.trim(),
                      subPath
                    );
                  }
                  setEditingSubKey(null);
                }}
                className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#E2E8F0] text-[#0A0C12] cursor-pointer"
              >
                {t('crud.save')}
              </button>
            </div>
          </div>
        ) : (
          <div
            style={depth > 0 ? { marginLeft: `${Math.min(depth, 4) * 14}px` } : undefined}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left text-xs transition-all ${
              isSubSel
                ? 'theme-pill-active'
                : 'border-white/[0.08] bg-[#0A0C12]/55 text-[#E2E8F0] hover:border-white/25 hover:text-[#F1F5F9]'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onSelect('sub', pIdx, subPath[0] ?? 0, subPath);
                onOpenModule('sub', pIdx, subPath[0] ?? 0, subPath);
              }}
              className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              {sub.status === 'verified' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : sub.status === 'warning' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <CircleDashed className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              )}
              <span className="truncate">{getLocalizedNodeTitle(sub, lang)}</span>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              {!isStudy && (
                <>
                  <button
                    type="button"
                    title={t('crud.edit')}
                    onClick={() => {
                      setEditingSubKey(subKey);
                      setEditSubName(getLocalizedNodeTitle(sub, lang));
                      setEditSubDesc(getLocalizedNodeDescription(sub, lang));
                    }}
                    className="p-1 rounded text-zinc-400 hover:text-sky-300 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title={t('crud.delete')}
                    onClick={() => onDeleteSubSphere(pIdx, subPath[0] ?? 0, subPath)}
                    className="p-1 rounded text-zinc-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
              <span className="font-mono-tabular text-[11px] text-zinc-400">
                {sub.file ? (
                  t('classic.indexed')
                ) : (
                  <ArrowRight className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
          </div>
        )}

        {sub.children &&
          sub.children.length > 0 &&
          depth < 4 &&
          sub.children.map((child, cIdx) =>
            renderSubTree(child, pIdx, [...subPath, cIdx], depth + 1)
          )}
      </div>
    );
  }

  function renderPlanetsGrid() {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mt-6">
        {projectData.poles.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-white/[0.14] bg-white/[0.02] p-10 text-center space-y-4">
            <p className="text-sm font-medium text-[#F1F5F9]">
              {t('classic.emptyTitle')}
            </p>
            <p className="text-xs text-[#94A3B8] max-w-md mx-auto leading-relaxed">
              {t('classic.emptyDesc')}
            </p>
            {isCodeNu && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setCodeNuTab('code')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#F1F5F9] text-[#0A0C12] px-4 py-2 text-xs font-semibold hover:bg-white transition cursor-pointer"
                >
                  <MaestroCodeIcon size={14} className="text-[#0A0C12]" />
                  <span>{t('dashboard.tabs.terminalCode')}</span>
                </button>
                {onOpenAiPlanetCreator && (
                  <button
                    type="button"
                    onClick={onOpenAiPlanetCreator}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.06] text-[#F1F5F9] px-4 py-2 text-xs font-semibold hover:bg-white/[0.12] transition cursor-pointer"
                  >
                    <MaestroSparkIcon size={14} />
                    <span>{t('dashboard.createFreeModule')}</span>
                  </button>
                )}
                {onSwitchTo3d && (
                  <button
                    type="button"
                    onClick={onSwitchTo3d}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] text-[#C7D2E6] px-4 py-2 text-xs font-medium hover:bg-white/[0.08] transition cursor-pointer"
                  >
                    <MaestroVisualRichIcon size={14} />
                    <span>{t('dashboard.open3dGalaxy')}</span>
                  </button>
                )}
              </div>
            )}
            {isComptaQuant && (onDeployComptaPlanets || onStartComptaBlank) && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {onDeployComptaPlanets && (
                  <button
                    type="button"
                    onClick={onDeployComptaPlanets}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 text-[#05070C] px-4 py-2 text-xs font-semibold hover:bg-emerald-300 transition cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>{t('comptaDeploy.deployFullBtn')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : null}
        {projectData.poles.map((pole, pIdx) => {
          const poleCounts = countAllSubSpheres(pole.subSpheres);
          const isPoleSel = selection.poleIdx === pIdx;
          const isEditingPole = editingPoleIdx === pIdx;
          const polePct = isProjet ? computePoleProgress(pole) : null;
          return (
            <div
              key={pole.id}
              className={`rounded-xl p-4 border transition-all flex flex-col justify-between ${
                isPoleSel
                  ? 'theme-border-active bg-[var(--theme-soft)]'
                  : 'border-white/[0.08] bg-white/[0.02]'
              }`}
            >
              <div>
                {isEditingPole ? (
                  <div className="mb-3 p-2.5 rounded-lg border border-sky-400/50 bg-[#0A0C12]/80 space-y-2">
                    <input
                      value={editPoleName}
                      onChange={(e) => setEditPoleName(e.target.value)}
                      placeholder={t('crud.poleName')}
                      className="w-full bg-[#121621]/80 border border-white/[0.12] rounded px-2.5 py-1.5 text-xs text-[#E2E8F0] outline-none"
                    />
                    <input
                      value={editPoleRole}
                      onChange={(e) => setEditPoleRole(e.target.value)}
                      placeholder={t('crud.poleRole')}
                      className="w-full bg-[#121621]/80 border border-white/[0.12] rounded px-2.5 py-1.5 text-[11px] text-[#E2E8F0] outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingPoleIdx(null)}
                        className="px-2 py-1 rounded text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] border border-white/[0.10] cursor-pointer"
                      >
                        {t('crud.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editPoleName.trim()) {
                            onRenamePole(pIdx, editPoleName.trim(), editPoleRole.trim());
                          }
                          setEditingPoleIdx(null);
                        }}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-[#E2E8F0] text-[#0A0C12] hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        {t('crud.save')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelect('pole', pIdx, -1);
                          onOpenModule('pole', pIdx, -1);
                        }}
                        className="flex-1 min-w-0 flex items-center justify-between text-left cursor-pointer"
                      >
                        <span className="text-sm font-semibold text-[#F1F5F9] truncate">
                          {getLocalizedNodeTitle(pole, lang)}
                        </span>
                        <span className="font-mono-tabular tabular-nums text-xs text-[#94A3B8] ml-2 shrink-0">
                          {polePct !== null
                            ? `${polePct}%`
                            : poleCounts.total > 0
                              ? `${poleCounts.verified}/${poleCounts.total}`
                              : '→'}
                        </span>
                      </button>
                      {!isStudy && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title={t('crud.rename')}
                            onClick={() => {
                              setEditingPoleIdx(pIdx);
                              setEditPoleName(getLocalizedNodeTitle(pole, lang));
                              setEditPoleRole(getLocalizedNodeDescription(pole, lang));
                            }}
                            className="p-1 rounded text-[#94A3B8] hover:text-sky-300 hover:bg-white/10 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title={t('crud.delete')}
                            onClick={() => onDeletePole(pIdx)}
                            className="p-1 rounded text-[#94A3B8] hover:text-rose-400 hover:bg-white/10 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-[#94A3B8] mt-1 mb-3 leading-relaxed">
                      {getLocalizedNodeDescription(pole, lang)}
                    </p>
                  </>
                )}

                <div className="space-y-2">
                  {pole.subSpheres.map((sub, sIdx) =>
                    renderSubTree(sub, pIdx, [sIdx], 0)
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenModule('pole', pIdx, -1)}
                className="mt-3 w-full py-2 rounded-lg text-[11px] font-semibold border border-white/[0.10] bg-white/[0.04] hover:bg-white/12 text-[#E2E8F0] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>{t('classic.openModule')}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section
      aria-label={t('classic.kicker')}
      style={
        typeof inspectorReservePx === 'number'
          ? { right: `${inspectorReservePx > 0 ? inspectorReservePx + 16 : 0}px` }
          : undefined
      }
      className={`fixed inset-0 z-[9] overflow-y-auto overflow-x-hidden bg-transparent select-text ${
        typeof inspectorReservePx === 'number'
          ? ''
          : 'md:right-[374px] lg:right-[386px] xl:right-[426px] 2xl:right-[456px]'
      }`}
    >
      <div className="w-full max-w-6xl mx-auto px-5 sm:px-6 pt-[128px] pb-32 box-border">
        <div className="maestro-surface-card rounded-2xl bg-[#121621]/72 backdrop-blur-xl border border-white/[0.08] p-6 xl:p-7 shadow-2xl overflow-hidden">
          {/* EN-TÊTE PRINCIPAL DU TABLEAU DE BORD */}
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-[#94A3B8]">
                {isProjet
                  ? t('dashboard.kickerProjet')
                  : isComptaQuant
                    ? t('dashboard.kickerComptaQuant')
                    : isCodeNu
                      ? t('dashboard.kickerCodeNu')
                      : t('classic.kicker')}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
                <h1 className="text-2xl font-semibold text-[#F1F5F9] tracking-tight text-balance">
                  {getLocalizedNodeTitle(projectData, lang)}
                </h1>
                {edgeCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-sky-400/35 bg-sky-400/10 font-mono-tabular text-[10px] text-sky-200">
                    <GitBranch className="w-3 h-3" />
                    <span>{t('graph.edgesTitle', { count: edgeCount })}</span>
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-end gap-4">
              {canUndo && (
                <button
                  type="button"
                  onClick={onUndo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono-tabular border border-amber-400/35 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>{t('crud.undo')}</span>
                </button>
              )}
              {onSwitchTo3d && (
                <button
                  type="button"
                  onClick={onSwitchTo3d}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1] cursor-pointer"
                >
                  <MaestroVisualRichIcon size={14} />
                  <span>{t('dashboard.open3dGalaxy')}</span>
                </button>
              )}
              {!isProjet && (
                <div className="text-right">
                  <p className="text-[11px] uppercase tracking-[0.12em] text-[#94A3B8]">
                    {t('classic.progress')}
                  </p>
                  <p className="font-mono-tabular tabular-nums text-2xl font-semibold text-[#F1F5F9] mt-0.5">
                    {pct}%{' '}
                    <span className="text-xs font-normal text-[#94A3B8]">
                      ({verified}/{total} {t('classic.validated')})
                    </span>
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* ================================================================= */}
          {/* PÔLE 1 FUSIONNÉ : COMPTA & ANALYSE QUANTITATIVE                   */}
          {/* ================================================================= */}
          {isComptaQuant && (
            <div className="mt-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[var(--surface-border)] bg-[var(--surface-canvas)] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setComptaQuantTab('compta')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer border ${
                      comptaQuantTab === 'compta'
                        ? 'theme-pill-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
                    }`}
                  >
                    <MaestroComptaIcon size={14} className={comptaQuantTab === 'compta' ? 'theme-accent-text' : 'text-[var(--text-secondary)]'} />
                    <span>{t('dashboard.tabs.compta')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComptaQuantTab('quant')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer border ${
                      comptaQuantTab === 'quant'
                        ? 'theme-pill-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
                    }`}
                  >
                    <MaestroStatsIcon size={14} className={comptaQuantTab === 'quant' ? 'theme-accent-text' : 'text-[var(--text-secondary)]'} />
                    <span>{t('dashboard.tabs.quant')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComptaQuantTab('planets')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer border ${
                      comptaQuantTab === 'planets'
                        ? 'theme-pill-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
                    }`}
                  >
                    <MaestroModulesIcon size={14} className={comptaQuantTab === 'planets' ? 'theme-accent-text' : 'text-[var(--text-secondary)]'} />
                    <span>{t('dashboard.tabs.planets')}</span>
                  </button>
                </div>

                {onOpenCompta && (
                  <button
                    type="button"
                    onClick={() => onOpenCompta('close')}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--theme-border)] transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-main)] shrink-0" />
                    <span>{t('dashboard.openFullComptaStudio')}</span>
                    <ArrowRight size={13} className="text-[var(--text-secondary)]" />
                  </button>
                )}
              </div>

              {(onDeployComptaPlanets || onStartComptaBlank) && (
                <div className="rounded-xl border border-emerald-400/25 bg-[rgba(12,15,24,0.82)] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                        <MaestroModulesIcon size={13} className="text-emerald-400 shrink-0" />
                        <span>{t('comptaDeploy.title')}</span>
                      </span>
                      <span className="text-[11px] text-[#94A3B8]">
                        — {t('comptaDeploy.orbitPreviewLabel')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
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
                          <span
                            key={poleId}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] text-[11px] text-[#E2E8F0]"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isInOrbit ? 'bg-emerald-400' : 'bg-slate-600'
                              }`}
                            />
                            <span>{label}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onDeployComptaPlanets && (
                      <button
                        type="button"
                        onClick={onDeployComptaPlanets}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 text-[#05070C] px-3.5 py-2 text-xs font-semibold hover:bg-emerald-300 transition cursor-pointer whitespace-nowrap"
                      >
                        <Plus size={13} />
                        <span>{t('comptaDeploy.deployFullBtn')}</span>
                      </button>
                    )}
                    {onStartComptaBlank && (
                      <button
                        type="button"
                        onClick={onStartComptaBlank}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] text-[#E2E8F0] px-3.5 py-2 text-xs font-medium hover:bg-white/[0.09] transition cursor-pointer whitespace-nowrap"
                      >
                        <span>{t('comptaDeploy.startBlankBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {comptaQuantTab === 'compta' && (
                <div className="space-y-5">
                  {/* Synthèse financière rapide + accès direct aux studios */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                        {t('dashboard.kpiRevenue')}
                      </div>
                      <div
                        className={`text-xl font-bold font-mono-tabular tabular-nums mt-1 ${
                          revenueTotal > 0 ? 'text-emerald-300' : 'text-[#E2E8F0]'
                        }`}
                      >
                        {fmtMoney(revenueTotal, comptaState.currency)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                        {t('dashboard.kpiEbit')}
                      </div>
                      <div className="text-xl font-bold text-[#E2E8F0] font-mono-tabular tabular-nums mt-1">
                        {fmtMoney(operatingMargin, comptaState.currency)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                        {t('dashboard.kpiVat')}
                      </div>
                      <div
                        className={`text-xl font-bold font-mono-tabular tabular-nums mt-1 ${
                          vatNet > 0 ? 'text-amber-300' : 'text-[#E2E8F0]'
                        }`}
                      >
                        {fmtMoney(vatNet, comptaState.currency)}
                      </div>
                    </div>
                  </div>

                  {/* Accès 1-clic aux 5 ateliers Compta Studio */}
                  {onOpenCompta && (
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ['close', t('compta.workshop.close')],
                          ['expenses', t('compta.workshop.expenses')],
                          ['vat', t('compta.workshop.vat')],
                          ['pnl', t('compta.tab.pnl')],
                          ['bilan', t('compta.tab.bilan')],
                          ['payslip', t('compta.tab.payslip')],
                          ['amort', t('compta.tab.amort')],
                          ['quant', t('compta.workshop.quant')],
                        ] as const
                      ).map(([tabId, label]) => (
                        <button
                          key={tabId}
                          type="button"
                          onClick={() => onOpenCompta(tabId)}
                          className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:border-white/20 hover:text-[#E2E8F0] transition cursor-pointer"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="maestro-surface-card rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--surface-border)]">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            privacyMode === 'local_airgap' ? 'bg-[var(--theme-main)]' : 'bg-sky-400'
                          }`}
                        />
                        {privacyMode === 'local_airgap' ? (
                          <Lock size={14} className="text-[var(--text-secondary)]" />
                        ) : (
                          <ShieldCheck size={14} className="text-[var(--text-secondary)]" />
                        )}
                        <span>{t('comptaExp.privacyShieldTitle')}</span>
                      </div>
                      <div className="inline-flex rounded-lg border border-[var(--surface-border)] bg-[var(--surface-canvas)] p-0.5 gap-1">
                        <button
                          type="button"
                          onClick={() => handleChangePrivacy('local_airgap')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition border ${
                            privacyMode === 'local_airgap'
                              ? 'theme-pill-active font-semibold'
                              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Lock size={11} />
                          <span>{t('comptaExp.modeAirgap')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChangePrivacy('pii_anonymized')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition border ${
                            privacyMode === 'pii_anonymized'
                              ? 'theme-pill-active font-semibold'
                              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <ShieldAlert size={11} />
                          <span>{t('comptaExp.modeAnonymized')}</span>
                        </button>
                      </div>
                    </div>

                    <ComptaExpensesTab
                      companyName={comptaState.companyName}
                      defaultCurrency={comptaState.currency}
                      defaultEmployee={comptaState.empName}
                      privacyMode={privacyMode}
                      onToast={(msg) => onToast?.(msg)}
                    />
                  </div>
                </div>
              )}

              {comptaQuantTab === 'quant' && (
                <EconometricsLabCard projectData={projectData} />
              )}

              {comptaQuantTab === 'planets' && renderPlanetsGrid()}
            </div>
          )}

          {/* ================================================================= */}
          {/* PÔLE 2 FUSIONNÉ : CODE & MAESTRO NU (BLANC STELLAIRE)            */}
          {/* ================================================================= */}
          {isCodeNu && (
            <div className="mt-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap rounded-xl border border-white/15 bg-[#0A0C12]/80 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setCodeNuTab('nu')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      codeNuTab === 'nu'
                        ? 'bg-[#F1F5F9] text-[#0A0C12]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <MaestroModulesIcon
                      size={14}
                      className={codeNuTab === 'nu' ? 'text-[#0A0C12]' : 'text-slate-300'}
                    />
                    <span>{t('dashboard.tabs.maestroNu')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeNuTab('code')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      codeNuTab === 'code'
                        ? 'bg-[#F1F5F9] text-[#0A0C12]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <MaestroCodeIcon
                      size={14}
                      className={codeNuTab === 'code' ? 'text-[#0A0C12]' : 'text-slate-300'}
                    />
                    <span>{t('dashboard.tabs.terminalCode')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeNuTab('modules')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      codeNuTab === 'modules'
                        ? 'bg-[#F1F5F9] text-[#0A0C12]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <MaestroSparkIcon
                      size={14}
                      className={codeNuTab === 'modules' ? 'text-[#0A0C12]' : 'text-slate-300'}
                    />
                    <span>{t('dashboard.tabs.freeModules')}</span>
                  </button>
                </div>

                {onOpenAiPlanetCreator && (
                  <button
                    type="button"
                    onClick={onOpenAiPlanetCreator}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-[#F1F5F9] hover:bg-white/[0.14] transition cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>{t('dashboard.createFreeModule')}</span>
                  </button>
                )}
              </div>

              {codeNuTab === 'nu' && renderPlanetsGrid()}

              {codeNuTab === 'code' && sdk && (
                <Suspense fallback={null}>
                  <CodeStudioModal
                    isOpen={true}
                    embedded={true}
                    projectData={projectData}
                    sdk={sdk}
                    initialSnippet={terminalInitialSnippet}
                    onClose={() => setCodeNuTab('nu')}
                    onResetLocal={onResetLocal || (() => {})}
                    onExportLocal={onExportLocal || (() => {})}
                  />
                </Suspense>
              )}

              {codeNuTab === 'modules' && (
                <div className="space-y-4">
                  <div
                    className="rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4"
                    style={{
                      backgroundColor: 'var(--surface-card)',
                      borderColor: 'var(--surface-border)',
                    }}
                  >
                    <div className="space-y-1 max-w-xl">
                      <h3
                        className="text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {t('dashboard.freeModulesTitle')}
                      </h3>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('dashboard.freeModulesDesc')}
                      </p>
                    </div>
                    {onOpenAiPlanetCreator && (
                      <button
                        type="button"
                        onClick={onOpenAiPlanetCreator}
                        className="maestro-primary-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer"
                      >
                        <MaestroSparkIcon size={14} />
                        <span>{t('dashboard.createFreeModule')}</span>
                      </button>
                    )}
                  </div>
                  {renderPlanetsGrid()}
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* CONFIGURATION PROJET (ROUGE CARMIN)                               */}
          {/* ================================================================= */}
          {isProjet && (
            <div className="mt-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="maestro-surface-card inline-flex rounded-xl border border-red-400/30 bg-[#0A0C12]/80 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setProjetTab('operational')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      projetTab === 'operational'
                        ? 'maestro-primary-cta bg-red-600 text-[#F8FAFC] border border-red-500'
                        : 'text-slate-300 hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    <MaestroProjectIcon size={14} />
                    <span>{t('dashboard.tabs.projetOperational')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjetTab('planets')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      projetTab === 'planets'
                        ? 'maestro-primary-cta bg-red-600 text-[#F8FAFC] border border-red-500'
                        : 'text-slate-300 hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    <MaestroModulesIcon size={14} />
                    <span>{t('dashboard.tabs.projetPlanets')}</span>
                  </button>
                </div>
              </div>

              {projetTab === 'operational' && onUpdateProjectData ? (
                <ProjectWorkspaceView
                  projectData={projectData}
                  onUpdateProjectData={onUpdateProjectData}
                  onSelect={(sel) => {
                    onSelect(sel.type, sel.poleIdx, sel.subIdx, sel.subPath);
                    onOpenModule(sel.type, sel.poleIdx, sel.subIdx, sel.subPath);
                  }}
                  onExportPptx={onExportPptx}
                  onSyncStudioLink={onSyncStudioLink}
                  onToast={onToast}
                />
              ) : (
                renderPlanetsGrid()
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* ÉTUDIANT / RÉVISION (PURPLE — CLASSIQUE STANDARD)                 */}
          {/* ================================================================= */}
          {isStudy && renderPlanetsGrid()}
        </div>
      </div>
    </section>
  );
}
