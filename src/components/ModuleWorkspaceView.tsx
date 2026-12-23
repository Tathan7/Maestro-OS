import type { ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  GraduationCap,
  Presentation,
  Upload,
} from 'lucide-react';
import { MaestroCodeIcon, MaestroComptaIcon } from './MaestroIcons';
import type {
  ComptaTab,
  ProjectData,
  SelectionState,
  StudyDataset,
  StudyModuleId,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  getLocalizedNodeDescription,
  getLocalizedNodeFile,
  getLocalizedNodeSource,
  getLocalizedNodeTitle,
} from '../utils/nodeLocalization';
import { getSubSphereAtPath, resolveSubPath } from '../utils/spatialGraph';
import { extractNumericSeriesFromProject } from '../utils/econometricsEngine';
import type { SdkAddSpherePayload, SdkAddSphereResult } from '../utils/maestroSdkBridge';
import type { AppearanceMode } from '../utils/themes';
import { CustomModuleView } from './CustomModuleView';
import { EconometricsLabCard } from './EconometricsLabCard';
import { PARTITION_STUDIO_URL } from './LandingGate';
import { StructuredTaskSheetCard } from './StructuredTaskSheetCard';
import { StudyModulesView } from './StudyModulesView';

interface ModuleWorkspaceViewProps {
  projectData: ProjectData;
  selection: SelectionState;
  externalStudioHref: string;
  isTranslatingStudy?: boolean;
  appearanceMode?: AppearanceMode;
  onToggleAppearance?: () => void;
  onSelect: (
    type: SelectionState['type'],
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onBackTo3d: () => void;
  onUpdateStudyData: (next: StudyDataset) => void;
  onEditCustomModule?: (poleIdx: number, subPath?: number[]) => void;
  onFileAudit: (
    e: ChangeEvent<HTMLInputElement>,
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onForceApprove: (poleIdx: number, subIdx: number, subPath?: number[]) => void;
  onOpenCompta: (tab: ComptaTab) => void;
  onSyncStudioLink: () => void;
  onExportPptx?: () => void;
  onOpenAiConnectors?: () => void;
  onSdkAddSphere?: (
    payload: SdkAddSpherePayload
  ) => Promise<SdkAddSphereResult> | SdkAddSphereResult;
  onSdkSetTheme?: (
    themeOrColor: string
  ) => Promise<{ ok: boolean; applied: string }> | { ok: boolean; applied: string };
  onToggleTaskStep?: (
    poleIdx: number,
    subPath: number[],
    stepIndex: number,
    nextCompleted: number[]
  ) => void;
}

export function ModuleWorkspaceView({
  projectData,
  selection,
  externalStudioHref,
  isTranslatingStudy = false,
  appearanceMode = 'night',
  onToggleAppearance,
  onSelect,
  onBackTo3d,
  onUpdateStudyData,
  onEditCustomModule,
  onFileAudit,
  onForceApprove,
  onOpenCompta,
  onSyncStudioLink,
  onExportPptx,
  onOpenAiConnectors,
  onSdkAddSphere,
  onSdkSetTheme,
  onToggleTaskStep,
}: ModuleWorkspaceViewProps) {
  void externalStudioHref;
  void onSyncStudioLink;
  const { lang, t } = useI18n();

  const poleIdx =
    selection.poleIdx >= 0 && projectData.poles[selection.poleIdx]
      ? selection.poleIdx
      : 0;
  const activePole = projectData.poles[poleIdx];
  if (!activePole) return null;

  const resolvedPath = resolveSubPath(selection);
  const deepSub =
    selection.type === 'sub' && resolvedPath.length > 0
      ? getSubSphereAtPath(projectData.poles, poleIdx, resolvedPath)
      : null;

  const activeSubPath =
    deepSub !== null
      ? resolvedPath
      : activePole.subSpheres.length > 0
        ? [0]
        : [];
  const subIdx = activeSubPath[0] ?? -1;
  const activeSub =
    deepSub ?? (subIdx >= 0 ? activePole.subSpheres[subIdx] : null);

  const isStudyModule = Boolean(
    projectData.isStudyMode && projectData.studyData && activePole.studyModule
  );

  const customModuleToRender =
    selection.type === 'sub'
      ? activeSub?.customModule
      : activePole.customModule;

  const activePoleTitle = getLocalizedNodeTitle(activePole, lang);
  const activePoleRole = getLocalizedNodeDescription(activePole, lang);
  const activeSubTitle = activeSub ? getLocalizedNodeTitle(activeSub, lang) : '';
  const activeSubDesc = activeSub ? getLocalizedNodeDescription(activeSub, lang) : '';
  const activeSubFile = activeSub ? getLocalizedNodeFile(activeSub, lang) : '';

  const isEconContext =
    /analyse|modele|modèle|stat|econ|adf|granger|ardl|var/i.test(
      `${activePole.id} ${activePole.name} ${activePoleTitle} ${activeSub?.name || ''} ${activeSubTitle} ${activeSub?.source || ''}`
    ) || extractNumericSeriesFromProject(projectData).length > 0;

  const defaultEconTab: 'adf' | 'granger' | 'ardl' = /ardl/i.test(
    `${activeSub?.name || ''} ${activeSubTitle} ${activePole.name} ${activePoleTitle}`
  )
    ? 'ardl'
    : /granger|var|causal/i.test(
          `${activeSub?.name || ''} ${activeSubTitle} ${activePole.name} ${activePoleTitle}`
        )
      ? 'granger'
      : 'adf';

  const workspaceNavBar = (
    <div
      className={
        customModuleToRender
          ? 'px-6 py-3 border-b border-white/[0.08] bg-[#121621]/72 backdrop-blur-xl flex flex-wrap items-center justify-between gap-3 shrink-0'
          : 'rounded-2xl border border-white/[0.08] bg-[#121621]/72 backdrop-blur-xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-lg'
      }
    >
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onBackTo3d}
          className="theme-btn-primary inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold hover:opacity-90 transition-all cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t('workspace.back3d').replace(/^←\s*/, '')}</span>
        </button>

        <div className="h-5 w-px bg-white/10 hidden sm:block" />

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] theme-accent-text">
              {projectData.isStudyMode ? (
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="w-3 h-3" />
                  {t('workspace.studyBadge')}
                </span>
              ) : (
                t('workspace.moduleView')
              )}
            </span>
          </div>
          <h1 className="text-sm sm:text-base font-semibold text-[#F1F5F9] truncate">
            {activePoleTitle}
            {activeSub && !isStudyModule ? ` · ${activeSubTitle}` : ''}
          </h1>
        </div>
      </div>

      {/* Horizontal switcher across orbiting poles / modules */}
      <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5">
        {projectData.poles.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onSelect('pole', idx, -1)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono-tabular whitespace-nowrap border cursor-pointer transition-all ${
              idx === poleIdx
                ? 'theme-pill-active font-semibold'
                : 'bg-[#0A0C12]/60 border-white/[0.08] text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            {getLocalizedNodeTitle(p, lang)}
          </button>
        ))}
      </div>
    </div>
  );

  if (customModuleToRender) {
    return (
      <section
        id="module-workspace-view"
        aria-label={activePoleTitle}
        className="fixed inset-0 z-25 pt-16 bg-transparent flex flex-col overflow-hidden transition-colors"
      >
        {workspaceNavBar}
        <CustomModuleView
          customModule={customModuleToRender}
          onSdkAddSphere={onSdkAddSphere}
          onSdkSetTheme={onSdkSetTheme}
          onEditInStudio={() =>
            onEditCustomModule?.(
              poleIdx,
              selection.type === 'sub' && activeSub?.customModule
                ? activeSubPath
                : undefined
            )
          }
        />
      </section>
    );
  }

  return (
    <section
      id="module-workspace-view"
      aria-label={activePoleTitle}
      className="fixed inset-0 z-25 overflow-y-auto overflow-x-hidden bg-transparent select-text transition-colors"
    >
      <div className="w-full max-w-6xl mx-auto px-6 pt-24 pb-12 box-border space-y-5">
        {workspaceNavBar}

        {isStudyModule && projectData.studyData ? (
          <StudyModulesView
            activeModule={activePole.studyModule as StudyModuleId}
            studyData={projectData.studyData}
            isTranslating={isTranslatingStudy}
            appearanceMode={appearanceMode}
            onToggleAppearance={onToggleAppearance}
            onUpdateStudyData={onUpdateStudyData}
            onOpenAiConnectors={onOpenAiConnectors}
          />
        ) : (
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/[0.08] bg-[#121621]/72 backdrop-blur-xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-lg">
              <div>
                <h2 className="text-lg font-semibold text-[#F1F5F9]">
                  {activePoleTitle}
                </h2>
                <p className="text-xs text-[#94A3B8] mt-1">{activePoleRole}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!projectData.isStudyMode && onEditCustomModule && (
                  <button
                    type="button"
                    onClick={() =>
                      onEditCustomModule(
                        poleIdx,
                        selection.type === 'sub' && activeSubPath.length > 0
                          ? activeSubPath
                          : undefined
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-sky-300 bg-sky-400/10 border border-sky-400/35 hover:bg-sky-400/18 cursor-pointer"
                  >
                    <MaestroCodeIcon size={14} />
                    <span>{t('codeStudio.editCode')}</span>
                  </button>
                )}
                {projectData.isComptaMode && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCompta(activeSub?.comptaAction || 'pnl')
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-emerald-300 bg-emerald-400/12 border border-emerald-400/35 hover:bg-emerald-400/20 cursor-pointer"
                  >
                    <MaestroComptaIcon size={14} />
                    <span>{t('inspector.openComptaDedicated')}</span>
                  </button>
                )}
                {activePole.id === 'livrable' && (
                  <>
                    {onExportPptx && (
                      <button
                        type="button"
                        onClick={onExportPptx}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-400/35 bg-amber-400/12 hover:bg-amber-400/20 text-amber-200 cursor-pointer"
                      >
                        <Presentation className="w-3.5 h-3.5" />
                        <span>.PPTX</span>
                      </button>
                    )}
                    <a
                      href={PARTITION_STUDIO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E2E8F0] text-[#0A0C12] hover:bg-[#F1F5F9] transition-colors"
                    >
                      <span>{t('workspace.openExternalDoc')}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>
            </div>

            {activePole.subSpheres.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center text-xs text-[#94A3B8]">
                {t('inspector.noSub')}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-5">
                <div className="space-y-2">
                  {activePole.subSpheres.map((sub, sIdx) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => onSelect('sub', poleIdx, sIdx, [sIdx])}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 backdrop-blur-xl ${
                        sIdx === subIdx
                          ? 'border-[var(--theme-border)] bg-[#121621]/85 text-[#F1F5F9]'
                          : 'border-white/[0.08] bg-[#121621]/72 text-[#E2E8F0] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {sub.status === 'verified' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : sub.status === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <CircleDashed className="w-4 h-4 text-[#94A3B8] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {getLocalizedNodeTitle(sub, lang)}
                          </div>
                          <div className="font-mono-tabular text-[10px] text-[#94A3B8] truncate mt-0.5">
                            {getLocalizedNodeFile(sub, lang) || getLocalizedNodeSource(sub, lang)}
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                {activeSub && (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#121621]/72 backdrop-blur-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        {activeSubPath.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const parentPath = activeSubPath.slice(0, -1);
                              onSelect(
                                'sub',
                                poleIdx,
                                parentPath[0] ?? 0,
                                parentPath
                              );
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-sky-300 hover:underline mb-1 cursor-pointer"
                          >
                            <ArrowLeft className="w-3 h-3" />
                            <span>{t('inspector.backControl')}</span>
                          </button>
                        )}
                        <h3 className="text-base font-semibold text-[#F1F5F9]">
                          {activeSubTitle}
                        </h3>
                        {activeSubDesc && (
                          <p className="text-xs text-[#E2E8F0] mt-1">
                            {activeSubDesc}
                          </p>
                        )}
                        <p className="font-mono-tabular text-[11px] text-[#94A3B8] mt-1.5">
                          {t('inspector.keywords')}{' '}
                          {activeSub.keywords.join(' · ')}
                        </p>
                      </div>
                    </div>

                    {activeSub.taskSheet && (
                      <StructuredTaskSheetCard
                        sheet={activeSub.taskSheet}
                        onToggleStep={(stepIdx, nextCompleted) =>
                          onToggleTaskStep?.(
                            poleIdx,
                            activeSubPath,
                            stepIdx,
                            nextCompleted
                          )
                        }
                      />
                    )}

                    {activeSub.children && activeSub.children.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-[#94A3B8] font-mono-tabular">
                          {t('graph.childCount', {
                            count: activeSub.children.length,
                          })}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {activeSub.children.map((child, cIdx) => {
                            const childPath = [...activeSubPath, cIdx];
                            return (
                              <button
                                key={child.id}
                                type="button"
                                onClick={() =>
                                  onSelect(
                                    'sub',
                                    poleIdx,
                                    childPath[0] ?? 0,
                                    childPath
                                  )
                                }
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/[0.08] bg-[#0A0C12]/60 hover:border-white/25 text-xs text-[#E2E8F0] cursor-pointer"
                              >
                                <span className="truncate">{getLocalizedNodeTitle(child, lang)}</span>
                                <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-white/20 bg-[#0A0C12]/55 hover:border-white/45 rounded-xl p-5 text-center text-xs text-[#E2E8F0] cursor-pointer">
                      <Upload className="w-4 h-4 text-[#94A3B8]" />
                      <span>
                        {activeSubFile
                          ? t('inspector.indexedReplace', { file: activeSubFile })
                          : t('inspector.dropDoc')}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.docx,.pptx,.ppt,.pages,.xlsx,.xls,.csv,.txt,.md,.json"
                        className="hidden"
                        onChange={(e) =>
                          onFileAudit(e, poleIdx, subIdx, activeSubPath)
                        }
                      />
                    </label>

                    {activeSub.audit && (
                      <div
                        className={`rounded-xl border p-4 space-y-2 ${
                          activeSub.audit.passed
                            ? 'border-emerald-400/35 bg-emerald-400/[0.06]'
                            : 'border-amber-400/40 bg-amber-400/[0.08]'
                        }`}
                      >
                        <div
                          className={`flex items-center gap-2 font-mono-tabular text-xs font-semibold ${
                            activeSub.audit.passed
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {activeSub.audit.passed ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <AlertTriangle className="w-4 h-4" />
                          )}
                          <span>
                            {activeSub.audit.passed
                              ? t('inspector.docValidated', {
                                  count:
                                    activeSub.audit.chars ||
                                    activeSub.audit.rows,
                                })
                              : t('inspector.docAlert')}
                          </span>
                        </div>

                        {activeSub.audit.issues.map((issue, idx) => (
                          <p key={idx} className="text-xs text-amber-200">
                            — {issue}
                          </p>
                        ))}

                        {!activeSub.audit.passed && (
                          <button
                            type="button"
                            onClick={() =>
                              onForceApprove(poleIdx, subIdx, activeSubPath)
                            }
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-200 border border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 cursor-pointer"
                          >
                            {t('inspector.forceApprove')}
                          </button>
                        )}
                      </div>
                    )}

                    {activeSub.rawContent && (
                      <div className="p-3.5 rounded-xl bg-[#0A0C12]/70 border border-white/[0.08] font-mono-tabular text-xs text-[#E2E8F0] max-h-64 overflow-y-auto whitespace-pre-wrap">
                        {activeSub.rawContent}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {isEconContext && (
              <EconometricsLabCard
                projectData={projectData}
                initialTab={defaultEconTab}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}

