import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  GraduationCap,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LangCode,
  Pole,
  ProjectData,
  SelectionState,
  SubSphere,
} from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  getLocalizedNodeDescription,
  getLocalizedNodeFile,
  getLocalizedNodeTitle,
} from '../utils/nodeLocalization';
import { countAllSubSpheres, resolveSubPath } from '../utils/spatialGraph';

interface FolderDirectoryDrawerProps {
  isOpen: boolean;
  hideFloatingButton?: boolean;
  projectData: ProjectData;
  selection: SelectionState;
  onToggleOpen: (open: boolean) => void;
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
  onOpenNewFolderModal: () => void;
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
}

function subSphereMatchesQuery(sub: SubSphere, q: string, lang: LangCode): boolean {
  if (!q) return true;
  if (
    sub.name.toLowerCase().includes(q) ||
    getLocalizedNodeTitle(sub, lang).toLowerCase().includes(q) ||
    (sub.description || '').toLowerCase().includes(q) ||
    getLocalizedNodeDescription(sub, lang).toLowerCase().includes(q) ||
    (sub.file || '').toLowerCase().includes(q) ||
    getLocalizedNodeFile(sub, lang).toLowerCase().includes(q) ||
    (sub.customModule?.name || '').toLowerCase().includes(q)
  ) {
    return true;
  }
  return Boolean(sub.children?.some((child) => subSphereMatchesQuery(child, q, lang)));
}

function poleMatchesQuery(pole: Pole, q: string, lang: LangCode): boolean {
  if (!q) return true;
  if (
    pole.name.toLowerCase().includes(q) ||
    getLocalizedNodeTitle(pole, lang).toLowerCase().includes(q) ||
    (pole.role || '').toLowerCase().includes(q) ||
    getLocalizedNodeDescription(pole, lang).toLowerCase().includes(q) ||
    (pole.customModule?.name || '').toLowerCase().includes(q)
  ) {
    return true;
  }
  return pole.subSpheres.some((s) => subSphereMatchesQuery(s, q, lang));
}

function hasAttachedDocument(sub: SubSphere): boolean {
  return Boolean(
    sub.file &&
      sub.file.trim().length > 0 &&
      !/^en attente$/i.test(sub.file.trim()) &&
      !/^pending$/i.test(sub.file.trim()) &&
      !/^待补充/.test(sub.file.trim())
  );
}

export function FolderDirectoryDrawer({
  isOpen,
  hideFloatingButton = false,
  projectData,
  selection,
  onToggleOpen,
  onSelect,
  onOpenFullscreen,
  onOpenNewFolderModal,
  onAddSubSphere,
  onRenamePole,
  onDeletePole,
  onEditSubSphere,
  onDeleteSubSphere,
}: FolderDirectoryDrawerProps) {
  const { lang, t } = useI18n();
  const [search, setSearch] = useState('');
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});
  const [inlineAddTarget, setInlineAddTarget] = useState<{
    poleIdx: number;
    subPath?: number[];
  } | null>(null);
  const [inlineAddName, setInlineAddName] = useState('');
  const [inlineRename, setInlineRename] = useState<{
    kind: 'pole' | 'sub';
    poleIdx: number;
    subPath?: number[];
    roleOrDesc: string;
    value: string;
  } | null>(null);

  const query = search.trim().toLowerCase();
  const activeSubPath = resolveSubPath(selection);

  const visiblePoles = useMemo(
    () =>
      projectData.poles
        .map((pole, poleIdx) => ({ pole, poleIdx }))
        .filter(({ pole }) => poleMatchesQuery(pole, query, lang)),
    [projectData.poles, query, lang]
  );

  const totalDocuments = useMemo(() => {
    let docs = 0;
    const walk = (subs: SubSphere[]) => {
      for (const s of subs) {
        if (hasAttachedDocument(s)) docs += 1;
        if (s.children?.length) walk(s.children);
      }
    };
    projectData.poles.forEach((p) => walk(p.subSpheres));
    if (projectData.isStudyMode && projectData.studyData?.sourceFiles.length) {
      docs += projectData.studyData.sourceFiles.length;
    }
    return docs;
  }, [projectData]);

  function toggleExpand(nodeKey: string) {
    setCollapsedNodes((prev) => ({
      ...prev,
      [nodeKey]: !prev[nodeKey],
    }));
  }

  function isExpanded(nodeKey: string): boolean {
    if (query) return true;
    return !collapsedNodes[nodeKey];
  }

  function handleInlineAddSubmit(e: FormEvent) {
    e.preventDefault();
    if (!inlineAddTarget) return;
    const clean = inlineAddName.trim();
    if (!clean) return;
    onAddSubSphere(inlineAddTarget.poleIdx, clean, inlineAddTarget.subPath);
    const parentKey = inlineAddTarget.subPath?.length
      ? `sub_${inlineAddTarget.poleIdx}_${inlineAddTarget.subPath.join('.')}`
      : `pole_${inlineAddTarget.poleIdx}`;
    setCollapsedNodes((prev) => ({ ...prev, [parentKey]: false }));
    setInlineAddTarget(null);
    setInlineAddName('');
  }

  function handleInlineRenameSubmit(e: FormEvent) {
    e.preventDefault();
    if (!inlineRename) return;
    const clean = inlineRename.value.trim();
    if (!clean) return;
    if (inlineRename.kind === 'pole') {
      onRenamePole(inlineRename.poleIdx, clean, inlineRename.roleOrDesc);
    } else if (inlineRename.subPath?.length) {
      onEditSubSphere(
        inlineRename.poleIdx,
        inlineRename.subPath[0] ?? 0,
        clean,
        inlineRename.roleOrDesc,
        inlineRename.subPath
      );
    }
    setInlineRename(null);
  }

  if (!isOpen) {
    if (hideFloatingButton) return null;
    return (
      <button
        type="button"
        onClick={() => onToggleOpen(true)}
        title={t('directory.openTooltip')}
        aria-label={t('directory.title')}
        className="maestro-surface-pill fixed left-4 top-[76px] z-30 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#121621]/72 backdrop-blur-xl border border-white/[0.08] text-[#E2E8F0] hover:border-[var(--theme-border)] shadow-lg cursor-pointer transition-all"
      >
        <FolderTree className="w-3.5 h-3.5 theme-accent-text shrink-0" />
        <span className="font-mono-tabular text-[11px] font-semibold">
          {t('directory.shortBtn')}
        </span>
        <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[#94A3B8]">
          {projectData.poles.length}
        </span>
      </button>
    );
  }

  function renderSubNode(sub: SubSphere, poleIdx: number, subPath: number[], depth: number) {
    if (query && !subSphereMatchesQuery(sub, query, lang)) return null;

    const nodeKey = `sub_${poleIdx}_${subPath.join('.')}`;
    const children = sub.children || [];
    const hasDoc = hasAttachedDocument(sub);
    const hasExpandable = children.length > 0 || hasDoc;
    const expanded = isExpanded(nodeKey);
    const isSelected =
      selection.type === 'sub' &&
      selection.poleIdx === poleIdx &&
      activeSubPath.join('.') === subPath.join('.');
    const isRenaming =
      inlineRename?.kind === 'sub' &&
      inlineRename.poleIdx === poleIdx &&
      inlineRename.subPath?.join('.') === subPath.join('.');
    const isAddingChild =
      inlineAddTarget?.poleIdx === poleIdx &&
      inlineAddTarget.subPath?.join('.') === subPath.join('.');

    return (
      <div key={nodeKey} className="select-none">
        <div
          style={{ paddingLeft: `${12 + depth * 14}px` }}
          className={`group flex items-center justify-between gap-1.5 pr-2 py-1.5 rounded-xl text-xs transition-colors ${
            isSelected
              ? 'theme-pill-active font-medium'
              : 'text-[#E8ECF4]/90 hover:bg-white/[0.05]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {hasExpandable ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(nodeKey);
                }}
                aria-label={expanded ? 'Collapse' : 'Expand'}
                className="p-0.5 rounded hover:bg-white/10 text-zinc-400 cursor-pointer shrink-0"
              >
                {expanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}

            {isRenaming ? (
              <form onSubmit={handleInlineRenameSubmit} className="flex items-center gap-1 flex-1 min-w-0">
                <input
                  type="text"
                  value={inlineRename.value}
                  onChange={(e) =>
                    setInlineRename((prev) => (prev ? { ...prev, value: e.target.value } : null))
                  }
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setInlineRename(null);
                  }}
                  className="w-full min-w-0 px-2 py-0.5 rounded-md bg-[#0A0C12] border border-[var(--theme-border)] text-xs text-[#E2E8F0] outline-none"
                />
                <button
                  type="submit"
                  className="p-1 rounded bg-emerald-500/20 text-emerald-300 cursor-pointer shrink-0"
                  aria-label="Save"
                >
                  <Check className="w-3 h-3" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => onSelect('sub', poleIdx, subPath[0] ?? 0, subPath)}
                onDoubleClick={() => onOpenFullscreen('sub', poleIdx, subPath[0] ?? 0, subPath)}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                {sub.customModule ? (
                  <Code2 className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                ) : expanded && hasExpandable ? (
                  <FolderOpen className="w-3.5 h-3.5 theme-accent-text shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                )}
                <span className="truncate">{getLocalizedNodeTitle(sub, lang)}</span>
              </button>
            )}
          </div>

          {!isRenaming && (
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
              <button
                type="button"
                title={t('directory.addSubAction')}
                onClick={(e) => {
                  e.stopPropagation();
                  setInlineAddTarget({ poleIdx, subPath });
                  setInlineAddName('');
                  setCollapsedNodes((prev) => ({ ...prev, [nodeKey]: false }));
                }}
                className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                title={t('directory.renameAction')}
                onClick={(e) => {
                  e.stopPropagation();
                  setInlineRename({
                    kind: 'sub',
                    poleIdx,
                    subPath,
                    roleOrDesc: getLocalizedNodeDescription(sub, lang),
                    value: getLocalizedNodeTitle(sub, lang),
                  });
                }}
                className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                title={t('directory.openAction')}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenFullscreen('sub', poleIdx, subPath[0] ?? 0, subPath);
                }}
                className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
              <button
                type="button"
                title={t('directory.deleteAction')}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSubSphere(poleIdx, subPath[0] ?? 0, subPath);
                }}
                className="p-1 rounded-md hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {isAddingChild && (
          <form
            onSubmit={handleInlineAddSubmit}
            style={{ paddingLeft: `${28 + depth * 14}px` }}
            className="pr-2 py-1 flex items-center gap-1"
          >
            <input
              type="text"
              value={inlineAddName}
              onChange={(e) => setInlineAddName(e.target.value)}
              placeholder={t('directory.newSubPlaceholder')}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Escape') setInlineAddTarget(null);
              }}
              className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#0A0C12] border border-white/[0.12] text-[11px] text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-[var(--theme-border)]"
            />
            <button
              type="submit"
              className="p-1 rounded-lg theme-btn-primary cursor-pointer shrink-0"
              aria-label="Add"
            >
              <Check className="w-3 h-3" />
            </button>
          </form>
        )}

        {expanded && hasExpandable && (
          <div className="space-y-0.5 mt-0.5">
            {hasDoc && (
              <button
                type="button"
                onClick={() => onSelect('sub', poleIdx, subPath[0] ?? 0, subPath)}
                style={{ paddingLeft: `${28 + depth * 14}px` }}
                className="w-full pr-2 py-1 rounded-lg flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-[#E8ECF4] hover:bg-white/[0.04] text-left cursor-pointer"
              >
                <FileText className="w-3 h-3 text-sky-400 shrink-0" />
                <span className="truncate">{getLocalizedNodeFile(sub, lang)}</span>
              </button>
            )}
            {children.map((child, cIdx) =>
              renderSubNode(child, poleIdx, [...subPath, cIdx], depth + 1)
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside
      id="folder-directory-drawer"
      aria-label={t('directory.title')}
      className="maestro-surface-card fixed left-4 top-[76px] bottom-[80px] z-40 w-[300px] sm:w-[320px] max-w-[calc(100vw-32px)] rounded-2xl bg-[#121621]/72 backdrop-blur-xl border border-white/[0.08] shadow-2xl flex flex-col overflow-hidden select-text transition-colors"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0A0C12]/65 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FolderTree className="w-4 h-4 theme-accent-text shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-[#F1F5F9] truncate">
              {t('directory.title')}
            </h2>
            <p className="font-mono-tabular text-[10px] text-[#94A3B8] truncate">
              {projectData.poles.length} {t('directory.foldersCount')} · {totalDocuments}{' '}
              {t('directory.docsCount')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenNewFolderModal}
            title={t('header.newFolderBtn')}
            className="p-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/10 text-[#E2E8F0] cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 theme-accent-text" />
          </button>
          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            aria-label={t('directory.closeAction')}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Real-time Filter Search */}
      <div className="px-3 py-2.5 border-b border-white/[0.08] shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('directory.searchPlaceholder')}
            className="w-full rounded-xl bg-[#0A0C12]/80 border border-white/[0.08] pl-8 pr-7 py-1.5 text-xs text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-[var(--theme-border)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Tree */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {/* Core / Root Project Node */}
        <button
          type="button"
          onClick={() => onSelect('control', -1, -1)}
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
            selection.type === 'control'
              ? 'theme-pill-active font-semibold'
              : 'text-[#E8ECF4] hover:bg-white/[0.05]'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Layers className="w-3.5 h-3.5 theme-accent-text shrink-0" />
            <span className="truncate">{getLocalizedNodeTitle(projectData, lang)}</span>
          </span>
          <span className="font-mono-tabular text-[10px] text-zinc-400 shrink-0">
            CORE
          </span>
        </button>

        {visiblePoles.length === 0 ? (
          <div className="mt-4 mx-1 p-4 rounded-2xl border border-dashed border-white/[0.10] text-center space-y-2">
            <p className="text-xs text-zinc-400">
              {query ? t('directory.noMatches') : t('directory.empty')}
            </p>
            {!query && (
              <button
                type="button"
                onClick={onOpenNewFolderModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold theme-btn-primary cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>{t('header.newFolderBtn')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-1 pt-1">
            {visiblePoles.map(({ pole, poleIdx }) => {
              const poleKey = `pole_${poleIdx}`;
              const expanded = isExpanded(poleKey);
              const counts = countAllSubSpheres(pole.subSpheres);
              const isPoleSelected =
                selection.type === 'pole' && selection.poleIdx === poleIdx;
              const isRenamingPole =
                inlineRename?.kind === 'pole' && inlineRename.poleIdx === poleIdx;
              const isAddingSubToPole =
                inlineAddTarget?.poleIdx === poleIdx && !inlineAddTarget.subPath;
              const hasStudyChapters =
                pole.studyModule === 'study_summary' &&
                Boolean(projectData.studyData?.sourceFiles.length);
              const hasExpandable = pole.subSpheres.length > 0 || hasStudyChapters;

              return (
                <div key={pole.id || poleKey} className="space-y-0.5">
                  <div
                    className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-xl text-xs transition-colors ${
                      isPoleSelected
                        ? 'theme-pill-active font-semibold'
                        : 'text-[#E8ECF4] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      {hasExpandable ? (
                        <button
                          type="button"
                          onClick={() => toggleExpand(poleKey)}
                          aria-label={expanded ? 'Collapse' : 'Expand'}
                          className="p-0.5 rounded hover:bg-white/10 text-zinc-400 cursor-pointer shrink-0"
                        >
                          {expanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ) : (
                        <span className="w-4 shrink-0" />
                      )}

                      {isRenamingPole ? (
                        <form
                          onSubmit={handleInlineRenameSubmit}
                          className="flex items-center gap-1 flex-1 min-w-0"
                        >
                          <input
                            type="text"
                            value={inlineRename.value}
                            onChange={(e) =>
                              setInlineRename((prev) =>
                                prev ? { ...prev, value: e.target.value } : null
                              )
                            }
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setInlineRename(null);
                            }}
                            className="w-full min-w-0 px-2 py-0.5 rounded-md bg-[#0A0C12] border border-[var(--theme-border)] text-xs text-[#E2E8F0] outline-none"
                          />
                          <button
                            type="submit"
                            className="p-1 rounded bg-emerald-500/20 text-emerald-300 cursor-pointer shrink-0"
                            aria-label="Save"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelect('pole', poleIdx, -1)}
                          onDoubleClick={() => onOpenFullscreen('pole', poleIdx, -1)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {pole.studyModule ? (
                            <GraduationCap className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                          ) : pole.customModule ? (
                            <Code2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                          ) : expanded && hasExpandable ? (
                            <FolderOpen className="w-3.5 h-3.5 theme-accent-text shrink-0" />
                          ) : (
                            <Folder className="w-3.5 h-3.5 theme-accent-text shrink-0" />
                          )}
                          <span className="truncate font-medium">{getLocalizedNodeTitle(pole, lang)}</span>
                        </button>
                      )}
                    </div>

                    {!isRenamingPole && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="font-mono-tabular text-[10px] text-zinc-500 px-1 group-hover:hidden">
                          {counts.total}
                        </span>
                        <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5">
                          <button
                            type="button"
                            title={t('directory.addSubAction')}
                            onClick={() => {
                              setInlineAddTarget({ poleIdx });
                              setInlineAddName('');
                              setCollapsedNodes((prev) => ({ ...prev, [poleKey]: false }));
                            }}
                            className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title={t('directory.renameAction')}
                            onClick={() =>
                              setInlineRename({
                                kind: 'pole',
                                poleIdx,
                                roleOrDesc: getLocalizedNodeDescription(pole, lang),
                                value: getLocalizedNodeTitle(pole, lang),
                              })
                            }
                            className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title={t('directory.openAction')}
                            onClick={() => onOpenFullscreen('pole', poleIdx, -1)}
                            className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title={t('directory.deleteAction')}
                            onClick={() => onDeletePole(poleIdx)}
                            className="p-1 rounded-md hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {isAddingSubToPole && (
                    <form
                      onSubmit={handleInlineAddSubmit}
                      className="pl-7 pr-2 py-1 flex items-center gap-1"
                    >
                      <input
                        type="text"
                        value={inlineAddName}
                        onChange={(e) => setInlineAddName(e.target.value)}
                        placeholder={t('directory.newSubPlaceholder')}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setInlineAddTarget(null);
                        }}
                        className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#0A0C12] border border-white/[0.12] text-[11px] text-[#E2E8F0] placeholder:text-[#94A3B8]/60 outline-none focus:border-[var(--theme-border)]"
                      />
                      <button
                        type="submit"
                        className="p-1 rounded-lg theme-btn-primary cursor-pointer shrink-0"
                        aria-label="Add"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </form>
                  )}

                  {expanded && hasExpandable && (
                    <div className="space-y-0.5">
                      {hasStudyChapters &&
                        projectData.studyData?.sourceFiles.map((fileName, fi) => (
                          <button
                            key={`sf_${fi}`}
                            type="button"
                            onClick={() => onOpenFullscreen('pole', poleIdx, -1)}
                            className="w-full pl-8 pr-2 py-1 rounded-lg flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-[#E8ECF4] hover:bg-white/[0.04] text-left cursor-pointer"
                          >
                            <FileText className="w-3 h-3 text-purple-300 shrink-0" />
                            <span className="truncate">{fileName}</span>
                          </button>
                        ))}
                      {pole.subSpheres.map((sub, sIdx) =>
                        renderSubNode(sub, poleIdx, [sIdx], 1)
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Quick Hint */}
      <div className="px-3.5 py-2 border-t border-white/[0.08] bg-[#0A0C12]/65 flex items-center justify-between gap-2 text-[10px] text-[#94A3B8] shrink-0">
        <span className="truncate">{t('directory.hintClick')}</span>
        <span className="font-mono-tabular shrink-0 opacity-70">⌘B</span>
      </div>
    </aside>
  );
}
