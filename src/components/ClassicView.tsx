import { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  CircleDashed,
  GitBranch,
  Pencil,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { ProjectData, SelectionState, SubSphere } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { countAllSubSpheres, resolveSubPath } from '../utils/spatialGraph';

interface ClassicViewProps {
  projectData: ProjectData;
  selection: SelectionState;
  canUndo: boolean;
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
}

export function ClassicView({
  projectData,
  selection,
  canUndo,
  onUndo,
  onSelect,
  onOpenModule,
  onRenamePole,
  onDeletePole,
  onEditSubSphere,
  onDeleteSubSphere,
}: ClassicViewProps) {
  const { t } = useI18n();
  const [editingPoleIdx, setEditingPoleIdx] = useState<number | null>(null);
  const [editPoleName, setEditPoleName] = useState('');
  const [editPoleRole, setEditPoleRole] = useState('');
  const [editingSubKey, setEditingSubKey] = useState<string | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubDesc, setEditSubDesc] = useState('');

  let total = 0;
  let verified = 0;
  projectData.poles.forEach((p) => {
    const counts = countAllSubSpheres(p.subSpheres);
    total += counts.total;
    verified += counts.verified;
  });
  const pct = total ? Math.round((verified / total) * 100) : 0;
  const isStudy = Boolean(projectData.isStudyMode);
  const activeSubPathKey = resolveSubPath(selection).join('.');
  const edgeCount = projectData.edges?.length ?? 0;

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
              <span className="truncate">{sub.name}</span>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              {!isStudy && (
                <>
                  <button
                    type="button"
                    title={t('crud.edit')}
                    onClick={() => {
                      setEditingSubKey(subKey);
                      setEditSubName(sub.name);
                      setEditSubDesc(sub.description || '');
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

  return (
    <section
      aria-label={t('classic.kicker')}
      className="fixed inset-0 md:right-[374px] lg:right-[386px] xl:right-[426px] 2xl:right-[456px] z-[9] overflow-y-auto overflow-x-hidden bg-transparent select-text"
    >
      <div className="w-full max-w-6xl mx-auto px-6 pt-24 pb-24 box-border">
        <div className="maestro-surface-card rounded-2xl bg-[#121621]/72 backdrop-blur-xl border border-white/[0.08] p-6 xl:p-7 shadow-2xl">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#94A3B8]">
            {t('classic.kicker')}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
            <h1 className="text-2xl font-semibold text-[#F1F5F9] tracking-tight text-balance">
              {projectData.title}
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
          <div className="text-right">
            <p className="text-[11px] uppercase tracking-[0.12em] text-[#94A3B8]">
              {t('classic.progress')}
            </p>
            <p className="font-mono-tabular text-2xl font-semibold text-[#F1F5F9] mt-0.5">
              {pct}%{' '}
              <span className="text-xs font-normal text-[#94A3B8]">
                ({verified}/{total} {t('classic.validated')})
              </span>
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mt-6">
        {projectData.poles.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-white/[0.10] bg-white/[0.02] p-10 text-center">
            <p className="text-sm font-medium text-[#F1F5F9]">
              {t('classic.emptyTitle')}
            </p>
            <p className="text-xs text-[#94A3B8] mt-1.5 max-w-md mx-auto">
              {t('classic.emptyDesc')}
            </p>
          </div>
        ) : null}
        {projectData.poles.map((pole, pIdx) => {
          const poleCounts = countAllSubSpheres(pole.subSpheres);
          const isPoleSel = selection.poleIdx === pIdx;
          const isEditingPole = editingPoleIdx === pIdx;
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
                          {pole.name}
                        </span>
                        <span className="font-mono-tabular text-xs text-[#94A3B8] ml-2 shrink-0">
                          {poleCounts.total > 0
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
                              setEditPoleName(pole.name);
                              setEditPoleRole(pole.role);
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
                      {pole.role}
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
        </div>
      </div>
    </section>
  );
}

