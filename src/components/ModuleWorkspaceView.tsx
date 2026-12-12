import type { ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  CircleDashed,
  Code2,
  GraduationCap,
  Presentation,
  Upload,
} from 'lucide-react';
import type {
  ComptaTab,
  ProjectData,
  SelectionState,
  StudyDataset,
  StudyModuleId,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { getSubSphereAtPath, resolveSubPath } from '../utils/spatialGraph';
import { extractNumericSeriesFromProject } from '../utils/econometricsEngine';
import type { SdkAddSpherePayload, SdkAddSphereResult } from '../utils/maestroSdkBridge';
import type { AppearanceMode } from '../utils/themes';
import { CustomModuleView } from './CustomModuleView';
import { EconometricsLabCard } from './EconometricsLabCard';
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
}: ModuleWorkspaceViewProps) {
  const { t } = useI18n();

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

  const isEconContext =
    /analyse|modele|modèle|stat|econ|adf|granger|ardl|var/i.test(
      `${activePole.id} ${activePole.name} ${activeSub?.name || ''} ${activeSub?.source || ''}`
    ) || extractNumericSeriesFromProject(projectData).length > 0;

  const defaultEconTab: 'adf' | 'granger' | 'ardl' = /ardl/i.test(
    `${activeSub?.name || ''} ${activePole.name}`
  )
    ? 'ardl'
    : /granger|var|causal/i.test(`${activeSub?.name || ''} ${activePole.name}`)
      ? 'granger'
      : 'adf';

  return (
    <section
      id="module-workspace-view"
      aria-label={activePole.name}
      className="maestro-surface-canvas fixed inset-x-0 top-[68px] bottom-0 z-25 bg-[#0B0E14] border-t border-white/[0.08] flex flex-col overflow-hidden transition-colors"
    >
      {/* Top Workspace Navigation Bar */}
      <div className="px-6 py-3.5 border-b border-white/[0.08] bg-[#131822] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackTo3d}
            className="theme-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold hover:opacity-90 transition-all cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('workspace.back3d').replace(/^←\s*/, '')}</span>
          </button>

          <div className="h-5 w-px bg-white/12 hidden sm:block" />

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
            <h1 className="text-sm sm:text-base font-semibold text-white truncate">
              {activePole.name}
              {activeSub && !isStudyModule ? ` · ${activeSub.name}` : ''}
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
                  : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      {customModuleToRender ? (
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
      ) : isStudyModule && projectData.studyData ? (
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
        <div className="flex-1 overflow-y-auto p-6 md:p-8 select-text">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="rounded-xl border border-white/12 bg-white/[0.02] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  {activePole.name}
                </h2>
                <p className="text-xs text-zinc-400 mt-1">{activePole.role}</p>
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
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-sky-300 bg-sky-400/12 border border-sky-400/40 hover:bg-sky-400/22 cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>{t('codeStudio.editCode')}</span>
                  </button>
                )}
                {projectData.isComptaMode && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCompta(activeSub?.comptaAction || 'pnl')
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-emerald-300 bg-emerald-400/15 border border-emerald-400/45 hover:bg-emerald-400/25 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>{t('inspector.openComptaDedicated')}</span>
                  </button>
                )}
                {activePole.id === 'livrable' && (
                  <>
                    {onExportPptx && (
                      <button
                        type="button"
                        onClick={onExportPptx}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-400/45 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 cursor-pointer"
                      >
                        <Presentation className="w-3.5 h-3.5" />
                        <span>.PPTX</span>
                      </button>
                    )}
                    <a
                      href={externalStudioHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onSyncStudioLink}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200"
                    >
                      <span>{t('workspace.openExternalDoc')}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>
            </div>

            {activePole.subSpheres.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-zinc-400">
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
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        sIdx === subIdx
                          ? 'border-white/45 bg-white/[0.06] text-white'
                          : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {sub.status === 'verified' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : sub.status === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <CircleDashed className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {sub.name}
                          </div>
                          <div className="font-mono-tabular text-[10px] text-zinc-400 truncate mt-0.5">
                            {sub.file || sub.source}
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                {activeSub && (
                  <div className="rounded-xl border border-white/12 bg-white/[0.02] p-5 space-y-4">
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
                        <h3 className="text-base font-semibold text-white">
                          {activeSub.name}
                        </h3>
                        {activeSub.description && (
                          <p className="text-xs text-zinc-300 mt-1">
                            {activeSub.description}
                          </p>
                        )}
                        <p className="font-mono-tabular text-[11px] text-zinc-400 mt-1.5">
                          {t('inspector.keywords')}{' '}
                          {activeSub.keywords.join(' · ')}
                        </p>
                      </div>
                    </div>

                    {activeSub.children && activeSub.children.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-mono-tabular">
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
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/12 bg-black/40 hover:border-white/35 text-xs text-zinc-200 cursor-pointer"
                              >
                                <span className="truncate">{child.name}</span>
                                <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-white/25 bg-black/35 hover:border-white/60 rounded-xl p-5 text-center text-xs text-zinc-200 cursor-pointer">
                      <Upload className="w-4 h-4 text-zinc-300" />
                      <span>
                        {activeSub.file
                          ? t('inspector.indexedReplace', { file: activeSub.file })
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
                            ? 'border-emerald-400/40 bg-emerald-400/[0.06]'
                            : 'border-amber-400/45 bg-amber-400/[0.08]'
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
                      <div className="p-3.5 rounded-xl bg-black/55 border border-white/10 font-mono-tabular text-xs text-zinc-300 max-h-64 overflow-y-auto whitespace-pre-wrap">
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
        </div>
      )}
    </section>
  );
}

