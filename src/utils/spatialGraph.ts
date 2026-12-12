import type { Pole, ProjectData, SelectionState, SubSphere } from '../types/maestro';

export interface FlattenedSpatialNode {
  id: string;
  label: string;
  kind: 'pole' | 'sub';
  poleIdx: number;
  subPath: number[];
  depth: number;
  parentId?: string;
}

export function resolveSubPath(selection: SelectionState): number[] {
  if (selection.subPath && selection.subPath.length > 0) {
    return selection.subPath;
  }
  if (selection.type === 'sub' && selection.subIdx >= 0) {
    return [selection.subIdx];
  }
  return [];
}

export function getSubSphereAtPath(
  poles: Pole[],
  poleIdx: number,
  subPath: number[]
): SubSphere | null {
  if (poleIdx < 0 || !poles[poleIdx] || subPath.length === 0) return null;
  let list: SubSphere[] | undefined = poles[poleIdx].subSpheres;
  let current: SubSphere | undefined;
  for (let i = 0; i < subPath.length; i += 1) {
    const idx = subPath[i];
    if (!list || idx < 0 || idx >= list.length) return null;
    current = list[idx];
    list = current.children;
  }
  return current ?? null;
}

export function getParentSubSpheresList(
  poles: Pole[],
  poleIdx: number,
  subPath: number[]
): { list: SubSphere[]; parentSub: SubSphere | null } | null {
  if (poleIdx < 0 || !poles[poleIdx]) return null;
  if (subPath.length <= 1) {
    return { list: poles[poleIdx].subSpheres, parentSub: null };
  }
  const parent = getSubSphereAtPath(poles, poleIdx, subPath.slice(0, -1));
  if (!parent) return null;
  if (!parent.children) parent.children = [];
  return { list: parent.children, parentSub: parent };
}

export function countAllSubSpheres(subSpheres: SubSphere[]): {
  total: number;
  verified: number;
  warnings: number;
} {
  let total = 0;
  let verified = 0;
  let warnings = 0;

  const walk = (items: SubSphere[]) => {
    for (const s of items) {
      total += 1;
      if (s.status === 'verified') verified += 1;
      if (s.status === 'warning') warnings += 1;
      if (s.children && s.children.length > 0) {
        walk(s.children);
      }
    }
  };
  walk(subSpheres);
  return { total, verified, warnings };
}

export function flattenSpatialNodes(projectData: ProjectData): FlattenedSpatialNode[] {
  const out: FlattenedSpatialNode[] = [];

  const walkSubs = (
    subs: SubSphere[],
    poleIdx: number,
    prefixPath: number[],
    depth: number,
    parentId: string,
    parentLabel: string
  ) => {
    subs.forEach((s, idx) => {
      const path = [...prefixPath, idx];
      const label = `${parentLabel} / ${s.name}`;
      out.push({
        id: s.id,
        label,
        kind: 'sub',
        poleIdx,
        subPath: path,
        depth,
        parentId,
      });
      if (s.children && s.children.length > 0) {
        walkSubs(s.children, poleIdx, path, depth + 1, s.id, label);
      }
    });
  };

  projectData.poles.forEach((pole, poleIdx) => {
    out.push({
      id: pole.id,
      label: pole.name,
      kind: 'pole',
      poleIdx,
      subPath: [],
      depth: 0,
    });
    if (pole.subSpheres.length > 0) {
      walkSubs(pole.subSpheres, poleIdx, [], 1, pole.id, pole.name);
    }
  });

  return out;
}

export function createEmptySubSphere(name: string, sourceLabel: string, description?: string): SubSphere {
  const clean = name.trim();
  return {
    id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    description: description?.trim() || undefined,
    keywords: clean
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 6),
    source: sourceLabel,
    url: '',
    status: 'empty',
    file: '',
    rawContent: '',
    audit: null,
    children: [],
  };
}
